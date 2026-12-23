import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Globe,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  autoDetectStudentColumns,
  previewStudentImportRows,
  type StudentColumnMapping,
} from '../utils/schoolLogic';
import { parseExcelFile } from '../utils/exportUtils';

const STUDENT_MAPPING_FIELDS: { key: keyof StudentColumnMapping; label: string; required?: boolean }[] = [
  { key: 'studentCode', label: 'Mã học sinh' },
  { key: 'fullName', label: 'Họ và tên', required: true },
  { key: 'dob', label: 'Ngày sinh' },
  { key: 'gender', label: 'Giới tính' },
  { key: 'grade', label: 'Khối' },
  { key: 'className', label: 'Lớp', required: true },
  { key: 'parentName', label: 'Cha/Mẹ / Giám hộ' },
  { key: 'parentPhone', label: 'SĐT liên hệ' },
  { key: 'address', label: 'Địa chỉ' },
  { key: 'schoolYear', label: 'Năm học' },
  { key: 'note', label: 'Ghi chú' },
];

export function StudentSmartImportModal({ onClose }: { onClose: () => void }) {
  const {
    data,
    selectedSchoolYear,
    readGoogleSheet,
    importStudentsControlled,
    showToast,
  } = useSchool();

  const [source, setSource] = useState<'excel' | 'google_sheets'>('excel');
  const [sheetUrl, setSheetUrl] = useState('');
  const [sheetTabName, setSheetTabName] = useState('');
  const [sheetTabsAvailable, setSheetTabsAvailable] = useState<string[]>([]);
  const [sheetOAuthToken, setSheetOAuthToken] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');

  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<StudentColumnMapping>({
    studentCode: '',
    fullName: '',
    dob: '',
    gender: '',
    grade: '',
    className: '',
    parentName: '',
    parentPhone: '',
    address: '',
    schoolYear: '',
    note: '',
  });
  const [duplicatePolicy, setDuplicatePolicy] = useState<'skip' | 'update'>('skip');
  const [allowClassTransfer, setAllowClassTransfer] = useState(false);

  const [loadingSource, setLoadingSource] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultReport, setResultReport] = useState<{
    addedCount: number;
    updatedCount: number;
    transferredCount: number;
    skippedCount: number;
    invalidCount: number;
    errors: string[];
    safetyBackupId?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => {
    if (rawRows.length === 0) return null;
    return previewStudentImportRows({
      rows: rawRows,
      mapping,
      existingStudents: data.students,
      classes: data.classes,
      defaultSchoolYear: selectedSchoolYear,
      allowClassTransfer,
    });
  }, [rawRows, mapping, data.students, data.classes, selectedSchoolYear, allowClassTransfer]);

  const resetState = () => {
    setRawHeaders([]);
    setRawRows([]);
    setSourceLabel('');
    setErrorMsg(null);
    setResultReport(null);
    setProgressPct(0);
    setSheetTabsAvailable([]);
  };

  const handleExcelPick = async (file: File) => {
    setLoadingSource(true);
    setErrorMsg(null);
    setResultReport(null);
    setProgressPct(30);
    try {
      const rows = await parseExcelFile(file);
      if (rows.length === 0) {
        setErrorMsg('Tệp Excel/CSV không có dòng học sinh nào.');
        return;
      }
      const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
      setRawHeaders(headers);
      setRawRows(rows);
      setMapping(autoDetectStudentColumns(headers));
      setSourceLabel(`${file.name} (${rows.length} dòng)`);
      setProgressPct(100);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể đọc tệp Excel.');
    } finally {
      setLoadingSource(false);
    }
  };

  const handleReadSheet = async (overrideTab?: string) => {
    if (!sheetUrl.trim()) {
      setErrorMsg('Vui lòng dán liên kết hoặc ID Google Sheets.');
      return;
    }
    setLoadingSource(true);
    setErrorMsg(null);
    setResultReport(null);
    setProgressPct(35);
    const res = await readGoogleSheet({
      spreadsheetUrlOrId: sheetUrl.trim(),
      sheetName: (overrideTab ?? sheetTabName).trim() || undefined,
      oauthAccessToken: sheetOAuthToken.trim() || undefined,
    });
    setLoadingSource(false);
    if (!res.ok || !res.headers || !res.rows) {
      setErrorMsg(res.error || 'Không thể đọc dữ liệu từ Google Sheets.');
      setProgressPct(0);
      return;
    }
    setRawHeaders(res.headers);
    setRawRows(res.rows);
    setMapping(autoDetectStudentColumns(res.headers));
    if (res.sheetTabs && res.sheetTabs.length > 0) {
      setSheetTabsAvailable(res.sheetTabs);
      if (!sheetTabName && res.sheetName) setSheetTabName(res.sheetName);
    }
    setSourceLabel(`Google Sheets (${res.sheetName || 'Mặc định'} · ${res.rows.length} dòng)`);
    setProgressPct(100);
  };

  const actionableCount = useMemo(() => {
    if (!preview) return 0;
    if (duplicatePolicy === 'skip') return preview.summary.validNew;
    return preview.summary.validNew + preview.summary.duplicateCode + preview.summary.duplicateIdentity;
  }, [preview, duplicatePolicy]);

  const handleCommit = async () => {
    if (!preview) return;
    const validRows = preview.items.filter((i) => i.status !== 'invalid');
    if (validRows.length === 0) {
      showToast('info', 'Không có dòng học sinh hợp lệ nào để nhập.');
      return;
    }
    setImporting(true);
    setProgressPct(50);
    const res = await importStudentsControlled({
      rows: validRows.map((i) => ({
        studentCode: i.studentCode,
        fullName: i.fullName,
        dob: i.dob,
        gender: i.gender,
        grade: i.grade,
        className: i.className,
        parentName: i.parentName,
        parentPhone: i.parentPhone,
        address: i.address,
        schoolYear: i.schoolYear,
        note: i.note,
      })),
      source,
      duplicatePolicy,
      allowClassTransfer,
      defaultSchoolYear: selectedSchoolYear,
    });
    setImporting(false);
    setProgressPct(100);
    if (!res.ok) {
      setErrorMsg(res.error || 'Nhập danh sách học sinh thất bại.');
      return;
    }
    if (res.summary) {
      setResultReport({ ...res.summary, safetyBackupId: res.safetyBackupId });
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden text-xs">
        <div className="px-5 py-3.5 bg-[#123675] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <FileSpreadsheet className="w-4 h-4" />
            Nhập Danh sách Học sinh Có Kiểm Soát (Excel & Google Sheets)
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/15 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Student Data Protection Rules */}
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-[11px] leading-relaxed">
              <strong>Nguyên tắc bảo vệ dữ liệu học sinh:</strong> Hệ thống <strong>không bao giờ xóa học sinh</strong> vắng mặt trong tệp nhập, <strong>không tự ý đổi mã học sinh</strong>, <strong>không tự động chuyển lớp</strong> nếu chưa tích xác nhận, tự động đối chiếu trùng theo <strong>Mã HS</strong> và <strong>Họ tên + Ngày sinh</strong>, đồng thời <strong>tự động sao lưu trước khi ghi</strong>.
            </div>
          </div>

          {/* Source Switcher */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setSource('excel');
                resetState();
              }}
              className={`flex-1 py-2.5 px-3 rounded-xl border font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${
                source === 'excel'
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
                setSource('google_sheets');
                resetState();
              }}
              className={`flex-1 py-2.5 px-3 rounded-xl border font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${
                source === 'google_sheets'
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              <Globe className="w-4 h-4" />
              2. Google Sheets (Đối chiếu 1 chiều)
            </button>
          </div>

          {source === 'excel' ? (
            <div className="p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 text-center space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleExcelPick(f);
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
                {loadingSource ? 'Đang phân tích tệp...' : 'Chọn tệp Excel / CSV danh sách học sinh'}
              </button>
              <p className="text-[11px] text-slate-500">
                Hỗ trợ đầy đủ 12 trường: STT, Mã HS, Họ tên, Ngày sinh, Giới tính, Khối, Lớp, Cha/Mẹ, SĐT, Địa chỉ, Năm học, Ghi chú.
              </p>
            </div>
          ) : (
            <div className="p-4 border border-emerald-200 rounded-xl bg-emerald-50/40 space-y-3">
              <div className="grid sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    URL hoặc ID bảng tính Google Sheets *
                  </label>
                  <input
                    value={sheetUrl}
                    onChange={(e) => setSheetUrl(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Trang tính (Sheet Tab)</label>
                  {sheetTabsAvailable.length > 0 ? (
                    <select
                      value={sheetTabName}
                      onChange={(e) => {
                        setSheetTabName(e.target.value);
                        handleReadSheet(e.target.value);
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
                    Google OAuth Access Token (tùy chọn cho bảng tính riêng tư)
                  </label>
                  <input
                    type="password"
                    value={sheetOAuthToken}
                    onChange={(e) => setSheetOAuthToken(e.target.value)}
                    placeholder="Bỏ trống nếu bảng tính đã bật chia sẻ xem qua liên kết"
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px]"
                  />
                </div>
                <button
                  type="button"
                  disabled={loadingSource}
                  onClick={() => handleReadSheet()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-lg cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {loadingSource ? 'Đang đọc...' : 'Đọc Google Sheets & Đối chiếu'}
                </button>
              </div>
            </div>
          )}

          {/* Progress Bar */}
          {(loadingSource || importing || progressPct > 0) && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-slate-600">
                <span>{sourceLabel || 'Đang xử lý...'}</span>
                <span>{progressPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-[#123675] transition-all" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Column Mapping & Duplicate Policy */}
          {rawHeaders.length > 0 && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="font-bold text-slate-800">Ánh xạ cột dữ liệu & Tùy chọn bảo vệ</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {STUDENT_MAPPING_FIELDS.map((f) => (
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
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-200">
                <label className="flex items-center gap-2 font-semibold text-slate-800">
                  <span>Xử lý học sinh trùng:</span>
                  <select
                    value={duplicatePolicy}
                    onChange={(e) => setDuplicatePolicy(e.target.value as 'skip' | 'update')}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px]"
                  >
                    <option value="skip">Bỏ qua bản ghi trùng (An toàn nhất)</option>
                    <option value="update">Cập nhật thông tin (Giữ nguyên mã HS)</option>
                  </select>
                </label>
                {duplicatePolicy === 'update' && (
                  <label className="flex items-center gap-2 text-[11px] font-semibold text-amber-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowClassTransfer}
                      onChange={(e) => setAllowClassTransfer(e.target.checked)}
                      className="accent-amber-600"
                    />
                    Xác nhận cho phép chuyển lớp nếu lớp nguồn khác lớp hiện tại (có lưu lịch sử chuyển lớp)
                  </label>
                )}
              </div>
            </div>
          )}

          {/* Preview Summary & Diff Table */}
          {preview && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                <div className="p-2 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500">Tổng dòng</div>
                  <div className="text-sm font-extrabold">{preview.summary.total}</div>
                </div>
                <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] text-emerald-700">Thêm mới</div>
                  <div className="text-sm font-extrabold text-emerald-800">{preview.summary.validNew}</div>
                </div>
                <div className="p-2 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-[10px] text-amber-700">Trùng mã HS</div>
                  <div className="text-sm font-extrabold text-amber-800">{preview.summary.duplicateCode}</div>
                </div>
                <div className="p-2 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-[10px] text-amber-700">Trùng Tên+NS</div>
                  <div className="text-sm font-extrabold text-amber-800">{preview.summary.duplicateIdentity}</div>
                </div>
                <div className="p-2 rounded-xl bg-sky-50 border border-sky-200">
                  <div className="text-[10px] text-sky-700">Khác lớp</div>
                  <div className="text-sm font-extrabold text-sky-900">{preview.summary.classChangedCount}</div>
                </div>
                <div className="p-2 rounded-xl bg-rose-50 border border-rose-200">
                  <div className="text-[10px] text-rose-700">Lỗi định dạng</div>
                  <div className="text-sm font-extrabold text-rose-800">{preview.summary.invalid}</div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-left text-slate-600">
                    <tr>
                      <th className="py-2 px-2">Dòng</th>
                      <th className="py-2 px-2">Mã HS</th>
                      <th className="py-2 px-2">Họ và tên</th>
                      <th className="py-2 px-2">Ngày sinh</th>
                      <th className="py-2 px-2">Lớp</th>
                      <th className="py-2 px-2">Phụ huynh / SĐT</th>
                      <th className="py-2 px-2">Đối chiếu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.items.slice(0, 120).map((it) => (
                      <tr key={it.rowIndex} className={it.status === 'invalid' ? 'bg-rose-50/50' : ''}>
                        <td className="py-1.5 px-2 font-mono text-slate-500">{it.rowIndex}</td>
                        <td className="py-1.5 px-2 font-mono">{it.studentCode || '(Tự cấp)'}</td>
                        <td className="py-1.5 px-2 font-bold text-slate-900">{it.fullName}</td>
                        <td className="py-1.5 px-2 font-mono">{it.dob}</td>
                        <td className="py-1.5 px-2 font-bold text-blue-900">{it.className}</td>
                        <td className="py-1.5 px-2 text-slate-600">
                          {it.parentName} {it.parentPhone ? `· ${it.parentPhone}` : ''}
                        </td>
                        <td className="py-1.5 px-2">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded font-bold mr-1 ${
                              it.status === 'new'
                                ? 'bg-emerald-100 text-emerald-800'
                                : it.status === 'invalid'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {it.status === 'new' ? 'Mới' : it.status === 'invalid' ? 'Lỗi' : 'Trùng'}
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

          {resultReport && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Hoàn tất nhập danh sách học sinh an toàn!
              </div>
              <div className="text-[11px]">
                Thêm mới: <strong>{resultReport.addedCount}</strong> · Cập nhật:{' '}
                <strong>{resultReport.updatedCount}</strong> · Chuyển lớp có xác nhận:{' '}
                <strong>{resultReport.transferredCount}</strong> · Bỏ qua:{' '}
                <strong>{resultReport.skippedCount}</strong> · Lỗi:{' '}
                <strong>{resultReport.invalidCount}</strong>
                {resultReport.safetyBackupId && (
                  <>
                    {' '}
                    · Sao lưu an toàn: <code className="font-mono">{resultReport.safetyBackupId}</code>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            Cập nhật theo giao dịch nguyên tử (tự động rollback nếu xảy ra lỗi).
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-700 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={importing || !preview || actionableCount === 0}
              onClick={handleCommit}
              className="px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] disabled:opacity-40 text-white font-bold rounded-lg cursor-pointer"
            >
              {importing ? 'Đang nhập an toàn...' : `Xác nhận nhập (${actionableCount} học sinh)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
