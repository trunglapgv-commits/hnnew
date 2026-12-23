import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  History,
  Plus,
  Send,
  Trash2,
  Wrench,
} from 'lucide-react';
import type {
  AssetItem,
  EquipmentReportStatus,
  PriorityLevel,
} from '../types/school';
import { useSchool, type AssetsConditionFilter } from '../context/SchoolContext';
import {
  computeEquipmentReportStats,
  EQUIPMENT_REPORT_STATUSES,
} from '../utils/schoolLogic';
import { exportRowsToExcel } from '../utils/exportUtils';

const ASSET_CATEGORIES: AssetItem['category'][] = [
  'Phòng học',
  'Phòng chức năng',
  'Máy tính',
  'Máy chiếu',
  'Tivi',
  'Bàn ghế',
  'Thiết bị dạy học',
  'Thiết bị văn phòng',
  'Công trình',
  'Tài sản khác',
];

const REPORT_STATUS_BADGE: Record<EquipmentReportStatus, string> = {
  'Mới báo hỏng': 'bg-rose-100 text-rose-800 border-rose-200',
  'Đã tiếp nhận': 'bg-sky-100 text-sky-800 border-sky-200',
  'Đang sửa chữa': 'bg-amber-100 text-amber-800 border-amber-200',
  'Đã sửa xong': 'bg-emerald-100 text-emerald-800 border-emerald-200',
  'Đề xuất thay thế': 'bg-purple-100 text-purple-800 border-purple-200',
};

export function AssetsModule() {
  const {
    data,
    permissions,
    selectedSchoolYear,
    assetsConditionFilter,
    setAssetsConditionFilter,
    getProtectedFileUrl,
    addAsset,
    updateAsset,
    deleteAsset,
    createEquipmentReport,
    updateEquipmentReportStatus,
  } = useSchool();

  const [activeTab, setActiveTab] = useState<'defects' | 'inventory'>('defects');
  const [campusFilter, setCampusFilter] = useState('ALL');
  const [reportStatusFilter, setReportStatusFilter] = useState<EquipmentReportStatus | 'ALL'>('ALL');
  const condFilter = assetsConditionFilter;
  const setCondFilter = setAssetsConditionFilter;

  // Defect report form state (Section IV — accessible to all authenticated teachers/staff)
  const [eqName, setEqName] = useState('');
  const [eqCampusId, setEqCampusId] = useState(data.campuses[0]?.id || 'cp-main');
  const [eqRoomOrClass, setEqRoomOrClass] = useState('');
  const [eqDesc, setEqDesc] = useState('');
  const [eqPriority, setEqPriority] = useState<PriorityLevel>('Cao');
  const [eqDate, setEqDate] = useState(new Date().toISOString().slice(0, 10));
  const [eqFileName, setEqFileName] = useState('');
  const [eqMime, setEqMime] = useState('');
  const [eqBase64, setEqBase64] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [statusNotes, setStatusNotes] = useState<Record<string, string>>({});
  const evidenceInputRef = useRef<HTMLInputElement>(null);

  // Asset inventory form state (Admin / Leadership / Clerk)
  const [name, setName] = useState('');
  const [category, setCategory] = useState<AssetItem['category']>('Thiết bị dạy học');
  const [campusId, setCampusId] = useState(data.campuses[0]?.id || 'cp-main');
  const [location, setLocation] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');

  const reports = useMemo(() => data.equipmentReports || [], [data.equipmentReports]);
  const reportStats = useMemo(() => computeEquipmentReportStats(reports), [reports]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (r.status === 'archived' || r.status === 'deleted') return false;
      if (campusFilter !== 'ALL' && r.campusId !== campusFilter) return false;
      if (reportStatusFilter !== 'ALL' && r.reportStatus !== reportStatusFilter) return false;
      return true;
    });
  }, [reports, campusFilter, reportStatusFilter]);

  const campusClasses = useMemo(
    () =>
      data.classes.filter(
        (c) => c.status !== 'archived' && c.campusId === eqCampusId
      ),
    [data.classes, eqCampusId]
  );

  const filteredAssets = data.assets.filter((a) => {
    const campusOk = campusFilter === 'ALL' || a.campusId === campusFilter;
    const condOk =
      condFilter === 'ALL'
        ? true
        : condFilter === 'NEED_REPAIR'
          ? a.condition === 'Hư hỏng' || a.condition === 'Đang bảo trì'
          : a.condition === condFilter;
    return campusOk && condOk;
  });

  const handleEvidenceFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setEqFileName(file.name);
    setEqMime(file.type || 'image/jpeg');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEqBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitDefectReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eqName.trim() || !eqDesc.trim()) return;
    setSubmittingReport(true);
    try {
      const res = await createEquipmentReport({
        equipmentName: eqName.trim(),
        campusId: eqCampusId,
        roomOrClass: eqRoomOrClass.trim() || 'Chưa ghi lớp/phòng',
        description: eqDesc.trim(),
        priority: eqPriority,
        reportedDate: eqDate,
        evidenceFileName: eqFileName || undefined,
        evidenceMimeType: eqMime || undefined,
        evidenceBase64: eqBase64 || undefined,
      });
      if (res.ok) {
        setEqName('');
        setEqRoomOrClass('');
        setEqDesc('');
        setEqFileName('');
        setEqMime('');
        setEqBase64('');
      }
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleAddAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !permissions.canManageAssets) return;
    const cp = data.campuses.find((c) => c.id === campusId) || data.campuses[0];
    await addAsset({
      assetCode: `TS-${String(data.assets.length + 1).padStart(3, '0')}`,
      name: name.trim(),
      category,
      campusId: cp.id,
      campusName: cp.name,
      location: location.trim() || cp.name,
      quantity: Number(quantity) || 1,
      condition: 'Tốt',
      maintenanceNote: note.trim() || 'Nhập mới đầu kỳ',
      lastCheckedDate: new Date().toISOString().slice(0, 10),
      schoolYear: selectedSchoolYear,
    });
    setName('');
    setLocation('');
    setNote('');
  };

  return (
    <div className="space-y-5">
      {/* Header & Live 5-Stage Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-extrabold text-slate-900">
              08. Quản lý Cơ sở vật chất, Thiết bị & Báo hỏng ({data.campuses.length} điểm trường)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Báo cáo thiết bị hư hỏng theo lớp/điểm trường · Tự động thông báo BGH & bộ phận phụ trách · Lưu lịch sử xử lý từng bước
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 p-1 bg-slate-100 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('defects')}
                className={`px-3 py-1.5 font-bold rounded-lg cursor-pointer ${
                  activeTab === 'defects' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Báo hỏng & Sửa chữa ({reportStats.openCount} chưa xong)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('inventory')}
                className={`px-3 py-1.5 font-bold rounded-lg cursor-pointer ${
                  activeTab === 'inventory' ? 'bg-white text-blue-800 shadow-xs' : 'text-slate-600'
                }`}
              >
                Sổ tài sản & Kiểm kê ({data.assets.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                activeTab === 'defects'
                  ? exportRowsToExcel(
                      filteredReports.map((r, i) => ({
                        STT: i + 1,
                        'Mã phiếu': r.reportCode,
                        'Tên thiết bị': r.equipmentName,
                        'Điểm trường': r.campusName,
                        'Lớp / Phòng': r.roomOrClass,
                        'Mô tả tình trạng': r.description,
                        'Ngày báo hỏng': r.reportedDate,
                        'Mức độ ưu tiên': r.priority,
                        'Trạng thái': r.reportStatus,
                        'Người báo hỏng': r.reportedByName,
                      })),
                      'Bao_Hong_Thiet_Bi',
                      `Bao_Hong_CSVC_${selectedSchoolYear}.xlsx`
                    )
                  : exportRowsToExcel(
                      filteredAssets.map((a, i) => ({
                        STT: i + 1,
                        'Mã TS': a.assetCode,
                        'Tên tài sản': a.name,
                        'Danh mục': a.category,
                        'Điểm trường': a.campusName,
                        'Vị trí': a.location,
                        'Số lượng': a.quantity,
                        'Tình trạng': a.condition,
                        'Ghi chú bảo trì': a.maintenanceNote,
                      })),
                      'Co_So_Vat_Chat',
                      `Kiem_ke_CSVC_${selectedSchoolYear}.xlsx`
                    )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất Excel
            </button>
          </div>
        </div>

        {/* Live 5-Stage Facility Defect Statistics */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          {[
            { label: 'Mới báo hỏng', value: reportStats.newlyReported, cls: 'bg-rose-50 border-rose-200 text-rose-800', status: 'Mới báo hỏng' as const },
            { label: 'Đã tiếp nhận', value: reportStats.received, cls: 'bg-sky-50 border-sky-200 text-sky-800', status: 'Đã tiếp nhận' as const },
            { label: 'Đang sửa chữa', value: reportStats.inRepair, cls: 'bg-amber-50 border-amber-200 text-amber-800', status: 'Đang sửa chữa' as const },
            { label: 'Đã sửa xong', value: reportStats.repaired, cls: 'bg-emerald-50 border-emerald-200 text-emerald-800', status: 'Đã sửa xong' as const },
            { label: 'Đề xuất thay thế', value: reportStats.replaceProposed, cls: 'bg-purple-50 border-purple-200 text-purple-800', status: 'Đề xuất thay thế' as const },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={() => {
                setActiveTab('defects');
                setReportStatusFilter((prev) => (prev === stat.status ? 'ALL' : stat.status));
              }}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${stat.cls} ${
                reportStatusFilter === stat.status ? 'ring-2 ring-blue-500' : ''
              }`}
            >
              <div className="text-[11px] font-bold opacity-85">{stat.label}</div>
              <div className="mt-1 text-xl font-black font-mono-num">{stat.value}</div>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: EQUIPMENT DEFECT REPORTING & 5-STAGE WORKFLOW */}
      {activeTab === 'defects' && (
        <div className="space-y-5">
          {/* Report Defect Form (Every authenticated staff/teacher can report for any class/campus) */}
          <form
            onSubmit={handleSubmitDefectReport}
            className="bg-white border border-rose-200 rounded-2xl p-5 space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-rose-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Gửi báo cáo thiết bị hư hỏng (Lớp học / Điểm trường)
              </h2>
              <span className="text-[11px] text-slate-500">
                Hệ thống tự động thông báo bộ phận Thiết bị – Tổ Văn phòng và Ban Giám hiệu
              </span>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tên thiết bị hư hỏng *</label>
                <input
                  required
                  value={eqName}
                  onChange={(e) => setEqName(e.target.value)}
                  placeholder="VD: Quạt trần, Tivi lớp 3A1, Bàn ghế..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Điểm trường *</label>
                <select
                  value={eqCampusId}
                  onChange={(e) => setEqCampusId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {data.campuses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Lớp / Phòng học *</label>
                <input
                  required
                  list="campus-classes-list"
                  value={eqRoomOrClass}
                  onChange={(e) => setEqRoomOrClass(e.target.value)}
                  placeholder="Chọn lớp hoặc nhập tên phòng (VD: 1A1, Phòng Tin)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <datalist id="campus-classes-list">
                  {campusClasses.map((cl) => (
                    <option key={cl.id} value={`Lớp ${cl.name}`} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Ngày báo hỏng</label>
                  <input
                    type="date"
                    value={eqDate}
                    onChange={(e) => setEqDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mức ưu tiên</label>
                  <select
                    value={eqPriority}
                    onChange={(e) => setEqPriority(e.target.value as PriorityLevel)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Khẩn">Khẩn</option>
                    <option value="Cao">Cao</option>
                    <option value="Bình thường">Bình thường</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-7">
                <label className="block font-bold text-slate-700 mb-1">Mô tả chi tiết tình trạng hư hỏng *</label>
                <textarea
                  required
                  rows={2}
                  value={eqDesc}
                  onChange={(e) => setEqDesc(e.target.value)}
                  placeholder="Mô tả rõ hiện tượng hỏng, số lượng bị ảnh hưởng và mức độ ảnh hưởng đến việc dạy học..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label className="block font-bold text-slate-700">Hình ảnh minh chứng (tùy chọn)</label>
                <input
                  ref={evidenceInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleEvidenceFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => evidenceInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-300 bg-slate-50 hover:bg-slate-100 rounded-lg font-semibold text-slate-700 cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-blue-700" />
                  <span className="truncate">{eqFileName || 'Chọn ảnh minh chứng'}</span>
                </button>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submittingReport}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold rounded-lg cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {submittingReport ? 'Đang gửi...' : 'Gửi báo hỏng'}
                </button>
              </div>
            </div>
          </form>

          {/* Defect Reports List */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <Wrench className="w-4 h-4 text-rose-700" />
                Danh sách phiếu báo hỏng & tiến độ sửa chữa ({filteredReports.length})
              </span>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Lọc phiếu theo điểm trường"
                  value={campusFilter}
                  onChange={(e) => setCampusFilter(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Tất cả {data.campuses.length} điểm trường</option>
                  {data.campuses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Lọc phiếu theo trạng thái"
                  value={reportStatusFilter}
                  onChange={(e) => setReportStatusFilter(e.target.value as EquipmentReportStatus | 'ALL')}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Tất cả 5 trạng thái</option>
                  {EQUIPMENT_REPORT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredReports.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                Chưa có phiếu báo hỏng thiết bị nào phù hợp bộ lọc hiện tại.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredReports.map((r) => (
                  <div key={r.id} className="p-4 hover:bg-slate-50/70 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-blue-800">{r.reportCode}</span>
                          <span className="font-extrabold text-slate-900 text-sm">{r.equipmentName}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${REPORT_STATUS_BADGE[r.reportStatus]}`}
                          >
                            {r.reportStatus}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.priority === 'Khẩn'
                                ? 'bg-rose-600 text-white'
                                : r.priority === 'Cao'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            Ưu tiên: {r.priority}
                          </span>
                        </div>
                        <p className="text-slate-700">{r.description}</p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                          <span>
                            Điểm trường: <strong className="text-slate-700">{r.campusName}</strong> · Phòng/Lớp:{' '}
                            <strong className="text-slate-700">{r.roomOrClass}</strong>
                          </span>
                          <span>Ngày báo: {r.reportedDate.split('-').reverse().join('/')}</span>
                          <span>Người báo: {r.reportedByName}</span>
                          <span>Đã báo tới: {r.assignedDepartment}</span>
                        </div>
                      </div>

                      {r.evidenceImageUrl && (
                        <a
                          href={getProtectedFileUrl(r.evidenceImageUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 block w-20 h-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-100"
                          title="Xem ảnh minh chứng"
                        >
                          <img
                            src={getProtectedFileUrl(r.evidenceImageUrl)}
                            alt={r.equipmentName}
                            className="w-full h-full object-cover"
                          />
                        </a>
                      )}
                    </div>

                    {/* Status Update Controls (RBAC gated) */}
                    {(permissions.canManageAssets || permissions.isLeadership) && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                        <span className="font-semibold text-slate-600">Cập nhật tiến độ:</span>
                        <input
                          type="text"
                          value={statusNotes[r.id] || ''}
                          onChange={(e) => setStatusNotes((p) => ({ ...p, [r.id]: e.target.value }))}
                          placeholder="Ghi chú xử lý (tùy chọn)..."
                          className="flex-1 min-w-[180px] px-2.5 py-1 border border-slate-300 rounded-lg text-[11px]"
                        />
                        <select
                          aria-label={`Trạng thái xử lý ${r.reportCode}`}
                          value={r.reportStatus}
                          onChange={async (e) => {
                            const nextSt = e.target.value as EquipmentReportStatus;
                            await updateEquipmentReportStatus(r.id, nextSt, statusNotes[r.id]);
                            setStatusNotes((p) => ({ ...p, [r.id]: '' }));
                          }}
                          className="px-2.5 py-1 border border-blue-300 bg-blue-50 text-blue-900 font-bold rounded-lg"
                        >
                          {EQUIPMENT_REPORT_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Immutable Status Change Timeline */}
                    {r.statusHistory && r.statusHistory.length > 0 && (
                      <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 space-y-1">
                        <div className="flex items-center gap-1 text-[11px] font-bold text-slate-600">
                          <History className="w-3.5 h-3.5" />
                          Lịch sử thay đổi trạng thái (Lưu người thực hiện & thời gian)
                        </div>
                        {r.statusHistory.map((h) => (
                          <div key={h.id} className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="font-mono text-slate-500">
                              {new Date(h.updatedAt).toLocaleString('vi-VN')}
                            </span>
                            <strong className="text-slate-900">{h.status}</strong>
                            <span>· bởi {h.updatedByName}</span>
                            {h.note && <span className="text-slate-500">— {h.note}</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ASSET INVENTORY (Existing functionality preserved 100%) */}
      {activeTab === 'inventory' && (
        <div className="space-y-5">
          {permissions.canManageAssets && (
            <form
              onSubmit={handleAddAsset}
              className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs items-end"
            >
              <div className="lg:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Tên phòng / thiết bị / tài sản *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Bảng tương tác thông minh, Máy in phòng VP..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Loại tài sản</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AssetItem['category'])}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {ASSET_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Điểm trường</label>
                <select
                  value={campusId}
                  onChange={(e) => setCampusId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {data.campuses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Số lượng</label>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nhập tài sản
              </button>
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Vị trí đặt (VD: Phòng 2A1, Dãy B)"
                className="lg:col-span-3 px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú bảo hành, tình trạng..."
                className="lg:col-span-3 px-3 py-2 border border-slate-300 rounded-lg"
              />
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-blue-800" />
                Danh mục tài sản theo {data.campuses.length} điểm trường ({filteredAssets.length})
              </span>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Lọc theo điểm trường"
                  value={campusFilter}
                  onChange={(e) => setCampusFilter(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Tất cả {data.campuses.length} điểm trường</option>
                  {data.campuses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Lọc theo tình trạng"
                  value={condFilter}
                  onChange={(e) => setCondFilter(e.target.value as AssetsConditionFilter)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Tất cả tình trạng</option>
                  <option value="NEED_REPAIR">Cần sửa / Đang bảo trì</option>
                  <option value="Tốt">Tốt</option>
                  <option value="Đang bảo trì">Đang bảo trì</option>
                  <option value="Hư hỏng">Hư hỏng</option>
                  <option value="Thanh lý">Thanh lý</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Mã TS</th>
                    <th className="py-2.5 px-4 font-semibold">Tên tài sản / Danh mục</th>
                    <th className="py-2.5 px-3 font-semibold">Điểm trường / Vị trí</th>
                    <th className="py-2.5 px-3 font-semibold">SL</th>
                    <th className="py-2.5 px-3 font-semibold">Tình trạng</th>
                    <th className="py-2.5 px-4 font-semibold">Lịch sử kiểm tra</th>
                    {permissions.canDeleteRecords && (
                      <th className="py-2.5 px-3 font-semibold text-right">Xóa</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAssets.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono-num font-bold text-blue-800">{a.assetCode}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900">{a.name}</div>
                        <div className="text-[11px] text-slate-500">{a.category}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-800">{a.campusName}</div>
                        <div className="text-[11px] text-slate-500">{a.location}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">{a.quantity}</td>
                      <td className="py-2.5 px-3">
                        {permissions.canManageAssets ? (
                          <select
                            aria-label={`Tình trạng ${a.name}`}
                            value={a.condition}
                            onChange={(e) =>
                              updateAsset(a.id, {
                                condition: e.target.value as AssetItem['condition'],
                                lastCheckedDate: new Date().toISOString().slice(0, 10),
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg border font-semibold ${
                              a.condition === 'Tốt'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : a.condition === 'Hư hỏng'
                                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                                  : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            <option value="Tốt">Tốt</option>
                            <option value="Đang bảo trì">Đang bảo trì</option>
                            <option value="Hư hỏng">Hư hỏng</option>
                            <option value="Thanh lý">Thanh lý</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-block px-2.5 py-1 rounded-lg border font-semibold ${
                              a.condition === 'Tốt'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : a.condition === 'Hư hỏng'
                                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                                  : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            {a.condition}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        <div className="flex items-center gap-1 text-[11px] font-mono-num text-slate-500">
                          <Wrench className="w-3 h-3" /> {a.lastCheckedDate}
                        </div>
                        <div>{a.maintenanceNote}</div>
                      </td>
                      {permissions.canDeleteRecords && (
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            aria-label={`Xóa tài sản ${a.name}`}
                            onClick={() => deleteAsset(a.id)}
                            className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
