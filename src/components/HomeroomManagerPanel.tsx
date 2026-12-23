import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  Globe,
  History,
  Save,
  Search,
  ShieldCheck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  autoDetectHomeroomColumns,
  matchesVietnameseSearch,
  previewHomeroomImportRows,
  type HomeroomColumnMapping,
} from '../utils/schoolLogic';
import { useDebounce } from '../hooks/useDebounce';
import { exportRowsToExcel, parseExcelFile } from '../utils/exportUtils';

const MAPPING_FIELDS: { key: keyof HomeroomColumnMapping; label: string; required?: boolean }[] = [
  { key: 'schoolYear', label: 'Năm học' },
  { key: 'grade', label: 'Khối' },
  { key: 'className', label: 'Lớp', required: true },
  { key: 'teacherCode', label: 'Mã giáo viên' },
  { key: 'teacherName', label: 'Họ và tên GVCN', required: true },
  { key: 'studentCount', label: 'Sĩ số' },
  { key: 'note', label: 'Ghi chú' },
];

export function HomeroomManagerPanel() {
  const {
    data,
    permissions,
    selectedSchoolYear,
    readGoogleSheet,
    updateHomeroomAssignment,
    importHomeroomAssignments,
    showToast,
  } = useSchool();

  const canManage = permissions.isAdmin || permissions.isLeadership;

  const [subView, setSubView] = useState<'list' | 'history'>('list');
  const [yearFilter, setYearFilter] = useState<string>(selectedSchoolYear);
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 200);

  // Inline edit state
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editStaffId, setEditStaffId] = useState('');
  const [editCount, setEditCount] = useState<string>('');
  const [editNote, setEditNote] = useState('');
  const [savingInline, setSavingInline] = useState(false);

  // Import modal state
  const [showImportModal, setShowImportModal] = useState(false);
  const [importSource, setImportSource] = useState<'excel' | 'google_sheets'>('excel');
  const [sheetUrl, setSheetUrl] = useState('');
  const [sheetTabName, setSheetTabName] = useState('');
  const [sheetTabsAvailable, setSheetTabsAvailable] = useState<string[]>([]);
  const [sheetOAuthToken, setSheetOAuthToken] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<HomeroomColumnMapping>({
    schoolYear: '',
    grade: '',
    className: '',
    teacherCode: '',
    teacherName: '',
    studentCount: '',
    note: '',
  });
  const [duplicatePolicy, setDuplicatePolicy] = useState<'update' | 'skip'>('update');
  const [loadingSource, setLoadingSource] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<{
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    invalidCount: number;
    errors: string[];
    safetyBackupId?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const schoolYearsList = useMemo(() => {
    const years = new Set<string>([
      selectedSchoolYear,
      ...data.schoolYears.map((y) => y.label),
      ...data.classes.map((c) => c.schoolYear),
      ...(data.homeroomHistory || []).map((h) => h.schoolYear),
    ]);
    return Array.from(years).filter(Boolean).sort().reverse();
  }, [data.schoolYears, data.classes, data.homeroomHistory, selectedSchoolYear]);

  const studentCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of data.students) {
      if (s.status === 'deleted') continue;
      map.set(s.classId, (map.get(s.classId) || 0) + 1);
    }
    return map;
  }, [data.students]);

  const staffById = useMemo(() => new Map(data.staff.map((s) => [s.id, s])), [data.staff]);

  const filteredClasses = useMemo(() => {
    const q = debouncedSearch.trim();
    return data.classes
      .filter((c) => (yearFilter === 'ALL' ? true : c.schoolYear === yearFilter))
      .filter((c) => (gradeFilter === 'ALL' ? true : String(c.grade) === gradeFilter))
      .filter((c) => {
        if (!q) return true;
        const st = c.homeroomTeacherId ? staffById.get(c.homeroomTeacherId) : undefined;
        return matchesVietnameseSearch(
          `${c.name} ${c.homeroomTeacherName || ''} ${st?.staffCode || ''} ${c.campusName}`,
          q
        );
      })
      .sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name, 'vi'));
  }, [data.classes, yearFilter, gradeFilter, debouncedSearch, staffById]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data.homeroomHistory || [])
      .filter((h) => (yearFilter === 'ALL' ? true : h.schoolYear === yearFilter))
      .filter((h) => (gradeFilter === 'ALL' ? true : String(h.grade) === gradeFilter))
      .filter((h) => {
        if (!q) return true;
        return (
          h.className.toLowerCase().includes(q) ||
          h.newTeacherName.toLowerCase().includes(q) ||
          (h.previousTeacherName || '').toLowerCase().includes(q)
        );
      });
  }, [data.homeroomHistory, yearFilter, gradeFilter, searchQuery]);

  const previewResult = useMemo(() => {
    if (rawRows.length === 0) return null;
    return previewHomeroomImportRows({
      rows: rawRows,
      mapping,
      classes: data.classes,
      staff: data.staff,
      users: data.users,
      defaultSchoolYear: yearFilter === 'ALL' ? selectedSchoolYear : yearFilter,
    });
  }, [rawRows, mapping, data.classes, data.staff, data.users, yearFilter, selectedSchoolYear]);

  const resetImportModal = () => {
    setRawHeaders([]);
    setRawRows([]);
    setSourceLabel('');
    setImportError(null);
    setImportResult(null);
    setProgressPct(0);
    setSheetTabsAvailable([]);
  };

  const handleExcelFileChange = async (file: File) => {
    setLoadingSource(true);
    setImportError(null);
    setImportResult(null);
    setProgressPct(25);
    try {
      const rows = await parseExcelFile(file);
      if (rows.length === 0) {
        setImportError('Tệp Excel/CSV không có dòng dữ liệu nào.');
        return;
      }
      const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
      setRawHeaders(headers);
      setRawRows(rows);
      setMapping(autoDetectHomeroomColumns(headers));
      setSourceLabel(`${file.name} (${rows.length} dòng)`);
      setProgressPct(100);
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Không thể đọc tệp Excel.');
    } finally {
      setLoadingSource(false);
    }
  };

  const handleFetchGoogleSheet = async (overrideTab?: string) => {
    if (!sheetUrl.trim()) {
      setImportError('Vui lòng dán liên kết hoặc ID bảng tính Google Sheets.');
      return;
    }
    setLoadingSource(true);
    setImportError(null);
    setImportResult(null);
    setProgressPct(35);
    const res = await readGoogleSheet({
      spreadsheetUrlOrId: sheetUrl.trim(),
      sheetName: (overrideTab ?? sheetTabName).trim() || undefined,
      oauthAccessToken: sheetOAuthToken.trim() || undefined,
    });
    setLoadingSource(false);
    if (!res.ok || !res.headers || !res.rows) {
      setImportError(res.error || 'Không thể đọc Google Sheets.');
      setProgressPct(0);
      return;
    }
    setRawHeaders(res.headers);
    setRawRows(res.rows);
    setMapping(autoDetectHomeroomColumns(res.headers));
    if (res.sheetTabs && res.sheetTabs.length > 0) {
      setSheetTabsAvailable(res.sheetTabs);
      if (!sheetTabName && res.sheetName) setSheetTabName(res.sheetName);
    }
    setSourceLabel(
      `Google Sheets (${res.sheetName || 'Mặc định'} · ${res.rows.length} dòng · ${
        res.sourceMode === 'google_sheets_api_v4' ? 'API v4' : 'CSV an toàn'
      })`
    );
    setProgressPct(100);
  };

  const handleConfirmImport = async () => {
    if (!previewResult) return;
    const actionable = previewResult.items.filter((i) => i.status === 'new' || i.status === 'update');
    if (actionable.length === 0) {
      showToast('info', 'Không có bản ghi mới hoặc thay đổi nào cần cập nhật.');
      return;
    }
    setImporting(true);
    setProgressPct(45);
    const res = await importHomeroomAssignments({
      rows: actionable.map((i) => ({
        schoolYear: i.schoolYear,
        grade: i.grade,
        className: i.className,
        teacherCode: i.teacherCode,
        teacherName: i.teacherName,
        matchedStaffId: i.matchedStaffId,
        studentCount: i.studentCount,
        note: i.note,
      })),
      source: importSource,
      duplicatePolicy,
      defaultSchoolYear: yearFilter === 'ALL' ? selectedSchoolYear : yearFilter,
    });
    setImporting(false);
    setProgressPct(100);
    if (!res.ok) {
      setImportError(res.error || 'Nhập phân công thất bại.');
      return;
    }
    if (res.summary) {
      setImportResult({ ...res.summary, safetyBackupId: res.safetyBackupId });
    }
  };

  const handleExportExcel = () => {
    const rows = filteredClasses.map((c, idx) => {
      const st = c.homeroomTeacherId ? staffById.get(c.homeroomTeacherId) : undefined;
      return {
        STT: idx + 1,
        'Năm học': c.schoolYear,
        Khối: `Khối ${c.grade}`,
        Lớp: c.name,
        'Điểm trường': c.campusName,
        'Mã giáo viên': st?.staffCode || c.homeroomTeacherId || '',
        'Họ và tên giáo viên chủ nhiệm': c.homeroomTeacherName || 'Chưa phân công',
        'Sĩ số khai báo': c.declaredStudentCount ?? c.capacity,
        'Sĩ số thực tế trên hệ thống': studentCountByClass.get(c.id) || 0,
        'Ghi chú': c.homeroomNote || '',
      };
    });
    exportRowsToExcel(rows, `Phan_cong_GVCN_${yearFilter}_${new Date().toISOString().slice(0, 10)}.xlsx`, 'PhanCongGVCN');
    showToast('success', `Đã xuất ${rows.length} dòng phân công GVCN ra tệp Excel.`);
  };

  const assignedCount = filteredClasses.filter((c) => Boolean(c.homeroomTeacherId)).length;

  return (
    <div className="space-y-4 text-xs">
      {/* Header & Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#123675]" />
              Phân công Giáo viên Chủ nhiệm (Liên kết 112 Nhân sự chính thức)
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Đã phân công <strong>{assignedCount}/{filteredClasses.length}</strong> lớp · Hỗ trợ nhập có kiểm soát từ Excel & Google Sheets, tự động sao lưu và lưu lịch sử từng năm học.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setSubView('list')}
                className={`px-3 py-1.5 rounded-md font-bold cursor-pointer ${
                  subView === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Bảng phân công
              </button>
              <button
                type="button"
                onClick={() => setSubView('history')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md font-bold cursor-pointer ${
                  subView === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Lịch sử năm học ({(data.homeroomHistory || []).length})
              </button>
            </div>

            {canManage && (
              <button
                type="button"
                onClick={() => {
                  resetImportModal();
                  setShowImportModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#123675] hover:bg-[#0d2a5c] text-white font-bold rounded-lg cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Nhập Excel / Google Sheets
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất Excel
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid sm:grid-cols-4 gap-2.5">
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
          >
            <option value="ALL">Tất cả năm học</option>
            {schoolYearsList.map((y) => (
              <option key={y} value={y}>
                Năm học {y}
              </option>
            ))}
          </select>
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Tất cả các khối (1–5)</option>
            {[1, 2, 3, 4, 5].map((g) => (
              <option key={g} value={String(g)}>
                Khối {g}
              </option>
            ))}
          </select>
          <div className="sm:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tên lớp, họ tên GVCN, mã GV hoặc điểm trường..."
              className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Main List View */}
      {subView === 'list' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Năm học</th>
                  <th className="py-2.5 px-3 font-semibold">Khối / Lớp</th>
                  <th className="py-2.5 px-3 font-semibold">Điểm trường</th>
                  <th className="py-2.5 px-3 font-semibold">Giáo viên chủ nhiệm</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Sĩ số</th>
                  <th className="py-2.5 px-3 font-semibold">Ghi chú</th>
                  {canManage && <th className="py-2.5 px-3 font-semibold text-right">Cập nhật</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredClasses.map((c) => {
                  const isEditing = editingClassId === c.id;
                  const st = c.homeroomTeacherId ? staffById.get(c.homeroomTeacherId) : undefined;
                  const actualCount = studentCountByClass.get(c.id) || 0;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">{c.schoolYear}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-extrabold text-blue-900">{c.name}</span>
                        <span className="ml-1.5 text-[10px] text-slate-500">(Khối {c.grade})</span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{c.campusName}</td>
                      <td className="py-2.5 px-3">
                        {isEditing ? (
                          <select
                            value={editStaffId}
                            onChange={(e) => setEditStaffId(e.target.value)}
                            className="w-full min-w-[200px] px-2.5 py-1.5 border border-blue-400 rounded-lg bg-white font-semibold"
                          >
                            <option value="">-- Chưa phân công --</option>
                            {data.staff.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.fullName} ({s.teamName})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div>
                            <div
                              className={`font-bold ${
                                c.homeroomTeacherId ? 'text-slate-900' : 'text-amber-700 italic'
                              }`}
                            >
                              {c.homeroomTeacherName || 'Chưa phân công'}
                            </div>
                            {st && (
                              <div className="text-[10px] text-slate-500">
                                {st.staffCode || st.id} · {st.teamName}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="number"
                            min={0}
                            max={60}
                            value={editCount}
                            onChange={(e) => setEditCount(e.target.value)}
                            className="w-16 px-2 py-1 border border-blue-400 rounded-lg text-center font-mono"
                          />
                        ) : (
                          <div>
                            <span className="font-mono font-bold text-slate-900">
                              {c.declaredStudentCount ?? actualCount}
                            </span>
                            <div className="text-[10px] text-slate-400">HS hệ thống: {actualCount}</div>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {isEditing ? (
                          <input
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            placeholder="Ghi chú phân công..."
                            className="w-full min-w-[140px] px-2.5 py-1 border border-blue-400 rounded-lg"
                          />
                        ) : (
                          <span className="text-slate-600">{c.homeroomNote || '—'}</span>
                        )}
                      </td>
                      {canManage && (
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                disabled={savingInline}
                                onClick={async () => {
                                  setSavingInline(true);
                                  const res = await updateHomeroomAssignment(c.id, {
                                    staffId: editStaffId,
                                    declaredStudentCount: editCount !== '' ? Number(editCount) : undefined,
                                    homeroomNote: editNote,
                                    schoolYear: c.schoolYear,
                                  });
                                  setSavingInline(false);
                                  if (res.ok) setEditingClassId(null);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#123675] text-white font-bold rounded-lg cursor-pointer"
                              >
                                <Save className="w-3 h-3" />
                                Lưu
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingClassId(null)}
                                className="px-2 py-1 bg-slate-100 text-slate-700 font-semibold rounded-lg cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingClassId(c.id);
                                setEditStaffId(c.homeroomTeacherId || '');
                                setEditCount(String(c.declaredStudentCount ?? actualCount));
                                setEditNote(c.homeroomNote || '');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-blue-50 text-blue-900 font-semibold rounded-lg cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              Đổi GVCN
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
                {filteredClasses.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Không tìm thấy lớp học phù hợp bộ lọc.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Historical Assignments View */}
      {subView === 'history' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
            Lịch sử phân công Giáo viên Chủ nhiệm theo từng năm học (không ghi đè lịch sử cũ)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <tr>
                  <th className="py-2.5 px-3">Thời gian</th>
                  <th className="py-2.5 px-3">Năm học</th>
                  <th className="py-2.5 px-3">Lớp</th>
                  <th className="py-2.5 px-3">GVCN trước</th>
                  <th className="py-2.5 px-3">GVCN mới</th>
                  <th className="py-2.5 px-3">Nguồn</th>
                  <th className="py-2.5 px-3">Người thực hiện</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistory.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                      {new Date(h.performedAt).toLocaleString('vi-VN')}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">{h.schoolYear}</td>
                    <td className="py-2.5 px-3 font-bold text-blue-900">{h.className}</td>
                    <td className="py-2.5 px-3 text-slate-500">{h.previousTeacherName || '—'}</td>
                    <td className="py-2.5 px-3 font-bold text-emerald-800">{h.newTeacherName}</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold text-[10px]">
                        {h.source === 'google_sheets' ? 'Google Sheets' : h.source === 'excel' ? 'Excel' : 'Thủ công'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{h.performedByName}</td>
                  </tr>
                ))}
                {filteredHistory.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Chưa có bản ghi thay đổi phân công chủ nhiệm nào được ghi nhận.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Controlled Excel / Google Sheets Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#123675] text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <FileSpreadsheet className="w-4 h-4" />
                Nhập Phân công Giáo viên Chủ nhiệm (Excel & Google Sheets)
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* Controlled Sync Notice */}
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-950 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
                <div className="text-[11px] leading-relaxed">
                  <strong>Nguyên tắc đồng bộ một chiều có kiểm soát:</strong> Dữ liệu chỉ được ghi sau khi bạn xem bảng đối chiếu và nhấn xác nhận. Hệ thống <strong>tự động tạo bản sao lưu an toàn</strong> trước khi cập nhật, <strong>không tự động xóa</strong> các lớp thiếu trong nguồn nhập và đối chiếu chặt chẽ với <strong>112 nhân sự chính thức</strong>.
                </div>
              </div>

              {/* Source Switcher */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImportSource('excel');
                    resetImportModal();
                  }}
                  className={`flex-1 py-2.5 px-3 rounded-xl border font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${
                    importSource === 'excel'
                      ? 'border-blue-700 bg-blue-50 text-blue-900'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  1. Tệp Excel (.xlsx, .xls, .csv)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportSource('google_sheets');
                    resetImportModal();
                  }}
                  className={`flex-1 py-2.5 px-3 rounded-xl border font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${
                    importSource === 'google_sheets'
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <Globe className="w-4 h-4" />
                  2. Nguồn Google Sheets (1 chiều)
                </button>
              </div>

              {/* Excel Picker */}
              {importSource === 'excel' ? (
                <div className="p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleExcelFileChange(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={loadingSource}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white font-bold rounded-lg cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    {loadingSource ? 'Đang đọc tệp...' : 'Chọn tệp Excel / CSV từ máy tính'}
                  </button>
                  <p className="text-[11px] text-slate-500">
                    Các cột hỗ trợ: Năm học, Khối, Lớp, Mã giáo viên, Họ và tên GVCN, Sĩ số, Ghi chú.
                  </p>
                </div>
              ) : (
                <div className="p-4 border border-emerald-200 rounded-xl bg-emerald-50/40 space-y-3">
                  <div className="grid sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Liên kết hoặc ID bảng tính Google Sheets *
                      </label>
                      <input
                        value={sheetUrl}
                        onChange={(e) => setSheetUrl(e.target.value)}
                        placeholder="https://docs.google.com/spreadsheets/d/..."
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Tên trang tính (Sheet Tab)
                      </label>
                      {sheetTabsAvailable.length > 0 ? (
                        <select
                          value={sheetTabName}
                          onChange={(e) => {
                            setSheetTabName(e.target.value);
                            handleFetchGoogleSheet(e.target.value);
                          }}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                        >
                          {sheetTabsAvailable.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={sheetTabName}
                          onChange={(e) => setSheetTabName(e.target.value)}
                          placeholder="Để trống = trang đầu tiên"
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                        />
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-end gap-2.5">
                    <div className="flex-1 min-w-[220px]">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Google OAuth Access Token (tùy chọn – dùng khi bảng tính đặt chế độ Riêng tư)
                      </label>
                      <input
                        type="password"
                        value={sheetOAuthToken}
                        onChange={(e) => setSheetOAuthToken(e.target.value)}
                        placeholder="Bỏ trống nếu bảng tính đã bật chia sẻ 'Bất kỳ ai có liên kết xem'"
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={loadingSource}
                      onClick={() => handleFetchGoogleSheet()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-lg cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      {loadingSource ? 'Đang tải...' : 'Đọc dữ liệu & Đối chiếu'}
                    </button>
                  </div>
                </div>
              )}

              {/* Progress Bar */}
              {(loadingSource || importing || progressPct > 0) && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-600 font-semibold">
                    <span>{sourceLabel || 'Tiến trình xử lý dữ liệu'}</span>
                    <span>{progressPct}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#123675] transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {importError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{importError}</span>
                </div>
              )}

              {/* Column Mapping */}
              {rawHeaders.length > 0 && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="font-bold text-slate-800">Bước 2: Kiểm tra & Ánh xạ cột dữ liệu</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {MAPPING_FIELDS.map((f) => (
                      <label key={f.key} className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-700">
                          {f.label} {f.required && <span className="text-rose-600">*</span>}
                        </span>
                        <select
                          value={mapping[f.key]}
                          onChange={(e) => setMapping((prev) => ({ ...prev, [f.key]: e.target.value }))}
                          className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px]"
                        >
                          <option value="">-- Không ánh xạ --</option>
                          {rawHeaders.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-700">Khi lớp đã có GVCN</span>
                      <select
                        value={duplicatePolicy}
                        onChange={(e) => setDuplicatePolicy(e.target.value as 'update' | 'skip')}
                        className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px] font-semibold"
                      >
                        <option value="update">Cập nhật GVCN mới (lưu lịch sử)</option>
                        <option value="skip">Bỏ qua lớp đã phân công</option>
                      </select>
                    </label>
                  </div>
                </div>
              )}

              {/* Preview Comparison Table */}
              {previewResult && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Tổng dòng</div>
                      <div className="text-base font-extrabold text-slate-900">{previewResult.summary.total}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                      <div className="text-[10px] text-emerald-700">Thêm mới</div>
                      <div className="text-base font-extrabold text-emerald-800">{previewResult.summary.validNew}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                      <div className="text-[10px] text-blue-700">Cập nhật</div>
                      <div className="text-base font-extrabold text-blue-900">{previewResult.summary.validUpdate}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                      <div className="text-[10px] text-amber-700">Trùng / Không đổi</div>
                      <div className="text-base font-extrabold text-amber-800">{previewResult.summary.duplicate}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                      <div className="text-[10px] text-rose-700">Sai định dạng / Lỗi</div>
                      <div className="text-base font-extrabold text-rose-800">{previewResult.summary.invalid}</div>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                    <table className="w-full text-[11px] border-collapse">
                      <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-left text-slate-600">
                        <tr>
                          <th className="py-2 px-2.5">Dòng</th>
                          <th className="py-2 px-2.5">Năm học</th>
                          <th className="py-2 px-2.5">Lớp</th>
                          <th className="py-2 px-2.5">GVCN cũ → mới</th>
                          <th className="py-2 px-2.5">Sĩ số</th>
                          <th className="py-2 px-2.5">Trạng thái & Kiểm tra</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {previewResult.items.slice(0, 120).map((it) => (
                          <tr key={it.rowIndex} className={it.status === 'invalid' ? 'bg-rose-50/50' : ''}>
                            <td className="py-1.5 px-2.5 font-mono text-slate-500">{it.rowIndex}</td>
                            <td className="py-1.5 px-2.5">{it.schoolYear}</td>
                            <td className="py-1.5 px-2.5 font-bold text-blue-900">{it.className}</td>
                            <td className="py-1.5 px-2.5">
                              {it.previousTeacherName ? (
                                <span>
                                  <span className="text-slate-400">{it.previousTeacherName}</span> →{' '}
                                  <strong className="text-slate-900">{it.teacherName}</strong>
                                </span>
                              ) : (
                                <strong>{it.teacherName}</strong>
                              )}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono">{it.studentCount ?? '—'}</td>
                            <td className="py-1.5 px-2.5">
                              <span
                                className={`inline-block px-1.5 py-0.5 rounded font-bold mr-1.5 ${
                                  it.status === 'new'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : it.status === 'update'
                                      ? 'bg-blue-100 text-blue-800'
                                      : it.status === 'duplicate'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {it.status === 'new'
                                  ? 'Mới'
                                  : it.status === 'update'
                                    ? 'Cập nhật'
                                    : it.status === 'duplicate'
                                      ? 'Trùng'
                                      : 'Lỗi'}
                              </span>
                              <span className="text-slate-600">{it.reason}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Post-Import Report */}
              {importResult && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Đã hoàn tất nhập phân công giáo viên chủ nhiệm!
                  </div>
                  <div className="text-[11px]">
                    Tạo mới: <strong>{importResult.createdCount}</strong> · Cập nhật:{' '}
                    <strong>{importResult.updatedCount}</strong> · Bỏ qua:{' '}
                    <strong>{importResult.skippedCount}</strong> · Lỗi:{' '}
                    <strong>{importResult.invalidCount}</strong>
                    {importResult.safetyBackupId && (
                      <>
                        {' '}
                        · Mã sao lưu an toàn: <code className="font-mono">{importResult.safetyBackupId}</code>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                Mọi thao tác nhập đều được ghi nhật ký SHA-256 và tạo sao lưu tự động trước khi ghi.
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-700 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={
                    importing ||
                    !previewResult ||
                    previewResult.summary.validNew + previewResult.summary.validUpdate === 0
                  }
                  onClick={handleConfirmImport}
                  className="px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] disabled:opacity-40 text-white font-bold rounded-lg cursor-pointer"
                >
                  {importing
                    ? 'Đang nhập an toàn...'
                    : `Xác nhận nhập (${
                        previewResult ? previewResult.summary.validNew + previewResult.summary.validUpdate : 0
                      } dòng)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
