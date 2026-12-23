import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Camera,
  ChevronDown,
  ClipboardCheck,
  CloudCheck,
  Database,
  FileText,
  Flag,
  Globe,
  GraduationCap,
  HelpCircle,
  History,
  Home,
  KeyRound,
  LayoutGrid,
  LogOut,
  MapPin,
  School,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  CAMPUS_AERIAL_URL,
  SCHOOL_LOGO_URL,
  SCHOOL_NAME,
  type Announcement,
  type AnnouncementCategory,
  type ModuleId,
} from '../types/school';
import {
  computeBellNotifications,
  resolveModuleNotificationCategory,
} from '../utils/schoolLogic';

interface LayoutHeaderProps {
  onOpenAnnouncement: (ann: Announcement) => void;
  onFocusLogin?: () => void;
}

export function LayoutHeader({ onOpenAnnouncement, onFocusLogin }: LayoutHeaderProps) {
  const {
    currentUser,
    permissions,
    isPreviewSession,
    syncStatus,
    syncLabel,
    activeModule,
    setActiveModule,
    openDocumentsTab,
    openUtilitiesTab,
    openGalleryCategory,
    openAdminTab,
    setAnnouncementListCategory,
    setShowChangePasswordModal,
    data,
    switchPreviewAccount,
    loginWithGoogle,
    logout,
  } = useSchool();

  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [notifDeptTab, setNotifDeptTab] = useState<AnnouncementCategory | 'ALL'>('ALL');
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);

  // Align bell notification scope with the currently active module section
  useEffect(() => {
    setNotifDeptTab(resolveModuleNotificationCategory(activeModule, permissions.canAccessParty));
  }, [activeModule, permissions.canAccessParty]);

  const bellSummary = useMemo(
    () => computeBellNotifications(data.announcements, data.users, data.readReceipts, currentUser),
    [data.announcements, data.users, data.readReceipts, currentUser]
  );

  const activeBellItems = useMemo(() => {
    if (notifDeptTab === 'ALL') return bellSummary.pendingAnnouncements;
    return bellSummary.byDepartment[notifDeptTab].pendingItems;
  }, [bellSummary, notifDeptTab]);

  const bellDepartmentTabs: { id: AnnouncementCategory | 'ALL'; label: string; count: number }[] = [
    { id: 'ALL', label: 'Tất cả', count: bellSummary.badgeCount },
    { id: 'school', label: 'Nhà trường', count: bellSummary.byDepartment.school.pendingCount },
    { id: 'professional', label: 'Chuyên môn', count: bellSummary.byDepartment.professional.pendingCount },
    { id: 'union', label: 'Công đoàn/ĐT', count: bellSummary.byDepartment.union.pendingCount },
    { id: 'directive', label: 'VB cấp trên', count: bellSummary.byDepartment.directive.pendingCount },
    ...(permissions.canAccessParty
      ? [{ id: 'party' as const, label: 'Đảng bộ', count: bellSummary.byDepartment.party.pendingCount }]
      : []),
  ];

  const schoolModuleGroup: ModuleId[] = [
    'classes',
    'students',
    'staff',
    'assets',
    'tasks',
    'admin',
    'reports',
    'gallery',
  ];
  const profModuleGroup: ModuleId[] = ['teams', 'documents'];
  const utilityModuleGroup: ModuleId[] = ['utilities', 'ai_tools', 'portal'];

  const isTopNavActive = (key: 'dashboard' | 'school' | 'professional' | 'party' | 'utilities') => {
    if (key === 'dashboard') return activeModule === 'dashboard';
    if (key === 'school') return schoolModuleGroup.includes(activeModule);
    if (key === 'professional') return profModuleGroup.includes(activeModule);
    if (key === 'party') return activeModule === 'party';
    if (key === 'utilities') return utilityModuleGroup.includes(activeModule);
    return false;
  };

  const secondaryModules: { id: ModuleId; label: string; icon: React.ReactNode; onClick?: () => void }[] = [
    { id: 'classes', label: 'Lớp & Học sinh', icon: <GraduationCap className="h-3.5 w-3.5" /> },
    { id: 'staff', label: 'Nhân sự', icon: <Users className="h-3.5 w-3.5" /> },
    { id: 'teams', label: 'Tổ chuyên môn', icon: <BookOpen className="h-3.5 w-3.5" /> },
    ...(permissions.canAccessParty
      ? [{ id: 'party' as ModuleId, label: 'Đảng bộ', icon: <Flag className="h-3.5 w-3.5 text-red-600" /> }]
      : []),
    {
      id: 'documents',
      label: 'Lịch tuần & Công văn',
      icon: <FileText className="h-3.5 w-3.5" />,
      onClick: () => openDocumentsTab('weekly', 'ALL'),
    },
    { id: 'tasks', label: 'Công việc', icon: <ClipboardCheck className="h-3.5 w-3.5" /> },
    { id: 'assets', label: 'Cơ sở vật chất', icon: <Building2 className="h-3.5 w-3.5" /> },
    {
      id: 'gallery',
      label: 'Hình ảnh hoạt động',
      icon: <Camera className="h-3.5 w-3.5" />,
      onClick: () => openGalleryCategory('ALL'),
    },
    { id: 'ai_tools', label: 'Công cụ AI', icon: <Sparkles className="h-3.5 w-3.5" /> },
    {
      id: 'utilities',
      label: 'Tiện ích & Học liệu',
      icon: <Wrench className="h-3.5 w-3.5" />,
      onClick: () => openUtilitiesTab('library'),
    },
    { id: 'portal', label: 'Cổng thông tin', icon: <Globe className="h-3.5 w-3.5" /> },
    { id: 'reports', label: 'Báo cáo – TK', icon: <BarChart3 className="h-3.5 w-3.5" /> },
    ...(permissions.isLeadership
      ? [
          {
            id: 'admin' as ModuleId,
            label: 'Quản trị HT',
            icon: <Settings className="h-3.5 w-3.5" />,
            onClick: () => openAdminTab('rbac'),
          },
        ]
      : []),
  ];

  const handleCloseMenus = () => {
    setShowNotifMenu(false);
    setShowUserMenu(false);
  };

  return (
    <header className="w-full shadow-md relative z-30">
      {/* OFFICIAL SCHOOL HERO BANNER — faithful to uploaded design template */}
      <div className="relative overflow-hidden bg-gradient-to-r from-[#bfe4ff] via-[#e2f3ff] to-[#d6eeff] border-b border-sky-200/80">
        {/* Right-side blended real aerial photo of the school campus */}
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[44%] lg:block">
          <img
            src={CAMPUS_AERIAL_URL}
            alt="Toàn cảnh Trường Tiểu học Hoài Nhơn"
            className="h-full w-full object-cover object-center"
            style={{
              WebkitMaskImage:
                'linear-gradient(to right, rgba(0,0,0,0) 0%, rgba(0,0,0,0.45) 18%, rgba(0,0,0,1) 40%)',
              maskImage:
                'linear-gradient(to right, rgba(0,0,0,0) 0%, rgba(0,0,0,0.45) 18%, rgba(0,0,0,1) 40%)',
            }}
          />
        </div>

        {/* Left decorative sky wave glow */}
        <div
          className="pointer-events-none absolute -left-16 -top-12 h-52 w-52 rounded-full bg-sky-400/20 blur-2xl"
          aria-hidden="true"
        />

        <div className="relative mx-auto flex max-w-[1440px] items-center gap-3 sm:gap-5 px-3 sm:px-5 py-2.5 sm:py-3">
          {/* Circular Official School Logo */}
          <button
            type="button"
            onClick={() => {
              handleCloseMenus();
              setActiveModule('dashboard');
            }}
            aria-label="Về trang chủ Trường Tiểu học Hoài Nhơn"
            className="shrink-0 rounded-full bg-white p-0.5 shadow-md ring-2 ring-sky-500/40 transition-transform hover:scale-[1.03] cursor-pointer"
          >
            <img
              src={SCHOOL_LOGO_URL}
              alt="Logo Trường Tiểu học Hoài Nhơn"
              className="h-16 w-16 sm:h-20 sm:w-20 md:h-[92px] md:w-[92px] rounded-full object-cover"
            />
          </button>

          {/* Deep-blue vertical rule */}
          <div className="hidden sm:block h-16 md:h-20 w-[2px] shrink-0 rounded-full bg-[#194da3]/85" />

          {/* Official School Title Block */}
          <div className="min-w-0 flex-1 py-0.5">
            <h1
              className="text-lg sm:text-2xl md:text-[32px] lg:text-[36px] font-black uppercase tracking-tight leading-none text-[#d71920]"
              style={{
                textShadow:
                  '2px 0 0 #ffffff, -2px 0 0 #ffffff, 0 2px 0 #ffffff, 0 -2px 0 #ffffff, 2px 2px 3px rgba(15,23,42,0.22)',
              }}
            >
              {SCHOOL_NAME}
            </h1>
            <p
              className="mt-1 text-xs sm:text-sm md:text-lg lg:text-[21px] font-extrabold uppercase tracking-tight text-[#0d2d7a] leading-tight"
              style={{
                textShadow: '0 1px 0 rgba(255,255,255,0.9)',
              }}
            >
              HỆ THỐNG QUẢN LÝ VÀ ĐIỀU HÀNH NHÀ TRƯỜNG
            </p>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] sm:text-xs md:text-sm font-bold text-[#102c6c]">
              <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-[#d71920] fill-[#d71920]/15" />
              <span className="truncate">Địa chỉ: Phường Hoài Nhơn, Tỉnh Gia Lai</span>
            </div>
          </div>
        </div>
      </div>

      {/* PRIMARY VIBRANT BLUE NAVIGATION BAR */}
      <nav
        aria-label="Điều hướng chính"
        className="bg-gradient-to-b from-[#2094ff] via-[#0a71e6] to-[#0454bd] border-t border-sky-300/60 border-b border-[#043e92] shadow-inner"
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-1.5">
          {/* Left 5 Pillar Navigation Pills */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                handleCloseMenus();
                setActiveModule('dashboard');
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
                isTopNavActive('dashboard')
                  ? 'bg-white text-[#085ec9] shadow-[0_2px_6px_rgba(0,0,0,0.2)]'
                  : 'border border-sky-300/60 bg-[#0d6ce0]/65 text-white hover:bg-white/20'
              }`}
            >
              <Home className="h-4 w-4 shrink-0" />
              <span>Tổng quan</span>
            </button>

            <button
              type="button"
              onClick={() => {
                handleCloseMenus();
                setActiveModule('classes');
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                isTopNavActive('school')
                  ? 'bg-white text-[#085ec9] shadow-[0_2px_6px_rgba(0,0,0,0.2)]'
                  : 'border border-sky-300/60 bg-[#0d6ce0]/65 text-white hover:bg-white/20'
              }`}
            >
              <School className="h-4 w-4 shrink-0 text-amber-300" />
              <span>Nhà trường</span>
            </button>

            <button
              type="button"
              onClick={() => {
                handleCloseMenus();
                setActiveModule('teams');
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                isTopNavActive('professional')
                  ? 'bg-white text-[#085ec9] shadow-[0_2px_6px_rgba(0,0,0,0.2)]'
                  : 'border border-sky-300/60 bg-[#0d6ce0]/65 text-white hover:bg-white/20'
              }`}
            >
              <BookOpen className="h-4 w-4 shrink-0 text-sky-100" />
              <span>Chuyên môn</span>
            </button>

            {permissions.canAccessParty && (
              <button
                type="button"
                onClick={() => {
                  handleCloseMenus();
                  setActiveModule('party');
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  isTopNavActive('party')
                    ? 'bg-white text-[#b91c1c] shadow-[0_2px_6px_rgba(0,0,0,0.2)]'
                    : 'border border-sky-300/60 bg-[#0d6ce0]/65 text-white hover:bg-white/20'
                }`}
              >
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-sm bg-[#d91d24] text-[10px] font-black text-amber-300 shadow-xs">
                  ★
                </span>
                <span>Đảng bộ</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                handleCloseMenus();
                openUtilitiesTab('library');
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                isTopNavActive('utilities')
                  ? 'bg-white text-[#085ec9] shadow-[0_2px_6px_rgba(0,0,0,0.2)]'
                  : 'border border-sky-300/60 bg-[#0d6ce0]/65 text-white hover:bg-white/20'
              }`}
            >
              <LayoutGrid className="h-4 w-4 shrink-0" />
              <span>Tiện ích</span>
            </button>
          </div>

          {/* Right Utility Controls: Bell, Help, User Dropdown */}
          <div className="flex items-center gap-2 sm:gap-2.5 ml-auto">
            {/* Notification Bell — shows count of latest announcements with unread staff; hides badge when all staff finish reading */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifMenu((prev) => !prev);
                  setShowUserMenu(false);
                }}
                aria-label={
                  bellSummary.badgeCount > 0
                    ? `Thông báo mới nhất (${bellSummary.badgeCount} thông báo còn nhân sự chưa đọc)`
                    : 'Thông báo – Tất cả nhân sự đã đọc xong'
                }
                className="relative flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <Bell className="h-5 w-5 fill-white/90" />
                {bellSummary.badgeCount > 0 && (
                  <span
                    data-testid="bell-unread-badge"
                    className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ef232a] px-1 text-[10px] font-extrabold text-white shadow ring-2 ring-[#0769db]"
                  >
                    {bellSummary.badgeCount}
                  </span>
                )}
              </button>

              {showNotifMenu && (
                <div className="absolute right-0 mt-2 w-[340px] sm:w-[410px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl z-50">
                  <div className="flex items-center justify-between bg-[#0b6be0] px-4 py-2.5 text-white">
                    <div>
                      <span className="text-xs font-extrabold uppercase block">
                        {bellSummary.badgeCount > 0
                          ? `Thông báo mới nhất (${bellSummary.badgeCount})`
                          : 'Thông báo – Đã đọc đủ 100%'}
                      </span>
                      <span className="text-[10px] text-sky-100">
                        {bellSummary.badgeCount > 0
                          ? 'Chỉ hiển thị số lượng khi vẫn còn nhân sự chưa đọc'
                          : 'Tất cả nhân sự đã xác nhận đọc xong mọi thông báo'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowNotifMenu(false)}
                      aria-label="Đóng danh sách thông báo"
                      className="rounded p-0.5 hover:bg-white/20 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Department Tabs inside Bell Dropdown */}
                  <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50 px-3 py-2">
                    {bellDepartmentTabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setNotifDeptTab(tab.id)}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                          notifDeptTab === tab.id
                            ? 'bg-[#0b6be0] text-white'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-sky-50'
                        }`}
                      >
                        <span>{tab.label}</span>
                        {tab.count > 0 && (
                          <span
                            className={`rounded-full px-1.5 py-0.2 text-[9px] font-extrabold ${
                              notifDeptTab === tab.id
                                ? 'bg-white/25 text-white'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {tab.count}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                    {activeBellItems.length === 0 ? (
                      <div className="p-5 text-center">
                        <p className="text-xs font-bold text-emerald-700">
                          Tất cả nhân sự đã đọc xong thông báo!
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Không còn thông báo chưa hoàn tất xác nhận đọc ở bộ phận này.
                        </p>
                      </div>
                    ) : (
                      activeBellItems.slice(0, 8).map(({ announcement: ann, stats, isCurrentUserRead }) => {
                        const deptName =
                          ann.category === 'party'
                            ? 'Đảng bộ'
                            : ann.category === 'professional'
                              ? 'Chuyên môn'
                              : ann.category === 'union'
                                ? 'Công đoàn/ĐT'
                                : ann.category === 'directive'
                                  ? 'VB cấp trên'
                                  : 'Nhà trường';
                        const deptBadge =
                          ann.category === 'party'
                            ? 'bg-rose-100 text-rose-700'
                            : ann.category === 'professional'
                              ? 'bg-emerald-100 text-emerald-700'
                              : ann.category === 'union'
                                ? 'bg-violet-100 text-violet-700'
                                : ann.category === 'directive'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-sky-100 text-blue-700';
                        return (
                          <button
                            key={ann.id}
                            type="button"
                            onClick={() => {
                              setShowNotifMenu(false);
                              onOpenAnnouncement(ann);
                            }}
                            className="w-full px-4 py-2.5 text-left hover:bg-sky-50 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className={`shrink-0 rounded px-1.5 py-0.5 uppercase ${deptBadge}`}>
                                  {deptName}
                                </span>
                                <span className="truncate text-slate-500">
                                  {ann.issuingAgency || ann.authorDepartment}
                                </span>
                              </div>
                              <span className="shrink-0 text-rose-600">{ann.priority}</span>
                            </div>
                            <p className="mt-1 text-xs font-semibold text-slate-800 line-clamp-2">
                              {ann.title}
                            </p>
                            <div className="mt-1 flex items-center justify-between text-[10px]">
                              <span className="font-semibold text-slate-600">
                                Đã đọc: <strong className="text-blue-700">{stats.readCount}/{stats.totalRecipients}</strong> · Còn{' '}
                                <strong className="text-rose-600">{stats.unreadCount}</strong> nhân sự chưa đọc
                              </span>
                              {currentUser && (
                                <span className={isCurrentUserRead ? 'font-bold text-emerald-700' : 'font-bold text-amber-700'}>
                                  {isCurrentUserRead ? 'Bạn đã đọc' : 'Bạn chưa đọc'}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotifMenu(false);
                        setAnnouncementListCategory(notifDeptTab);
                      }}
                      className="text-xs font-bold text-[#0b6be0] hover:underline cursor-pointer"
                    >
                      {notifDeptTab === 'school'
                        ? 'Mở tất cả thông báo Nhà trường »'
                        : notifDeptTab === 'professional'
                          ? 'Mở tất cả thông báo Chuyên môn »'
                          : notifDeptTab === 'union'
                            ? 'Mở tất cả thông báo Công đoàn/Đoàn thể »'
                            : notifDeptTab === 'party'
                              ? 'Mở tất cả thông báo Đảng bộ »'
                              : notifDeptTab === 'directive'
                                ? 'Mở tất cả Văn bản cấp trên »'
                                : 'Mở danh mục thông báo các bộ phận »'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Help Button */}
            <button
              type="button"
              onClick={() => {
                handleCloseMenus();
                setShowHelpModal(true);
              }}
              aria-label="Hướng dẫn phân quyền và sử dụng hệ thống"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0769db] shadow-xs hover:bg-sky-50 transition-colors cursor-pointer"
            >
              <HelpCircle className="h-5 w-5" />
            </button>

            {/* User Profile Pill / Login Trigger */}
            {currentUser ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu((prev) => !prev);
                    setShowNotifMenu(false);
                  }}
                  aria-expanded={showUserMenu}
                  aria-label="Tài khoản và phân quyền"
                  className="flex items-center gap-2 rounded-full border border-sky-200/75 bg-[#095ec7]/85 py-1 pl-1.5 pr-3 text-left text-white hover:bg-[#0853b2] transition-colors cursor-pointer"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-extrabold text-[#0b6be0] shadow-xs">
                    {currentUser.fullName
                      .split(' ')
                      .slice(-2)
                      .map((w) => w[0])
                      .join('')
                      .toUpperCase()}
                  </div>
                  <div className="hidden sm:block leading-tight max-w-[140px]">
                    <div className="truncate text-xs font-extrabold">{currentUser.fullName}</div>
                    <div className="truncate text-[10px] text-sky-100">{permissions.roleGroupLabel}</div>
                  </div>
                  <ChevronDown className="h-3.5 w-3.5 text-sky-100 shrink-0" />
                </button>

                {showUserMenu && (
                  <div className="absolute right-0 mt-2 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl z-50 text-xs">
                    <div className="bg-gradient-to-r from-[#0b6be0] to-[#1a84f2] p-3.5 text-white">
                      <p className="font-extrabold text-sm">{currentUser.fullName}</p>
                      <p className="text-[11px] text-sky-100">{currentUser.title}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <span className="rounded bg-white/20 px-2 py-0.5 text-[10px] font-bold">
                          Vai trò: {permissions.roleGroupLabel}
                        </span>
                        {permissions.canAccessParty && (
                          <span className="rounded bg-red-600/90 px-2 py-0.5 text-[10px] font-bold">
                            Đảng viên
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-2 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowUserMenu(false);
                          setActiveModule('tasks');
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-slate-700 hover:bg-sky-50 hover:text-blue-700 cursor-pointer"
                      >
                        <ClipboardCheck className="h-4 w-4 text-blue-600" />
                        Công việc & Nhiệm vụ
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowUserMenu(false);
                          setActiveModule('reports');
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-slate-700 hover:bg-sky-50 hover:text-blue-700 cursor-pointer"
                      >
                        <BarChart3 className="h-4 w-4 text-emerald-600" />
                        Báo cáo – Thống kê
                      </button>
                      {permissions.isLeadership && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowUserMenu(false);
                            openAdminTab('rbac');
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-slate-700 hover:bg-sky-50 hover:text-blue-700 cursor-pointer"
                        >
                          <Settings className="h-4 w-4 text-indigo-600" />
                          Quản trị hệ thống & Phân quyền
                        </button>
                      )}
                      {permissions.canManageBackups && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowUserMenu(false);
                            openAdminTab('backup');
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-slate-700 hover:bg-sky-50 hover:text-blue-700 cursor-pointer"
                        >
                          <Database className="h-4 w-4 text-emerald-600" />
                          Sao lưu & Phục hồi độc lập
                        </button>
                      )}
                      {permissions.canViewAuditLogs && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowUserMenu(false);
                            openAdminTab('logs');
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-slate-700 hover:bg-sky-50 hover:text-blue-700 cursor-pointer"
                        >
                          <History className="h-4 w-4 text-amber-600" />
                          Lịch sử hoạt động toàn trường
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setShowUserMenu(false);
                          setShowChangePasswordModal(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-blue-800 hover:bg-blue-50 cursor-pointer"
                      >
                        <KeyRound className="h-4 w-4 text-blue-600" />
                        Đổi mật khẩu tài khoản
                      </button>

                      <div className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-1.5 text-[10px] font-semibold text-slate-600">
                        <CloudCheck
                          className={`h-3.5 w-3.5 shrink-0 ${
                            syncStatus === 'synced'
                              ? 'text-emerald-600'
                              : syncStatus === 'syncing'
                                ? 'text-blue-600 animate-pulse'
                                : 'text-amber-600'
                          }`}
                        />
                        <span className="truncate">{syncLabel}</span>
                      </div>

                      {isPreviewSession && (
                        <div className="mt-1 border-t border-slate-100 pt-2 px-2 pb-1">
                          <label
                            htmlFor="header-role-switch"
                            className="mb-1 block text-[10px] font-bold uppercase text-slate-500"
                          >
                            Chuyển nhanh tài khoản kiểm thử
                          </label>
                          <select
                            id="header-role-switch"
                            value={currentUser.uid}
                            onChange={(e) => {
                              switchPreviewAccount(e.target.value);
                              setShowUserMenu(false);
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold text-slate-800"
                          >
                            {data.users.map((u) => (
                              <option key={u.uid} value={u.uid}>
                                {u.fullName} — {u.title}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              setShowUserMenu(false);
                              loginWithGoogle();
                            }}
                            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 font-bold text-blue-700 hover:bg-blue-100 cursor-pointer"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Kết nối Google / Firestore
                          </button>
                        </div>
                      )}

                      <div className="border-t border-slate-100 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setShowUserMenu(false);
                            logout();
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <LogOut className="h-4 w-4" />
                          Đăng xuất
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setActiveModule('dashboard');
                  onFocusLogin?.();
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/15 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-white/25 transition-colors cursor-pointer"
              >
                <UserCheck className="h-4 w-4" />
                <span>Đăng nhập</span>
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* SECONDARY SUB-MODULE BAR — visible when navigating inside a management sub-page */}
      {activeModule !== 'dashboard' && (
        <div className="border-b border-sky-200 bg-white/95 backdrop-blur-xs">
          <div className="mx-auto flex max-w-[1440px] items-center gap-1.5 overflow-x-auto px-3 sm:px-4 py-2">
            <button
              type="button"
              onClick={() => setActiveModule('dashboard')}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-extrabold text-blue-700 hover:bg-blue-100 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Trang chủ
            </button>
            <div className="h-4 w-px bg-slate-200 mx-0.5 shrink-0" />
            {secondaryModules.map((mod) => {
              const active =
                activeModule === mod.id ||
                (mod.id === 'classes' && activeModule === 'students');
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    if (mod.onClick) mod.onClick();
                    else setActiveModule(mod.id);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0b6be0] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {mod.icon}
                  <span>{mod.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* HELP & RBAC GUIDE MODAL */}
      {showHelpModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Hướng dẫn phân quyền hệ thống"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between bg-gradient-to-r from-[#0b6be0] to-[#1a84f2] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5" />
                <h3 className="text-sm font-extrabold uppercase">Phân quyền & Hướng dẫn sử dụng</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                aria-label="Đóng hướng dẫn"
                className="rounded-full p-1 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs text-slate-700 leading-relaxed">
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3">
                <p className="font-extrabold text-blue-900">1. Admin (Quản trị hệ thống)</p>
                <p className="mt-0.5">Toàn quyền quản trị hệ thống: thêm, sửa, xóa dữ liệu, phân quyền tài khoản, chốt danh sách lớp và quản lý điểm trường.</p>
              </div>
              <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3">
                <p className="font-extrabold text-sky-900">2. Ban giám hiệu (Hiệu trưởng / Phó Hiệu trưởng)</p>
                <p className="mt-0.5">Điều hành toàn trường, ban hành thông báo, theo dõi tiến độ công việc, cơ sở vật chất và báo cáo tổng hợp.</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                <p className="font-extrabold text-emerald-900">3. Tổ trưởng chuyên môn</p>
                <p className="mt-0.5">Quản lý kế hoạch, sinh hoạt tổ chuyên môn, giao việc tổ, đăng thông báo chuyên môn và theo dõi tiến độ tổ.</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                <p className="font-extrabold text-amber-900">4. Giáo viên</p>
                <p className="mt-0.5">Xem và xác nhận đọc thông báo, nhận nhiệm vụ, cập nhật trạng thái công việc được giao và điểm danh/nhận xét lớp chủ nhiệm theo tuần.</p>
              </div>
            </div>
            <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="rounded-lg bg-[#0b6be0] px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
