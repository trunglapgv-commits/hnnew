import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Calendar,
  Eye,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  User,
  X,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useSchool, type GalleryCategoryFilter } from '../context/SchoolContext';
import type { ActivityPhoto, ActivityPhotoCategory } from '../types/school';
import { formatFileSize, getVisibleActivityPhotos } from '../utils/schoolLogic';

interface PendingImageItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  title: string;
  description: string;
}

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB per image

export function PhotoLightboxModal({
  photo,
  onClose,
}: {
  photo: ActivityPhoto;
  onClose: () => void;
}) {
  const { getProtectedFileUrl } = useSchool();
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={photo.title}
    >
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#0b6be0] to-[#1e88e5] px-5 py-3.5 text-white">
          <div className="min-w-0 pr-3">
            <span className="inline-block rounded bg-white/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide">
              {photo.category}
            </span>
            <h3 className="mt-1 truncate text-base font-extrabold">{photo.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng xem hình ảnh"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="bg-slate-950 flex items-center justify-center max-h-[65vh] overflow-hidden">
          <img
            src={getProtectedFileUrl(photo.imageUrl)}
            alt={photo.title}
            className="max-h-[65vh] w-full object-contain"
          />
        </div>
        <div className="p-5 space-y-3">
          {photo.description && (
            <p className="text-sm text-slate-700 leading-relaxed">{photo.description}</p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                <Calendar className="h-3.5 w-3.5 text-blue-600" />
                {photo.eventDate.split('-').reverse().join('/')}
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                <User className="h-3.5 w-3.5 text-blue-600" />
                {photo.uploadedByName}
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 px-3 py-1 font-bold text-purple-700">
              <Eye className="h-3.5 w-3.5" />
              {photo.views.toLocaleString('vi-VN')} lượt xem
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function GalleryModule() {
  const {
    data,
    permissions,
    galleryCategory,
    setGalleryCategory,
    getProtectedFileUrl,
    uploadGalleryImagesBulk,
    incrementPhotoView,
    deleteActivityPhoto,
  } = useSchool();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [selectedPhoto, setSelectedPhoto] = useState<ActivityPhoto | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  // 5-Step Upload State
  const resolveDefaultUploadCategory = useCallback((): ActivityPhotoCategory | '' => {
    if (
      galleryCategory !== 'ALL' &&
      permissions.canManageGalleryCategory(galleryCategory)
    ) {
      return galleryCategory;
    }
    if (permissions.canManageGalleryCategory('Nhà trường')) return 'Nhà trường';
    if (permissions.canManageGalleryCategory('Chuyên môn')) return 'Chuyên môn';
    if (permissions.canManageGalleryCategory('Đảng bộ')) return 'Đảng bộ';
    return '';
  }, [galleryCategory, permissions]);

  const [pendingImages, setPendingImages] = useState<PendingImageItem[]>([]);
  const [defaultTitle, setDefaultTitle] = useState('');
  const [defaultCaption, setDefaultCaption] = useState('');
  const [category, setCategory] = useState<ActivityPhotoCategory | ''>(() =>
    resolveDefaultUploadCategory()
  );
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!category || !permissions.canManageGalleryCategory(category)) {
      setCategory(resolveDefaultUploadCategory());
    }
  }, [category, permissions, resolveDefaultUploadCategory]);

  const visiblePhotos = useMemo(
    () => getVisibleActivityPhotos(data.activityPhotos, permissions.canAccessParty),
    [data.activityPhotos, permissions.canAccessParty]
  );

  const filteredPhotos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visiblePhotos.filter((p) => {
      if (galleryCategory !== 'ALL' && p.category !== galleryCategory) return false;
      if (q && !`${p.title} ${p.description} ${p.category} ${p.uploadedByName}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [visiblePhotos, galleryCategory, search]);

  const totalViews = useMemo(
    () => visiblePhotos.reduce((sum, p) => sum + (p.views || 0), 0),
    [visiblePhotos]
  );

  const categories: { id: GalleryCategoryFilter; label: string; count: number }[] = [
    { id: 'ALL', label: 'Tất cả hình ảnh', count: visiblePhotos.length },
    {
      id: 'Nhà trường',
      label: 'Nhà trường',
      count: visiblePhotos.filter((p) => p.category === 'Nhà trường').length,
    },
    {
      id: 'Chuyên môn',
      label: 'Chuyên môn',
      count: visiblePhotos.filter((p) => p.category === 'Chuyên môn').length,
    },
    ...(permissions.canAccessParty
      ? [
          {
            id: 'Đảng bộ' as const,
            label: 'Đảng',
            count: visiblePhotos.filter((p) => p.category === 'Đảng bộ').length,
          },
        ]
      : []),
  ];

  const handleOpenPhoto = (photo: ActivityPhoto) => {
    incrementPhotoView(photo.id);
    setSelectedPhoto({ ...photo, views: (photo.views || 0) + 1 });
  };

  const resetModal = () => {
    setPendingImages([]);
    setDefaultTitle('');
    setDefaultCaption('');
    setCategory(resolveDefaultUploadCategory());
    setEventDate(new Date().toISOString().slice(0, 10));
    setFormError('');
    setSubmitting(false);
  };

  // Step 1 & Step 2: Select multiple JPG/JPEG/PNG/WEBP images and render live previews
  const handleSelectImageFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setFormError('');
    const errors: string[] = [];
    const newlyLoaded: PendingImageItem[] = [];

    for (const file of files) {
      const ext = file.name.toLowerCase().split('.').pop() || '';
      const validExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
      const validMime = !file.type || ALLOWED_IMAGE_MIME.has(file.type.toLowerCase());
      if (!validExt || !validMime) {
        errors.push(`"${file.name}" không đúng định dạng (chỉ hỗ trợ JPG, JPEG, PNG, WEBP).`);
        continue;
      }
      if (file.size === 0 || file.size > MAX_IMAGE_SIZE) {
        errors.push(`"${file.name}" vượt quá dung lượng 10MB hoặc bị lỗi.`);
        continue;
      }

      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
      if (!dataUrl) {
        errors.push(`Không thể đọc tệp ảnh "${file.name}".`);
        continue;
      }

      const cleanBaseTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      newlyLoaded.push({
        id: `img-draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fileName: file.name,
        mimeType: file.type || (ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'),
        sizeBytes: file.size,
        dataUrl,
        title: defaultTitle.trim() || cleanBaseTitle,
        description: defaultCaption.trim(),
      });
    }

    if (errors.length > 0) {
      setFormError(errors.join(' '));
    }
    if (newlyLoaded.length > 0) {
      setPendingImages((prev) => [...prev, ...newlyLoaded].slice(0, 20));
    }
  };

  const handleUpdatePendingItem = (id: string, patch: Partial<Pick<PendingImageItem, 'title' | 'description'>>) => {
    setPendingImages((prev) => prev.map((img) => (img.id === id ? { ...img, ...patch } : img)));
  };

  const handleRemovePendingItem = (id: string) => {
    setPendingImages((prev) => prev.filter((img) => img.id !== id));
  };

  // Step 4 & Step 5: Submit images strictly into the ONE selected category
  const handlePublishImages = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    if (pendingImages.length === 0) {
      setFormError('Bước 1: Vui lòng nhấn nút CHỌN FILE để chọn ít nhất 01 hình ảnh (JPG, JPEG, PNG, WEBP).');
      return;
    }
    if (!category) {
      setFormError('Bước 3: Vui lòng chọn đúng 01 mục đăng tải (Nhà trường, Chuyên môn hoặc Đảng).');
      return;
    }
    if (!permissions.canManageGalleryCategory(category)) {
      setFormError(`Tài khoản của bạn không có quyền đăng hình ảnh vào mục "${category}".`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await uploadGalleryImagesBulk({
        category,
        eventDate,
        images: pendingImages.map((img, idx) => ({
          fileName: img.fileName,
          mimeType: img.mimeType,
          fileBase64: img.dataUrl,
          title:
            img.title.trim() ||
            (defaultTitle.trim()
              ? pendingImages.length > 1
                ? `${defaultTitle.trim()} (${idx + 1})`
                : defaultTitle.trim()
              : img.fileName.replace(/\.[^.]+$/, '')),
          description: img.description.trim() || defaultCaption.trim(),
        })),
      });
      if (!res.ok) {
        setFormError(res.error || 'Không thể đăng hình ảnh.');
        return;
      }
      // Step 5: Automatically switch gallery view to the exact target section
      setGalleryCategory(category);
      resetModal();
      setShowAddModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const uploadCategoryOptions: { id: ActivityPhotoCategory; label: string; desc: string; activeCls: string }[] = [
    {
      id: 'Nhà trường',
      label: 'Nhà trường',
      desc: 'Chỉ hiển thị ở mục Nhà trường',
      activeCls: 'border-blue-600 bg-blue-50 text-blue-900 ring-2 ring-blue-200',
    },
    {
      id: 'Chuyên môn',
      label: 'Chuyên môn',
      desc: 'Chỉ hiển thị ở mục Chuyên môn',
      activeCls: 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-200',
    },
    {
      id: 'Đảng bộ',
      label: 'Đảng',
      desc: 'Chỉ hiển thị ở mục Đảng (bảo mật Đảng viên)',
      activeCls: 'border-rose-600 bg-rose-50 text-rose-900 ring-2 ring-rose-200',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-purple-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-indigo-600 text-white shadow-sm">
            <Camera className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              THƯ VIỆN HÌNH ẢNH HOẠT ĐỘNG NHÀ TRƯỜNG
            </h2>
            <p className="text-xs text-slate-500">
              Số ảnh hiện có: <strong className="text-purple-700">{visiblePhotos.length}</strong> · Tổng lượt xem:{' '}
              <strong className="text-purple-700">{totalViews.toLocaleString('vi-VN')}</strong>
            </p>
          </div>
        </div>
        {permissions.canManageGallery && (
          <button
            type="button"
            onClick={() => {
              resetModal();
              setShowAddModal(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:from-purple-700 hover:to-indigo-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Đăng hình ảnh mới
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Phân loại hình ảnh">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={galleryCategory === cat.id}
              onClick={() => setGalleryCategory(cat.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                galleryCategory === cat.id
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-purple-50 hover:text-purple-700'
              }`}
            >
              {cat.label} ({cat.count})
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên hoạt động..."
            aria-label="Tìm kiếm hình ảnh hoạt động"
            className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-purple-500 focus:outline-none"
          />
        </div>
      </div>

      {filteredPhotos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <ImageIcon className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-600">
            Chưa có hình ảnh nào trong mục này.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredPhotos.map((photo) => (
            <div
              key={photo.id}
              className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs transition-all hover:border-purple-300 hover:shadow-md flex flex-col"
            >
              <button
                type="button"
                onClick={() => handleOpenPhoto(photo)}
                className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 text-left cursor-pointer"
              >
                <img
                  src={getProtectedFileUrl(photo.imageUrl)}
                  alt={photo.title}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <span className="absolute left-2.5 top-2.5 rounded-md bg-slate-900/75 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                  {photo.category === 'Đảng bộ' ? 'Đảng' : photo.category}
                </span>
              </button>
              <div className="flex flex-1 flex-col justify-between p-3.5">
                <div>
                  <button
                    type="button"
                    onClick={() => handleOpenPhoto(photo)}
                    className="text-left text-sm font-bold text-slate-900 hover:text-purple-700 line-clamp-2 cursor-pointer"
                  >
                    {photo.title}
                  </button>
                  {photo.description && (
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2">{photo.description}</p>
                  )}
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                  <span>{photo.eventDate.split('-').reverse().join('/')}</span>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-semibold text-purple-700">
                      <Eye className="h-3.5 w-3.5" />
                      {photo.views.toLocaleString('vi-VN')}
                    </span>
                    {permissions.canDeleteRecords && (
                      <button
                        type="button"
                        onClick={() => deleteActivityPhoto(photo.id)}
                        aria-label={`Xóa hình ảnh ${photo.title}`}
                        className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedPhoto && (
        <PhotoLightboxModal photo={selectedPhoto} onClose={() => setSelectedPhoto(null)} />
      )}

      {/* Upgraded 5-Step Direct Multi-Image Upload Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2 sm:p-4 backdrop-blur-xs overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Đăng hình ảnh hoạt động mới"
        >
          <form
            onSubmit={handlePublishImages}
            className="w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-200"
          >
            <div className="flex items-center justify-between bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-3.5 text-white shrink-0">
              <div>
                <h3 className="text-sm font-extrabold uppercase">Đăng hình ảnh hoạt động mới</h3>
                <p className="text-[11px] text-purple-100">
                  Chọn nhiều ảnh (JPG, JPEG, PNG, WEBP) · Xem trước trực tiếp · Chọn đúng 01 mục phân loại
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Đóng biểu mẫu đăng ảnh"
                className="rounded-full p-1 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-4 sm:p-5 text-xs overflow-y-auto flex-1">
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 font-semibold text-rose-700"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* BƯỚC 1: CHỌN FILE (nhiều hình ảnh cùng lúc từ máy tính hoặc điện thoại) */}
              <div className="rounded-xl border-2 border-dashed border-purple-300 bg-purple-50/50 p-4 text-center space-y-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleSelectImageFiles}
                  aria-label="Chọn hình ảnh tải lên từ thiết bị"
                  className="hidden"
                />
                <div className="text-xs font-extrabold text-purple-900 uppercase">
                  Bước 1: Chọn hình ảnh từ máy tính hoặc điện thoại
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl bg-purple-600 hover:bg-purple-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                  CHỌN FILE (Chọn một hoặc nhiều ảnh)
                </button>
                <p className="text-[11px] text-slate-600">
                  Định dạng hỗ trợ: <strong>JPG, JPEG, PNG, WEBP</strong> · Tối đa 10MB/ảnh, lên đến 20 ảnh/lần.
                </p>
              </div>

              {/* BƯỚC 2: HIỂN THỊ ẢNH XEM TRƯỚC + TIÊU ĐỀ & CHÚ THÍCH */}
              {pendingImages.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-slate-800 uppercase flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      Bước 2: Ảnh xem trước ({pendingImages.length} ảnh đã chọn)
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingImages([])}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Xóa tất cả ảnh đã chọn
                    </button>
                  </div>

                  {/* Optional shared title/caption & date */}
                  <div className="grid sm:grid-cols-3 gap-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div>
                      <label htmlFor="gallery-common-title" className="block font-bold text-slate-700 mb-1">
                        Tiêu đề chung (tùy chọn)
                      </label>
                      <input
                        id="gallery-common-title"
                        type="text"
                        value={defaultTitle}
                        onChange={(e) => {
                          const v = e.target.value;
                          setDefaultTitle(v);
                          if (v.trim()) {
                            setPendingImages((prev) =>
                              prev.map((img, i) => ({
                                ...img,
                                title: prev.length > 1 ? `${v.trim()} (${i + 1})` : v.trim(),
                              }))
                            );
                          }
                        }}
                        placeholder="VD: Ngày hội STEM cấp trường"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="gallery-common-caption" className="block font-bold text-slate-700 mb-1">
                        Chú thích chung (tùy chọn)
                      </label>
                      <input
                        id="gallery-common-caption"
                        type="text"
                        value={defaultCaption}
                        onChange={(e) => {
                          const v = e.target.value;
                          setDefaultCaption(v);
                          setPendingImages((prev) => prev.map((img) => ({ ...img, description: v })));
                        }}
                        placeholder="Mô tả ngắn gọn hoạt động..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="photo-date" className="block font-bold text-slate-700 mb-1">
                        Ngày diễn ra
                      </label>
                      <input
                        id="photo-date"
                        type="date"
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  {/* Preview Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
                    {pendingImages.map((img) => (
                      <div
                        key={img.id}
                        className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs flex flex-col"
                      >
                        <div className="relative aspect-[16/10] bg-slate-100">
                          <img
                            src={img.dataUrl}
                            alt={img.title || img.fileName}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemovePendingItem(img.id)}
                            aria-label={`Xóa ảnh ${img.fileName}`}
                            className="absolute right-2 top-2 rounded-full bg-slate-900/75 p-1 text-white hover:bg-rose-600 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                          <span className="absolute bottom-1.5 left-2 rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            {formatFileSize(img.sizeBytes)}
                          </span>
                        </div>
                        <div className="p-2.5 space-y-1.5">
                          <input
                            type="text"
                            value={img.title}
                            onChange={(e) => handleUpdatePendingItem(img.id, { title: e.target.value })}
                            placeholder="Tiêu đề ảnh..."
                            className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-800"
                          />
                          <input
                            type="text"
                            value={img.description}
                            onChange={(e) => handleUpdatePendingItem(img.id, { description: e.target.value })}
                            placeholder="Chú thích ảnh (tùy chọn)..."
                            className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* BƯỚC 3: LỰA CHỌN ĐÚNG 01 TRONG 03 MỤC */}
              <div className="space-y-2">
                <div className="font-extrabold text-slate-800 uppercase">
                  Bước 3: Chọn 01 mục hiển thị (ảnh chỉ xuất hiện tại đúng mục đã chọn) *
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {uploadCategoryOptions.map((opt) => {
                    const permitted = permissions.canManageGalleryCategory(opt.id);
                    if (opt.id === 'Đảng bộ' && !permitted) return null;
                    const active = category === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!permitted}
                        onClick={() => setCategory(opt.id)}
                        className={`rounded-xl border-2 p-3 text-left transition-all ${
                          !permitted
                            ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                            : active
                              ? `${opt.activeCls} cursor-pointer`
                              : 'border-slate-200 bg-white text-slate-700 hover:border-purple-300 cursor-pointer'
                        }`}
                      >
                        <div className="font-extrabold text-xs">{opt.label}</div>
                        <div className="text-[11px] opacity-80 mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* BƯỚC 4: ĐĂNG HÌNH ẢNH */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3 shrink-0">
              <span className="text-[11px] font-semibold text-slate-600">
                {pendingImages.length > 0 && category
                  ? `Sẵn sàng đăng ${pendingImages.length} ảnh vào riêng mục "${category === 'Đảng bộ' ? 'Đảng' : category}"`
                  : 'Chọn ảnh và chọn mục phân loại để đăng tải'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting || pendingImages.length === 0 || !category}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 px-5 py-2 text-xs font-extrabold text-white cursor-pointer"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  {submitting ? 'Đang tải lên...' : 'ĐĂNG HÌNH ẢNH'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
