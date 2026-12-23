import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  Megaphone,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import type { Announcement, AnnouncementCategory } from '../types/school';
import {
  computeBellNotifications,
  resolveTaskDomainScope,
} from '../utils/schoolLogic';

export type StatDrilldownKind =
  | 'staff'
  | 'classes_students'
  | 'assets'
  | 'tasks_school'
  | 'tasks_professional'
  | 'tasks_party';

export function StatDrilldownModal({
  kind,
  onClose,
}: {
  kind: StatDrilldownKind;
  onClose: () => void;
}) {
  const {
    data,
    permissions,
    setActiveModule,
    openTasksWithScope,
    openAssetsWithFilter,
  } = useSchool();

  const headerConfig: Record<
    StatDrilldownKind,
    { title: string; subtitle: string; gradient: string; icon: React.ReactNode; actionLabel: string; onNavigate: () => void }
  > = {
    staff: {
      title: `DANH SÁCH NHÂN SỰ NHÀ TRƯỜNG (${data.staff.length})`,
      subtitle: 'Cán bộ quản lý, giáo viên và nhân viên đang công tác',
      gradient: 'from-[#0b7cf2] to-[#0454bd]',
      icon: <Users className="h-5 w-5" />,
      actionLabel: 'Mở Quản lý Nhân sự',
      onNavigate: () => {
        onClose();
        setActiveModule('staff');
      },
    },
    classes_students: {
      title: `TỔNG HỢP LỚP HỌC & HỌC SINH (${data.classes.length} lớp · ${data.students.length} HS)`,
      subtitle: 'Sĩ số và giáo viên chủ nhiệm theo từng lớp học',
      gradient: 'from-[#0b7cf2] to-[#0454bd]',
      icon: <GraduationCap className="h-5 w-5" />,
      actionLabel: 'Mở Quản lý Lớp & Học sinh',
      onNavigate: () => {
        onClose();
        setActiveModule('classes');
      },
    },
    assets: {
      title: `CƠ SỞ VẬT CHẤT & THIẾT BỊ (${data.assets.filter((a) => a.condition === 'Hư hỏng' || a.condition === 'Đang bảo trì').length} cần sửa / ${data.assets.length} danh mục)`,
      subtitle: 'Ưu tiên hiển thị thiết bị hư hỏng hoặc đang bảo trì',
      gradient: 'from-[#0b7cf2] to-[#0454bd]',
      icon: <Building2 className="h-5 w-5" />,
      actionLabel: 'Mở Quản lý Cơ sở vật chất',
      onNavigate: () => {
        onClose();
        openAssetsWithFilter('NEED_REPAIR');
      },
    },
    tasks_school: {
      title: 'CÔNG VIỆC NHÀ TRƯỜNG (CHƯA HOÀN THÀNH / HOÀN THÀNH)',
      subtitle: 'Danh sách nhiệm vụ điều hành chung của nhà trường',
      gradient: 'from-[#0b7cf2] to-[#0454bd]',
      icon: <BarChart3 className="h-5 w-5" />,
      actionLabel: 'Mở Quản lý Công việc Nhà trường',
      onNavigate: () => {
        onClose();
        openTasksWithScope('school');
      },
    },
    tasks_professional: {
      title: 'CÔNG VIỆC CHUYÊN MÔN (CHƯA HOÀN THÀNH / HOÀN THÀNH)',
      subtitle: 'Nhiệm vụ chuyên môn của các tổ chuyên môn và giáo viên',
      gradient: 'from-[#22a73b] to-[#158029]',
      icon: <BarChart3 className="h-5 w-5" />,
      actionLabel: 'Mở Quản lý Công việc Chuyên môn',
      onNavigate: () => {
        onClose();
        openTasksWithScope('professional');
      },
    },
    tasks_party: {
      title: 'CÔNG VIỆC ĐẢNG BỘ (CHƯA HOÀN THÀNH / HOÀN THÀNH)',
      subtitle: 'Nhiệm vụ xây dựng Đảng và triển khai nghị quyết các chi bộ',
      gradient: 'from-[#e02424] to-[#b91c1c]',
      icon: <BarChart3 className="h-5 w-5" />,
      actionLabel: 'Mở Phân hệ Đảng bộ',
      onNavigate: () => {
        onClose();
        openTasksWithScope('party');
      },
    },
  };

  const cfg = headerConfig[kind];

  const scopedTasks = useMemo(() => {
    const scope =
      kind === 'tasks_professional'
        ? 'professional'
        : kind === 'tasks_party'
          ? 'party'
          : 'school';
    if (scope === 'party' && !permissions.canAccessParty) return [];
    return data.tasks.filter((t) => t.status !== 'archived' && resolveTaskDomainScope(t) === scope);
  }, [data.tasks, kind, permissions.canAccessParty]);

  const sortedAssets = useMemo(() => {
    return [...data.assets].sort((a, b) => {
      const aUrgent = a.condition === 'Hư hỏng' || a.condition === 'Đang bảo trì' ? 0 : 1;
      const bUrgent = b.condition === 'Hư hỏng' || b.condition === 'Đang bảo trì' ? 0 : 1;
      return aUrgent - bUrgent;
    });
  }, [data.assets]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={cfg.title}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className={`flex items-center justify-between bg-gradient-to-r ${cfg.gradient} px-5 py-3.5 text-white`}>
          <div className="flex items-center gap-2.5 min-w-0">
            {cfg.icon}
            <div className="min-w-0">
              <h3 className="truncate text-sm font-extrabold">{cfg.title}</h3>
              <p className="truncate text-[11px] text-white/85">{cfg.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết thống kê"
            className="rounded-full p-1 hover:bg-white/20 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-4 text-xs">
          {kind === 'staff' && (
            <div className="divide-y divide-slate-100">
              {data.staff.map((st) => (
                <div key={st.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-bold text-slate-900">
                      {st.fullName} <span className="text-slate-400 font-normal">({st.staffCode})</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {st.position} · {st.teamName}
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                    {st.workStatus}
                  </span>
                </div>
              ))}
            </div>
          )}

          {kind === 'classes_students' && (
            <div className="divide-y divide-slate-100">
              {data.classes.map((cls) => {
                const count = data.students.filter((s) => s.classId === cls.id).length;
                return (
                  <div key={cls.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-bold text-slate-900">
                        Lớp {cls.name} — Khối {cls.grade}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        GVCN: {cls.homeroomTeacherName} · {cls.campusName}
                      </p>
                    </div>
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold text-blue-700">
                      {count} học sinh
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {kind === 'assets' && (
            <div className="divide-y divide-slate-100">
              {sortedAssets.map((a) => {
                const urgent = a.condition === 'Hư hỏng' || a.condition === 'Đang bảo trì';
                return (
                  <div key={a.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-bold text-slate-900">
                        {a.name} <span className="text-slate-400 font-normal">({a.assetCode} · SL: {a.quantity})</span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {a.campusName} · {a.location}
                        {a.maintenanceNote ? ` — ${a.maintenanceNote}` : ''}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        urgent ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {a.condition}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {(kind === 'tasks_school' || kind === 'tasks_professional' || kind === 'tasks_party') && (
            <div className="divide-y divide-slate-100">
              {scopedTasks.length === 0 ? (
                <p className="py-6 text-center text-slate-500">Chưa có công việc nào trong phân hệ này.</p>
              ) : (
                scopedTasks.map((t) => {
                  const done = t.taskStatus === 'Hoàn thành';
                  return (
                    <div key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900">{t.title}</p>
                        <p className="text-[11px] text-slate-500">
                          Phụ trách: {t.assigneeName} ({t.assigneeDepartment}) · Hạn: {t.dueDate.split('-').reverse().join('/')}
                        </p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          done
                            ? 'bg-emerald-100 text-emerald-700'
                            : t.taskStatus === 'Quá hạn'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {done ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                        {t.taskStatus} ({t.progress}%)
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={cfg.onNavigate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b6be0] px-4 py-1.5 text-xs font-extrabold text-white hover:bg-blue-700 cursor-pointer"
          >
            <span>{cfg.actionLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

const DEPARTMENT_MODAL_META: Record<
  AnnouncementCategory | 'ALL',
  { title: string; subtitle: string; gradient: string; activeBtn: string }
> = {
  ALL: {
    title: 'Tổng hợp thông báo các bộ phận',
    subtitle: 'Chọn từng bộ phận bên dưới để xem riêng thông báo và tình trạng đọc của nhân sự',
    gradient: 'from-[#0b7cf2] to-[#0454bd]',
    activeBtn: 'bg-[#0b6be0] text-white',
  },
  school: {
    title: 'Thông báo Bộ phận Nhà trường',
    subtitle: 'Văn bản điều hành, lịch hoạt động, thi đua và thông báo chung của Ban giám hiệu',
    gradient: 'from-[#1f96ff] via-[#0b75e8] to-[#0452ba]',
    activeBtn: 'bg-[#0b6be0] text-white',
  },
  professional: {
    title: 'Thông báo Bộ phận Chuyên môn',
    subtitle: 'Kế hoạch dạy học, hội giảng, thao giảng, chuyên đề và thông báo các Tổ chuyên môn',
    gradient: 'from-[#28bd42] via-[#1ea839] to-[#117e27]',
    activeBtn: 'bg-[#158029] text-white',
  },
  party: {
    title: 'Thông báo Bộ phận Đảng bộ',
    subtitle: 'Thông báo nội bộ Đảng ủy, nghị quyết và lịch sinh hoạt Chi bộ (chỉ dành cho Đảng viên)',
    gradient: 'from-[#f03232] via-[#d91d24] to-[#a91117]',
    activeBtn: 'bg-[#c8181f] text-white',
  },
  union: {
    title: 'Thông báo Công đoàn / Đoàn thể',
    subtitle: 'Hoạt động Công đoàn, Chi đoàn giáo viên, Liên đội và phong trào đoàn thể nhà trường',
    gradient: 'from-[#9852fa] via-[#7c3aed] to-[#5b21b6]',
    activeBtn: 'bg-[#7c3aed] text-white',
  },
  directive: {
    title: 'Công văn chỉ đạo cấp trên',
    subtitle: 'Công văn mới nhất từ Bộ GD&ĐT, UBND tỉnh, Sở GD&ĐT và UBND phường',
    gradient: 'from-[#0d9488] via-[#0f766e] to-[#115e59]',
    activeBtn: 'bg-[#0f766e] text-white',
  },
};

export function AnnouncementsDirectoryModal({
  initialCategory,
  onClose,
  onOpenAnnouncement,
  onOpenStats,
  onOpenPublish,
}: {
  initialCategory: AnnouncementCategory | 'ALL';
  onClose: () => void;
  onOpenAnnouncement: (ann: Announcement) => void;
  onOpenStats: (ann: Announcement) => void;
  onOpenPublish: (cat?: AnnouncementCategory) => void;
}) {
  const { data, currentUser, permissions } = useSchool();
  const isSectionLocked = initialCategory !== 'ALL';
  const lockedCategory: AnnouncementCategory | 'ALL' =
    initialCategory === 'party' && !permissions.canAccessParty ? 'school' : initialCategory;

  const [category, setCategory] = useState<AnnouncementCategory | 'ALL'>(lockedCategory);
  const [readFilter, setReadFilter] = useState<'ALL' | 'UNREAD' | 'DONE'>('ALL');
  const [unitFilter, setUnitFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const effectiveCategory: AnnouncementCategory | 'ALL' = isSectionLocked ? lockedCategory : category;

  const bellSummary = useMemo(
    () => computeBellNotifications(data.announcements, data.users, data.readReceipts, currentUser),
    [data.announcements, data.users, data.readReceipts, currentUser]
  );

  const categoryItems = useMemo(() => {
    if (effectiveCategory === 'ALL') return bellSummary.allVisibleWithStats;
    return bellSummary.byDepartment[effectiveCategory].items;
  }, [bellSummary, effectiveCategory]);

  const unitOptions = useMemo(() => {
    const set = new Set<string>();
    categoryItems.forEach(({ announcement: a }) => {
      const unit = (a.authorDepartment || a.issuingAgency || '').trim();
      if (unit) set.add(unit);
    });
    return Array.from(set);
  }, [categoryItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categoryItems.filter(({ announcement: a, allStaffRead }) => {
      if (readFilter === 'UNREAD' && allStaffRead) return false;
      if (readFilter === 'DONE' && !allStaffRead) return false;
      const unit = (a.authorDepartment || a.issuingAgency || '').trim();
      if (unitFilter !== 'ALL' && unit !== unitFilter) return false;
      if (
        q &&
        !`${a.title} ${a.summary} ${a.documentNumber || ''} ${a.issuingAgency || ''} ${a.authorDepartment || ''}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [categoryItems, readFilter, unitFilter, search]);

  const tabs: { id: AnnouncementCategory | 'ALL'; label: string; pendingCount: number }[] = [
    { id: 'school', label: 'Nhà trường', pendingCount: bellSummary.byDepartment.school.pendingCount },
    { id: 'professional', label: 'Chuyên môn', pendingCount: bellSummary.byDepartment.professional.pendingCount },
    ...(permissions.canAccessParty
      ? [{ id: 'party' as const, label: 'Đảng bộ', pendingCount: bellSummary.byDepartment.party.pendingCount }]
      : []),
    { id: 'union', label: 'Công đoàn/Đoàn thể', pendingCount: bellSummary.byDepartment.union.pendingCount },
    { id: 'directive', label: 'Văn bản cấp trên', pendingCount: bellSummary.byDepartment.directive.pendingCount },
    { id: 'ALL', label: 'Tất cả bộ phận', pendingCount: bellSummary.badgeCount },
  ];

  const meta = DEPARTMENT_MODAL_META[effectiveCategory];
  const activePending =
    effectiveCategory === 'ALL'
      ? bellSummary.badgeCount
      : bellSummary.byDepartment[effectiveCategory].pendingCount;
  const canPublishActive =
    effectiveCategory === 'ALL'
      ? permissions.canPublishAnnouncement
      : permissions.canPublishCategory(effectiveCategory);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={meta.title}
    >
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className={`flex items-center justify-between bg-gradient-to-r ${meta.gradient} px-5 py-3.5 text-white`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <Megaphone className="h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-extrabold uppercase truncate">{meta.title}</h3>
                {activePending > 0 ? (
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-extrabold">
                    {activePending} chưa đọc hết
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-400/25 px-2 py-0.5 text-[10px] font-extrabold text-emerald-50">
                    Tất cả nhân sự đã đọc xong
                  </span>
                )}
              </div>
              <p className="text-[11px] text-white/90 truncate">{meta.subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canPublishActive && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPublish(effectiveCategory === 'ALL' ? undefined : effectiveCategory);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/30 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Đăng mới
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng danh sách thông báo"
              className="rounded-full p-1 hover:bg-white/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-2.5 border-b border-slate-200 bg-slate-50 px-5 py-3">
          {isSectionLocked ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-600">
                Phạm vi riêng biệt: <strong className="text-slate-900">{meta.title}</strong> ({categoryItems.length} thông báo)
              </span>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'ALL' as const, label: `Tất cả (${categoryItems.length})` },
                    { id: 'UNREAD' as const, label: `Còn chưa đọc (${activePending})` },
                    { id: 'DONE' as const, label: `Đã đọc đủ (${categoryItems.length - activePending})` },
                  ] as const
                ).map((rf) => (
                  <button
                    key={rf.id}
                    type="button"
                    onClick={() => setReadFilter(rf.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                      readFilter === rf.id
                        ? `${meta.activeBtn} shadow-2xs`
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-sky-50'
                    }`}
                  >
                    {rf.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setCategory(tab.id);
                    setUnitFilter('ALL');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    effectiveCategory === tab.id
                      ? `${DEPARTMENT_MODAL_META[tab.id].activeBtn} shadow-xs`
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-sky-50'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.pendingCount > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
                        effectiveCategory === tab.id ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {tab.pendingCount}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm số hiệu, tiêu đề thông báo..."
                aria-label="Tìm kiếm thông báo"
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
            {unitOptions.length > 1 && (
              <select
                aria-label="Lọc theo đơn vị ban hành"
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Tất cả đơn vị ({unitOptions.length})</option>
                {unitOptions.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="max-h-[58vh] divide-y divide-slate-100 overflow-y-auto px-5 py-2">
          {filtered.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">
              Không có văn bản / thông báo phù hợp trong bộ phận này.
            </p>
          ) : (
            filtered.map(({ announcement: ann, stats, allStaffRead, isCurrentUserRead }) => (
              <div key={ann.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-3">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAnnouncement(ann);
                  }}
                  className="min-w-0 flex-1 text-left group cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded bg-blue-50 px-1.5 py-0.5 font-bold text-blue-700">
                      {ann.issuingAgency || ann.authorDepartment}
                    </span>
                    {ann.documentNumber && (
                      <span className="font-mono font-semibold text-slate-500">{ann.documentNumber}</span>
                    )}
                    <span className="text-slate-400">
                      {(ann.issuedDate || ann.createdAt.slice(0, 10)).split('-').reverse().join('/')}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        allStaffRead
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {allStaffRead
                        ? `Tất cả nhân sự đã đọc (${stats.readCount}/${stats.totalRecipients})`
                        : `Còn ${stats.unreadCount} nhân sự chưa đọc`}
                    </span>
                    {currentUser && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isCurrentUserRead ? 'bg-sky-50 text-blue-700' : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {isCurrentUserRead ? 'Bạn đã đọc' : 'Bạn chưa xác nhận'}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs font-extrabold text-slate-900 group-hover:text-blue-700">
                    {ann.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 line-clamp-2 whitespace-pre-line">{ann.summary}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                    <span>Người đăng: <strong className="text-slate-700">{ann.authorName}</strong></span>
                    {ann.attachment && (
                      <span className="rounded bg-sky-50 border border-sky-200 px-1.5 py-0.2 font-semibold text-blue-700">
                        📎 {ann.attachment.fileName}
                      </span>
                    )}
                    {ann.confirmDeadline && (
                      <span className="font-semibold text-rose-700">
                        Hạn: {ann.confirmDeadline.split('-').reverse().join('/')}
                      </span>
                    )}
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenStats(ann);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5 text-blue-600" />
                    {stats.readCount}/{stats.totalRecipients}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAnnouncement(ann);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0b6be0] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-700 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Xem
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
