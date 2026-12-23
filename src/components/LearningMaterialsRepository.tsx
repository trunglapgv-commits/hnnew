import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  Download,
  Edit3,
  Eye,
  FileArchive,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  FolderPlus,
  HardDrive,
  History,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import type { LearningMaterialAccessScope, LearningMaterialItem } from '../types/school';
import {
  DEFAULT_LEARNING_MATERIAL_CATEGORIES,
  canUserManageLearningMaterial,
  formatFileSize,
  matchesVietnameseSearch,
} from '../utils/schoolLogic';
import { useDebounce } from '../hooks/useDebounce';

const ACCEPTED_EXTS =
  '.doc,.docx,.xls,.xlsx,.ppt,.pptx,.pdf,.jpg,.jpeg,.png,.webp,.mp4,.mov,.mp3,.wav,.zip,.rar,.7z,.txt,.csv';

const GRADES = ['Toàn trường', 'Khối 1', 'Khối 2', 'Khối 3', 'Khối 4', 'Khối 5', 'Khác'];
const SUBJECTS = [
  'Tổng hợp',
  'Tiếng Việt',
  'Toán',
  'Tiếng Anh',
  'Tự nhiên & Xã hội',
  'Khoa học',
  'Lịch sử & Địa lí',
  'Tin học & Công nghệ',
  'Đạo đức',
  'Âm nhạc',
  'Mĩ thuật',
  'Giáo dục thể chất',
  'Hoạt động trải nghiệm',
  'STEM / AI',
];

const ACCESS_LABELS: Record<LearningMaterialAccessScope, string> = {
  school_all: 'Toàn trường (nội bộ)',
  professional_all: 'Toàn bộ Chuyên môn',
  team_only: 'Nội bộ Tổ chuyên môn',
  leadership_only: 'Ban giám hiệu & Quản trị',
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp từ thiết bị.'));
    reader.readAsDataURL(file);
  });
}

function getFileIcon(ext: string) {
  if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) return <FileImage className="w-4 h-4 text-emerald-600" />;
  if (['.mp4', '.mov'].includes(ext)) return <FileVideo className="w-4 h-4 text-purple-600" />;
  if (['.mp3', '.wav'].includes(ext)) return <FileAudio className="w-4 h-4 text-amber-600" />;
  if (['.zip', '.rar', '.7z'].includes(ext)) return <FileArchive className="w-4 h-4 text-slate-600" />;
  return <FileText className="w-4 h-4 text-blue-700" />;
}

export function LearningMaterialsRepository() {
  const {
    currentUser,
    authToken,
    permissions,
    data,
    selectedSchoolYear,
    fetchLearningMaterials,
    uploadLearningMaterial,
    updateLearningMaterial,
    archiveLearningMaterial,
    restoreLearningMaterial,
    updateLearningCategories,
    showToast,
  } = useSchool();

  const [materials, setMaterials] = useState<LearningMaterialItem[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_LEARNING_MATERIAL_CATEGORIES);
  const [storage, setStorage] = useState<{
    storageBackend: string;
    usedBytes: number;
    quotaBytes: number;
    remainingBytes: number;
    maxFileBytes: number;
    usagePercent: number;
    nearLimitWarning: boolean;
    activeCount: number;
    archivedCount: number;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  // Filters & Pagination
  const [viewMode, setViewMode] = useState<'active' | 'trash'>('active');
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 200);
  const [catFilter, setCatFilter] = useState('ALL');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  // Upload / Replace Modal
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [editingItem, setEditingItem] = useState<LearningMaterialItem | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCategory, setFormCategory] = useState(DEFAULT_LEARNING_MATERIAL_CATEGORIES[0]);
  const [formSubject, setFormSubject] = useState('Tổng hợp');
  const [formGrade, setFormGrade] = useState('Toàn trường');
  const [formYear, setFormYear] = useState(selectedSchoolYear);
  const [formAccess, setFormAccess] = useState<LearningMaterialAccessScope>('school_all');
  const [formTeam, setFormTeam] = useState(currentUser?.department || '');
  const [formChangeNote, setFormChangeNote] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [duplicateConflict, setDuplicateConflict] = useState<{ title: string; fileName: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Preview, History & Category Manager Modals
  const [previewItem, setPreviewItem] = useState<LearningMaterialItem | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [historyItem, setHistoryItem] = useState<LearningMaterialItem | null>(null);
  const [showCatModal, setShowCatModal] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');

  const loadRepo = useCallback(async () => {
    if (!currentUser) return;
    setLoading(true);
    const res = await fetchLearningMaterials(true);
    setLoading(false);
    if (res.ok) {
      setMaterials(res.materials);
      if (res.categories.length > 0) setCategories(res.categories);
      if (res.storage) setStorage(res.storage);
    }
  }, [currentUser, fetchLearningMaterials]);

  useEffect(() => {
    void loadRepo();
  }, [loadRepo]);

  useEffect(() => {
    return () => {
      if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    };
  }, [previewBlobUrl]);

  const teamsList = useMemo(
    () => Array.from(new Set(data.staff.map((s) => s.teamName).filter(Boolean))).sort(),
    [data.staff]
  );

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim();
    return materials
      .filter((m) => (viewMode === 'trash' ? m.status === 'archived' : m.status === 'active'))
      .filter((m) => (catFilter === 'ALL' ? true : m.category === catFilter))
      .filter((m) => (subjectFilter === 'ALL' ? true : m.subject === subjectFilter))
      .filter((m) => (gradeFilter === 'ALL' ? true : m.grade === gradeFilter))
      .filter((m) => (yearFilter === 'ALL' ? true : m.schoolYear === yearFilter))
      .filter((m) => (teamFilter === 'ALL' ? true : (m.teamName || '') === teamFilter))
      .filter((m) => {
        if (!q) return true;
        return matchesVietnameseSearch(
          `${m.title} ${m.description} ${m.fileName} ${m.uploadedByName} ${m.category} ${m.subject}`,
          q
        );
      });
  }, [materials, viewMode, catFilter, subjectFilter, gradeFilter, yearFilter, teamFilter, debouncedQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pagedItems = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openNewUploadModal = () => {
    setEditingItem(null);
    setFormTitle('');
    setFormDesc('');
    setFormCategory(categories[0] || DEFAULT_LEARNING_MATERIAL_CATEGORIES[0]);
    setFormSubject('Tổng hợp');
    setFormGrade('Toàn trường');
    setFormYear(selectedSchoolYear);
    setFormAccess('school_all');
    setFormTeam(currentUser?.department || '');
    setFormChangeNote('');
    setSelectedFile(null);
    setDuplicateConflict(null);
    setShowUploadModal(true);
  };

  const openEditModal = (item: LearningMaterialItem) => {
    setEditingItem(item);
    setFormTitle(item.title);
    setFormDesc(item.description);
    setFormCategory(item.category);
    setFormSubject(item.subject);
    setFormGrade(item.grade);
    setFormYear(item.schoolYear);
    setFormAccess(item.accessScope);
    setFormTeam(item.teamName || '');
    setFormChangeNote('');
    setSelectedFile(null);
    setDuplicateConflict(null);
    setShowUploadModal(true);
  };

  const handleSubmitUpload = async (allowDuplicate = false) => {
    if (!formTitle.trim()) {
      showToast('error', 'Vui lòng nhập tên học liệu.');
      return;
    }
    if (!editingItem && !selectedFile) {
      showToast('error', 'Vui lòng chọn tệp học liệu từ thiết bị.');
      return;
    }

    setUploading(true);
    try {
      let fileBase64: string | undefined;
      if (selectedFile) {
        fileBase64 = await readFileAsBase64(selectedFile);
      }

      if (editingItem) {
        const res = await updateLearningMaterial(editingItem.id, {
          title: formTitle.trim(),
          description: formDesc.trim(),
          category: formCategory,
          subject: formSubject,
          grade: formGrade,
          schoolYear: formYear,
          accessScope: formAccess,
          teamName: formTeam || undefined,
          fileName: selectedFile?.name,
          mimeType: selectedFile?.type,
          fileBase64,
          changeNote: formChangeNote.trim() || undefined,
        });
        if (res.ok) {
          setShowUploadModal(false);
          await loadRepo();
        }
      } else if (selectedFile && fileBase64) {
        const res = await uploadLearningMaterial({
          title: formTitle.trim(),
          description: formDesc.trim(),
          category: formCategory,
          subject: formSubject,
          grade: formGrade,
          schoolYear: formYear,
          accessScope: formAccess,
          teamName: formTeam || undefined,
          fileName: selectedFile.name,
          mimeType: selectedFile.type,
          fileBase64,
          allowDuplicate,
        });
        if (res.duplicateOf && !allowDuplicate) {
          setDuplicateConflict(res.duplicateOf);
        } else if (res.ok) {
          setShowUploadModal(false);
          await loadRepo();
        }
      }
    } finally {
      setUploading(false);
    }
  };

  const handleProtectedDownload = async (item: LearningMaterialItem) => {
    if (!authToken) {
      showToast('error', 'Vui lòng đăng nhập để tải học liệu nội bộ.');
      return;
    }
    try {
      const res = await fetch(`/api/learning-materials/${encodeURIComponent(item.id)}/download`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        showToast('error', body?.error || 'Không thể tải tệp học liệu.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      await loadRepo();
    } catch {
      showToast('error', 'Lỗi kết nối khi tải xuống học liệu.');
    }
  };

  const handleOpenPreview = async (item: LearningMaterialItem) => {
    if (!authToken) {
      showToast('error', 'Vui lòng đăng nhập để xem học liệu.');
      return;
    }
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    setPreviewItem(item);
    const canInline = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.mp4', '.mov', '.mp3', '.wav', '.txt'].includes(
      item.ext
    );
    if (!canInline) return;

    setPreviewLoading(true);
    try {
      const res = await fetch(`/api/learning-materials/${encodeURIComponent(item.id)}/preview`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const blob = await res.blob();
        setPreviewBlobUrl(URL.createObjectURL(blob));
      } else {
        showToast('error', 'Không có quyền hoặc không thể xem trực tuyến tệp này.');
      }
    } finally {
      setPreviewLoading(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2 text-xs">
        <Lock className="w-8 h-8 text-amber-600 mx-auto" />
        <h3 className="text-sm font-bold text-slate-900">Kho Học liệu Nội bộ Nhà trường</h3>
        <p className="text-slate-600">
          Học liệu nội bộ được bảo vệ phân quyền tại máy chủ. Vui lòng đăng nhập bằng tài khoản CBGVNV để xem, tìm kiếm và tải xuống.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Header & Storage Quota Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#123675]" />
              Kho Học liệu Số Dùng chung Nội bộ Trường Tiểu học Hoài Nhơn
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Lưu tệp trực tiếp tại kho lưu trữ máy chủ (KHÔNG lưu Base64 trong CSDL), kiểm tra chữ ký định dạng, đường dẫn tải có xác thực phân quyền.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openNewUploadModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white font-bold rounded-lg cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Đăng tải học liệu
            </button>
            {(permissions.isAdmin || permissions.isPrincipal) && (
              <button
                type="button"
                onClick={() => setShowCatModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-lg cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Danh mục ({categories.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setViewMode((v) => (v === 'active' ? 'trash' : 'active'));
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg font-semibold border cursor-pointer ${
                viewMode === 'trash'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              Thùng rác ({storage?.archivedCount || 0})
            </button>
            <button
              type="button"
              onClick={() => loadRepo()}
              className="p-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700 cursor-pointer"
              title="Làm mới"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Storage Quota Meter */}
        {storage && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-blue-800" />
                Dung lượng Kho học liệu: {formatFileSize(storage.usedBytes)} / {formatFileSize(storage.quotaBytes)} ({storage.usagePercent}%)
              </span>
              <span className="text-slate-500">
                Giới hạn mỗi tệp: {formatFileSize(storage.maxFileBytes)} · Đang hoạt động: {storage.activeCount} tài liệu
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  storage.nearLimitWarning ? 'bg-rose-600' : 'bg-blue-700'
                }`}
                style={{ width: `${Math.max(2, storage.usagePercent)}%` }}
              />
            </div>
            {storage.nearLimitWarning && (
              <div className="text-[11px] text-rose-700 font-semibold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                Cảnh báo: Kho học liệu đã dùng trên 80% dung lượng. Hệ thống không tự động xóa tài liệu cũ.
              </div>
            )}
          </div>
        )}

        {/* Search & Multi-Facet Filters */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <div className="lg:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm tên tài liệu, mô tả, tệp, người đăng..."
              className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => {
              setCatFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Tất cả danh mục ({categories.length})</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Tất cả môn học</option>
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={gradeFilter}
            onChange={(e) => {
              setGradeFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Tất cả khối lớp</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <select
            value={teamFilter}
            onChange={(e) => {
              setTeamFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Tất cả Tổ CM</option>
            {teamsList.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Materials Grid */}
      {pagedItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2 text-slate-500">
          <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="font-bold text-slate-700">
            {viewMode === 'trash'
              ? 'Thùng rác đang trống.'
              : 'Chưa có học liệu phù hợp bộ lọc. Nhấn "Đăng tải học liệu" để chia sẻ tài liệu đầu tiên!'}
          </div>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {pagedItems.map((m) => {
            const canEdit = canUserManageLearningMaterial(currentUser, m, permissions);
            return (
              <div
                key={m.id}
                className={`bg-white border rounded-2xl p-4 flex flex-col justify-between gap-3 ${
                  m.status === 'archived' ? 'border-amber-200 bg-amber-50/30' : 'border-slate-200'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 font-bold text-[10px]">
                      {m.category}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 uppercase">
                      v{m.version} · {m.ext.replace('.', '')} · {formatFileSize(m.sizeBytes)}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <div className="mt-0.5 shrink-0">{getFileIcon(m.ext)}</div>
                    <h3 className="font-bold text-slate-900 text-sm leading-snug">{m.title}</h3>
                  </div>
                  {m.description && (
                    <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">{m.description}</p>
                  )}
                  <div className="flex flex-wrap gap-1.5 text-[10px] text-slate-600">
                    <span className="px-2 py-0.5 bg-slate-100 rounded">{m.subject}</span>
                    <span className="px-2 py-0.5 bg-slate-100 rounded">{m.grade}</span>
                    <span className="px-2 py-0.5 bg-slate-100 rounded">{m.schoolYear}</span>
                    <span className="px-2 py-0.5 bg-emerald-50 text-emerald-800 rounded font-semibold">
                      {ACCESS_LABELS[m.accessScope]}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                    Người đăng: <strong className="text-slate-700">{m.uploadedByName}</strong> ·{' '}
                    {new Date(m.uploadedAt).toLocaleDateString('vi-VN')} · {m.downloadCount} lượt tải
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                  {m.status === 'active' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenPreview(m)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-lg cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Xem
                      </button>
                      <button
                        type="button"
                        onClick={() => handleProtectedDownload(m)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold rounded-lg cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        Tải về
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryItem(m)}
                        className="inline-flex items-center gap-1 px-2 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-lg cursor-pointer"
                        title="Lịch sử phiên bản"
                      >
                        <History className="w-3 h-3" />
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(m)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-lg cursor-pointer"
                            title="Sửa / Thay thế tệp"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (window.confirm(`Chuyển học liệu "${m.title}" vào Thùng rác? (Có thể phục hồi)`)) {
                                const res = await archiveLearningMaterial(m.id);
                                if (res.ok) await loadRepo();
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg cursor-pointer ml-auto"
                            title="Xóa tạm"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </>
                  ) : (
                    canEdit && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await restoreLearningMaterial(m.id);
                          if (res.ok) await loadRepo();
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Phục hồi học liệu này
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg disabled:opacity-40 cursor-pointer"
          >
            Trang trước
          </button>
          <span className="font-semibold text-slate-600">
            Trang {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg disabled:opacity-40 cursor-pointer"
          >
            Trang sau
          </button>
        </div>
      )}

      {/* Upload / Edit Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#123675] text-white flex items-center justify-between">
              <div className="font-bold text-sm flex items-center gap-2">
                <Upload className="w-4 h-4" />
                {editingItem ? `Cập nhật / Thay thế học liệu (v${editingItem.version})` : 'Đăng tải Học liệu Nội bộ mới'}
              </div>
              <button type="button" onClick={() => setShowUploadModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[80vh] overflow-y-auto">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tên tài liệu *</label>
                <input
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="VD: Kế hoạch bài dạy Toán 4 – Tuần 18 (CV 2345)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Mô tả ngắn</label>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Tóm tắt nội dung, bộ sách, lưu ý sử dụng..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Danh mục học liệu</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Môn học / Lĩnh vực</label>
                  <select
                    value={formSubject}
                    onChange={(e) => setFormSubject(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {SUBJECTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Khối lớp</label>
                  <select
                    value={formGrade}
                    onChange={(e) => setFormGrade(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {GRADES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Năm học</label>
                  <input
                    value={formYear}
                    onChange={(e) => setFormYear(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phạm vi quyền truy cập</label>
                  <select
                    value={formAccess}
                    onChange={(e) => setFormAccess(e.target.value as LearningMaterialAccessScope)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="school_all">Toàn trường (nội bộ)</option>
                    <option value="professional_all">Toàn bộ Chuyên môn</option>
                    <option value="team_only">Nội bộ Tổ chuyên môn</option>
                    {(permissions.isAdmin || permissions.isLeadership) && (
                      <option value="leadership_only">Ban giám hiệu & Quản trị</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tổ chuyên môn</label>
                  <select
                    value={formTeam}
                    onChange={(e) => setFormTeam(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Dùng chung toàn trường --</option>
                    {teamsList.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_EXTS}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setSelectedFile(f);
                    setDuplicateConflict(null);
                    if (f && !formTitle.trim()) {
                      setFormTitle(f.name.replace(/\.[^.]+$/, ''));
                    }
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg font-bold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {editingItem ? 'Chọn tệp mới để thay thế (tùy chọn)' : 'Chọn tệp học liệu *'}
                  </button>
                  {selectedFile && (
                    <span className="font-mono text-[11px] text-blue-900 font-bold">
                      {selectedFile.name} ({formatFileSize(selectedFile.size)})
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-500">
                  Hỗ trợ: Word, Excel, PowerPoint, PDF, Ảnh (JPG/PNG/WEBP), Video (MP4/MOV), Âm thanh (MP3/WAV), Tệp nén (ZIP/RAR/7Z). Tối đa 50 MB/tệp. Tự động chặn tệp thực thi nguy hiểm.
                </p>
              </div>

              {editingItem && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Ghi chú cập nhật phiên bản</label>
                  <input
                    value={formChangeNote}
                    onChange={(e) => setFormChangeNote(e.target.value)}
                    placeholder="VD: Bổ sung đáp án chi tiết và ma trận đề..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {duplicateConflict && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-2">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Phát hiện tệp trùng nội dung SHA-256 với “{duplicateConflict.title}” ({duplicateConflict.fileName}).
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSubmitUpload(true)}
                    className="px-3 py-1.5 bg-amber-700 text-white font-bold rounded-lg cursor-pointer"
                  >
                    Vẫn đăng tải bản sao mới
                  </button>
                </div>
              )}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="px-4 py-2 bg-white border border-slate-300 rounded-lg font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => handleSubmitUpload(false)}
                className="px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] disabled:opacity-50 text-white font-bold rounded-lg cursor-pointer"
              >
                {uploading ? 'Đang tải lên máy chủ...' : editingItem ? 'Lưu cập nhật' : 'Đăng tải học liệu'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Protected Online Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 bg-[#123675] text-white flex items-center justify-between">
              <div className="font-bold text-sm truncate pr-4">
                Xem trực tuyến: {previewItem.title} ({previewItem.fileName})
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleProtectedDownload(previewItem)}
                  className="inline-flex items-center gap-1 px-3 py-1 bg-white/15 hover:bg-white/25 rounded-lg text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải về
                </button>
                <button type="button" onClick={() => setPreviewItem(null)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-auto bg-slate-100 flex items-center justify-center min-h-[380px]">
              {previewLoading ? (
                <div className="text-slate-600 font-semibold">Đang tải bản xem trước bảo mật...</div>
              ) : previewBlobUrl && previewItem.ext === '.pdf' ? (
                <iframe src={previewBlobUrl} title={previewItem.title} className="w-full h-[70vh] rounded-lg bg-white" />
              ) : previewBlobUrl && ['.jpg', '.jpeg', '.png', '.webp'].includes(previewItem.ext) ? (
                <img src={previewBlobUrl} alt={previewItem.title} className="max-h-[70vh] rounded-lg shadow" />
              ) : previewBlobUrl && ['.mp4', '.mov'].includes(previewItem.ext) ? (
                <video src={previewBlobUrl} controls className="max-h-[70vh] w-full rounded-lg bg-black" />
              ) : previewBlobUrl && ['.mp3', '.wav'].includes(previewItem.ext) ? (
                <audio src={previewBlobUrl} controls className="w-full max-w-lg" />
              ) : (
                <div className="bg-white p-6 rounded-xl border border-slate-200 text-center space-y-2 max-w-md">
                  <div className="font-bold text-slate-900">Định dạng {previewItem.ext.toUpperCase()} không hiển thị trực tiếp trên trình duyệt</div>
                  <p className="text-slate-600">
                    Tệp Office hoặc tệp nén (.zip, .rar, .7z) được lưu trữ an toàn và chỉ phục vụ tải xuống, không thực thi trên máy chủ.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleProtectedDownload(previewItem)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#123675] text-white font-bold rounded-lg cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Tải xuống thiết bị ({formatFileSize(previewItem.sizeBytes)})
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {historyItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div className="font-bold text-sm">Lịch sử phiên bản: {historyItem.title}</div>
              <button type="button" onClick={() => setHistoryItem(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2.5 max-h-[70vh] overflow-y-auto">
              {(historyItem.history || []).map((v) => (
                <div key={v.version} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-blue-900">
                      Phiên bản v{v.version} · {v.fileName}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">{formatFileSize(v.sizeBytes)}</span>
                  </div>
                  <div className="text-[11px] text-slate-700">{v.note || 'Cập nhật học liệu'}</div>
                  <div className="text-[10px] text-slate-500">
                    {v.updatedByName} · {new Date(v.updatedAt).toLocaleString('vi-VN')} · SHA-256:{' '}
                    <code>{v.checksumSha256.slice(0, 14)}…</code>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Admin Categories Modal */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#123675] text-white flex items-center justify-between">
              <div className="font-bold text-sm">Quản lý Danh mục Kho học liệu</div>
              <button type="button" onClick={() => setShowCatModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="flex gap-2">
                <input
                  value={newCatInput}
                  onChange={(e) => setNewCatInput(e.target.value)}
                  placeholder="Tên danh mục mới..."
                  className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newCatInput.trim()) return;
                    const next = Array.from(new Set([...categories, newCatInput.trim()]));
                    const res = await updateLearningCategories(next);
                    if (res.ok) {
                      setCategories(next);
                      setNewCatInput('');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#123675] text-white font-bold rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {categories.map((cat) => (
                  <div key={cat} className="px-3 py-2 flex items-center justify-between">
                    <span className="font-medium text-slate-800">{cat}</span>
                    {!DEFAULT_LEARNING_MATERIAL_CATEGORIES.includes(cat) && (
                      <button
                        type="button"
                        onClick={async () => {
                          const next = categories.filter((c) => c !== cat);
                          const res = await updateLearningCategories(next);
                          if (res.ok) setCategories(next);
                        }}
                        className="text-rose-600 hover:underline text-[11px] font-semibold cursor-pointer"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
