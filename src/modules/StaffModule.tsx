import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Printer,
  X,
  Trash2,
  Upload,
  Database,
  CloudUpload,
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Shield,
  ShieldCheck,
  Edit3,
  History,
} from 'lucide-react';
import type { StaffMember, StaffWorkHistoryRecord } from '../types/school';
import { useSchool } from '../context/SchoolContext';
import { exportRowsToExcel, parseExcelFile, printOfficialSchoolReport } from '../utils/exportUtils';
import { DemoAccountsAuditModal } from '../components/DemoAccountsAuditModal';
import { matchesVietnameseSearch, parseStaffExcelRows, parseStaffJsonData } from '../utils/schoolLogic';
import { useDebounce } from '../hooks/useDebounce';

export function StaffModule() {
  const {
    currentUser,
    data,
    firebaseUser,
    permissions,
    partyPermissions,
    selectedSchoolYear,
    openPartyTab,
    addStaff,
    updateStaff,
    deleteStaff,
    setStaffPartyStatus,
    importStaffBulk,
    loadStaffFromDatabase,
    pushStaffToDatabase,
    loginWithGoogle,
    showToast,
  } = useSchool();
  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [partyFilter, setPartyFilter] = useState<'ALL' | 'PARTY' | 'NON_PARTY'>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const debouncedSearch = useDebounce(search, 200);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    dob: '',
    gender: 'Nữ' as 'Nam' | 'Nữ',
    staffType: 'Giáo viên' as StaffMember['staffType'],
    position: '',
    professionalTitle: '',
    departmentUnit: '',
    teamId: '',
    subject: '',
    qualification: '',
    phone: '',
    email: '',
    workStatus: 'Đang công tác' as StaffMember['workStatus'],
    decisionBasis: '',
    note: '',
  });
  const [partySuggestionBanner, setPartySuggestionBanner] = useState<{
    staffName: string;
    newPosition: string;
    suggestedPartyRole: string;
  } | null>(null);
  const [partyToggleTarget, setPartyToggleTarget] = useState<{
    staff: StaffMember;
    nextIsParty: boolean;
  } | null>(null);
  const [partyToggleReason, setPartyToggleReason] = useState('');
  const [partyToggleBranchId, setPartyToggleBranchId] = useState('');
  const [partyToggleBusy, setPartyToggleBusy] = useState(false);
  const [showDemoAuditModal, setShowDemoAuditModal] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [isSyncingDb, setIsSyncingDb] = useState(false);
  const [isImportingFile, setIsImportingFile] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
    needsGoogleConnect?: boolean;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [staffCode, setStaffCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('1990-01-01');
  const [gender, setGender] = useState<'Nam' | 'Nữ'>('Nữ');
  const [position, setPosition] = useState('Giáo viên');
  const [staffType, setStaffType] = useState<StaffMember['staffType']>('Giáo viên');
  const [teamId, setTeamId] = useState('team-1');
  const [subject, setSubject] = useState('Văn hóa tiểu học');
  const [qualification, setQualification] = useState('Đại học GDTH');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [joinDate, setJoinDate] = useState('2015-09-01');
  const [isPartyMember, setIsPartyMember] = useState(false);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim();
    return data.staff.filter((s) => {
      if (teamFilter !== 'ALL' && s.teamId !== teamFilter) return false;
      if (typeFilter !== 'ALL' && s.staffType !== typeFilter) return false;
      if (partyFilter === 'PARTY' && !s.isPartyMember) return false;
      if (partyFilter === 'NON_PARTY' && s.isPartyMember) return false;
      if (q) {
        return matchesVietnameseSearch(
          `${s.fullName} ${s.staffCode} ${s.email} ${s.position} ${s.teamName} ${s.subject}`,
          q
        );
      }
      return true;
    });
  }, [data.staff, debouncedSearch, teamFilter, typeFilter, partyFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedStaff = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage]
  );
  const hasActiveFilters =
    Boolean(search.trim()) || teamFilter !== 'ALL' || typeFilter !== 'ALL' || partyFilter !== 'ALL';

  const canTogglePartyStatus = partyPermissions.canChangePartyStatus || permissions.isAdmin;

  const openPartyToggleConfirm = (st: StaffMember, nextIsParty: boolean) => {
    setPartyToggleTarget({ staff: st, nextIsParty });
    setPartyToggleReason('');
    const activeBr = (data.partyBranches || []).find(
      (b) => b.branchStatus !== 'Đã kết thúc' && b.status !== 'ended'
    );
    setPartyToggleBranchId(activeBr?.id || '');
  };

  const openEditStaffModal = (st: StaffMember) => {
    setEditingStaff(st);
    setEditForm({
      fullName: st.fullName,
      dob: st.dob || '',
      gender: st.gender,
      staffType: st.staffType,
      position: st.position,
      professionalTitle: st.professionalTitle || '',
      departmentUnit: st.departmentUnit || st.teamName || '',
      teamId: st.teamId,
      subject: st.subject || '',
      qualification: st.qualification || '',
      phone: st.phone || '',
      email: st.email || '',
      workStatus: st.workStatus,
      decisionBasis: '',
      note: '',
    });
  };

  const handleSaveStaffEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    const team = data.teams.find((t) => t.id === editForm.teamId) || data.teams[0];
    const nowIso = new Date().toISOString();
    const posChanged = editForm.position.trim() !== editingStaff.position.trim();
    const teamChanged = team.id !== editingStaff.teamId;
    const statusChanged = editForm.workStatus !== editingStaff.workStatus;

    const nextHistory: StaffWorkHistoryRecord[] = [...(editingStaff.workHistory || [])];
    if (posChanged || teamChanged || statusChanged || editForm.decisionBasis.trim()) {
      nextHistory.unshift({
        id: `swh-${Date.now().toString(36)}`,
        eventDate: nowIso.slice(0, 10),
        changeType: posChanged
          ? 'Thay đổi chức vụ'
          : teamChanged
            ? 'Chuyển tổ / bộ phận'
            : statusChanged
              ? 'Thay đổi trạng thái'
              : 'Cập nhật hồ sơ',
        previousPosition: editingStaff.position,
        newPosition: editForm.position.trim(),
        previousTeam: editingStaff.teamName,
        newTeam: team.name,
        decisionBasis: editForm.decisionBasis.trim() || undefined,
        note: editForm.note.trim() || undefined,
        performedBy: currentUser?.fullName || 'Quản trị hệ thống',
        performedAt: nowIso,
      });
    }

    await updateStaff(editingStaff.id, {
      fullName: editForm.fullName.trim(),
      dob: editForm.dob,
      gender: editForm.gender,
      staffType: editForm.staffType,
      position: editForm.position.trim(),
      professionalTitle: editForm.professionalTitle.trim() || undefined,
      departmentUnit: editForm.departmentUnit.trim() || team.name,
      teamId: team.id,
      teamName: team.name,
      subject: editForm.subject.trim(),
      qualification: editForm.qualification.trim(),
      phone: editForm.phone.trim(),
      email: editForm.email.trim(),
      workStatus: editForm.workStatus,
      workHistory: nextHistory,
      updatedAt: nowIso,
    });

    // Section IV: Propose (NEVER auto-appoint!) corresponding Party leadership update when Principal/VP changes
    if (posChanged) {
      const lowerNew = editForm.position.trim().toLowerCase();
      if (lowerNew.includes('phó hiệu trưởng')) {
        setPartySuggestionBanner({
          staffName: editForm.fullName.trim(),
          newPosition: editForm.position.trim(),
          suggestedPartyRole: 'Phó Bí thư Đảng bộ',
        });
      } else if (lowerNew.includes('hiệu trưởng')) {
        setPartySuggestionBanner({
          staffName: editForm.fullName.trim(),
          newPosition: editForm.position.trim(),
          suggestedPartyRole: 'Bí thư Đảng bộ',
        });
      }
    }
    setEditingStaff(null);
  };

  const handleConfirmPartyToggle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partyToggleTarget) return;
    if (!partyToggleTarget.nextIsParty && !partyToggleReason.trim()) {
      showToast('error', 'Vui lòng nhập lý do thay đổi tình trạng Đảng viên.');
      return;
    }
    setPartyToggleBusy(true);
    try {
      const res = await setStaffPartyStatus({
        staffId: partyToggleTarget.staff.id,
        isPartyMember: partyToggleTarget.nextIsParty,
        branchId: partyToggleTarget.nextIsParty ? partyToggleBranchId || undefined : undefined,
        reason: partyToggleReason.trim() || undefined,
      });
      if (res.ok) {
        setPartyToggleTarget(null);
        setPartyToggleReason('');
      }
    } finally {
      setPartyToggleBusy(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const team = data.teams.find((t) => t.id === teamId) || data.teams[0];
    const res = await addStaff({
      staffCode: staffCode.trim(),
      fullName: fullName.trim(),
      dob,
      gender,
      position: position.trim(),
      staffType,
      teamId: team.id,
      teamName: team.name,
      subject: subject.trim(),
      qualification: qualification.trim(),
      phone: phone.trim(),
      email: email.trim(),
      joinDate,
      workStatus: 'Đang công tác',
      isPartyMember,
      schoolYear: selectedSchoolYear,
    });
    if (res.ok) {
      setModalOpen(false);
      setFullName('');
      setEmail('');
    }
  };

  const handleExportExcel = () => {
    exportRowsToExcel(
      filtered.map((s, i) => ({
        STT: i + 1,
        'Mã NS': s.staffCode,
        'Họ tên': s.fullName,
        'Ngày sinh': s.dob,
        'Giới tính': s.gender,
        'Phân loại': s.staffType,
        'Chức vụ': s.position,
        'Tổ chuyên môn': s.teamName,
        'Môn giảng dạy': s.subject,
        'Trình độ': s.qualification,
        'Điện thoại': s.phone,
        Email: s.email,
        'Trạng thái': s.workStatus,
      })),
      'Nhan_Su',
      `Danh_sach_GV_NV_${selectedSchoolYear}.xlsx`
    );
  };

  const handlePrintPdf = () => {
    printOfficialSchoolReport({
      title: 'DANH SÁCH CÁN BỘ, GIÁO VIÊN VÀ NHÂN VIÊN',
      subtitle: `Hồ sơ nhân sự dùng chung toàn hệ thống · Năm học ${selectedSchoolYear}`,
      schoolYear: selectedSchoolYear,
      summaryItems: [
        { label: 'Tổng nhân sự', value: filtered.length },
        { label: 'CB quản lý', value: filtered.filter((s) => s.staffType === 'Cán bộ quản lý').length },
        { label: 'Giáo viên', value: filtered.filter((s) => s.staffType === 'Giáo viên').length },
        { label: 'Nhân viên', value: filtered.filter((s) => s.staffType === 'Nhân viên').length },
      ],
      headers: ['STT', 'Mã NS', 'Họ tên', 'Giới tính', 'Chức vụ', 'Tổ CM', 'Môn dạy', 'Trình độ', 'SĐT', 'Trạng thái'],
      rows: filtered.map((s, i) => [
        i + 1,
        s.staffCode,
        s.fullName,
        s.gender,
        s.position,
        s.teamName,
        s.subject,
        s.qualification,
        s.phone,
        s.workStatus,
      ]),
    });
  };

  const handleDownloadTemplate = () => {
    exportRowsToExcel(
      [
        {
          'Mã NS': 'NS-070',
          'Họ và tên': 'Nguyễn Thị Minh Châu',
          'Ngày sinh': '14/05/1993',
          'Giới tính': 'Nữ',
          'Phân loại': 'Giáo viên',
          'Chức vụ': 'Giáo viên chủ nhiệm',
          'Tổ chuyên môn': 'Tổ Chuyên môn 1',
          'Môn giảng dạy': 'Văn hóa tiểu học',
          'Trình độ': 'Đại học GDTH',
          'Điện thoại': '0914123456',
          Email: 'chauntm@hoainhon.edu.vn',
          'Ngày vào ngành': '01/09/2016',
          'Đảng viên': 'Có',
          'Lớp chủ nhiệm': '1C',
        },
        {
          'Mã NS': 'NS-071',
          'Họ và tên': 'Trần Quốc Khánh',
          'Ngày sinh': '22/10/1991',
          'Giới tính': 'Nam',
          'Phân loại': 'Nhân viên',
          'Chức vụ': 'Nhân viên Thiết bị - CNTT',
          'Tổ chuyên môn': 'Tổ Văn phòng',
          'Môn giảng dạy': 'Quản trị thiết bị',
          'Trình độ': 'Đại học CNTT',
          'Điện thoại': '0988765432',
          Email: 'khanhtq@hoainhon.edu.vn',
          'Ngày vào ngành': '01/09/2018',
          'Đảng viên': 'Không',
          'Lớp chủ nhiệm': '',
        },
      ],
      'Mau_Nhan_Su',
      `Mau_nhap_nhan_su_${selectedSchoolYear}.xlsx`
    );
    showToast('info', 'Đã tải xuống tệp Excel mẫu danh sách nhân sự.');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImportingFile(true);
    setStatusBanner(null);
    try {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.json')) {
        const text = await file.text();
        const parsed = parseStaffJsonData(text, {
          teams: data.teams,
          existingStaff: data.staff,
          schoolYear: selectedSchoolYear,
        });
        if (!parsed.ok || !parsed.result) {
          setStatusBanner({ type: 'error', text: parsed.error || 'Không đọc được tệp JSON nhân sự.' });
          showToast('error', parsed.error || 'Không đọc được tệp JSON nhân sự.');
          return;
        }
        const { items, duplicates, skipped } = parsed.result;
        if (items.length === 0) {
          const msg = `Không có hồ sơ nhân sự mới trong tệp "${file.name}" (${duplicates} dòng trùng mã/email, ${skipped} dòng trống).`;
          setStatusBanner({ type: 'info', text: msg });
          showToast('info', msg);
          return;
        }
        const res = await importStaffBulk(items, `tệp JSON "${file.name}"`);
        setStatusBanner({
          type: res.ok ? 'success' : 'error',
          text: res.ok
            ? `Đã đẩy thành công ${res.added} hồ sơ nhân sự từ tệp "${file.name}"${duplicates + skipped + res.skipped > 0 ? ` (bỏ qua ${duplicates + skipped + res.skipped} dòng trùng/trống)` : ''}.`
            : res.error || 'Không thể nhập nhân sự từ tệp.',
        });
      } else {
        const rawRows = await parseExcelFile(file);
        const { items, duplicates, skipped } = parseStaffExcelRows(rawRows, {
          teams: data.teams,
          existingStaff: data.staff,
          schoolYear: selectedSchoolYear,
        });
        if (items.length === 0) {
          const msg = `Không tìm thấy hồ sơ nhân sự mới trong tệp "${file.name}" (${duplicates} dòng trùng mã/email, ${skipped} dòng trống).`;
          setStatusBanner({ type: 'info', text: msg });
          showToast('info', msg);
          return;
        }
        const res = await importStaffBulk(items, `tệp "${file.name}"`);
        setStatusBanner({
          type: res.ok ? 'success' : 'error',
          text: res.ok
            ? `Đã đẩy thành công ${res.added} hồ sơ nhân sự từ tệp "${file.name}"${duplicates + skipped + res.skipped > 0 ? ` (bỏ qua ${duplicates + skipped + res.skipped} dòng trùng/trống)` : ''}.`
            : res.error || 'Không thể nhập nhân sự từ tệp.',
        });
      }
    } catch {
      const msg = 'Không thể đọc tệp nhân sự. Vui lòng dùng tệp .xlsx, .xls, .csv hoặc .json đúng cấu trúc.';
      setStatusBanner({ type: 'error', text: msg });
      showToast('error', msg);
    } finally {
      setIsImportingFile(false);
    }
  };

  const handleLoadFromDatabase = async () => {
    setIsSyncingDb(true);
    try {
      const res = await loadStaffFromDatabase();
      setStatusBanner({
        type: res.ok ? 'success' : 'info',
        text: res.message,
        needsGoogleConnect: !res.ok && !firebaseUser,
      });
    } finally {
      setIsSyncingDb(false);
    }
  };

  const handlePushToDatabase = async () => {
    setIsSyncingDb(true);
    try {
      const res = await pushStaffToDatabase();
      setStatusBanner({
        type: res.ok ? 'success' : 'info',
        text: res.message,
        needsGoogleConnect: !res.ok && !firebaseUser,
      });
    } finally {
      setIsSyncingDb(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">04. Quản lý Giáo viên & Nhân viên</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Mỗi cá nhân có duy nhất 01 hồ sơ nhân sự điện tử dùng chung cho toàn hệ thống ({data.staff.length} hồ sơ)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất Excel
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Báo cáo PDF
          </button>
          {permissions.canManageUsers && (
            <button
              type="button"
              onClick={() => setShowDemoAuditModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Rà soát & Làm sạch Demo
            </button>
          )}
          {permissions.isLeadership && (
            <button
              type="button"
              onClick={() => {
                setStaffCode(`NS-${String(data.staff.length + 1).padStart(3, '0')}`);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#123675] hover:bg-[#0d2a5c] rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Thêm hồ sơ nhân sự
            </button>
          )}
        </div>
      </div>

      {/* Staff Import from File (Excel / CSV / JSON) & Cloud Database Sync Bar */}
      <div className="bg-gradient-to-r from-[#eff7ff] via-white to-[#f0fdf4] border border-sky-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xs font-extrabold uppercase text-[#0d2d7a] flex items-center gap-1.5">
              <Database className="w-4 h-4 text-[#0b6be0]" />
              Đẩy danh sách nhân sự từ File hoặc Đồng bộ từ Cơ sở dữ liệu (Database)
            </h2>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Hỗ trợ nhập hàng loạt từ Excel (.xlsx, .xls), CSV, JSON và <strong>tự động lưu – đồng bộ trực tiếp</strong> lên Cơ sở dữ liệu. Mỗi nhân sự tự động liên kết tài khoản đăng nhập theo <strong>Email công vụ</strong> (không trùng lặp hồ sơ; nhân sự tự đổi mật khẩu sau khi đăng nhập).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permissions.isLeadership && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.json"
                  onChange={handleFileUpload}
                  aria-label="Chọn tệp nhân sự Excel, CSV hoặc JSON"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  Tải file mẫu Excel
                </button>
                <button
                  type="button"
                  disabled={isImportingFile}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#0b6be0] hover:bg-blue-700 disabled:opacity-60 rounded-lg shadow-xs cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {isImportingFile ? 'Đang đọc tệp...' : 'Đẩy từ file (Excel / CSV / JSON)'}
                </button>
              </>
            )}

            <button
              type="button"
              disabled={isSyncingDb}
              onClick={handleLoadFromDatabase}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-emerald-900 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingDb ? 'animate-spin' : ''}`} />
              Nạp từ Database
            </button>

            {permissions.isLeadership && (
              <button
                type="button"
                disabled={isSyncingDb}
                onClick={handlePushToDatabase}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                Đẩy lên Database
              </button>
            )}
          </div>
        </div>

        {partySuggestionBanner && (
          <div className="rounded-xl border-2 border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-950 flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong>Đề xuất cập nhật chức vụ Đảng tương ứng (Section IV):</strong> Đồng chí{' '}
              <strong>{partySuggestionBanner.staffName}</strong> vừa được cập nhật chức vụ chuyên môn thành{' '}
              <strong>{partySuggestionBanner.newPosition}</strong>. Hệ thống đề xuất xem xét kiện toàn chức vụ Đảng tương ứng (<strong>{partySuggestionBanner.suggestedPartyRole}</strong>) — <em>chỉ cập nhật sau khi có quyết định và xác nhận của cấp có thẩm quyền</em>.
            </div>
            <div className="flex items-center gap-2">
              {partyPermissions.canManagePartyStructure && (
                <button
                  type="button"
                  onClick={() => {
                    setPartySuggestionBanner(null);
                    openPartyTab('overview');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-700 text-white font-bold cursor-pointer"
                >
                  Mở Phân hệ Đảng bộ để xác nhận →
                </button>
              )}
              <button
                type="button"
                onClick={() => setPartySuggestionBanner(null)}
                className="px-2.5 py-1.5 rounded-lg border border-rose-300 bg-white text-rose-800 font-semibold cursor-pointer"
              >
                Để sau
              </button>
            </div>
          </div>
        )}

        {statusBanner && (
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              statusBanner.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : statusBanner.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-sky-200 bg-sky-50 text-sky-900'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {statusBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-sky-600 shrink-0" />
              )}
              <span>{statusBanner.text}</span>
            </div>
            <div className="flex items-center gap-2">
              {statusBanner.needsGoogleConnect && !firebaseUser && (
                <button
                  type="button"
                  onClick={loginWithGoogle}
                  className="rounded-lg bg-[#0b6be0] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-700 cursor-pointer"
                >
                  Đăng nhập Google Firestore
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                aria-label="Đóng thông báo đồng bộ nhân sự"
                className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm có dấu/không dấu: họ tên, mã NS, email, chức vụ, tổ..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <select
          aria-label="Lọc theo tổ chuyên môn"
          value={teamFilter}
          onChange={(e) => {
            setTeamFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="ALL">Tất cả 06 Tổ</option>
          {data.teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Lọc theo nhóm nhân sự"
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="ALL">Tất cả phân loại</option>
          <option value="Cán bộ quản lý">Cán bộ quản lý</option>
          <option value="Giáo viên">Giáo viên</option>
          <option value="Nhân viên">Nhân viên</option>
        </select>
        <select
          aria-label="Lọc theo tình trạng Đảng"
          value={partyFilter}
          onChange={(e) => {
            setPartyFilter(e.target.value as 'ALL' | 'PARTY' | 'NON_PARTY');
            setPage(1);
          }}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="ALL">Tất cả tình trạng Đảng</option>
          <option value="PARTY">Đảng viên ({data.staff.filter((s) => s.isPartyMember).length})</option>
          <option value="NON_PARTY">
            Không phải đảng viên ({data.staff.filter((s) => !s.isPartyMember).length})
          </option>
        </select>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setTeamFilter('ALL');
              setTypeFilter('ALL');
              setPartyFilter('ALL');
              setPage(1);
            }}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Xóa bộ lọc
          </button>
        )}
      </div>

      {/* Staff Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
              <tr>
                <th className="py-3 px-4 font-semibold">Mã NS</th>
                <th className="py-3 px-4 font-semibold">Họ và tên</th>
                <th className="py-3 px-3 font-semibold">Chức vụ / Phân loại</th>
                <th className="py-3 px-3 font-semibold">Tổ chuyên môn</th>
                <th className="py-3 px-3 font-semibold">Môn dạy / Chủ nhiệm</th>
                <th className="py-3 px-3 font-semibold">Trình độ / Vào ngành</th>
                <th className="py-3 px-3 font-semibold">Tình trạng Đảng</th>
                <th className="py-3 px-3 font-semibold">Liên hệ</th>
                <th className="py-3 px-4 font-semibold text-right">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedStaff.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono-num font-bold text-blue-800 whitespace-nowrap">
                    {s.staffCode}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-semibold text-slate-900">{s.fullName}</div>
                    <div className="text-[11px] text-slate-500">
                      {s.gender} · SN: <span className="font-mono-num">{s.dob}</span>
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-semibold text-slate-800">{s.position}</div>
                    <div className="text-[11px] text-slate-500">{s.staffType}</div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {permissions.isLeadership ? (
                      <select
                        aria-label={`Chuyển tổ cho ${s.fullName}`}
                        value={s.teamId}
                        onChange={(e) => {
                          const t = data.teams.find((x) => x.id === e.target.value);
                          if (t) updateStaff(s.id, { teamId: t.id, teamName: t.name });
                        }}
                        className="px-2 py-1 text-xs border border-slate-200 rounded bg-slate-50"
                      >
                        {data.teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      s.teamName
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <div className="text-slate-800">{s.subject}</div>
                    {s.homeroomClass && (
                      <div className="text-[11px] text-blue-700 font-semibold">GVCN Lớp {s.homeroomClass}</div>
                    )}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div>{s.qualification}</div>
                    <div className="text-[11px] font-mono-num text-slate-500">Từ {s.joinDate}</div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {canTogglePartyStatus ? (
                      <button
                        type="button"
                        onClick={() => openPartyToggleConfirm(s, !s.isPartyMember)}
                        title="Nhấn để cập nhật tình trạng Đảng (liên kết tự động với phân hệ Đảng bộ)"
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold border transition-colors cursor-pointer ${
                          s.isPartyMember
                            ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Shield className="w-3 h-3" />
                        {s.isPartyMember ? 'Đảng viên' : 'Không phải ĐV'}
                      </button>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          s.isPartyMember
                            ? 'bg-rose-50 text-rose-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {s.isPartyMember ? 'Đảng viên' : 'Không phải ĐV'}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-mono-num text-slate-800">{s.phone}</div>
                    <div className="text-[11px] text-slate-500">
                      {s.email ? (
                        s.email
                      ) : (
                        <span className="inline-block px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                          Chưa liên kết tài khoản
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <span
                      className={`font-semibold ${
                        s.workStatus === 'Đang công tác'
                          ? 'text-emerald-700'
                          : s.workStatus === 'Nghỉ phép'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {s.workStatus}
                    </span>
                    {permissions.isLeadership && (
                      <button
                        type="button"
                        onClick={() => openEditStaffModal(s)}
                        aria-label={`Chỉnh sửa hồ sơ ${s.fullName}`}
                        title="Chỉnh sửa hồ sơ, chức vụ & xem lịch sử công tác"
                        className="ml-2 p-1 text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 inline" />
                      </button>
                    )}
                    {permissions.isAdmin && s.workStatus === 'Đang công tác' && (
                      <button
                        type="button"
                        onClick={() => openEditStaffModal(s)}
                        aria-label={`Chuyển trạng thái nghỉ hưu / chuyển công tác cho ${s.fullName}`}
                        title="Lưu trữ trạng thái công tác (không xóa lịch sử nhân sự)"
                        className="ml-1 p-1 text-slate-400 hover:text-amber-700 rounded cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5 inline" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {pagedStaff.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    Không tìm thấy nhân sự phù hợp với điều kiện lọc hiện tại.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {filtered.length > pageSize && (
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              Hiển thị <strong>{(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)}</strong> /{' '}
              <strong>{filtered.length}</strong> hồ sơ nhân sự
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold disabled:opacity-40 cursor-pointer"
              >
                Trang trước
              </button>
              <span className="px-2 font-bold text-slate-700">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold disabled:opacity-40 cursor-pointer"
              >
                Trang sau
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add Staff Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Thêm hồ sơ Giáo viên / Nhân viên</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Đóng biểu mẫu nhân sự"
                className="p-1 rounded hover:bg-slate-200 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAdd} className="p-6 overflow-y-auto grid sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Mã nhân sự *</label>
                <input required value={staffCode} onChange={(e) => setStaffCode(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Họ và tên *</label>
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Ngày sinh</label>
                <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Giới tính</label>
                <select value={gender} onChange={(e) => setGender(e.target.value as 'Nam' | 'Nữ')} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Phân loại</label>
                <select value={staffType} onChange={(e) => setStaffType(e.target.value as StaffMember['staffType'])} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="Giáo viên">Giáo viên</option>
                  <option value="Nhân viên">Nhân viên</option>
                  <option value="Cán bộ quản lý">Cán bộ quản lý</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Chức vụ</label>
                <input value={position} onChange={(e) => setPosition(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tổ chuyên môn</label>
                <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  {data.teams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Môn giảng dạy / Nhiệm vụ</label>
                <input value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Trình độ</label>
                <input value={qualification} onChange={(e) => setQualification(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Ngày vào ngành</label>
                <input type="date" value={joinDate} onChange={(e) => setJoinDate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Số điện thoại</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Email *</label>
                <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="sm:col-span-2 rounded-xl border border-rose-200 bg-rose-50/50 p-3 space-y-2">
                <div className="font-bold text-rose-900 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-rose-700" />
                  Tình trạng Đảng (Liên kết trực tiếp phân hệ Đảng bộ – không trùng lặp hồ sơ)
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="staff-party-status"
                      checked={isPartyMember}
                      onChange={() => setIsPartyMember(true)}
                      className="w-4 h-4 accent-rose-700"
                    />
                    Đảng viên
                  </label>
                  <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="radio"
                      name="staff-party-status"
                      checked={!isPartyMember}
                      onChange={() => setIsPartyMember(false)}
                      className="w-4 h-4 accent-slate-600"
                    />
                    Không phải đảng viên
                  </label>
                </div>
                <p className="text-[11px] text-slate-600">
                  Khi chọn <strong>Đảng viên</strong>, hệ thống tự động liên kết sang danh sách Đảng bộ bằng ID nhân sự duy nhất. Chức vụ chuyên môn và chức vụ Đảng được quản lý hoàn toàn độc lập.
                </p>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg font-semibold">Hủy</button>
                <button type="submit" className="px-5 py-2 bg-[#123675] text-white rounded-lg font-semibold cursor-pointer">Lưu hồ sơ</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Staff Profile & Work/Position History Modal (Sections III & IV) */}
      {editingStaff && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 overflow-y-auto backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Cập nhật hồ sơ nhân sự ${editingStaff.fullName}`}
        >
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden text-xs">
            <div className="px-5 py-4 bg-[#123675] text-white flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold uppercase">
                  Chỉnh sửa hồ sơ nhân sự & Lịch sử công tác
                </h2>
                <p className="text-[11px] text-sky-100">
                  Mã định danh: {editingStaff.staffCode} (ID: {editingStaff.id}) · Không xóa hồ sơ khi nghỉ hưu/chuyển công tác
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="p-1 rounded hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStaffEdit} className="p-5 overflow-y-auto flex-1 space-y-4">
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Họ và tên *</label>
                  <input
                    required
                    value={editForm.fullName}
                    onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Ngày sinh</label>
                  <input
                    type="date"
                    value={editForm.dob}
                    onChange={(e) => setEditForm((f) => ({ ...f, dob: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Giới tính</label>
                  <select
                    value={editForm.gender}
                    onChange={(e) => setEditForm((f) => ({ ...f, gender: e.target.value as 'Nam' | 'Nữ' }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Nam">Nam</option>
                    <option value="Nữ">Nữ</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Chức vụ chuyên môn (độc lập CV Đảng)</label>
                  <input
                    value={editForm.position}
                    onChange={(e) => setEditForm((f) => ({ ...f, position: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Chức danh nghề nghiệp</label>
                  <input
                    value={editForm.professionalTitle}
                    onChange={(e) => setEditForm((f) => ({ ...f, professionalTitle: e.target.value }))}
                    placeholder="VD: Giáo viên tiểu học hạng II"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phân loại</label>
                  <select
                    value={editForm.staffType}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, staffType: e.target.value as StaffMember['staffType'] }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Cán bộ quản lý">Cán bộ quản lý</option>
                    <option value="Giáo viên">Giáo viên</option>
                    <option value="Nhân viên">Nhân viên</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tổ chuyên môn</label>
                  <select
                    value={editForm.teamId}
                    onChange={(e) => setEditForm((f) => ({ ...f, teamId: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {data.teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Bộ phận công tác</label>
                  <input
                    value={editForm.departmentUnit}
                    onChange={(e) => setEditForm((f) => ({ ...f, departmentUnit: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Trạng thái công tác</label>
                  <select
                    value={editForm.workStatus}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, workStatus: e.target.value as StaffMember['workStatus'] }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Đang công tác">Đang công tác</option>
                    <option value="Nghỉ phép">Nghỉ phép</option>
                    <option value="Chuyển công tác">Chuyển công tác (bảo toàn lịch sử)</option>
                    <option value="Nghỉ hưu">Nghỉ hưu (bảo toàn lịch sử)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Trình độ chuyên môn</label>
                  <input
                    value={editForm.qualification}
                    onChange={(e) => setEditForm((f) => ({ ...f, qualification: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Điện thoại</label>
                  <input
                    value={editForm.phone}
                    onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Email (Tài khoản đăng nhập)</label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3">
                <div>
                  <label className="block font-bold text-blue-950 mb-1">
                    Căn cứ / Số quyết định thay đổi (nếu đổi chức vụ/tổ/trạng thái)
                  </label>
                  <input
                    value={editForm.decisionBasis}
                    onChange={(e) => setEditForm((f) => ({ ...f, decisionBasis: e.target.value }))}
                    placeholder="VD: QĐ số 120/QĐ-UBND ngày..."
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-blue-950 mb-1">Ghi chú quá trình công tác</label>
                  <input
                    value={editForm.note}
                    onChange={(e) => setEditForm((f) => ({ ...f, note: e.target.value }))}
                    placeholder="Ghi chú thay đổi vị trí công tác..."
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              {/* Work / Position History Timeline */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-blue-700" />
                  Lịch sử quá trình công tác & thay đổi chức vụ ({(editingStaff.workHistory || []).length})
                </div>
                {(editingStaff.workHistory || []).length === 0 ? (
                  <p className="text-[11px] text-slate-500">Chưa có biến động chức vụ/tổ công tác nào được ghi nhận.</p>
                ) : (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {(editingStaff.workHistory || []).map((wh) => (
                      <div key={wh.id} className="rounded-lg bg-white border border-slate-200 p-2 text-[11px]">
                        <div className="flex justify-between font-bold text-slate-800">
                          <span>{wh.changeType}</span>
                          <span className="font-mono text-slate-500">{wh.eventDate}</span>
                        </div>
                        <div className="text-slate-600">
                          {wh.previousPosition !== wh.newPosition && (
                            <span>Chức vụ: {wh.previousPosition} → <strong>{wh.newPosition}</strong> · </span>
                          )}
                          {wh.previousTeam !== wh.newTeam && (
                            <span>Tổ: {wh.previousTeam} → <strong>{wh.newTeam}</strong> · </span>
                          )}
                          {wh.decisionBasis && <span>Căn cứ: {wh.decisionBasis} · </span>}
                          <span>Thực hiện: {wh.performedBy}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#123675] hover:bg-[#0d2a5c] text-white font-extrabold cursor-pointer"
                >
                  Lưu cập nhật & Ghi lịch sử
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Staff <-> Party Status Toggle Modal (Section II) */}
      {partyToggleTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận thay đổi tình trạng Đảng"
        >
          <form
            onSubmit={handleConfirmPartyToggle}
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden text-xs"
          >
            <div className="px-5 py-4 bg-rose-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-extrabold uppercase">
                <Shield className="w-4 h-4" />
                {partyToggleTarget.nextIsParty
                  ? 'Xác nhận liên kết Đảng viên'
                  : 'Xác nhận thay đổi tình trạng Đảng'}
              </div>
              <button
                type="button"
                onClick={() => setPartyToggleTarget(null)}
                aria-label="Đóng hộp thoại"
                className="p-1 rounded hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="font-bold text-slate-900">{partyToggleTarget.staff.fullName}</div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  Mã NS: <strong>{partyToggleTarget.staff.staffCode}</strong> · Chức vụ chuyên môn:{' '}
                  <strong>{partyToggleTarget.staff.position}</strong> ({partyToggleTarget.staff.teamName})
                </div>
              </div>

              {partyToggleTarget.nextIsParty ? (
                <>
                  <p className="text-slate-700 leading-relaxed">
                    Xác nhận đưa nhân sự này vào danh sách <strong>Đảng bộ Trường Tiểu học Hoài Nhơn</strong>. Hệ thống sẽ tự động lấy họ tên, ngày sinh, giới tính, chức vụ chuyên môn và liên hệ từ hồ sơ nhân sự hiện có (không tạo trùng lặp).
                  </p>
                  {(data.partyBranches || []).filter((b) => b.branchStatus !== 'Đã kết thúc').length > 0 && (
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Chi bộ sinh hoạt ban đầu</label>
                      <select
                        value={partyToggleBranchId}
                        onChange={(e) => setPartyToggleBranchId(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        {(data.partyBranches || [])
                          .filter((b) => b.branchStatus !== 'Đã kết thúc' && b.status !== 'ended')
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Ghi chú / Quyết định (tùy chọn)</label>
                    <input
                      value={partyToggleReason}
                      onChange={(e) => setPartyToggleReason(e.target.value)}
                      placeholder="VD: Kết nạp Đảng theo QĐ số..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
                    <strong>Lưu ý bảo toàn dữ liệu:</strong> Chuyển sang <em>Không phải đảng viên</em> sẽ ẩn nhân sự khỏi danh sách đảng viên đang sinh hoạt, <strong>KHÔNG xóa hồ sơ nhân sự</strong> và <strong>KHÔNG xóa lịch sử Đảng</strong> trước đây.
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Lý do thay đổi tình trạng Đảng *
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={partyToggleReason}
                      onChange={(e) => setPartyToggleReason(e.target.value)}
                      placeholder="Nhập lý do cụ thể (VD: Điều chỉnh rà soát danh sách / Chuyển sinh hoạt ngoài Đảng bộ...)"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setPartyToggleTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-semibold text-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={partyToggleBusy}
                  className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-60 font-bold text-white cursor-pointer"
                >
                  {partyToggleBusy ? 'Đang lưu...' : 'Xác nhận cập nhật'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {showDemoAuditModal && (
        <DemoAccountsAuditModal onClose={() => setShowDemoAuditModal(false)} />
      )}
    </div>
  );
}
