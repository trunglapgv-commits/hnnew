import React, { useMemo, useRef, useState } from 'react';
import {
  Bell,
  FileText,
  CalendarDays,
  Plus,
  Megaphone,
  Search,
  Download,
  Upload,
  Printer,
  Pencil,
  Trash2,
  Check,
  X,
  CheckCircle2,
  Clock,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Lock,
  UserCheck,
  FileSpreadsheet,
} from 'lucide-react';
import type {
  AnnouncementCategory,
  ScheduleEvent,
  SchoolDocument,
  WeeklyScheduleSession,
  WeeklyScheduleStatus,
} from '../types/school';
import { useSchool } from '../context/SchoolContext';
import {
  WEEKLY_SCHEDULE_STATUSES,
  addDaysIso,
  buildWeeklyScheduleGrid,
  canUserUpdateWeeklyScheduleStatus,
  formatShortWeekdayDate,
  formatWeekLabel,
  getMondayOfDate,
  inferScheduleSession,
  isTaskAssignedToUser,
  parseWeeklyScheduleExcelRows,
} from '../utils/schoolLogic';
import {
  exportRowsToExcel,
  parseExcelFile,
  printWeeklyScheduleSheet,
} from '../utils/exportUtils';

interface WeekDescriptor {
  weekNumber: number;
  weekStartDate: string; // Monday ISO YYYY-MM-DD
}

const DEFAULT_WEEKS: WeekDescriptor[] = [
  { weekNumber: 17, weekStartDate: '2026-12-21' },
  { weekNumber: 18, weekStartDate: '2026-12-28' },
  { weekNumber: 19, weekStartDate: '2027-01-04' },
  { weekNumber: 20, weekStartDate: '2027-01-11' },
];

function getStatusBadgeClass(status: WeeklyScheduleStatus): string {
  if (status === 'Đã xử lý') {
    return 'bg-emerald-50 border-emerald-300 text-emerald-800';
  }
  if (status === 'Chờ xử lý') {
    return 'bg-amber-50 border-amber-300 text-amber-800';
  }
  return 'bg-rose-50 border-rose-300 text-rose-800';
}

export function DocumentsModule({
  onOpenPublish,
}: {
  onOpenPublish?: (cat?: AnnouncementCategory) => void;
}) {
  const {
    currentUser,
    data,
    permissions,
    selectedSchoolYear,
    documentsTab,
    setDocumentsTab,
    documentsScope,
    setDocumentsScope,
    setAnnouncementListCategory,
    addDocument,
    updateDocument,
    addSchedule,
    importSchedulesBulk,
    updateSchedule,
    updateScheduleStatus,
    deleteSchedule,
    showToast,
  } = useSchool();

  const canManageWeekly = permissions.canManageWeeklySchedule;
  const activeDocScope =
    documentsScope === 'party' && !permissions.canAccessParty ? 'ALL' : documentsScope;

  const [dirFilter, setDirFilter] = useState('ALL');

  // Active week selection (default Week 17: 21/12/2026 – 27/12/2026)
  const [selectedWeekNumber, setSelectedWeekNumber] = useState<number>(17);
  const [selectedWeekStart, setSelectedWeekStart] = useState<string>('2026-12-21');
  const [statusFilter, setStatusFilter] = useState<WeeklyScheduleStatus | 'ALL'>('ALL');
  const [onlyMyTasks, setOnlyMyTasks] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Excel import ref & feedback
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const formSectionRef = useRef<HTMLFormElement | null>(null);
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Add Document form
  const [direction, setDirection] = useState<SchoolDocument['direction']>('Văn bản đến');
  const [documentNumber, setDocumentNumber] = useState('');
  const [issuedDate, setIssuedDate] = useState(new Date().toISOString().slice(0, 10));
  const [issuingAgency, setIssuingAgency] = useState('Sở GD&ĐT Gia Lai');
  const [docType, setDocType] = useState<SchoolDocument['docType']>('Công văn');
  const [summary, setSummary] = useState('');
  const [handlerName, setHandlerName] = useState(data.staff[0]?.fullName || '');
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));

  // Add / Edit Weekly Schedule form (Principal only)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [evDate, setEvDate] = useState('2026-12-21');
  const [evSession, setEvSession] = useState<WeeklyScheduleSession>('Sáng');
  const [evTime, setEvTime] = useState('07:30 – 11:00');
  const [evTitle, setEvTitle] = useState('');
  const [evAssigneeUserId, setEvAssigneeUserId] = useState<string>('');
  const [evAssigneeName, setEvAssigneeName] = useState('');
  const [evWorkStatus, setEvWorkStatus] = useState<WeeklyScheduleStatus>('Chưa xử lý');
  const [evLoc, setEvLoc] = useState('Phòng Hội đồng');
  const [evType, setEvType] = useState<ScheduleEvent['scheduleType']>('Lịch công tác tuần');
  const [evNote, setEvNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const visibleDocs = data.documents.filter(
    (d) => dirFilter === 'ALL' || d.direction === dirFilter
  );

  const totalAccessibleSchedules = useMemo(
    () => data.schedules.filter((s) => !s.isPartyOnly || permissions.canAccessParty).length,
    [data.schedules, permissions.canAccessParty]
  );

  // Build list of selectable weeks (presets + any weeks found in schedule data)
  const availableWeeks = useMemo<WeekDescriptor[]>(() => {
    const map = new Map<string, WeekDescriptor>();
    for (const w of DEFAULT_WEEKS) {
      map.set(w.weekStartDate, w);
    }
    for (const ev of data.schedules) {
      if (ev.isPartyOnly && !permissions.canAccessParty) continue;
      if (!ev.date) continue;
      const monday = ev.weekStartDate || getMondayOfDate(ev.date);
      if (!map.has(monday)) {
        map.set(monday, {
          weekNumber: ev.weekNumber || selectedWeekNumber,
          weekStartDate: monday,
        });
      }
    }
    if (!map.has(selectedWeekStart)) {
      map.set(selectedWeekStart, {
        weekNumber: selectedWeekNumber,
        weekStartDate: selectedWeekStart,
      });
    }
    return Array.from(map.values()).sort((a, b) =>
      a.weekStartDate.localeCompare(b.weekStartDate)
    );
  }, [data.schedules, permissions.canAccessParty, selectedWeekNumber, selectedWeekStart]);

  const scopedSchedules = useMemo(() => {
    return data.schedules.filter((ev) => {
      if (ev.isPartyOnly && !permissions.canAccessParty) return false;
      if (activeDocScope === 'ALL' || activeDocScope === 'school') {
        return activeDocScope === 'school' ? !ev.isPartyOnly : true;
      }
      if (activeDocScope === 'party') {
        return Boolean(ev.isPartyOnly || ev.scheduleType === 'Lịch sinh hoạt Đảng');
      }
      if (activeDocScope === 'professional') {
        return (
          !ev.isPartyOnly &&
          (ev.scheduleType === 'Lịch chuyên môn' || ev.scheduleType === 'Lịch sinh hoạt tổ')
        );
      }
      return true;
    });
  }, [data.schedules, activeDocScope, permissions.canAccessParty]);

  const weeklyGrid = useMemo(
    () =>
      buildWeeklyScheduleGrid(scopedSchedules, selectedWeekStart, {
        status: statusFilter,
        search: searchQuery,
        onlyAssignedToMe: onlyMyTasks,
        currentUser,
        canAccessParty: permissions.canAccessParty,
      }),
    [
      scopedSchedules,
      selectedWeekStart,
      statusFilter,
      searchQuery,
      onlyMyTasks,
      currentUser,
      permissions.canAccessParty,
    ]
  );

  const assigneeSuggestions = useMemo(() => {
    const names = new Set<string>([
      ...data.users.map((u) => u.fullName),
      'Ban giám hiệu',
      'Toàn thể CBGVNV',
      ...data.teams.map((t) => t.name),
    ]);
    return Array.from(names);
  }, [data.users, data.teams]);

  const datePreview = useMemo(() => formatShortWeekdayDate(evDate), [evDate]);

  const handleSelectWeekByStart = (weekStartDate: string) => {
    const found = availableWeeks.find((w) => w.weekStartDate === weekStartDate);
    setSelectedWeekStart(weekStartDate);
    if (found) {
      setSelectedWeekNumber(found.weekNumber);
    }
    setEvDate(weekStartDate);
  };

  const handleStepWeek = (deltaWeeks: number) => {
    const nextStart = addDaysIso(selectedWeekStart, deltaWeeks * 7);
    const matched = availableWeeks.find((w) => w.weekStartDate === nextStart);
    setSelectedWeekStart(nextStart);
    setSelectedWeekNumber(
      matched ? matched.weekNumber : Math.max(1, selectedWeekNumber + deltaWeeks)
    );
    setEvDate(nextStart);
  };

  const resetScheduleForm = () => {
    setEditingId(null);
    setEvTitle('');
    setEvAssigneeUserId('');
    setEvAssigneeName('');
    setEvWorkStatus('Chưa xử lý');
    setEvNote('');
    setEvType('Lịch công tác tuần');
    setFormError(null);
  };

  const handleQuickAddSlot = (isoDate: string, session: WeeklyScheduleSession) => {
    if (!canManageWeekly) return;
    setEditingId(null);
    setEvDate(isoDate);
    setEvSession(session);
    setEvTime(session === 'Sáng' ? '07:30 – 11:00' : '13:30 – 16:30');
    setFormError(null);
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => titleInputRef.current?.focus(), 200);
  };

  const handleStartEdit = (ev: ScheduleEvent) => {
    if (!canManageWeekly) return;
    setEditingId(ev.id);
    setEvDate(ev.date || selectedWeekStart);
    setEvSession(inferScheduleSession(ev));
    setEvTime(ev.timeRange || '07:30 – 11:00');
    setEvTitle(ev.title);
    setEvAssigneeUserId(ev.assigneeUserId || '');
    setEvAssigneeName(ev.assigneeName || ev.hostName || '');
    setEvWorkStatus(ev.workStatus || 'Chưa xử lý');
    setEvLoc(ev.location || 'Phòng Hội đồng');
    setEvType(ev.scheduleType);
    setEvNote(ev.note || '');
    setFormError(null);
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => titleInputRef.current?.focus(), 200);
  };

  const handleAssigneeSelectChange = (uid: string) => {
    setEvAssigneeUserId(uid);
    if (!uid) return;
    const foundUser = data.users.find((u) => u.uid === uid);
    if (foundUser) {
      setEvAssigneeName(foundUser.fullName);
    }
  };

  const handleSubmitWeeklySchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageWeekly) {
      setFormError('Chỉ tài khoản Hiệu trưởng mới có quyền phân lịch công tác tuần.');
      return;
    }

    const cleanTitle = evTitle.trim();
    const cleanAssignee = evAssigneeName.trim();
    if (!evDate) {
      setFormError('Vui lòng chọn Thứ/ngày thực hiện.');
      return;
    }
    if (!cleanTitle) {
      setFormError('Vui lòng nhập Nội dung công việc.');
      return;
    }
    if (!cleanAssignee) {
      setFormError('Vui lòng chọn hoặc nhập Người thực hiện.');
      return;
    }

    setFormError(null);
    const monday = getMondayOfDate(evDate);
    const sunday = addDaysIso(monday, 6);
    const matchedWeek = availableWeeks.find((w) => w.weekStartDate === monday);
    const targetWeekNumber = matchedWeek ? matchedWeek.weekNumber : selectedWeekNumber;
    const matchedUser =
      data.users.find((u) => u.uid === evAssigneeUserId) ||
      data.users.find((u) => u.fullName.trim().toLowerCase() === cleanAssignee.toLowerCase());

    const payload = {
      title: cleanTitle,
      scheduleType: evType,
      weekNumber: targetWeekNumber,
      weekLabel: formatWeekLabel(targetWeekNumber, monday),
      weekStartDate: monday,
      weekEndDate: sunday,
      date: evDate,
      session: evSession,
      timeRange: evTime.trim() || (evSession === 'Sáng' ? '07:30 – 11:00' : '13:30 – 16:30'),
      location: evLoc.trim() || 'Trường Tiểu học Hoài Nhơn',
      participants: cleanAssignee,
      hostName: cleanAssignee,
      assigneeName: cleanAssignee,
      assigneeUserId: matchedUser?.uid,
      workStatus: evWorkStatus,
      note: evNote.trim() || undefined,
      isPartyOnly: evType === 'Lịch sinh hoạt Đảng',
      schoolYear: selectedSchoolYear,
    };

    const res = editingId
      ? await updateSchedule(editingId, payload)
      : await addSchedule(payload);

    if (res.ok) {
      // Switch view to the week of the newly added/updated item so it's immediately visible
      setSelectedWeekStart(monday);
      setSelectedWeekNumber(targetWeekNumber);
      resetScheduleForm();
    }
  };

  const handleDownloadExcelTemplate = () => {
    const sampleRows = weeklyGrid.days.flatMap((day, idx) => [
      {
        Tuần: selectedWeekNumber,
        'Thứ/ngày': `${day.shortDay} ${day.formattedDate}`,
        Buổi: 'Sáng',
        'Nội dung công việc':
          idx === 0 ? 'Chào cờ đầu tuần và giao ban Ban giám hiệu' : '',
        'Người thực hiện':
          idx === 0
            ? data.staff.find((s) => s.position.toLowerCase().includes('hiệu trưởng') && !s.position.toLowerCase().includes('phó'))
                ?.fullName ||
              data.users[0]?.fullName ||
              'Hiệu trưởng'
            : '',
        'Trạng thái': idx === 0 ? 'Chưa xử lý' : '',
        'Địa điểm': idx === 0 ? 'Phòng Hội đồng' : '',
        'Ghi chú': '',
      },
      {
        Tuần: selectedWeekNumber,
        'Thứ/ngày': `${day.shortDay} ${day.formattedDate}`,
        Buổi: 'Chiều',
        'Nội dung công việc':
          idx === 0 ? 'Sinh hoạt chuyên môn tổ khối và rà soát hồ sơ lớp học' : '',
        'Người thực hiện': idx === 0 ? data.users[2]?.fullName || 'Lê Thị Thu Hà' : '',
        'Trạng thái': idx === 0 ? 'Chưa xử lý' : '',
        'Địa điểm': idx === 0 ? 'Phòng Chuyên môn' : '',
        'Ghi chú': '',
      },
    ]);
    exportRowsToExcel(
      sampleRows,
      `Mau_Lich_Tuan_${selectedWeekNumber}`,
      `Mau_Lich_Cong_Tac_Tuan_${selectedWeekNumber}`
    );
    showToast('info', `Đã tải tệp mẫu Excel Lịch công tác tuần ${selectedWeekNumber}.`);
  };

  const handleExcelFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!canManageWeekly) {
      showToast('error', 'Chỉ tài khoản Hiệu trưởng mới có quyền nhập lịch từ Excel.');
      return;
    }

    try {
      const rawRows = await parseExcelFile(file);
      const parsed = parseWeeklyScheduleExcelRows(rawRows, {
        defaultWeekNumber: selectedWeekNumber,
        defaultWeekStartDate: selectedWeekStart,
        users: data.users,
        schoolYear: selectedSchoolYear,
      });

      if (parsed.items.length === 0) {
        const msg =
          parsed.errors[0] ||
          'Tệp Excel không có dòng nội dung công việc hợp lệ. Vui lòng dùng nút "Tải file mẫu Excel" để đúng định dạng.';
        setImportFeedback({ type: 'error', message: msg });
        showToast('error', msg);
        return;
      }

      const res = await importSchedulesBulk(parsed.items);
      if (res.ok) {
        const first = parsed.items[0];
        setSelectedWeekStart(first.weekStartDate);
        setSelectedWeekNumber(first.weekNumber);
        setImportFeedback({
          type: 'success',
          message: `Đã nhập thành công ${res.added} mục lịch công tác tuần từ "${file.name}"${
            parsed.skipped > 0 ? ` (bỏ qua ${parsed.skipped} dòng trống)` : ''
          }.`,
        });
      }
    } catch {
      const msg = 'Không thể đọc tệp Excel. Vui lòng kiểm tra định dạng .xlsx / .xls / .csv.';
      setImportFeedback({ type: 'error', message: msg });
      showToast('error', msg);
    }
  };

  const handleExportWeeklyExcel = () => {
    const rows = weeklyGrid.days.flatMap((day) => {
      const sangList = day.sang.length > 0 ? day.sang : [null];
      const chieuList = day.chieu.length > 0 ? day.chieu : [null];
      return [
        ...sangList.map((ev) => ({
          Tuần: selectedWeekNumber,
          'Thứ/ngày': `${day.shortDay} ${day.formattedDate}`,
          Buổi: 'Sáng',
          'Nội dung công việc': ev ? ev.title : '',
          'Người thực hiện': ev ? ev.assigneeName || ev.hostName : '',
          'Trạng thái': ev ? ev.workStatus || 'Chưa xử lý' : '',
          'Địa điểm': ev ? ev.location || '' : '',
          'Ghi chú': ev ? ev.note || '' : '',
        })),
        ...chieuList.map((ev) => ({
          Tuần: selectedWeekNumber,
          'Thứ/ngày': `${day.shortDay} ${day.formattedDate}`,
          Buổi: 'Chiều',
          'Nội dung công việc': ev ? ev.title : '',
          'Người thực hiện': ev ? ev.assigneeName || ev.hostName : '',
          'Trạng thái': ev ? ev.workStatus || 'Chưa xử lý' : '',
          'Địa điểm': ev ? ev.location || '' : '',
          'Ghi chú': ev ? ev.note || '' : '',
        })),
      ];
    });
    exportRowsToExcel(
      rows,
      `Lich_Tuan_${selectedWeekNumber}`,
      `Lich_Cong_Tac_Tuan_${selectedWeekNumber}_${selectedSchoolYear}`
    );
  };

  const handlePrintWeeklyPdf = () => {
    printWeeklyScheduleSheet({
      weekNumber: selectedWeekNumber,
      startFormatted: weeklyGrid.startFormatted,
      endFormatted: weeklyGrid.endFormatted,
      schoolYear: selectedSchoolYear,
      days: weeklyGrid.days.map((d) => ({
        shortDay: d.shortDay,
        formattedDate: d.formattedDate,
        sang: d.sang.map((ev) => ({
          title: ev.title,
          assignee: ev.assigneeName || ev.hostName,
          status: ev.workStatus || 'Chưa xử lý',
          timeRange: ev.timeRange,
          location: ev.location,
        })),
        chieu: d.chieu.map((ev) => ({
          title: ev.title,
          assignee: ev.assigneeName || ev.hostName,
          status: ev.workStatus || 'Chưa xử lý',
          timeRange: ev.timeRange,
          location: ev.location,
        })),
      })),
    });
  };

  const handleAddDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!documentNumber.trim() || !summary.trim()) return;
    await addDocument({
      direction,
      documentNumber: documentNumber.trim(),
      issuedDate,
      issuingAgency: issuingAgency.trim(),
      summary: summary.trim(),
      docType,
      handlerName: handlerName.trim(),
      dueDate,
      processingStatus: 'Chờ xử lý',
      schoolYear: selectedSchoolYear,
    });
    setDocumentNumber('');
    setSummary('');
  };

  return (
    <div className="space-y-5">
      {/* Module Header & Tab Switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">
            09. Văn bản Đến / Đi & Lịch Công tác Tuần
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Bảng Lịch công tác tuần chuẩn Sáng / Chiều · Hiệu trưởng phân lịch (trực tiếp hoặc Excel), CBGVNV nhận nhiệm vụ và cập nhật trạng thái xử lý
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
            role="tablist"
            aria-label="Chuyển mục Văn bản và Lịch công tác"
          >
            <button
              type="button"
              role="tab"
              aria-selected={documentsTab === 'weekly'}
              onClick={() => setDocumentsTab('weekly')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                documentsTab === 'weekly'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Lịch công tác tuần ({totalAccessibleSchedules})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={documentsTab === 'docs'}
              onClick={() => setDocumentsTab('docs')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                documentsTab === 'docs'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Sổ Văn bản ({data.documents.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => setAnnouncementListCategory('directive')}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold rounded-lg cursor-pointer transition-colors"
          >
            <Bell className="w-3.5 h-3.5" />
            Thông báo Công văn
          </button>
          {permissions.canPublishAnnouncement && onOpenPublish && (
            <button
              type="button"
              onClick={() => onOpenPublish('directive')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
            >
              <Megaphone className="w-3.5 h-3.5" />
              Đưa văn bản lên Trung tâm TB
            </button>
          )}
        </div>
      </div>

      {/* Scope Filter Bar (Nhà trường / Chuyên môn / Đảng bộ) */}
      {documentsTab === 'weekly' && (
        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-4 py-2 text-xs">
          <span className="font-bold text-slate-500 mr-1">Phạm vi lịch tuần:</span>
          {(
            [
              { id: 'ALL', label: 'Toàn trường' },
              { id: 'school', label: 'Nhà trường' },
              { id: 'professional', label: 'Chuyên môn' },
              ...(permissions.canAccessParty ? [{ id: 'party', label: 'Đảng bộ (Nội bộ)' }] : []),
            ] as { id: 'ALL' | 'school' | 'professional' | 'party'; label: string }[]
          ).map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => setDocumentsScope(sc.id)}
              className={`px-3 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                activeDocScope === sc.id
                  ? 'bg-[#0b6be0] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {sc.label}
            </button>
          ))}
        </div>
      )}

      {documentsTab === 'weekly' ? (
        <div className="space-y-4">
          {/* Role Permission Notice Banner */}
          {canManageWeekly ? (
            <div className="bg-blue-50/80 border border-blue-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-blue-950">
                <ShieldCheck className="w-4 h-4 text-blue-800 shrink-0" />
                <span>
                  <strong>Quyền Hiệu trưởng:</strong> Bạn có toàn quyền phân lịch công tác tuần (nhập trực tiếp hoặc nhập từ Excel), chỉnh sửa và xóa mục công việc.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  aria-label="Chọn tệp Excel nhập lịch công tác tuần"
                  onChange={handleExcelFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleDownloadExcelTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-blue-300 hover:bg-blue-100/60 text-blue-900 font-semibold rounded-lg cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  Tải file mẫu Excel
                </button>
                <button
                  type="button"
                  onClick={() => excelInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Nhập từ Excel
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-slate-100 border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                <span>
                  <strong>Chế độ xem & nhận nhiệm vụ ({currentUser?.fullName}):</strong> Chỉ tài khoản <strong>Hiệu trưởng</strong> được quyền phân lịch, sửa và xóa. Với các mục được phân công cho bạn, hãy cập nhật cột <strong>Trạng thái</strong> khi hoàn thành xử lý.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOnlyMyTasks((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold border cursor-pointer transition-colors ${
                  onlyMyTasks
                    ? 'bg-[#123675] text-white border-[#123675]'
                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                Nhiệm vụ của tôi ({weeklyGrid.counts.assignedToMe})
              </button>
            </div>
          )}

          {importFeedback && (
            <div
              role="status"
              className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
                importFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <span>{importFeedback.message}</span>
              <button
                type="button"
                aria-label="Đóng thông báo nhập Excel"
                onClick={() => setImportFeedback(null)}
                className="p-1 hover:bg-black/5 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Status Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-blue-50/70 border-blue-400 ring-1 ring-blue-300'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Tổng công việc tuần {selectedWeekNumber}</span>
                <CalendarDays className="w-4 h-4 text-blue-700" />
              </div>
              <div className="mt-1.5 text-2xl font-extrabold font-mono-num text-slate-900">
                {weeklyGrid.counts.total}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('Đã xử lý')}
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                statusFilter === 'Đã xử lý'
                  ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-300'
                  : 'bg-white border-slate-200 hover:border-emerald-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
                <span>Đã xử lý</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-1.5 text-2xl font-extrabold font-mono-num text-emerald-800">
                {weeklyGrid.counts.done}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('Chờ xử lý')}
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                statusFilter === 'Chờ xử lý'
                  ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-300'
                  : 'bg-white border-slate-200 hover:border-amber-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-amber-700">
                <span>Chờ xử lý</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="mt-1.5 text-2xl font-extrabold font-mono-num text-amber-800">
                {weeklyGrid.counts.waiting}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('Chưa xử lý')}
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                statusFilter === 'Chưa xử lý'
                  ? 'bg-rose-50 border-rose-400 ring-1 ring-rose-300'
                  : 'bg-white border-slate-200 hover:border-rose-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-rose-700">
                <span>Chưa xử lý</span>
                <AlertCircle className="w-4 h-4 text-rose-600" />
              </div>
              <div className="mt-1.5 text-2xl font-extrabold font-mono-num text-rose-800">
                {weeklyGrid.counts.unprocessed}
              </div>
            </button>
          </div>

          {/* Direct Entry / Edit Form — STRICTLY PRINCIPAL ONLY */}
          {canManageWeekly && (
            <form
              ref={formSectionRef}
              onSubmit={handleSubmitWeeklySchedule}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-blue-800" />
                  {editingId
                    ? 'Chỉnh sửa mục Lịch công tác tuần'
                    : `Phân lịch công tác tuần ${selectedWeekNumber} (Nhập trực tiếp)`}
                </h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetScheduleForm}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Hủy chỉnh sửa
                  </button>
                )}
              </div>

              {formError && (
                <div
                  role="alert"
                  className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800"
                >
                  {formError}
                </div>
              )}

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label htmlFor="weekly-date" className="block font-semibold text-slate-700 mb-1">
                    Thứ/ngày *{' '}
                    {datePreview.shortDay && (
                      <span className="font-bold text-blue-800">
                        ({datePreview.shortDay} {datePreview.formattedDate})
                      </span>
                    )}
                  </label>
                  <input
                    id="weekly-date"
                    type="date"
                    required
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="weekly-session" className="block font-semibold text-slate-700 mb-1">
                    Buổi *
                  </label>
                  <select
                    id="weekly-session"
                    value={evSession}
                    onChange={(e) => {
                      const nextSess = e.target.value as WeeklyScheduleSession;
                      setEvSession(nextSess);
                      setEvTime(nextSess === 'Sáng' ? '07:30 – 11:00' : '13:30 – 16:30');
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    <option value="Sáng">Sáng</option>
                    <option value="Chiều">Chiều</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="weekly-assignee-select" className="block font-semibold text-slate-700 mb-1">
                    Phân công tài khoản CBGVNV
                  </label>
                  <select
                    id="weekly-assignee-select"
                    value={evAssigneeUserId}
                    onChange={(e) => handleAssigneeSelectChange(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Chọn tài khoản nhận nhiệm vụ --</option>
                    {data.users.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.fullName} ({u.department})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="weekly-status" className="block font-semibold text-slate-700 mb-1">
                    Trạng thái *
                  </label>
                  <select
                    id="weekly-status"
                    value={evWorkStatus}
                    onChange={(e) => setEvWorkStatus(e.target.value as WeeklyScheduleStatus)}
                    className={`w-full px-3 py-2 border rounded-lg font-semibold ${getStatusBadgeClass(evWorkStatus)}`}
                  >
                    {WEEKLY_SCHEDULE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="weekly-title" className="block font-semibold text-slate-700 mb-1">
                    Nội dung công việc *
                  </label>
                  <input
                    ref={titleInputRef}
                    id="weekly-title"
                    required
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    placeholder="Nhập nội dung công việc phân công trong buổi..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="weekly-assignee" className="block font-semibold text-slate-700 mb-1">
                    Người thực hiện *
                  </label>
                  <input
                    id="weekly-assignee"
                    list="assignee-suggestions"
                    required
                    value={evAssigneeName}
                    onChange={(e) => {
                      setEvAssigneeName(e.target.value);
                      const exact = data.users.find(
                        (u) => u.fullName.toLowerCase() === e.target.value.trim().toLowerCase()
                      );
                      setEvAssigneeUserId(exact?.uid || '');
                    }}
                    placeholder="Chọn ở ô trên hoặc nhập tên người / tổ"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                  <datalist id="assignee-suggestions">
                    {assigneeSuggestions.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label htmlFor="weekly-location" className="block font-semibold text-slate-700 mb-1">
                    Địa điểm / Phân loại
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="weekly-location"
                      value={evLoc}
                      onChange={(e) => setEvLoc(e.target.value)}
                      placeholder="Địa điểm"
                      className="w-1/2 px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                    <select
                      aria-label="Phân loại lịch"
                      value={evType}
                      onChange={(e) => setEvType(e.target.value as ScheduleEvent['scheduleType'])}
                      className="w-1/2 px-2 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Lịch công tác tuần">Lịch tuần</option>
                      <option value="Lịch chuyên môn">Chuyên môn</option>
                      <option value="Lịch họp">Lịch họp</option>
                      <option value="Lịch sinh hoạt tổ">Sinh hoạt tổ</option>
                      {permissions.canManageParty && (
                        <option value="Lịch sinh hoạt Đảng">Đảng bộ (Nội bộ)</option>
                      )}
                      <option value="Lịch ngoại khóa">Ngoại khóa</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                  <input
                    aria-label="Khung giờ thực hiện"
                    value={evTime}
                    onChange={(e) => setEvTime(e.target.value)}
                    placeholder="Khung giờ (VD: 07:30 – 09:00)"
                    className="w-44 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    aria-label="Ghi chú lịch công tác"
                    value={evNote}
                    onChange={(e) => setEvNote(e.target.value)}
                    placeholder="Ghi chú thêm (nếu có)..."
                    className="flex-1 min-w-[180px] px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  {editingId ? 'Lưu thay đổi' : 'Thêm lịch tuần'}
                </button>
              </div>
            </form>
          )}

          {/* Week Switcher Toolbar + Official Weekly Work Schedule Sheet */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            {/* Toolbar */}
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleStepWeek(-1)}
                  aria-label="Tuần trước"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg font-semibold text-slate-700 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Tuần trước
                </button>

                <select
                  aria-label="Chọn tuần công tác"
                  value={selectedWeekStart}
                  onChange={(e) => handleSelectWeekByStart(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-bold text-slate-900"
                >
                  {availableWeeks.map((w) => (
                    <option key={w.weekStartDate} value={w.weekStartDate}>
                      {formatWeekLabel(w.weekNumber, w.weekStartDate)}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => handleStepWeek(1)}
                  aria-label="Tuần sau"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg font-semibold text-slate-700 cursor-pointer"
                >
                  Tuần sau
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>

                <select
                  aria-label="Lọc theo trạng thái lịch công tác"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as WeeklyScheduleStatus | 'ALL')}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-slate-800"
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  {WEEKLY_SCHEDULE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    aria-label="Tìm kiếm nội dung lịch công tác"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm nội dung, người thực hiện..."
                    className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg bg-white w-52"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canManageWeekly && (
                  <button
                    type="button"
                    onClick={() => setOnlyMyTasks((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold border cursor-pointer ${
                      onlyMyTasks
                        ? 'bg-[#123675] text-white border-[#123675]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Của tôi ({weeklyGrid.counts.assignedToMe})
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportWeeklyExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-700" />
                  Xuất Excel
                </button>
                <button
                  type="button"
                  onClick={handlePrintWeeklyPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-blue-800" />
                  In / Xuất PDF
                </button>
              </div>
            </div>

            {/* Official Centered Title Header (Exact Match to School Weekly Schedule Template) */}
            <div className="px-6 pt-6 pb-4 text-center bg-white">
              <h2 className="text-lg font-extrabold text-slate-900 tracking-wide uppercase">
                LỊCH CÔNG TÁC TUẦN: {selectedWeekNumber}
              </h2>
              <p className="mt-1 text-sm font-medium text-slate-700">
                Thời gian thực hiện từ ngày{' '}
                <strong className="font-mono-num text-slate-900">{weeklyGrid.startFormatted}</strong>{' '}
                đến ngày{' '}
                <strong className="font-mono-num text-slate-900">{weeklyGrid.endFormatted}</strong>
              </p>
              {(statusFilter !== 'ALL' || onlyMyTasks || searchQuery.trim()) && (
                <div className="mt-2 inline-flex items-center gap-2 text-xs text-blue-800 bg-blue-50 border border-blue-200 px-3 py-1 rounded-lg">
                  <span>
                    Đang lọc hiển thị ({weeklyGrid.allWeekItems.length}/{weeklyGrid.counts.total} mục)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('ALL');
                      setOnlyMyTasks(false);
                      setSearchQuery('');
                    }}
                    className="font-bold underline cursor-pointer"
                  >
                    Hiển thị tất cả
                  </button>
                </div>
              )}
            </div>

            {/* Official 7-Day Sáng / Chiều Bordered Grid Table */}
            <div className="px-4 pb-6 overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-slate-400">
                <thead>
                  <tr className="bg-slate-100 text-slate-900">
                    <th className="border border-slate-400 py-2.5 px-3 font-bold text-center w-[12%] min-w-[115px]">
                      Thứ/ngày
                    </th>
                    <th className="border border-slate-400 py-2.5 px-2 font-bold text-center w-[7%] min-w-[68px]">
                      Buổi
                    </th>
                    <th className="border border-slate-400 py-2.5 px-3 font-bold text-center w-[38%] min-w-[260px]">
                      Nội dung công việc
                    </th>
                    <th className="border border-slate-400 py-2.5 px-3 font-bold text-center w-[18%] min-w-[150px]">
                      Người thực hiện
                    </th>
                    <th className="border border-slate-400 py-2.5 px-2.5 font-bold text-center w-[13%] min-w-[130px]">
                      Trạng thái
                    </th>
                    <th className="border border-slate-400 py-2.5 px-2.5 font-bold text-center w-[12%] min-w-[125px]">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {weeklyGrid.days.map((day) => {
                    const sangItems: (ScheduleEvent | null)[] =
                      day.sang.length > 0 ? day.sang : [null];
                    const chieuItems: (ScheduleEvent | null)[] =
                      day.chieu.length > 0 ? day.chieu : [null];
                    const totalDayRows = sangItems.length + chieuItems.length;
                    const isWeekend = day.shortDay === 'Bảy' || day.shortDay === 'Chủ nhật';

                    const renderSessionRows = (
                      session: WeeklyScheduleSession,
                      items: (ScheduleEvent | null)[],
                      isFirstSessionOfDay: boolean
                    ) =>
                      items.map((ev, idx) => {
                        const isAssignedToMe = ev
                          ? isTaskAssignedToUser(currentUser, ev)
                          : false;
                        const canChangeStatus = ev
                          ? canUserUpdateWeeklyScheduleStatus(currentUser, ev)
                          : false;
                        const currentStatus: WeeklyScheduleStatus =
                          ev?.workStatus || 'Chưa xử lý';

                        return (
                          <tr
                            key={`${day.isoDate}-${session}-${ev ? ev.id : 'empty'}`}
                            className={`${
                              ev && isAssignedToMe && !canManageWeekly
                                ? 'bg-blue-50/45'
                                : isWeekend
                                  ? 'bg-slate-50/50'
                                  : 'bg-white'
                            } hover:bg-slate-50/90 transition-colors`}
                          >
                            {isFirstSessionOfDay && idx === 0 && (
                              <td
                                rowSpan={totalDayRows}
                                className={`border border-slate-400 py-2.5 px-2.5 text-center align-middle ${
                                  isWeekend ? 'bg-slate-100/80' : 'bg-slate-50/60'
                                }`}
                              >
                                <div className="font-extrabold text-slate-900 text-[13px]">
                                  {day.shortDay}
                                </div>
                                <div className="font-mono-num text-slate-700 font-semibold mt-0.5">
                                  {day.formattedDate}
                                </div>
                              </td>
                            )}

                            {idx === 0 && (
                              <td
                                rowSpan={items.length}
                                className="border border-slate-400 py-2.5 px-2 text-center align-middle font-bold text-slate-800 bg-white/80"
                              >
                                {session}
                              </td>
                            )}

                            {/* Nội dung công việc */}
                            <td className="border border-slate-400 py-2.5 px-3 align-middle">
                              {ev ? (
                                <div>
                                  <div className="font-semibold text-slate-900 leading-snug">
                                    {ev.title}
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                                    {ev.timeRange && (
                                      <span className="font-mono-num text-slate-600">
                                        {ev.timeRange}
                                      </span>
                                    )}
                                    {ev.location && <span>· {ev.location}</span>}
                                    {ev.isPartyOnly && (
                                      <span className="font-bold text-rose-700">
                                        · Nội bộ Đảng bộ
                                      </span>
                                    )}
                                    {isAssignedToMe && !canManageWeekly && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 font-bold">
                                        Nhiệm vụ của bạn
                                      </span>
                                    )}
                                  </div>
                                  {ev.note && (
                                    <div className="mt-0.5 text-[11px] italic text-slate-500">
                                      Ghi chú: {ev.note}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-300 select-none">—</span>
                              )}
                            </td>

                            {/* Người thực hiện */}
                            <td className="border border-slate-400 py-2.5 px-3 align-middle">
                              {ev ? (
                                <div className="font-semibold text-slate-800">
                                  {ev.assigneeName || ev.hostName}
                                </div>
                              ) : (
                                <span className="text-slate-300 select-none">—</span>
                              )}
                            </td>

                            {/* Trạng thái */}
                            <td className="border border-slate-400 py-2 px-2 text-center align-middle">
                              {ev ? (
                                canChangeStatus ? (
                                  <select
                                    aria-label={`Trạng thái ${ev.title}`}
                                    value={currentStatus}
                                    onChange={(e) =>
                                      updateScheduleStatus(
                                        ev.id,
                                        e.target.value as WeeklyScheduleStatus
                                      )
                                    }
                                    className={`w-full px-2 py-1 rounded-md border font-semibold text-xs cursor-pointer ${getStatusBadgeClass(currentStatus)}`}
                                  >
                                    {WEEKLY_SCHEDULE_STATUSES.map((st) => (
                                      <option key={st} value={st}>
                                        {st}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span
                                    className={`inline-block px-2.5 py-1 rounded-md border font-semibold ${getStatusBadgeClass(currentStatus)}`}
                                  >
                                    {currentStatus}
                                  </span>
                                )
                              ) : (
                                <span className="text-slate-300 select-none">—</span>
                              )}
                            </td>

                            {/* Thao tác */}
                            <td className="border border-slate-400 py-2 px-2 text-center align-middle">
                              {canManageWeekly ? (
                                ev ? (
                                  confirmDeleteId === ev.id ? (
                                    <div className="inline-flex items-center justify-center gap-1">
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await deleteSchedule(ev.id);
                                          setConfirmDeleteId(null);
                                        }}
                                        className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded cursor-pointer"
                                      >
                                        Xóa
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded cursor-pointer"
                                      >
                                        Hủy
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="inline-flex items-center justify-center gap-1">
                                      <button
                                        type="button"
                                        title="Sửa mục này"
                                        aria-label={`Sửa lịch ${ev.title}`}
                                        onClick={() => handleStartEdit(ev)}
                                        className="p-1.5 text-slate-600 hover:text-blue-800 hover:bg-blue-50 rounded cursor-pointer"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Xóa mục này"
                                        aria-label={`Xóa lịch ${ev.title}`}
                                        onClick={() => setConfirmDeleteId(ev.id)}
                                        className="p-1.5 text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                      {idx === items.length - 1 && (
                                        <button
                                          type="button"
                                          title={`Thêm công việc ${session} ${day.shortDay} ${day.formattedDate}`}
                                          aria-label={`Thêm lịch ${session} ${day.shortDay} ${day.formattedDate}`}
                                          onClick={() => handleQuickAddSlot(day.isoDate, session)}
                                          className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                                        >
                                          <Plus className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  )
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`Phân lịch ${session} ${day.shortDay} ${day.formattedDate}`}
                                    onClick={() => handleQuickAddSlot(day.isoDate, session)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-50 rounded cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                    Phân lịch
                                  </button>
                                )
                              ) : ev ? (
                                isAssignedToMe ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-800">
                                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                                    Xử lý
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">Chỉ xem</span>
                                )
                              ) : (
                                <span className="text-slate-300 select-none">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      });

                    return (
                      <React.Fragment key={day.isoDate}>
                        {renderSessionRows('Sáng', sangItems, true)}
                        {renderSessionRows('Chiều', chieuItems, false)}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {permissions.canPublishAnnouncement && (
            <form
              onSubmit={handleAddDoc}
              className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
            >
              <select
                aria-label="Chiều văn bản"
                value={direction}
                onChange={(e) => setDirection(e.target.value as SchoolDocument['direction'])}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Văn bản đến">Văn bản đến</option>
                <option value="Văn bản đi">Văn bản đi</option>
              </select>
              <input
                required
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="Số hiệu văn bản *"
                className="px-3 py-2 border border-slate-300 rounded-lg"
              />
              <select
                aria-label="Loại văn bản"
                value={docType}
                onChange={(e) => setDocType(e.target.value as SchoolDocument['docType'])}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {[
                  'Công văn',
                  'Thông tư',
                  'Quyết định',
                  'Kế hoạch',
                  'Hướng dẫn',
                  'Thông báo',
                  'Báo cáo',
                  'Biên bản',
                ].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <input
                value={issuingAgency}
                onChange={(e) => setIssuingAgency(e.target.value)}
                placeholder="Cơ quan ban hành"
                className="px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Trích yếu nội dung văn bản *"
                className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                type="date"
                aria-label="Ngày ban hành"
                value={issuedDate}
                onChange={(e) => setIssuedDate(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-lg"
                title="Ngày ban hành"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#123675] text-white font-semibold rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Vào sổ văn bản
              </button>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">Danh sách Văn bản đến & Văn bản đi</span>
              <select
                aria-label="Lọc chiều văn bản"
                value={dirFilter}
                onChange={(e) => setDirFilter(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Tất cả</option>
                <option value="Văn bản đến">Văn bản đến</option>
                <option value="Văn bản đi">Văn bản đi</option>
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Số hiệu / Loại</th>
                    <th className="py-2.5 px-3 font-semibold">Ngày BH</th>
                    <th className="py-2.5 px-3 font-semibold">Cơ quan ban hành</th>
                    <th className="py-2.5 px-3 font-semibold">Trích yếu nội dung</th>
                    <th className="py-2.5 px-3 font-semibold">Người xử lý / Hạn</th>
                    <th className="py-2.5 px-4 font-semibold">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleDocs.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-mono-num font-bold text-blue-800">{d.documentNumber}</div>
                        <div className="text-[11px] text-slate-500">
                          {d.direction} · {d.docType}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                        {d.issuedDate}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{d.issuingAgency}</td>
                      <td className="py-2.5 px-3 text-slate-700 max-w-md">{d.summary}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div>{d.handlerName}</div>
                        <div className="text-[11px] font-mono-num text-slate-500">Hạn: {d.dueDate}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        <select
                          aria-label={`Trạng thái xử lý ${d.documentNumber}`}
                          value={d.processingStatus}
                          onChange={(e) =>
                            updateDocument(d.id, {
                              processingStatus: e.target.value as SchoolDocument['processingStatus'],
                            })
                          }
                          className={`px-2 py-1 rounded border font-semibold ${
                            d.processingStatus === 'Đã xử lý'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : d.processingStatus === 'Chờ xử lý'
                                ? 'bg-rose-50 border-rose-200 text-rose-800'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          <option value="Chờ xử lý">Chờ xử lý</option>
                          <option value="Đang xử lý">Đang xử lý</option>
                          <option value="Đã xử lý">Đã xử lý</option>
                        </select>
                      </td>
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
