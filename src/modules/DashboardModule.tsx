import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  Camera,
  ClipboardCheck,
  Cpu,
  Database,
  Eye,
  FileText,
  Flag,
  Globe,
  GraduationCap,
  History,
  Image as ImageIcon,
  Landmark,
  LayoutGrid,
  Library,
  Lock,
  Megaphone,
  School,
  Settings,
  Users,
  Wrench,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import type { ActivityPhoto, Announcement } from '../types/school';
import {
  computeAggregateReadStats,
  computeBellNotifications,
  computeSystemOverviewStats,
  getVisibleActivityPhotos,
  getVisibleAnnouncements,
} from '../utils/schoolLogic';
import { PortalAuthCard } from '../components/PortalAuthCard';
import { PhotoLightboxModal } from './GalleryModule';
import { StatDrilldownModal, type StatDrilldownKind } from '../components/DashboardModals';

interface DashboardModuleProps {
  onOpenAnnouncement: (ann: Announcement) => void;
  onOpenStats: (ann: Announcement) => void;
  onOpenPublish: () => void;
  usernameInputRef?: React.RefObject<HTMLInputElement | null>;
}

function formatShortDate(iso: string): string {
  const clean = iso.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function DashboardModule({
  onOpenAnnouncement,
  onOpenStats,
  onOpenPublish,
  usernameInputRef,
}: DashboardModuleProps) {
  const {
    currentUser,
    permissions,
    data,
    setActiveModule,
    openAdminTab,
    openDocumentsTab,
    openUtilitiesTab,
    openPartyTab,
    openGalleryCategory,
    openAssetsWithFilter,
    setAnnouncementListCategory,
    getProtectedFileUrl,
    incrementPhotoView,
    showToast,
  } = useSchool();

  const [lightboxPhoto, setLightboxPhoto] = useState<ActivityPhoto | null>(null);
  const [drilldownKind, setDrilldownKind] = useState<StatDrilldownKind | null>(null);
  const [noticeDeptTab, setNoticeDeptTab] = useState<'school' | 'professional' | 'union' | 'party'>('school');

  const activeNoticeDept: 'school' | 'professional' | 'union' | 'party' =
    noticeDeptTab === 'party' && !permissions.canAccessParty ? 'school' : noticeDeptTab;

  const requireAuth = (action: () => void, allowPublic = false) => {
    if (!currentUser && !allowPublic) {
      showToast('info', 'Vui lòng đăng nhập hệ thống ở khung ĐĂNG NHẬP HỆ THỐNG để truy cập phân hệ quản trị.');
      usernameInputRef?.current?.focus();
      return;
    }
    action();
  };

  // Live bell & per-department notification summary (RBAC enforced)
  const bellSummary = useMemo(
    () => computeBellNotifications(data.announcements, data.users, data.readReceipts, currentUser),
    [data.announcements, data.users, data.readReceipts, currentUser]
  );

  // Visible Announcements (RBAC enforced: Party notices hidden unless canAccessParty)
  const visibleAnnouncements = useMemo(
    () =>
      currentUser
        ? getVisibleAnnouncements(data.announcements, currentUser)
        : data.announcements
            .filter((a) => a.status === 'published' && a.category !== 'party')
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.announcements, currentUser]
  );

  // Panel 1: Department-separated latest notices (Nhà trường / Chuyên môn / Đảng bộ)
  const latestDepartmentNotices = useMemo(
    () => bellSummary.byDepartment[activeNoticeDept].items.slice(0, 3),
    [bellSummary, activeNoticeDept]
  );

  // Panel 2: Latest Official Dispatches from Bộ GD&ĐT, Sở GD&ĐT, UBND tỉnh / Phường (newest first)
  const latestOfficialDispatches = useMemo(
    () =>
      [...visibleAnnouncements]
        .filter((a) => a.category === 'directive')
        .sort((a, b) =>
          (b.issuedDate || b.createdAt.slice(0, 10)).localeCompare(
            a.issuedDate || a.createdAt.slice(0, 10)
          )
        )
        .slice(0, 3),
    [visibleAnnouncements]
  );

  const generalReadStats = useMemo(
    () =>
      computeAggregateReadStats(
        latestDepartmentNotices.map((item) => item.announcement),
        data.users,
        data.readReceipts
      ),
    [latestDepartmentNotices, data.users, data.readReceipts]
  );

  const dispatchReadStats = useMemo(
    () => computeAggregateReadStats(latestOfficialDispatches, data.users, data.readReceipts),
    [latestOfficialDispatches, data.users, data.readReceipts]
  );

  // Panel 3: Latest Activity Photos
  const visiblePhotos = useMemo(
    () => getVisibleActivityPhotos(data.activityPhotos, permissions.canAccessParty),
    [data.activityPhotos, permissions.canAccessParty]
  );
  const totalPhotoViews = useMemo(
    () => visiblePhotos.reduce((sum, p) => sum + (p.views || 0), 0),
    [visiblePhotos]
  );

  // Bottom Row: Live Database System Overview Statistics
  const systemStats = useMemo(
    () => computeSystemOverviewStats(data, permissions.canAccessParty),
    [data, permissions.canAccessParty]
  );

  const lastUpdatedLabel = useMemo(() => {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} - ${hh}:${min}`;
  }, [data]);

  const handlePhotoClick = (photo: ActivityPhoto) => {
    incrementPhotoView(photo.id);
    setLightboxPhoto({ ...photo, views: (photo.views || 0) + 1 });
  };

  const handleOpenStatCell = (kind: StatDrilldownKind) => {
    if (kind === 'tasks_party' && !permissions.canAccessParty) {
      showToast('error', 'Số liệu chi tiết Đảng bộ chỉ hiển thị với tài khoản Đảng viên.');
      return;
    }
    requireAuth(() => setDrilldownKind(kind));
  };

  return (
    <div className="space-y-3.5 pb-4">
      {/* =====================================================================
          ROW 1: 4 COLORED FUNCTIONAL PILLAR CARDS + RIGHT LOGIN/ACCOUNT CARD
          ===================================================================== */}
      <section aria-label="Phân hệ chức năng chính" className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-12">
        {/* CARD 1: NHÀ TRƯỜNG (BLUE — 8 tiles in 2x4 grid) */}
        <div className="xl:col-span-3 flex flex-col rounded-2xl border-2 border-white bg-gradient-to-b from-[#e6f3ff] to-[#f4faff] p-2.5 shadow-[0_6px_16px_rgba(11,107,224,0.12)]">
          <div className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#1f96ff] via-[#0b75e8] to-[#0452ba] px-3 py-2 text-white shadow-sm">
            <School className="h-5 w-5 text-amber-300 shrink-0" />
            <h2 className="text-sm font-black uppercase tracking-wide">NHÀ TRƯỜNG</h2>
          </div>

          <div className="mt-2.5 grid flex-1 grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => requireAuth(() => openDocumentsTab('weekly', 'school'))}
              className="flex items-center gap-2 rounded-xl border border-sky-200/90 bg-gradient-to-b from-white to-[#eef7ff] px-2.5 py-2.5 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-sm cursor-pointer"
            >
              <Calendar className="h-5 w-5 shrink-0 text-[#d71920]" />
              <span className="text-xs font-extrabold text-[#0b2a6f] leading-tight">Lịch tuần</span>
            </button>

            <button
              type="button"
              onClick={() => setAnnouncementListCategory('school')}
              className="relative flex items-center gap-2 rounded-xl border border-sky-200/90 bg-gradient-to-b from-white to-[#eef7ff] px-2.5 py-2.5 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-sm cursor-pointer"
            >
              <Megaphone className="h-5 w-5 shrink-0 text-[#f59e0b]" />
              <span className="text-xs font-extrabold text-[#0b2a6f] leading-tight">Thông báo</span>
              {bellSummary.byDepartment.school.pendingCount > 0 && (
                <span className="ml-auto rounded-full bg-[#ef232a] px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                  {bellSummary.byDepartment.school.pendingCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => requireAuth(() => setActiveModule('classes'))}
              className="flex items-center gap-2 rounded-xl border border-sky-200/90 bg-gradient-to-b from-white to-[#eef7ff] px-2.5 py-2.5 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-sm cursor-pointer"
            >
              <GraduationCap className="h-5 w-5 shrink-0 text-[#0d7cf2]" />
              <span className="text-xs font-extrabold text-[#0b2a6f] leading-tight">Lớp / Học sinh</span>
            </button>

            <button
              type="button"
              onClick={() => requireAuth(() => setActiveModule('staff'))}
              className="flex items-center gap-2 rounded-xl border border-sky-200/90 bg-gradient-to-b from-white to-[#eef7ff] px-2.5 py-2.5 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-sm cursor-pointer"
            >
              <Users className="h-5 w-5 shrink-0 text-[#1d4ed8]" />
              <span className="text-xs font-extrabold text-[#0b2a6f] leading-tight">Nhân sự</span>
            </button>

            <button
              type="button"
              onClick={() => requireAuth(() => setActiveModule('teams'))}
              className="flex items-center gap-2 rounded-xl border border-sky-200/90 bg-gradient-to-b from-white to-[#eef7ff] px-2.5 py-2.5 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-sm cursor-pointer"
            >
              <BookOpen className="h-5 w-5 shrink-0 text-[#0284c7]" />
              <span className="text-xs font-extrabold text-[#0b2a6f] leading-tight">Tổ chuyên môn</span>
            </button>

            <button
              type="button"
              onClick={() => requireAuth(() => openAssetsWithFilter('ALL'))}
              className="flex items-center gap-2 rounded-xl border border-sky-200/90 bg-gradient-to-b from-white to-[#eef7ff] px-2.5 py-2.5 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-sm cursor-pointer"
            >
              <Building2 className="h-5 w-5 shrink-0 text-[#2563eb]" />
              <span className="text-xs font-extrabold text-[#0b2a6f] leading-tight">Cơ sở vật chất</span>
            </button>

            <button
              type="button"
              onClick={() => requireAuth(() => openAdminTab('campuses'))}
              className="flex items-center gap-2 rounded-xl border border-amber-200/90 bg-gradient-to-b from-white to-[#fff9eb] px-2.5 py-2 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-sm cursor-pointer"
            >
              <Landmark className="h-5 w-5 shrink-0 text-[#d97706]" />
              <span className="text-[11px] font-extrabold text-[#0b2a6f] leading-tight">
                Điểm trường / Phân hiệu
              </span>
            </button>

            <button
              type="button"
              onClick={() => openGalleryCategory('ALL')}
              className="flex items-center gap-2 rounded-xl border border-amber-200/90 bg-gradient-to-b from-white to-[#fff9eb] px-2.5 py-2 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-sm cursor-pointer"
            >
              <Camera className="h-5 w-5 shrink-0 text-[#16a34a]" />
              <span className="text-[11px] font-extrabold text-[#0b2a6f] leading-tight">
                Hình ảnh hoạt động
              </span>
            </button>
          </div>
        </div>

        {/* CARD 2: CHUYÊN MÔN (GREEN — 4 tiles in 2x2 grid) */}
        <div className="xl:col-span-2 flex flex-col rounded-2xl border-2 border-white bg-gradient-to-b from-[#e7f9ec] to-[#f4fdf6] p-2.5 shadow-[0_6px_16px_rgba(21,128,41,0.12)]">
          <div className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#33c749] via-[#1ea839] to-[#117e27] px-3 py-2 text-white shadow-sm">
            <BookOpen className="h-5 w-5 text-white shrink-0" />
            <h2 className="text-sm font-black uppercase tracking-wide">CHUYÊN MÔN</h2>
          </div>

          <div className="mt-2.5 grid flex-1 grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => requireAuth(() => openDocumentsTab('weekly', 'professional'))}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-emerald-200/90 bg-gradient-to-b from-white to-[#effcf2] p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-sm cursor-pointer"
            >
              <Calendar className="h-7 w-7 text-[#0284c7]" />
              <span className="text-xs font-extrabold text-[#0b2a6f]">Lịch tuần</span>
            </button>

            <button
              type="button"
              onClick={() => setAnnouncementListCategory('professional')}
              className="relative flex flex-col items-center justify-center gap-1.5 rounded-xl border border-emerald-200/90 bg-gradient-to-b from-white to-[#effcf2] p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-sm cursor-pointer"
            >
              {bellSummary.byDepartment.professional.pendingCount > 0 && (
                <span className="absolute right-1.5 top-1.5 rounded-full bg-[#ef232a] px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                  {bellSummary.byDepartment.professional.pendingCount}
                </span>
              )}
              <Megaphone className="h-7 w-7 text-[#f59e0b]" />
              <span className="text-xs font-extrabold text-[#0b2a6f]">Thông báo</span>
            </button>

            <button
              type="button"
              onClick={() => requireAuth(() => openDocumentsTab('docs', 'professional'))}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-emerald-200/90 bg-gradient-to-b from-white to-[#effcf2] p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-sm cursor-pointer"
            >
              <FileText className="h-7 w-7 text-[#1d4ed8]" />
              <span className="text-xs font-extrabold text-[#0b2a6f]">Công văn</span>
            </button>

            <button
              type="button"
              onClick={() => openGalleryCategory('Chuyên môn')}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-emerald-200/90 bg-gradient-to-b from-white to-[#effcf2] p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-sm cursor-pointer"
            >
              <ImageIcon className="h-7 w-7 text-[#16a34a]" />
              <span className="text-xs font-extrabold text-[#0b2a6f]">Hình ảnh</span>
            </button>
          </div>
        </div>

        {/* CARD 3: ĐẢNG BỘ (CRIMSON RED — 4 tiles, RBAC-gated) */}
        <div className="xl:col-span-2 flex flex-col rounded-2xl border-2 border-white bg-gradient-to-b from-[#ffeded] to-[#fff7f7] p-2.5 shadow-[0_6px_16px_rgba(185,28,28,0.12)]">
          <div className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#f03232] via-[#d91d24] to-[#a91117] px-3 py-2 text-white shadow-sm">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-amber-300/20 text-xs font-black text-amber-300">
              ★
            </span>
            <h2 className="text-sm font-black uppercase tracking-wide">ĐẢNG BỘ</h2>
          </div>

          {permissions.canAccessParty ? (
            <div className="mt-2.5 grid flex-1 grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => openDocumentsTab('weekly', 'party')}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-rose-200/90 bg-gradient-to-b from-white to-[#fff2f2] p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 hover:border-rose-400 hover:shadow-sm cursor-pointer"
              >
                <Calendar className="h-7 w-7 text-[#d71920]" />
                <span className="text-xs font-extrabold text-[#0b2a6f]">Lịch tuần</span>
              </button>

              <button
                type="button"
                onClick={() => setAnnouncementListCategory('party')}
                className="relative flex flex-col items-center justify-center gap-1.5 rounded-xl border border-rose-200/90 bg-gradient-to-b from-white to-[#fff2f2] p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 hover:border-rose-400 hover:shadow-sm cursor-pointer"
              >
                {bellSummary.byDepartment.party.pendingCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 rounded-full bg-[#ef232a] px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                    {bellSummary.byDepartment.party.pendingCount}
                  </span>
                )}
                <Megaphone className="h-7 w-7 text-[#f59e0b]" />
                <span className="text-xs font-extrabold text-[#0b2a6f]">Thông báo</span>
              </button>

              <button
                type="button"
                onClick={() => openPartyTab('overview')}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-rose-200/90 bg-gradient-to-b from-white to-[#fff2f2] p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 hover:border-rose-400 hover:shadow-sm cursor-pointer"
              >
                <Flag className="h-7 w-7 text-[#d71920]" />
                <span className="text-xs font-extrabold text-[#0b2a6f]">Chi bộ</span>
              </button>

              <button
                type="button"
                onClick={() => openPartyTab('meetings')}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-rose-200/90 bg-gradient-to-b from-white to-[#fff2f2] p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 hover:border-rose-400 hover:shadow-sm cursor-pointer"
              >
                <FileText className="h-7 w-7 text-[#d71920]" />
                <span className="text-xs font-extrabold text-[#0b2a6f]">Công văn</span>
              </button>
            </div>
          ) : (
            <div className="mt-2.5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-rose-200 bg-white/80 p-4 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-700">
                <Lock className="h-5 w-5" />
              </div>
              <p className="mt-2 text-xs font-extrabold text-rose-900">Phân hệ nội bộ Đảng bộ</p>
              <p className="mt-1 text-[11px] text-slate-600 leading-snug">
                {currentUser
                  ? 'Chỉ hiển thị với tài khoản Đảng viên được phân quyền.'
                  : 'Đăng nhập bằng tài khoản Đảng viên để truy cập Chi bộ, Lịch & Công văn Đảng.'}
              </p>
            </div>
          )}
        </div>

        {/* CARD 4: TIỆN ÍCH (PURPLE — 2 top + 1 full-width bottom tile) */}
        <div className="xl:col-span-2 flex flex-col rounded-2xl border-2 border-white bg-gradient-to-b from-[#f1eaff] to-[#faf7ff] p-2.5 shadow-[0_6px_16px_rgba(124,58,237,0.12)]">
          <div className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#9852fa] via-[#7c3aed] to-[#5b21b6] px-3 py-2 text-white shadow-sm">
            <LayoutGrid className="h-5 w-5 text-white shrink-0" />
            <h2 className="text-sm font-black uppercase tracking-wide">TIỆN ÍCH</h2>
          </div>

          <div className="mt-2.5 grid flex-1 grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => requireAuth(() => setActiveModule('ai_tools'))}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-purple-200/90 bg-gradient-to-b from-white to-[#f5f0ff] p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 hover:border-purple-400 hover:shadow-sm cursor-pointer"
            >
              <Cpu className="h-7 w-7 text-[#6d28d9]" />
              <span className="text-xs font-extrabold text-[#0b2a6f] leading-tight">Công cụ AI</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('portal')}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-purple-200/90 bg-gradient-to-b from-white to-[#f5f0ff] p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 hover:border-purple-400 hover:shadow-sm cursor-pointer"
            >
              <Globe className="h-7 w-7 text-[#0284c7]" />
              <span className="text-xs font-extrabold text-[#0b2a6f] leading-tight">Cổng thông tin</span>
            </button>

            <button
              type="button"
              onClick={() => requireAuth(() => openUtilitiesTab('library'))}
              className="col-span-2 flex flex-col items-center justify-center gap-1.5 rounded-xl border border-purple-200/90 bg-gradient-to-b from-white to-[#f5f0ff] p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 hover:border-purple-400 hover:shadow-sm cursor-pointer"
            >
              <Library className="h-8 w-8 text-[#ea580c]" />
              <span className="text-xs font-extrabold text-[#0b2a6f]">Kho học liệu số</span>
            </button>
          </div>
        </div>

        {/* CARD 5: ĐĂNG NHẬP HỆ THỐNG / TÀI KHOẢN ĐANG HOẠT ĐỘNG */}
        <div className="xl:col-span-3 md:col-span-2">
          <PortalAuthCard usernameInputRef={usernameInputRef} onOpenPublish={onOpenPublish} />
        </div>
      </section>

      {/* =====================================================================
          ROW 2: 3 AUTO-UPDATING LIVE FEED PANELS
          ===================================================================== */}
      <section aria-label="Cập nhật mới nhất" className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* PANEL 1: THÔNG BÁO MỚI NHẤT RIÊNG TỪNG BỘ PHẬN */}
        <div className="flex flex-col overflow-hidden rounded-2xl border-2 border-white bg-white/95 shadow-[0_6px_16px_rgba(11,107,224,0.12)]">
          <div className="flex items-center justify-between bg-gradient-to-r from-[#0c7af0] via-[#1385f7] to-[#0558c4] px-3.5 py-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="h-4 w-4 text-amber-300 shrink-0" />
              <h2 className="truncate text-xs sm:text-sm font-extrabold">
                {activeNoticeDept === 'school'
                  ? 'Thông báo Nhà trường'
                  : activeNoticeDept === 'professional'
                    ? 'Thông báo Chuyên môn'
                    : activeNoticeDept === 'union'
                      ? 'Thông báo Công đoàn / Đoàn thể'
                      : 'Thông báo Đảng bộ'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setAnnouncementListCategory(activeNoticeDept)}
              className="shrink-0 text-[11px] font-bold text-sky-100 hover:text-white hover:underline cursor-pointer"
            >
              Xem thêm &raquo;
            </button>
          </div>

          {/* Department Tabs: Nhà trường | Chuyên môn | Công đoàn/ĐT | Đảng bộ */}
          <div className="flex flex-wrap items-center gap-1 border-b border-sky-100 bg-[#f4f9ff] px-2.5 py-1.5">
            {(
              [
                { id: 'school' as const, label: 'Nhà trường', activeCls: 'bg-[#0b6be0] text-white' },
                { id: 'professional' as const, label: 'Chuyên môn', activeCls: 'bg-[#158029] text-white' },
                { id: 'union' as const, label: 'Công đoàn/ĐT', activeCls: 'bg-[#7c3aed] text-white' },
                ...(permissions.canAccessParty
                  ? [{ id: 'party' as const, label: 'Đảng bộ', activeCls: 'bg-[#d71920] text-white' }]
                  : []),
              ] as const
            ).map((dept) => {
              const pCount = bellSummary.byDepartment[dept.id].pendingCount;
              const isActive = activeNoticeDept === dept.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => setNoticeDeptTab(dept.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-colors cursor-pointer ${
                    isActive
                      ? `${dept.activeCls} shadow-2xs`
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-sky-50'
                  }`}
                >
                  <span>{dept.label}</span>
                  {pCount > 0 && (
                    <span
                      className={`rounded-full px-1.5 text-[9px] font-black ${
                        isActive ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {pCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex-1 divide-y divide-slate-100 px-3 py-1.5">
            {latestDepartmentNotices.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                Chưa có thông báo mới ở bộ phận này.
              </p>
            ) : (
              latestDepartmentNotices.map(({ announcement: ann, stats, allStaffRead }) => {
                const badgeLabel =
                  ann.category === 'party'
                    ? 'Đảng bộ'
                    : ann.category === 'professional'
                      ? 'Chuyên môn'
                      : ann.category === 'union'
                        ? 'Công đoàn'
                        : 'Nhà trường';
                const badgeColor =
                  ann.category === 'party'
                    ? 'text-[#d71920]'
                    : ann.category === 'professional'
                      ? 'text-[#158029]'
                      : ann.category === 'union'
                        ? 'text-violet-700'
                        : 'text-[#0a5cc9]';
                const pillBg = allStaffRead
                  ? 'bg-emerald-100 text-emerald-700'
                  : ann.category === 'party'
                    ? 'bg-[#ef232a] text-white'
                    : ann.category === 'professional'
                      ? 'bg-emerald-600 text-white'
                      : ann.category === 'union'
                        ? 'bg-violet-600 text-white'
                        : 'bg-[#ef232a] text-white';
                return (
                  <button
                    key={ann.id}
                    type="button"
                    onClick={() => onOpenAnnouncement(ann)}
                    className="flex w-full items-center justify-between gap-2 py-2 text-left transition-colors hover:bg-sky-50/80 rounded-lg px-1.5 cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${pillBg}`}
                      >
                        {allStaffRead
                          ? 'ĐỦ'
                          : ann.category === 'school'
                            ? 'NEW'
                            : ann.category === 'party'
                              ? 'ĐB'
                              : ann.category === 'union'
                                ? 'CĐ'
                                : 'CM'}
                      </span>
                      <p className="truncate text-xs text-slate-800">
                        <strong className={badgeColor}>{badgeLabel}:</strong> {ann.title}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[10px] font-bold text-slate-500">
                        {stats.readCount}/{stats.totalRecipients}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {formatShortDate(ann.issuedDate || ann.createdAt)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-center border-t border-sky-100 bg-[#eef7ff] px-3 py-1.5 text-xs">
            <button
              type="button"
              onClick={() =>
                latestDepartmentNotices[0] && onOpenStats(latestDepartmentNotices[0].announcement)
              }
              className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-blue-700 cursor-pointer"
            >
              <Eye className="h-4 w-4 text-[#0b6be0]" />
              {generalReadStats.totalUnread === 0 && generalReadStats.totalExpected > 0 ? (
                <span className="font-bold text-emerald-700">
                  Tất cả nhân sự đã đọc đủ ({generalReadStats.totalRead}/{generalReadStats.totalExpected})
                </span>
              ) : (
                <span>
                  Đã xem:{' '}
                  <strong className="text-[#0b6be0]">{generalReadStats.totalRead}</strong> /{' '}
                  <strong>{generalReadStats.totalExpected}</strong> lượt · Chưa xem:{' '}
                  <strong className="text-[#d71920]">{generalReadStats.totalUnread}</strong>
                </span>
              )}
            </button>
          </div>
        </div>

        {/* PANEL 2: CÔNG VĂN MỚI NHẤT TỪ BỘ, UBND TỈNH, SỞ, PHƯỜNG */}
        <div className="flex flex-col overflow-hidden rounded-2xl border-2 border-white bg-white/95 shadow-[0_6px_16px_rgba(21,128,41,0.12)]">
          <div className="flex items-center justify-between bg-gradient-to-r from-[#26b93f] via-[#1ea839] to-[#117e27] px-3.5 py-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="h-4 w-4 text-emerald-100 shrink-0" />
              <h2 className="truncate text-xs sm:text-sm font-extrabold">Công văn mới nhất</h2>
            </div>
            <button
              type="button"
              onClick={() => setAnnouncementListCategory('directive')}
              className="shrink-0 text-[11px] font-bold text-emerald-100 hover:text-white hover:underline cursor-pointer"
            >
              Xem thêm &raquo;
            </button>
          </div>

          <div className="flex-1 divide-y divide-slate-100 px-3 py-1.5">
            {latestOfficialDispatches.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">Chưa có công văn mới.</p>
            ) : (
              latestOfficialDispatches.map((docAnn) => {
                const agencyShort = docAnn.issuingAgency?.includes('Bộ')
                  ? 'Bộ GD&ĐT'
                  : docAnn.issuingAgency?.includes('Sở')
                    ? 'Sở GD&ĐT'
                    : 'UBND tỉnh/Phường';
                return (
                  <button
                    key={docAnn.id}
                    type="button"
                    onClick={() => onOpenAnnouncement(docAnn)}
                    className="flex w-full items-center justify-between gap-2 py-2 text-left transition-colors hover:bg-emerald-50/80 rounded-lg px-1.5 cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-emerald-100 text-[10px] font-extrabold text-emerald-700">
                        CV
                      </span>
                      <p className="truncate text-xs text-slate-800">
                        <strong className="text-[#158029]">{agencyShort}:</strong> {docAnn.title}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold text-slate-500">
                      {formatShortDate(docAnn.issuedDate || docAnn.createdAt)}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-center border-t border-emerald-100 bg-[#effbf2] px-3 py-1.5 text-xs">
            <button
              type="button"
              onClick={() => latestOfficialDispatches[0] && onOpenStats(latestOfficialDispatches[0])}
              className="inline-flex items-center gap-2 font-semibold text-slate-700 hover:text-emerald-700 cursor-pointer"
            >
              <Eye className="h-4 w-4 text-[#158029]" />
              <span>
                Đã xem:{' '}
                <strong className="text-[#0b6be0]">{dispatchReadStats.totalRead}</strong> /{' '}
                <strong>{dispatchReadStats.totalExpected}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Chưa xem:{' '}
                <strong className="text-[#d71920]">{dispatchReadStats.totalUnread}</strong>
              </span>
            </button>
          </div>
        </div>

        {/* PANEL 3: HÌNH ẢNH HOẠT ĐỘNG MỚI NHẤT */}
        <div className="flex flex-col overflow-hidden rounded-2xl border-2 border-white bg-white/95 shadow-[0_6px_16px_rgba(124,58,237,0.12)]">
          <div className="flex items-center justify-between bg-gradient-to-r from-[#8f44f7] via-[#7c3aed] to-[#5b21b6] px-3.5 py-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <ImageIcon className="h-4 w-4 text-purple-100 shrink-0" />
              <h2 className="truncate text-xs sm:text-sm font-extrabold">Hình ảnh mới nhất</h2>
            </div>
            <button
              type="button"
              onClick={() => openGalleryCategory('ALL')}
              className="shrink-0 text-[11px] font-bold text-purple-100 hover:text-white hover:underline cursor-pointer"
            >
              Xem thêm &raquo;
            </button>
          </div>

          <div className="grid flex-1 grid-cols-3 gap-2 p-2.5">
            {visiblePhotos.slice(0, 3).map((photo) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => handlePhotoClick(photo)}
                className="group flex flex-col text-center cursor-pointer"
              >
                <div className="aspect-[16/10] w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100 shadow-2xs">
                  <img
                    src={getProtectedFileUrl(photo.imageUrl)}
                    alt={photo.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <span className="mt-1.5 line-clamp-2 text-[11px] font-bold leading-tight text-[#0d2d7a] group-hover:text-purple-700">
                  {photo.title}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-center gap-3 border-t border-purple-100 bg-[#f6f1ff] px-3 py-1.5 text-xs font-semibold text-slate-700">
            <span className="inline-flex items-center gap-1">
              <Camera className="h-3.5 w-3.5 text-purple-700" />
              Số ảnh: <strong className="text-[#0b6be0]">{visiblePhotos.length}</strong>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              Lượt xem:{' '}
              <strong className="text-[#158029]">{totalPhotoViews.toLocaleString('vi-VN')}</strong>
            </span>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ROW 3: THỐNG KÊ TỔNG THỂ HỆ THỐNG (LIVE DATABASE SUMMARY TABLE)
          ===================================================================== */}
      <section
        aria-label="Thống kê tổng thể hệ thống"
        className="overflow-hidden rounded-2xl border-2 border-white bg-gradient-to-r from-[#d9f0ff] via-[#eef8ff] to-[#f4faff] p-2.5 shadow-[0_8px_22px_rgba(11,107,224,0.14)]"
      >
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12 items-stretch">
          {/* Left Title Block */}
          <div className="lg:col-span-2 flex flex-col items-center justify-center rounded-xl bg-white/75 px-3 py-3 text-center border border-sky-200/70">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#2396ff] to-[#0454bd] text-white shadow-sm">
              <BarChart3 className="h-5 w-5" />
            </div>
            <h2 className="mt-1.5 text-xs sm:text-sm font-black uppercase leading-tight text-[#0d2d7a]">
              THỐNG KÊ TỔNG THỂ HỆ THỐNG
            </h2>
            <p className="mt-1 text-[10px] font-bold text-[#1d4ed8]">Cập nhật: {lastUpdatedLabel}</p>
          </div>

          {/* Nhà trường (4 live clickable columns) */}
          <div className="lg:col-span-6 overflow-hidden rounded-xl border border-sky-200 bg-white shadow-xs flex flex-col">
            <div className="bg-gradient-to-r from-[#0e7ff2] via-[#1b8df7] to-[#0557c2] py-1.5 text-center text-xs font-extrabold text-white">
              Nhà trường
            </div>
            <div className="grid flex-1 grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-sky-100">
              <button
                type="button"
                aria-label="Thống kê Nhân sự Nhà trường"
                onClick={() => handleOpenStatCell('staff')}
                className="flex flex-col items-center justify-between p-2.5 text-center transition-colors hover:bg-sky-50 cursor-pointer"
              >
                <div className="flex flex-col items-center">
                  <Users className="h-5 w-5 text-[#0b6be0]" />
                  <span className="mt-0.5 text-xs font-extrabold text-[#0d2d7a]">Nhân sự</span>
                </div>
                <span className="my-1 border-y border-slate-100 w-full py-0.5 text-[10px] font-semibold text-slate-500">
                  Số lượng
                </span>
                <span className="text-lg font-black text-[#0b5ed7] tabular-nums">
                  {systemStats.school.staffCount}
                </span>
              </button>

              <button
                type="button"
                aria-label="Thống kê Lớp và Học sinh Nhà trường"
                onClick={() => handleOpenStatCell('classes_students')}
                className="flex flex-col items-center justify-between p-2.5 text-center transition-colors hover:bg-sky-50 cursor-pointer"
              >
                <div className="flex flex-col items-center">
                  <GraduationCap className="h-5 w-5 text-[#0b6be0]" />
                  <span className="mt-0.5 text-xs font-extrabold text-[#0d2d7a]">Lớp/Học sinh</span>
                </div>
                <span className="my-1 border-y border-slate-100 w-full py-0.5 text-[10px] font-semibold text-slate-500">
                  Số lượng
                </span>
                <span className="text-lg font-black text-[#0b5ed7] tabular-nums">
                  {systemStats.school.classCount} / {systemStats.school.studentCount.toLocaleString('vi-VN')}
                </span>
              </button>

              <button
                type="button"
                aria-label="Thống kê Cơ sở vật chất Nhà trường"
                onClick={() => handleOpenStatCell('assets')}
                className="flex flex-col items-center justify-between p-2.5 text-center transition-colors hover:bg-sky-50 cursor-pointer"
              >
                <div className="flex flex-col items-center">
                  <Building2 className="h-5 w-5 text-[#0b6be0]" />
                  <span className="mt-0.5 text-xs font-extrabold text-[#0d2d7a]">CSVC</span>
                </div>
                <span className="my-1 border-y border-slate-100 w-full py-0.5 text-[10px] font-semibold text-slate-500">
                  Cần sửa/Tổng số
                </span>
                <span className="text-lg font-black tabular-nums">
                  <span className={systemStats.school.assetsNeedRepair > 0 ? 'text-[#d71920]' : 'text-[#0b5ed7]'}>
                    {systemStats.school.assetsNeedRepair}
                  </span>
                  <span className="text-slate-400"> / </span>
                  <span className="text-[#0b5ed7]">{systemStats.school.assetsTotal}</span>
                </span>
              </button>

              <button
                type="button"
                aria-label="Thống kê Công việc Nhà trường"
                onClick={() => handleOpenStatCell('tasks_school')}
                className="flex flex-col items-center justify-between p-2.5 text-center transition-colors hover:bg-sky-50 cursor-pointer"
              >
                <div className="flex flex-col items-center">
                  <ClipboardCheck className="h-5 w-5 text-[#0b6be0]" />
                  <span className="mt-0.5 text-xs font-extrabold text-[#0d2d7a]">Công việc</span>
                </div>
                <span className="my-1 border-y border-slate-100 w-full py-0.5 text-[10px] font-semibold text-slate-500">
                  Chưa hoàn thành/Hoàn thành
                </span>
                <span className="text-lg font-black text-[#0b5ed7] tabular-nums">
                  {systemStats.school.tasksIncomplete} / {systemStats.school.tasksCompleted}
                </span>
              </button>
            </div>
          </div>

          {/* Chuyên môn (1 live clickable column) */}
          <div className="lg:col-span-2 overflow-hidden rounded-xl border border-emerald-200 bg-white shadow-xs flex flex-col">
            <div className="bg-gradient-to-r from-[#2ac042] via-[#1ea839] to-[#117e27] py-1.5 text-center text-xs font-extrabold text-white">
              Chuyên môn
            </div>
            <button
              type="button"
              aria-label="Thống kê Công việc Chuyên môn"
              onClick={() => handleOpenStatCell('tasks_professional')}
              className="flex flex-1 flex-col items-center justify-between p-2.5 text-center transition-colors hover:bg-emerald-50 cursor-pointer"
            >
              <div className="flex flex-col items-center">
                <ClipboardCheck className="h-5 w-5 text-[#158029]" />
                <span className="mt-0.5 text-xs font-extrabold text-[#0d2d7a]">Công việc</span>
              </div>
              <span className="my-1 border-y border-slate-100 w-full py-0.5 text-[10px] font-semibold text-slate-500">
                Chưa hoàn thành/Hoàn thành
              </span>
              <span className="text-lg font-black text-[#158029] tabular-nums">
                {systemStats.professional.tasksIncomplete} / {systemStats.professional.tasksCompleted}
              </span>
            </button>
          </div>

          {/* Đảng bộ (1 live clickable column — RBAC gated) */}
          <div className="lg:col-span-2 overflow-hidden rounded-xl border border-rose-200 bg-white shadow-xs flex flex-col">
            <div className="bg-gradient-to-r from-[#ef3232] via-[#d91d24] to-[#a91117] py-1.5 text-center text-xs font-extrabold text-white">
              Đảng bộ
            </div>
            <button
              type="button"
              aria-label="Thống kê Công việc Đảng bộ"
              onClick={() => handleOpenStatCell('tasks_party')}
              className="flex flex-1 flex-col items-center justify-between p-2.5 text-center transition-colors hover:bg-rose-50 cursor-pointer"
            >
              <div className="flex flex-col items-center">
                <Flag className="h-5 w-5 text-[#d71920]" />
                <span className="mt-0.5 text-xs font-extrabold text-[#0d2d7a]">Công việc</span>
              </div>
              <span className="my-1 border-y border-slate-100 w-full py-0.5 text-[10px] font-semibold text-slate-500">
                Chưa hoàn thành/Hoàn thành
              </span>
              {permissions.canAccessParty ? (
                <span className="text-lg font-black text-[#c81e1e] tabular-nums">
                  {systemStats.party.tasksIncomplete} / {systemStats.party.tasksCompleted}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                  <Lock className="h-3 w-3" />
                  Nội bộ
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Live Secondary Metrics Strip: Unread Notices, New Docs, Broken Equipment, Open Tasks */}
        <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setAnnouncementListCategory('ALL')}
            className="flex items-center justify-between rounded-xl bg-white/90 border border-sky-200 px-3 py-2 hover:bg-sky-50 cursor-pointer"
          >
            <span className="font-bold text-slate-700 flex items-center gap-1.5">
              <Megaphone className="h-3.5 w-3.5 text-rose-600" />
              TB chưa đọc đủ
            </span>
            <strong className="font-mono-num text-sm font-black text-rose-600">
              {bellSummary.badgeCount}
            </strong>
          </button>
          <button
            type="button"
            onClick={() => setAnnouncementListCategory('directive')}
            className="flex items-center justify-between rounded-xl bg-white/90 border border-emerald-200 px-3 py-2 hover:bg-emerald-50 cursor-pointer"
          >
            <span className="font-bold text-slate-700 flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-emerald-700" />
              Văn bản mới
            </span>
            <strong className="font-mono-num text-sm font-black text-emerald-700">
              {visibleAnnouncements.filter((a) => a.category === 'directive').length + data.documents.length}
            </strong>
          </button>
          <button
            type="button"
            onClick={() => requireAuth(() => openAssetsWithFilter('NEED_REPAIR'))}
            className="flex items-center justify-between rounded-xl bg-white/90 border border-amber-200 px-3 py-2 hover:bg-amber-50 cursor-pointer"
          >
            <span className="font-bold text-slate-700 flex items-center gap-1.5">
              <Wrench className="h-3.5 w-3.5 text-amber-700" />
              Thiết bị hư hỏng
            </span>
            <strong className="font-mono-num text-sm font-black text-amber-700">
              {systemStats.school.assetsNeedRepair}
            </strong>
          </button>
          <button
            type="button"
            onClick={() => requireAuth(() => setActiveModule('tasks'))}
            className="flex items-center justify-between rounded-xl bg-white/90 border border-indigo-200 px-3 py-2 hover:bg-indigo-50 cursor-pointer"
          >
            <span className="font-bold text-slate-700 flex items-center gap-1.5">
              <ClipboardCheck className="h-3.5 w-3.5 text-indigo-700" />
              Việc cần xử lý
            </span>
            <strong className="font-mono-num text-sm font-black text-indigo-700">
              {systemStats.school.tasksIncomplete +
                systemStats.professional.tasksIncomplete +
                (permissions.canAccessParty ? systemStats.party.tasksIncomplete : 0)}
            </strong>
          </button>
        </div>
      </section>

      {/* =====================================================================
          ROW 4: MENU QUẢN TRỊ NHANH (ADMIN / LEADERSHIP / AUDIT VIEWERS)
          ===================================================================== */}
      {currentUser && (permissions.isLeadership || permissions.canViewAuditLogs || permissions.canManageBackups) && (
        <section
          aria-label="Menu quản trị hệ thống"
          className="rounded-2xl border-2 border-white bg-white/95 p-3 shadow-[0_6px_16px_rgba(11,107,224,0.1)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 px-1">
            <h2 className="text-xs font-extrabold uppercase tracking-wide text-[#0d2d7a] flex items-center gap-1.5">
              <Settings className="h-4 w-4 text-[#0b6be0]" />
              Menu Quản trị & Giám sát Trường Tiểu học Hoài Nhơn
            </h2>
            <span className="text-[11px] text-slate-500">
              {data.campuses.length} điểm trường · {systemStats.school.classCount} lớp · {systemStats.school.staffCount} CB-GV-NV
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
            {[
              { label: 'Quản lý điểm trường', icon: Landmark, onClick: () => openAdminTab('campuses'), show: permissions.isLeadership },
              { label: 'Quản lý lớp học', icon: School, onClick: () => setActiveModule('classes'), show: true },
              { label: 'Quản lý học sinh', icon: GraduationCap, onClick: () => setActiveModule('students'), show: true },
              { label: 'Cơ sở vật chất', icon: Wrench, onClick: () => openAssetsWithFilter('ALL'), show: true },
              { label: 'Quản lý văn bản', icon: FileText, onClick: () => openDocumentsTab('docs', 'ALL'), show: true },
              { label: 'Quản lý tài khoản', icon: Users, onClick: () => openAdminTab('rbac'), show: permissions.isLeadership },
              { label: 'Sao lưu & Phục hồi', icon: Database, onClick: () => openAdminTab('backup'), show: permissions.canManageBackups },
              { label: 'Lịch sử hoạt động', icon: History, onClick: () => openAdminTab('logs'), show: permissions.canViewAuditLogs },
            ]
              .filter((item) => item.show)
              .map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-sky-50 hover:border-blue-300 px-2.5 py-2 text-left font-bold text-[#0b2a6f] transition-colors cursor-pointer"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#0b6be0]" />
                    <span className="leading-tight text-[11px]">{item.label}</span>
                  </button>
                );
              })}
          </div>
        </section>
      )}

      {/* Lightbox for clicking Row-2 photos */}
      {lightboxPhoto && (
        <PhotoLightboxModal photo={lightboxPhoto} onClose={() => setLightboxPhoto(null)} />
      )}

      {/* Drill-down detail modal for clicking Row-3 stat cells */}
      {drilldownKind && (
        <StatDrilldownModal kind={drilldownKind} onClose={() => setDrilldownKind(null)} />
      )}
    </div>
  );
}
