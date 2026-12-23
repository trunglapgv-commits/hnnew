import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Bell,
  Building2,
  DatabaseBackup,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  Megaphone,
  Network,
  Paperclip,
  Plus,
  Printer,
  Search,
  Shield,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AnnouncementCategory, PartyBranch, PartyMeeting, PartyMember } from '../types/school';
import { useSchool, type PartyTabId } from '../context/SchoolContext';
import {
  exportOfficialWordReport,
  exportRowsToExcel,
  printOfficialSchoolReport,
} from '../utils/exportUtils';
import {
  PARTY_POSITION_CATALOG,
  computeBellNotifications,
  computePartyOverviewStats,
  isPartyCommitteeMemberPosition,
  isPartyProfileComplete,
  normalizePartyPositions,
} from '../utils/schoolLogic';
import {
  LinkStaffToPartyModal,
  PartyBranchEditModal,
  PartyCommitteeEditModal,
  PartyMemberDetailModal,
} from '../components/PartyModals';

type ReportTemplateId =
  | 'all_party'
  | 'by_branch'
  | 'committee_leaders'
  | 'official_members'
  | 'reserve_members'
  | 'member_events'
  | 'position_history'
  | 'org_transfer_history';

const REPORT_TEMPLATES: { id: ReportTemplateId; label: string; isMemberList: boolean }[] = [
  { id: 'all_party', label: '1. Danh sách toàn Đảng bộ', isMemberList: true },
  { id: 'by_branch', label: '2. Danh sách theo từng Chi bộ', isMemberList: true },
  { id: 'committee_leaders', label: '3. Danh sách Cấp ủy (Đảng ủy & Chi ủy)', isMemberList: true },
  { id: 'official_members', label: '4. Danh sách Đảng viên chính thức', isMemberList: true },
  { id: 'reserve_members', label: '5. Danh sách Đảng viên dự bị', isMemberList: true },
  { id: 'member_events', label: '6. Báo cáo biến động đảng viên', isMemberList: false },
  { id: 'position_history', label: '7. Báo cáo thay đổi chức vụ Đảng', isMemberList: false },
  { id: 'org_transfer_history', label: '8. Báo cáo lịch sử tổ chức & chuyển sinh hoạt', isMemberList: false },
];

type ExportFieldKey =
  | 'recordCode'
  | 'fullName'
  | 'dob'
  | 'professionalPosition'
  | 'cccd'
  | 'partyCardNumber'
  | 'partyPosition'
  | 'branchName'
  | 'joinPartyDate'
  | 'officialDate'
  | 'memberType'
  | 'qualification'
  | 'partyStatus';

const EXPORT_FIELD_OPTIONS: { key: ExportFieldKey; label: string; defaultOn: boolean }[] = [
  { key: 'recordCode', label: 'Mã hồ sơ', defaultOn: true },
  { key: 'fullName', label: 'Họ và tên', defaultOn: true },
  { key: 'dob', label: 'Ngày sinh', defaultOn: true },
  { key: 'professionalPosition', label: 'Chức vụ chuyên môn', defaultOn: true },
  { key: 'partyPosition', label: 'Chức vụ Đảng', defaultOn: true },
  { key: 'branchName', label: 'Chi bộ', defaultOn: true },
  { key: 'joinPartyDate', label: 'Ngày vào Đảng', defaultOn: true },
  { key: 'officialDate', label: 'Ngày chính thức', defaultOn: true },
  { key: 'memberType', label: 'Phân loại (CT/DB)', defaultOn: true },
  { key: 'partyStatus', label: 'Trạng thái', defaultOn: true },
  { key: 'qualification', label: 'Trình độ LLCT', defaultOn: false },
  { key: 'partyCardNumber', label: 'Số thẻ Đảng', defaultOn: false },
  { key: 'cccd', label: 'Số định danh (CCCD)', defaultOn: false },
];

function formatDateVi(iso?: string): string {
  if (!iso || !iso.trim()) return 'Chưa cập nhật';
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function PartyModule({
  onOpenPublish,
}: {
  onOpenPublish?: (cat: AnnouncementCategory) => void;
}) {
  const {
    currentUser,
    data,
    permissions,
    partyPermissions,
    selectedSchoolYear,
    partyTab,
    setPartyTab,
    setAnnouncementListCategory,
    openAdminTab,
    addPartyMeeting,
    fetchPartyExportCccdMap,
    createManualBackup,
    getProtectedFileUrl,
    showToast,
  } = useSchool();

  const staffById = useMemo(() => new Map(data.staff.map((s) => [s.id, s])), [data.staff]);

  const partyPendingCount = useMemo(
    () =>
      computeBellNotifications(data.announcements, data.users, data.readReceipts, currentUser)
        .byDepartment.party.pendingCount,
    [data.announcements, data.users, data.readReceipts, currentUser]
  );

  const stats = useMemo(
    () => computePartyOverviewStats(data.partyMembers || [], data.partyBranches || []),
    [data.partyMembers, data.partyBranches]
  );

  const activeBranches = useMemo(
    () => (data.partyBranches || []).filter((b) => b.branchStatus !== 'Đã kết thúc' && b.status !== 'ended'),
    [data.partyBranches]
  );
  const endedBranches = useMemo(
    () => (data.partyBranches || []).filter((b) => b.branchStatus === 'Đã kết thúc' || b.status === 'ended'),
    [data.partyBranches]
  );

  // Modals & Interactive Org Selection State
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [showCommitteeEdit, setShowCommitteeEdit] = useState(false);
  const [editingBranch, setEditingBranch] = useState<PartyBranch | null | 'NEW'>(null);
  const [showLinkStaff, setShowLinkStaff] = useState(false);
  const [selectedOrgBranchId, setSelectedOrgBranchId] = useState<string | null>(null);

  // Member list filters (Section VII.2)
  const [memberSearch, setMemberSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [positionFilter, setPositionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<
    'ACTIVE' | 'OFFICIAL' | 'RESERVE' | 'INCOMPLETE' | 'INACTIVE' | 'ALL'
  >('ACTIVE');

  // History filters (Section VI & VII.4)
  const [historySubTab, setHistorySubTab] = useState<'positions' | 'transfers' | 'events'>('events');
  const [historyMemberFilter, setHistoryMemberFilter] = useState('ALL');
  const [historyFromDate, setHistoryFromDate] = useState('');
  const [historyToDate, setHistoryToDate] = useState('');
  const [historySearch, setHistorySearch] = useState('');

  // Meetings form
  const [meetTitle, setMeetTitle] = useState('');
  const [meetType, setMeetType] = useState<PartyMeeting['meetingType']>('Sinh hoạt định kỳ');
  const [meetBranchId, setMeetBranchId] = useState(() => activeBranches[0]?.id || 'pb-1');
  const [meetDate, setMeetDate] = useState(new Date().toISOString().slice(0, 10));
  const [meetSummary, setMeetSummary] = useState('');

  // Reports & Export (Section IX)
  const [reportTemplate, setReportTemplate] = useState<ReportTemplateId>('all_party');
  const [reportBranchId, setReportBranchId] = useState(() => activeBranches[0]?.id || '');
  const [selectedFields, setSelectedFields] = useState<ExportFieldKey[]>(() =>
    EXPORT_FIELD_OPTIONS.filter((f) => f.defaultOn).map((f) => f.key)
  );
  const [includeFullCccd, setIncludeFullCccd] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [backingUp, setBackingUp] = useState(false);

  if (!partyPermissions.canAccessParty) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-10 text-center max-w-xl mx-auto my-8">
        <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-700 mx-auto flex items-center justify-center">
          <Lock className="w-7 h-7" />
        </div>
        <h1 className="mt-4 text-lg font-extrabold text-slate-900">
          Khu vực bảo mật riêng – Đảng bộ Trường Tiểu học Hoài Nhơn
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Dữ liệu hồ sơ đảng viên, chi bộ, nghị quyết và thông báo Đảng chỉ hiển thị với tài khoản
          Đảng viên hoặc Cấp ủy được phân quyền.
        </p>
      </div>
    );
  }

  const selectedMember = selectedMemberId
    ? (data.partyMembers || []).find((m) => m.id === selectedMemberId) || null
    : null;

  // Filtered members list respecting branch RBAC scoping
  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return (data.partyMembers || []).filter((m) => {
      const isActive = m.isActivePartyMember !== false;
      if (statusFilter === 'ACTIVE' && !isActive) return false;
      if (statusFilter === 'OFFICIAL' && (!isActive || m.memberType !== 'Chính thức')) return false;
      if (statusFilter === 'RESERVE' && (!isActive || m.memberType !== 'Dự bị')) return false;
      if (statusFilter === 'INCOMPLETE' && (!isActive || isPartyProfileComplete(m))) return false;
      if (statusFilter === 'INACTIVE' && isActive) return false;

      if (branchFilter !== 'ALL' && m.branchId !== branchFilter) return false;
      if (positionFilter !== 'ALL') {
        const list = normalizePartyPositions(m);
        if (!list.includes(positionFilter as (typeof PARTY_POSITION_CATALOG)[number])) return false;
      }
      if (q) {
        const st = m.staffId ? staffById.get(m.staffId) : undefined;
        const hay = `${m.fullName} ${m.recordCode} ${m.partyPosition} ${m.branchName} ${st?.position || ''} ${st?.staffCode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.partyMembers, statusFilter, branchFilter, positionFilter, memberSearch, staffById]);

  const inDateRange = (isoDate?: string) => {
    if (!isoDate) return true;
    const d = isoDate.slice(0, 10);
    if (historyFromDate && d < historyFromDate) return false;
    if (historyToDate && d > historyToDate) return false;
    return true;
  };

  const filteredPosHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return (data.partyPositionHistory || []).filter((item) => {
      if (!inDateRange(item.startDate)) return false;
      if (historyMemberFilter !== 'ALL') {
        const target = (data.partyMembers || []).find((m) => m.id === historyMemberFilter);
        if (
          target &&
          item.newStaffId !== target.staffId &&
          item.previousStaffId !== target.staffId &&
          item.newHolderName !== target.fullName &&
          item.previousHolderName !== target.fullName
        ) {
          return false;
        }
      }
      if (q) {
        const hay = `${item.previousHolderName} ${item.newHolderName} ${item.previousPosition} ${item.newPosition} ${item.branchName || ''} ${item.decisionNumber || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.partyPositionHistory, data.partyMembers, historyMemberFilter, historyFromDate, historyToDate, historySearch]);

  const filteredTransferHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return (data.partyTransferHistory || []).filter((item) => {
      if (!inDateRange(item.transferOutDate)) return false;
      if (historyMemberFilter !== 'ALL' && item.partyMemberId !== historyMemberFilter) return false;
      if (q) {
        const hay = `${item.memberName} ${item.fromBranchName} ${item.toBranchName} ${item.reason} ${item.performedByName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.partyTransferHistory, historyMemberFilter, historyFromDate, historyToDate, historySearch]);

  const filteredChangeEvents = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return (data.partyChangeEvents || []).filter((item) => {
      if (!inDateRange(item.eventDate)) return false;
      if (historyMemberFilter !== 'ALL' && item.partyMemberId !== historyMemberFilter) return false;
      if (q) {
        const hay = `${item.eventType} ${item.memberName} ${item.summary} ${item.performedByName} ${item.beforeData || ''} ${item.afterData || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.partyChangeEvents, historyMemberFilter, historyFromDate, historyToDate, historySearch]);

  const handleAddMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetTitle.trim()) return;
    const br = activeBranches.find((b) => b.id === meetBranchId) || activeBranches[0];
    if (!br) return;
    await addPartyMeeting({
      branchId: br.id,
      branchName: br.name,
      meetingType: meetType,
      title: meetTitle.trim(),
      date: meetDate,
      resolutionSummary: meetSummary.trim(),
      evaluationResult: 'Đã ban hành và lưu trữ bảo mật',
      status: 'Hoàn thành',
    });
    setMeetTitle('');
    setMeetSummary('');
  };

  const toggleExportField = (key: ExportFieldKey) => {
    setSelectedFields((prev) =>
      prev.includes(key) ? (prev.length > 1 ? prev.filter((k) => k !== key) : prev) : [...prev, key]
    );
  };

  // Build Report Dataset for Excel / Word / PDF (Section IX)
  const executeReportExport = async (format: 'excel' | 'word' | 'pdf') => {
    if (!partyPermissions.canExportReports) {
      showToast('error', 'Tài khoản của bạn không có quyền xuất báo cáo Đảng bộ.');
      return;
    }

    setExporting(true);
    try {
      const tpl = REPORT_TEMPLATES.find((t) => t.id === reportTemplate)!;
      const activeMembers = (data.partyMembers || []).filter((m) => m.isActivePartyMember !== false);

      let title = tpl.label.replace(/^\d+\.\s*/, '').toUpperCase();
      let subtitle = `${data.partyCommittee.name} · ${data.partyCommittee.term}`;
      let headers: string[] = [];
      let rows: (string | number)[][] = [];
      let excelRows: Record<string, string | number>[] = [];

      if (tpl.isMemberList) {
        let list = activeMembers;
        if (reportTemplate === 'by_branch') {
          const br = (data.partyBranches || []).find((b) => b.id === reportBranchId);
          list = activeMembers.filter((m) => !reportBranchId || m.branchId === reportBranchId);
          if (br) subtitle = `${br.name} · ${data.partyCommittee.name}`;
        } else if (reportTemplate === 'committee_leaders') {
          list = activeMembers.filter((m) => isPartyCommitteeMemberPosition(m));
        } else if (reportTemplate === 'official_members') {
          list = activeMembers.filter((m) => m.memberType === 'Chính thức');
        } else if (reportTemplate === 'reserve_members') {
          list = activeMembers.filter((m) => m.memberType === 'Dự bị');
        }

        // Branch-scoped users only export their allowed branches
        if (!partyPermissions.canViewAllBranchesManagement) {
          list = list.filter((m) => partyPermissions.canViewBranchManagement(m.branchId));
        }

        let cccdMap: Record<string, string> = {};
        if (selectedFields.includes('cccd') && includeFullCccd && partyPermissions.canExportFullCccd) {
          const res = await fetchPartyExportCccdMap(
            list.map((m) => m.id),
            `${title} (${format.toUpperCase()})`
          );
          if (res.ok && res.cccdMap) cccdMap = res.cccdMap;
        }

        const fieldDefs = EXPORT_FIELD_OPTIONS.filter((f) => selectedFields.includes(f.key));
        headers = ['STT', ...fieldDefs.map((f) => f.label)];

        rows = list.map((m, idx) => {
          const st = m.staffId ? staffById.get(m.staffId) : undefined;
          const values = fieldDefs.map((f) => {
            switch (f.key) {
              case 'recordCode':
                return m.recordCode;
              case 'fullName':
                return m.fullName;
              case 'dob':
                return formatDateVi(st?.dob || m.dob);
              case 'professionalPosition':
                return st?.position || '—';
              case 'cccd':
                return includeFullCccd && partyPermissions.canExportFullCccd
                  ? cccdMap[m.id] || m.cccdMasked || 'Chưa cập nhật'
                  : m.cccdMasked || 'Chưa cập nhật';
              case 'partyCardNumber':
                return m.partyCardNumber || 'Chưa cập nhật';
              case 'partyPosition':
                return m.partyPosition || 'Đảng viên';
              case 'branchName':
                return m.branchName;
              case 'joinPartyDate':
                return formatDateVi(m.joinPartyDate);
              case 'officialDate':
                return formatDateVi(m.officialDate);
              case 'memberType':
                return m.memberType;
              case 'qualification':
                return m.qualification || '—';
              case 'partyStatus':
                return m.partyStatus || m.status || 'Đang sinh hoạt';
            }
          });
          return [idx + 1, ...values];
        });

        excelRows = rows.map((r) => {
          const obj: Record<string, string | number> = {};
          headers.forEach((h, i) => {
            obj[h] = r[i];
          });
          return obj;
        });
      } else if (reportTemplate === 'member_events') {
        headers = ['STT', 'Ngày', 'Loại biến động', 'Đảng viên / Đối tượng', 'Chi bộ', 'Nội dung', 'Người thực hiện'];
        rows = (data.partyChangeEvents || []).map((ev, i) => [
          i + 1,
          formatDateVi(ev.eventDate),
          ev.eventType,
          ev.memberName,
          ev.branchName || 'Đảng bộ',
          ev.summary,
          ev.performedByName,
        ]);
        excelRows = rows.map((r) =>
          Object.fromEntries(headers.map((h, i) => [h, r[i]]))
        );
      } else if (reportTemplate === 'position_history') {
        headers = ['STT', 'Cấp', 'Chi bộ', 'Người cũ', 'Chức vụ cũ', 'Người mới', 'Chức vụ mới', 'Ngày hiệu lực', 'Số QĐ', 'Người cập nhật'];
        rows = (data.partyPositionHistory || []).map((ph, i) => [
          i + 1,
          ph.scopeLevel,
          ph.branchName || 'Đảng bộ',
          ph.previousHolderName,
          ph.previousPosition,
          ph.newHolderName,
          ph.newPosition,
          formatDateVi(ph.startDate),
          ph.decisionNumber || '—',
          ph.updatedByName,
        ]);
        excelRows = rows.map((r) =>
          Object.fromEntries(headers.map((h, i) => [h, r[i]]))
        );
      } else {
        headers = ['STT', 'Đảng viên', 'Chi bộ cũ', 'Chi bộ / Nơi chuyển đến', 'Ngày chuyển đi', 'Ngày chuyển đến', 'Lý do', 'Người thực hiện'];
        rows = (data.partyTransferHistory || []).map((tr, i) => [
          i + 1,
          tr.memberName,
          tr.fromBranchName,
          tr.toBranchName,
          formatDateVi(tr.transferOutDate),
          formatDateVi(tr.transferInDate),
          tr.reason,
          tr.performedByName,
        ]);
        excelRows = rows.map((r) =>
          Object.fromEntries(headers.map((h, i) => [h, r[i]]))
        );
      }

      const fileSlug = `DangBo_${reportTemplate}_${new Date().toISOString().slice(0, 10)}`;
      const summaryItems = [
        { label: 'Tổng đảng viên', value: stats.totalMembers },
        { label: 'Chính thức', value: stats.officialCount },
        { label: 'Dự bị', value: stats.reserveCount },
        { label: 'Chi bộ trực thuộc', value: stats.activeBranchesCount },
        { label: 'Số dòng báo cáo', value: rows.length },
      ];

      if (format === 'excel') {
        exportRowsToExcel(
          excelRows.length > 0 ? excelRows : [{ 'Thông báo': 'Chưa có dữ liệu theo điều kiện lọc' }],
          'BaoCao_DangBo',
          `${fileSlug}.xlsx`
        );
        showToast('success', `Đã xuất tệp Excel "${fileSlug}.xlsx".`);
      } else if (format === 'word') {
        exportOfficialWordReport({
          title,
          subtitle,
          schoolYear: selectedSchoolYear,
          headers,
          rows,
          summaryItems,
          fileName: `${fileSlug}.doc`,
        });
        showToast('success', `Đã xuất tệp Word "${fileSlug}.doc".`);
      } else {
        printOfficialSchoolReport({
          title,
          subtitle: `${subtitle} (Tài liệu nội bộ Đảng bộ)`,
          schoolYear: selectedSchoolYear,
          headers,
          rows,
          summaryItems,
          footerNote: 'Tài liệu nội bộ Đảng bộ Trường Tiểu học Hoài Nhơn — Bảo mật theo phân quyền.',
        });
      }
    } finally {
      setExporting(false);
    }
  };

  const handleQuickBackup = async () => {
    setBackingUp(true);
    try {
      await createManualBackup('Sao lưu an toàn từ Phân hệ Đảng bộ');
    } finally {
      setBackingUp(false);
    }
  };

  const selectedOrgBranch = selectedOrgBranchId
    ? (data.partyBranches || []).find((b) => b.id === selectedOrgBranchId) || null
    : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-rose-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-rose-700 to-red-800 flex items-center justify-center text-white shadow-sm shrink-0">
            <Shield className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-rose-700">
              <span>{data.partyCommittee.term}</span>
              <span>·</span>
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800">
                Quyền hiện tại: {partyPermissions.partyRoleBadge}
              </span>
              {!partyPermissions.canViewAllBranchesManagement && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">
                  Phạm vi: Chi bộ được phân công
                </span>
              )}
            </div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 truncate mt-0.5">
              06. {data.partyCommittee.name}
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Bí thư: <strong>{data.partyCommittee.secretaryName}</strong> · Phó Bí thư:{' '}
              <strong>{data.partyCommittee.viceSecretaryName}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAnnouncementListCategory('party')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            Thông báo Đảng
            {partyPendingCount > 0 && (
              <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                {partyPendingCount}
              </span>
            )}
          </button>

          {partyPermissions.canManagePartyBackups && (
            <button
              type="button"
              disabled={backingUp}
              onClick={handleQuickBackup}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer"
            >
              <DatabaseBackup className="w-3.5 h-3.5 text-blue-700" />
              {backingUp ? 'Đang sao lưu...' : 'Sao lưu ngay'}
            </button>
          )}

          {permissions.canManageParty && onOpenPublish && (
            <button
              type="button"
              onClick={() => onOpenPublish('party')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer shadow-xs"
            >
              <Megaphone className="w-3.5 h-3.5" />
              Đăng Thông báo Đảng
            </button>
          )}
        </div>
      </div>

      {/* 6-Card Statistics Strip (Section VII.1) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-rose-200/80 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500">Tổng số Đảng viên</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-rose-800">{stats.totalMembers}</div>
          <div className="text-[10px] text-slate-400">Liên kết từ {data.staff.length} nhân sự</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500">Đảng viên chính thức</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-emerald-700">{stats.officialCount}</div>
          <div className="text-[10px] text-slate-400">Đang sinh hoạt</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500">Đảng viên dự bị</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-amber-700">{stats.reserveCount}</div>
          <div className="text-[10px] text-slate-400">Đang theo dõi</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500">Chi bộ trực thuộc</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-blue-800">{stats.activeBranchesCount}</div>
          <div className="text-[10px] text-slate-400">Đang hoạt động</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500">Số Cấp ủy viên</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-purple-800">{stats.committeeLeadersCount}</div>
          <div className="text-[10px] text-slate-400">Đảng ủy & Chi ủy</div>
        </div>
        <button
          type="button"
          onClick={() => {
            setStatusFilter('INCOMPLETE');
            setPartyTab('members');
          }}
          className="text-left bg-amber-50/70 hover:bg-amber-100/70 border border-amber-200 rounded-xl p-3.5 transition-colors cursor-pointer"
        >
          <div className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5 text-amber-700" />
            Chưa cập nhật đủ HS
          </div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-amber-800">
            {stats.incompleteProfileCount}
          </div>
          <div className="text-[10px] text-amber-800/80">Nhấn để rà soát ngay →</div>
        </button>
      </div>

      {/* Main Party Sub-tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/80 rounded-xl w-full sm:w-fit">
        {(
          [
            { id: 'overview', label: 'Sơ đồ & Cơ cấu Đảng bộ', icon: Network },
            { id: 'members', label: `Hồ sơ Đảng viên (${stats.totalMembers})`, icon: Users },
            {
              id: 'history',
              label: `Lịch sử & Biến động (${(data.partyChangeEvents || []).length + (data.partyPositionHistory || []).length + (data.partyTransferHistory || []).length})`,
              icon: History,
            },
            { id: 'meetings', label: `Sinh hoạt & Nghị quyết (${data.partyMeetings.length})`, icon: FileText },
            { id: 'reports', label: 'Báo cáo & Xuất dữ liệu', icon: FileSpreadsheet },
          ] as { id: PartyTabId; label: string; icon: React.ComponentType<{ className?: string }> }[]
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setPartyTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                partyTab === t.id
                  ? 'bg-white text-rose-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: TỔNG QUAN & SƠ ĐỒ TỔ CHỨC ĐẢNG BỘ (Section IV & VII.3)       */}
      {/* =================================================================== */}
      {partyTab === 'overview' && (
        <div className="space-y-5">
          {/* Top Org Chart Node: ĐẢNG BỘ NHÀ TRƯỜNG */}
          <div className="bg-white border-2 border-rose-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-100 pb-3">
              <div>
                <span className="inline-block rounded-full bg-rose-700 px-3 py-0.5 text-[10px] font-extrabold uppercase text-white">
                  Sơ đồ tổ chức trực quan
                </span>
                <h2 className="text-base font-extrabold text-rose-900 mt-1">
                  {data.partyCommittee.name}
                </h2>
                <p className="text-xs text-slate-600">{data.partyCommittee.workProgram}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {partyPermissions.canManagePartyStructure && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowCommitteeEdit(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Kiện toàn Ban chấp hành Đảng bộ
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingBranch('NEW')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm Chi bộ trực thuộc
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Committee Leadership Cards (Clickable) */}
            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <div
                onClick={() => {
                  if (data.partyCommittee.secretaryStaffId) {
                    const pm = data.partyMembers.find((m) => m.staffId === data.partyCommittee.secretaryStaffId);
                    if (pm) setSelectedMemberId(pm.id);
                  } else if (partyPermissions.canManagePartyStructure) {
                    setShowCommitteeEdit(true);
                  }
                }}
                className="rounded-xl border-2 border-rose-300 bg-gradient-to-br from-rose-50 to-white p-4 cursor-pointer hover:shadow-md transition-all"
              >
                <div className="text-[10px] font-extrabold uppercase text-rose-700">1. Bí thư Đảng bộ</div>
                <div className="mt-1 text-sm font-extrabold text-slate-900">
                  {data.partyCommittee.secretaryName}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {data.partyCommittee.secretaryStaffId
                    ? `Chức vụ CM: ${staffById.get(data.partyCommittee.secretaryStaffId)?.position || '—'}`
                    : 'Gợi ý: Hiệu trưởng (cần xác nhận QĐ)'}
                </div>
              </div>

              <div
                onClick={() => {
                  if (data.partyCommittee.viceSecretaryStaffId) {
                    const pm = data.partyMembers.find((m) => m.staffId === data.partyCommittee.viceSecretaryStaffId);
                    if (pm) setSelectedMemberId(pm.id);
                  } else if (partyPermissions.canManagePartyStructure) {
                    setShowCommitteeEdit(true);
                  }
                }}
                className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 cursor-pointer hover:shadow-md transition-all"
              >
                <div className="text-[10px] font-extrabold uppercase text-rose-700">2. Phó Bí thư Đảng bộ</div>
                <div className="mt-1 text-sm font-extrabold text-slate-900">
                  {data.partyCommittee.viceSecretaryName}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {data.partyCommittee.viceSecretaryStaffId
                    ? `Chức vụ CM: ${staffById.get(data.partyCommittee.viceSecretaryStaffId)?.position || '—'}`
                    : 'Gợi ý: Phó Hiệu trưởng (cần xác nhận QĐ)'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-[10px] font-extrabold uppercase text-slate-600">
                  3. Ủy viên Đảng bộ ({data.partyCommittee.committeeMembers.length})
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {data.partyCommittee.committeeMembers.length > 0 ? (
                    data.partyCommittee.committeeMembers.map((name, idx) => (
                      <span
                        key={`${name}-${idx}`}
                        className="rounded-full bg-white border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-900"
                      >
                        {name}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] text-slate-500 italic">
                      Chưa phân công Ủy viên Đảng bộ
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Connector Visual Line */}
            <div className="flex justify-center py-1" aria-hidden="true">
              <div className="w-0.5 h-6 bg-rose-300" />
            </div>

            {/* Sub-level: Active Chi bộ trực thuộc */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeBranches.map((br) => {
                const branchMembers = (data.partyMembers || []).filter(
                  (m) => m.branchId === br.id && m.isActivePartyMember !== false
                );
                const isSelected = selectedOrgBranchId === br.id;
                const canViewMgmt = partyPermissions.canViewBranchManagement(br.id);
                return (
                  <div
                    key={br.id}
                    className={`rounded-2xl border-2 p-4 text-xs space-y-2.5 transition-all ${
                      isSelected
                        ? 'border-rose-600 bg-rose-50/40 shadow-md'
                        : 'border-slate-200 bg-white hover:border-rose-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedOrgBranchId(isSelected ? null : br.id)}
                        className="text-left min-w-0 cursor-pointer"
                      >
                        <span className="font-mono text-[10px] font-bold text-slate-500">
                          {br.code || 'CHI BỘ'}
                        </span>
                        <h3 className="text-sm font-extrabold text-rose-800 hover:underline">
                          {br.name}
                        </h3>
                      </button>
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-mono font-extrabold text-rose-800 shrink-0">
                        {branchMembers.length} ĐV
                      </span>
                    </div>

                    <div className="space-y-1 pt-2 border-t border-slate-100 text-slate-600">
                      <div>
                        Bí thư Chi bộ: <strong className="text-slate-900">{br.secretaryName}</strong>
                      </div>
                      <div>
                        Phó Bí thư Chi bộ: <strong className="text-slate-900">{br.viceSecretaryName}</strong>
                      </div>
                      <div>
                        Ủy viên Chi bộ:{' '}
                        <strong className="text-slate-900">
                          {br.committeeMemberNames && br.committeeMemberNames.length > 0
                            ? br.committeeMemberNames.join(', ')
                            : br.committeeMemberName || 'Chưa phân công'}
                        </strong>
                      </div>
                      <div>
                        Lịch sinh hoạt: <strong className="text-slate-800">{br.meetingSchedule}</strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setSelectedOrgBranchId(isSelected ? null : br.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {isSelected ? 'Thu gọn DS Đảng viên' : `Xem DS Đảng viên (${branchMembers.length})`}
                      </button>
                      {partyPermissions.canEditBranch(br.id) && (
                        <button
                          type="button"
                          onClick={() => setEditingBranch(br)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-rose-50 text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          Quản lý Chi bộ
                        </button>
                      )}
                      {!canViewMgmt && (
                        <span className="text-[10px] text-slate-400">Chỉ xem cơ cấu chung</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected Branch Drill-down Panel */}
            {selectedOrgBranch && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50/30 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-rose-900">
                      Danh sách Đảng viên trực thuộc: {selectedOrgBranch.name}
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      Nhấn vào từng đồng chí để mở hồ sơ chi tiết (theo phân quyền)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBranchFilter(selectedOrgBranch.id);
                      setPartyTab('members');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-700 text-white font-bold cursor-pointer"
                  >
                    Mở trong bảng Hồ sơ →
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {(data.partyMembers || [])
                    .filter((m) => m.branchId === selectedOrgBranch.id && m.isActivePartyMember !== false)
                    .map((m) => {
                      const st = m.staffId ? staffById.get(m.staffId) : undefined;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSelectedMemberId(m.id)}
                          className="text-left rounded-xl border border-slate-200 bg-white hover:border-rose-400 p-3 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-slate-900 truncate">{m.fullName}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                m.memberType === 'Chính thức'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {m.memberType}
                            </span>
                          </div>
                          <div className="text-[11px] text-rose-800 font-semibold mt-0.5">
                            CV Đảng: {m.partyPosition}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            CV Chuyên môn: {st?.position || '—'}
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Ended / Archived Branches (History Preserved) */}
            {endedBranches.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                <div className="font-bold text-slate-700">
                  Chi bộ đã kết thúc hoạt động (lưu trữ lịch sử – {endedBranches.length})
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {endedBranches.map((br) => (
                    <div key={br.id} className="rounded-lg border border-slate-200 bg-white p-3">
                      <div className="font-bold text-slate-700">{br.name}</div>
                      <div className="text-[11px] text-slate-500">
                        Kết thúc ngày: {formatDateVi(br.endedDate)} · Lý do: {br.endReason || '—'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: QUẢN LÝ HỒ SƠ ĐẢNG VIÊN (Section V & VII.2)                  */}
      {/* =================================================================== */}
      {partyTab === 'members' && (
        <div className="space-y-4">
          {/* Toolbar & Filters */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-600">
                Danh sách liên kết trực tiếp từ <strong>Hồ sơ Giáo viên & Nhân viên</strong> bằng ID duy nhất. Chức vụ chuyên môn và chức vụ Đảng độc lập hoàn toàn.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {partyPermissions.canChangePartyStatus && (
                  <button
                    type="button"
                    onClick={() => setShowLinkStaff(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Thêm Đảng viên từ DS Nhân sự
                  </button>
                )}
                {partyPermissions.canExportReports && (
                  <button
                    type="button"
                    onClick={() => {
                      setReportTemplate('all_party');
                      void executeReportExport('excel');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Xuất Excel nhanh
                  </button>
                )}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Tìm theo họ tên, mã HS, chức vụ..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <select
                aria-label="Lọc theo Chi bộ"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">Tất cả Chi bộ</option>
                {(data.partyBranches || []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Lọc theo chức vụ Đảng"
                value={positionFilter}
                onChange={(e) => setPositionFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">Tất cả chức vụ Đảng</option>
                {PARTY_POSITION_CATALOG.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <select
                aria-label="Lọc theo tình trạng đảng viên"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as 'ACTIVE' | 'OFFICIAL' | 'RESERVE' | 'INCOMPLETE' | 'INACTIVE' | 'ALL'
                  )
                }
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ACTIVE">Đang sinh hoạt ({stats.totalMembers})</option>
                <option value="OFFICIAL">Đảng viên chính thức ({stats.officialCount})</option>
                <option value="RESERVE">Đảng viên dự bị ({stats.reserveCount})</option>
                <option value="INCOMPLETE">Chưa cập nhật đủ hồ sơ ({stats.incompleteProfileCount})</option>
                <option value="INACTIVE">Đã ngừng SH / Lưu lịch sử ({stats.inactiveHistoryCount})</option>
                <option value="ALL">Tất cả bản ghi ({(data.partyMembers || []).length})</option>
              </select>
            </div>
          </div>

          {/* Exact Required Table Columns (Section V) */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-rose-50/80 border-b border-rose-200 text-left text-slate-700">
                  <tr>
                    <th className="py-3 px-3 font-bold w-10">STT</th>
                    <th className="py-3 px-3 font-bold">Họ và tên</th>
                    <th className="py-3 px-3 font-bold">Ngày sinh</th>
                    <th className="py-3 px-3 font-bold">Chức vụ chuyên môn</th>
                    <th className="py-3 px-3 font-bold">Số định danh</th>
                    <th className="py-3 px-3 font-bold">Chức vụ Đảng</th>
                    <th className="py-3 px-3 font-bold">Chi bộ</th>
                    <th className="py-3 px-3 font-bold">Ngày vào Đảng</th>
                    <th className="py-3 px-3 font-bold">Trạng thái</th>
                    <th className="py-3 px-3 font-bold text-right">Hồ sơ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMembers.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-slate-500">
                        Không tìm thấy hồ sơ Đảng viên nào theo bộ lọc hiện tại.
                      </td>
                    </tr>
                  ) : (
                    filteredMembers.map((m, idx) => {
                      const st = m.staffId ? staffById.get(m.staffId) : undefined;
                      const complete = isPartyProfileComplete(m);
                      return (
                        <tr key={m.id} className="hover:bg-rose-50/30 transition-colors">
                          <td className="py-2.5 px-3 font-mono-num text-slate-500">{idx + 1}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{m.fullName}</div>
                            <div className="text-[10px] font-mono text-slate-500">
                              {m.recordCode}
                              {st ? ` · NS: ${st.staffCode}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                            {formatDateVi(st?.dob || m.dob)}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            <div>{st?.position || '—'}</div>
                            {st?.teamName && (
                              <div className="text-[10px] text-slate-400">{st.teamName}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                            <span
                              className={
                                m.hasCccd
                                  ? 'rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-amber-900 font-semibold'
                                  : 'text-slate-400 italic'
                              }
                            >
                              {m.cccdMasked || 'Chưa cập nhật'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="inline-block rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 font-bold text-rose-900">
                              {m.partyPosition || 'Đảng viên'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{m.branchName}</td>
                          <td className="py-2.5 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                            <div>{formatDateVi(m.joinPartyDate)}</div>
                            <div className="text-[10px] text-slate-400">
                              {m.memberType === 'Chính thức'
                                ? `CT: ${formatDateVi(m.officialDate)}`
                                : 'Dự bị'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                m.isActivePartyMember === false
                                  ? 'bg-slate-200 text-slate-700'
                                  : m.memberType === 'Chính thức'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {m.partyStatus || m.status}
                            </div>
                            {!complete && m.isActivePartyMember !== false && (
                              <div className="text-[10px] text-amber-700 font-semibold mt-0.5">
                                Thiếu thông tin HS
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedMemberId(m.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-800 font-bold cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Chi tiết
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: LỊCH SỬ TỔ CHỨC & BIẾN ĐỘNG ĐẢNG VIÊN (Section VI & VII.4)   */}
      {/* =================================================================== */}
      {partyTab === 'history' && (
        <div className="space-y-4 text-xs">
          {/* Filters */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                {
                  id: 'events' as const,
                  label: `Biến động & Nhật ký hoạt động (${filteredChangeEvents.length})`,
                },
                {
                  id: 'positions' as const,
                  label: `Lịch sử chức vụ Đảng (${filteredPosHistory.length})`,
                },
                {
                  id: 'transfers' as const,
                  label: `Lịch sử chuyển sinh hoạt Đảng (${filteredTransferHistory.length})`,
                },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setHistorySubTab(st.id)}
                  className={`px-3.5 py-2 rounded-lg font-bold border cursor-pointer ${
                    historySubTab === st.id
                      ? 'bg-rose-700 text-white border-rose-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-rose-50'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Tìm kiếm lịch sử, số quyết định..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <select
                aria-label="Lọc lịch sử theo Đảng viên"
                value={historyMemberFilter}
                onChange={(e) => setHistoryMemberFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">Tất cả Đảng viên</option>
                {(data.partyMembers || []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.recordCode})
                  </option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Từ ngày"
                value={historyFromDate}
                onChange={(e) => setHistoryFromDate(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300"
                title="Từ ngày"
              />
              <input
                type="date"
                aria-label="Đến ngày"
                value={historyToDate}
                onChange={(e) => setHistoryToDate(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300"
                title="Đến ngày"
              />
            </div>
          </div>

          {/* Sub-view 1: Position History */}
          {historySubTab === 'positions' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">Cấp / Chi bộ</th>
                      <th className="py-2.5 px-3 font-bold">Người giữ chức vụ cũ</th>
                      <th className="py-2.5 px-3 font-bold">Người thay thế / Chức vụ mới</th>
                      <th className="py-2.5 px-3 font-bold">Hiệu lực / Số QĐ</th>
                      <th className="py-2.5 px-3 font-bold">Người cập nhật</th>
                      <th className="py-2.5 px-3 font-bold">Tệp QĐ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPosHistory.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          Chưa có lịch sử thay đổi chức vụ Đảng nào. Khi kiện toàn Đảng bộ/Chi bộ hoặc đổi chức vụ Đảng viên, hệ thống tự động lưu tại đây.
                        </td>
                      </tr>
                    ) : (
                      filteredPosHistory.map((ph) => (
                        <tr key={ph.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-semibold text-rose-800">
                            {ph.scopeLevel}
                            {ph.branchName ? <div className="text-[11px] text-slate-500">{ph.branchName}</div> : null}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-700">{ph.previousHolderName}</div>
                            <div className="text-[11px] text-slate-500">{ph.previousPosition}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{ph.newHolderName}</div>
                            <div className="text-[11px] text-emerald-700 font-semibold">{ph.newPosition}</div>
                          </td>
                          <td className="py-2.5 px-3 font-mono-num">
                            <div>Từ: {formatDateVi(ph.startDate)}</div>
                            {ph.endDate && <div className="text-[10px] text-slate-500">Kết thúc cũ: {formatDateVi(ph.endDate)}</div>}
                            {ph.decisionNumber && <div className="text-[11px] font-bold text-blue-800">QĐ: {ph.decisionNumber}</div>}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-800">{ph.updatedByName}</div>
                            <div className="text-[10px] text-slate-500">
                              {new Date(ph.updatedAt).toLocaleString('vi-VN')}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            {ph.attachment ? (
                              <a
                                href={getProtectedFileUrl(ph.attachment.url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-blue-700 font-bold hover:underline"
                              >
                                <Paperclip className="w-3 h-3" />
                                Tải QĐ
                              </a>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Sub-view 2: Transfer History */}
          {historySubTab === 'transfers' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">Đảng viên</th>
                      <th className="py-2.5 px-3 font-bold">Chi bộ cũ → Chi bộ mới</th>
                      <th className="py-2.5 px-3 font-bold">Ngày đi / Ngày đến</th>
                      <th className="py-2.5 px-3 font-bold">Lý do chuyển</th>
                      <th className="py-2.5 px-3 font-bold">Người thực hiện</th>
                      <th className="py-2.5 px-3 font-bold">Hồ sơ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTransferHistory.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          Chưa có lịch sử chuyển sinh hoạt Đảng nào. Mở chi tiết Đảng viên → tab Chuyển sinh hoạt Đảng để ghi nhận.
                        </td>
                      </tr>
                    ) : (
                      filteredTransferHistory.map((tr) => (
                        <tr key={tr.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-bold text-slate-900">{tr.memberName}</td>
                          <td className="py-2.5 px-3">
                            <span className="text-slate-600">{tr.fromBranchName}</span>
                            <ArrowRightLeft className="w-3 h-3 inline mx-1.5 text-rose-700" />
                            <strong className="text-rose-800">{tr.toBranchName}</strong>
                          </td>
                          <td className="py-2.5 px-3 font-mono-num">
                            <div>Đi: {formatDateVi(tr.transferOutDate)}</div>
                            {tr.transferInDate && <div>Đến: {formatDateVi(tr.transferInDate)}</div>}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{tr.reason}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold">{tr.performedByName}</div>
                            <div className="text-[10px] text-slate-500">
                              {new Date(tr.performedAt).toLocaleString('vi-VN')}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            {tr.attachment ? (
                              <a
                                href={getProtectedFileUrl(tr.attachment.url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-blue-700 font-bold hover:underline"
                              >
                                <Paperclip className="w-3 h-3" />
                                Xem tệp
                              </a>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Sub-view 3: Member Change Events & Organization Activity Log (Before / After) */}
          {historySubTab === 'events' && (
            <div className="space-y-2.5">
              {filteredChangeEvents.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-500">
                  Chưa có sự kiện biến động hoặc nhật ký hoạt động nào trong giai đoạn này.
                </div>
              ) : (
                filteredChangeEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-extrabold text-rose-800">
                          {ev.eventType}
                        </span>
                        <strong className="text-slate-900">{ev.memberName}</strong>
                        {ev.branchName && <span className="text-slate-500">· {ev.branchName}</span>}
                      </div>
                      <span className="font-mono text-slate-500">
                        {formatDateVi(ev.eventDate)} · {new Date(ev.performedAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    <p className="text-slate-800 font-medium">{ev.summary}</p>
                    {(ev.beforeData || ev.afterData) && (
                      <div className="grid sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                        {ev.beforeData && (
                          <div className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-slate-600">
                            <span className="font-bold text-slate-700">Trước:</span> {ev.beforeData}
                          </div>
                        )}
                        {ev.afterData && (
                          <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 px-2.5 py-1.5 text-emerald-900">
                            <span className="font-bold">Sau:</span> {ev.afterData}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                      <span>
                        Người thực hiện: <strong className="text-slate-800">{ev.performedByName}</strong>
                        {ev.decisionNumber ? ` · QĐ số: ${ev.decisionNumber}` : ''}
                      </span>
                      {ev.attachment && (
                        <a
                          href={getProtectedFileUrl(ev.attachment.url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 font-bold hover:underline"
                        >
                          <Paperclip className="w-3 h-3" />
                          {ev.attachment.fileName}
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: SINH HOẠT & NGHỊ QUYẾT (Preserved & Branch-Scoped)           */}
      {/* =================================================================== */}
      {partyTab === 'meetings' && (
        <div className="space-y-4">
          {partyPermissions.canAddMeeting() && (
            <form
              onSubmit={handleAddMeeting}
              className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
            >
              <input
                required
                value={meetTitle}
                onChange={(e) => setMeetTitle(e.target.value)}
                placeholder="Tiêu đề sinh hoạt / nghị quyết *"
                className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
              />
              <select
                value={meetType}
                onChange={(e) => setMeetType(e.target.value as PartyMeeting['meetingType'])}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Sinh hoạt định kỳ">Sinh hoạt định kỳ</option>
                <option value="Sinh hoạt chuyên đề">Sinh hoạt chuyên đề</option>
                <option value="Họp cấp ủy">Họp cấp ủy</option>
                <option value="Phát triển Đảng">Phát triển Đảng</option>
                <option value="Kiểm tra giám sát">Kiểm tra, giám sát</option>
              </select>
              <input
                type="date"
                value={meetDate}
                onChange={(e) => setMeetDate(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-lg"
              />
              <select
                value={meetBranchId}
                onChange={(e) => setMeetBranchId(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {activeBranches
                  .filter((b) => partyPermissions.canAddMeeting(b.id))
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </select>
              <input
                value={meetSummary}
                onChange={(e) => setMeetSummary(e.target.value)}
                placeholder="Nội dung nghị quyết, kết luận kiểm tra giám sát..."
                className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white font-semibold rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Lưu công tác Đảng
              </button>
            </form>
          )}

          <div className="space-y-3">
            {data.partyMeetings.map((mt) => (
              <div key={mt.id} className="bg-white border border-slate-200 rounded-2xl p-5 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-bold text-rose-700">
                    {mt.meetingType} · {mt.branchName}
                  </span>
                  <span className="font-mono-num">{formatDateVi(mt.date)}</span>
                </div>
                <h3 className="text-sm font-bold text-slate-900">{mt.title}</h3>
                <p className="text-slate-600">{mt.resolutionSummary}</p>
                <div className="text-emerald-700 font-medium">{mt.evaluationResult}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 5: BÁO CÁO, XUẤT EXCEL / WORD / PDF & SAO LƯU (Section IX & X)  */}
      {/* =================================================================== */}
      {partyTab === 'reports' && (
        <div className="grid lg:grid-cols-3 gap-5 text-xs">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Báo cáo & Xuất dữ liệu Phân hệ Đảng bộ (Excel / Word / PDF)
              </h2>
              <p className="text-slate-500 mt-0.5">
                Chọn mẫu báo cáo và các trường thông tin cần xuất. Mặc định hệ thống <strong>không xuất CCCD đầy đủ</strong> để đảm bảo bảo mật dữ liệu cá nhân.
              </p>
            </div>

            {/* Template selector */}
            <div className="grid sm:grid-cols-2 gap-2">
              {REPORT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setReportTemplate(tpl.id)}
                  className={`text-left px-3.5 py-2.5 rounded-xl border-2 font-bold transition-all cursor-pointer ${
                    reportTemplate === tpl.id
                      ? 'border-rose-600 bg-rose-50 text-rose-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-rose-300'
                  }`}
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            {reportTemplate === 'by_branch' && (
              <div>
                <label className="block font-bold text-slate-700 mb-1">Chọn Chi bộ xuất báo cáo</label>
                <select
                  value={reportBranchId}
                  onChange={(e) => setReportBranchId(e.target.value)}
                  className="w-full sm:w-80 px-3 py-2 rounded-lg border border-slate-300 bg-white"
                >
                  {(data.partyBranches || []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Field selector for member list templates */}
            {REPORT_TEMPLATES.find((t) => t.id === reportTemplate)?.isMemberList && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                <div className="font-bold text-slate-800">Lựa chọn trường thông tin xuất báo cáo:</div>
                <div className="flex flex-wrap gap-2">
                  {EXPORT_FIELD_OPTIONS.map((f) => {
                    const on = selectedFields.includes(f.key);
                    return (
                      <label
                        key={f.key}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold cursor-pointer ${
                          on
                            ? 'border-blue-600 bg-blue-50 text-blue-900'
                            : 'border-slate-300 bg-white text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => toggleExportField(f.key)}
                          className="accent-blue-700"
                        />
                        {f.label}
                      </label>
                    );
                  })}
                </div>

                {selectedFields.includes('cccd') && (
                  <div className="pt-2 border-t border-slate-200">
                    {partyPermissions.canExportFullCccd ? (
                      <label className="inline-flex items-center gap-2 font-bold text-amber-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeFullCccd}
                          onChange={(e) => setIncludeFullCccd(e.target.checked)}
                          className="w-4 h-4 accent-amber-700"
                        />
                        Xuất đầy đủ số định danh CCCD (chỉ dành cho hồ sơ nội bộ – hệ thống tự động ghi nhật ký kiểm toán)
                      </label>
                    ) : (
                      <div className="text-[11px] text-amber-800">
                        Số định danh (CCCD) sẽ tự động được che dạng <code>********1234</code> theo chính sách bảo mật.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Export Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={exporting || !partyPermissions.canExportReports}
                onClick={() => executeReportExport('excel')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Xuất Excel (.xlsx)
              </button>
              <button
                type="button"
                disabled={exporting || !partyPermissions.canExportReports}
                onClick={() => executeReportExport('word')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                Xuất Word (.doc)
              </button>
              <button
                type="button"
                disabled={exporting || !partyPermissions.canExportReports}
                onClick={() => executeReportExport('pdf')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Xuất / In PDF chuẩn
              </button>
            </div>
          </div>

          {/* Security, Audit & Backup Sidebar Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 font-extrabold text-slate-900">
              <Building2 className="w-4 h-4 text-rose-700" />
              An toàn dữ liệu & Sao lưu Đảng bộ
            </div>
            <ul className="space-y-2 text-slate-600 leading-relaxed list-disc pl-4">
              <li>
                Dữ liệu Đảng viên liên kết trực tiếp bằng <strong>ID nhân sự duy nhất</strong> — không tạo trùng lặp nhân sự.
              </li>
              <li>
                Số định danh (CCCD) được <strong>mã hóa AES-256-GCM</strong> trên máy chủ và che số mặc định khi hiển thị.
              </li>
              <li>
                Lịch sử chức vụ, chuyển sinh hoạt và biến động được lưu <strong>độc lập</strong>, không bị mất khi nhân sự nghỉ việc hoặc thay đổi tình trạng.
              </li>
              <li>
                Mọi thao tác kiện toàn, đổi chức vụ, tra cứu CCCD đều được ghi vào <strong>Nhật ký kiểm toán bất biến</strong>.
              </li>
            </ul>

            {partyPermissions.canManagePartyBackups && (
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <button
                  type="button"
                  disabled={backingUp}
                  onClick={handleQuickBackup}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                >
                  <DatabaseBackup className="w-4 h-4" />
                  {backingUp ? 'Đang tạo bản sao lưu...' : 'Tạo bản sao lưu dữ liệu ngay'}
                </button>
                <button
                  type="button"
                  onClick={() => openAdminTab('backup')}
                  className="w-full px-4 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold text-slate-700 cursor-pointer"
                >
                  Mở Trung tâm Sao lưu & Phục hồi →
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      {selectedMember && (
        <PartyMemberDetailModal
          member={selectedMember}
          linkedStaff={selectedMember.staffId ? staffById.get(selectedMember.staffId) : undefined}
          onClose={() => setSelectedMemberId(null)}
        />
      )}
      {showCommitteeEdit && <PartyCommitteeEditModal onClose={() => setShowCommitteeEdit(false)} />}
      {editingBranch && (
        <PartyBranchEditModal
          branch={editingBranch === 'NEW' ? null : editingBranch}
          onClose={() => setEditingBranch(null)}
        />
      )}
      {showLinkStaff && <LinkStaffToPartyModal onClose={() => setShowLinkStaff(false)} />}
    </div>
  );
}
