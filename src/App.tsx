import React, { Suspense, lazy, useRef, useState } from 'react';
import { SchoolProvider, useSchool } from './context/SchoolContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LayoutHeader } from './components/LayoutHeader';
import {
  AnnouncementDetailModal,
  PublishAnnouncementModal,
  ReadStatsModal,
} from './components/AnnouncementModals';
import { AnnouncementsDirectoryModal } from './components/DashboardModals';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { DashboardModule } from './modules/DashboardModule';
import { GalleryModule } from './modules/GalleryModule';
import {
  SCHOOL_NAME,
  type Announcement,
  type AnnouncementCategory,
} from './types/school';
import { CheckCircle2, Info, Lock, X, XCircle } from 'lucide-react';

const ClassesStudentsModule = lazy(() =>
  import('./modules/ClassesStudentsModule').then((m) => ({ default: m.ClassesStudentsModule }))
);
const StaffModule = lazy(() =>
  import('./modules/StaffModule').then((m) => ({ default: m.StaffModule }))
);
const TeamsModule = lazy(() =>
  import('./modules/TeamsModule').then((m) => ({ default: m.TeamsModule }))
);
const PartyModule = lazy(() =>
  import('./modules/PartyModule').then((m) => ({ default: m.PartyModule }))
);
const TasksModule = lazy(() =>
  import('./modules/TasksModule').then((m) => ({ default: m.TasksModule }))
);
const AssetsModule = lazy(() =>
  import('./modules/AssetsModule').then((m) => ({ default: m.AssetsModule }))
);
const DocumentsModule = lazy(() =>
  import('./modules/DocumentsModule').then((m) => ({ default: m.DocumentsModule }))
);
const AiToolsModule = lazy(() =>
  import('./modules/AiToolsModule').then((m) => ({ default: m.AiToolsModule }))
);
const UtilitiesModule = lazy(() =>
  import('./modules/UtilitiesModule').then((m) => ({ default: m.UtilitiesModule }))
);
const ReportsModule = lazy(() =>
  import('./modules/ReportsModule').then((m) => ({ default: m.ReportsModule }))
);
const AdminModule = lazy(() =>
  import('./modules/AdminModule').then((m) => ({ default: m.AdminModule }))
);
const PortalModule = lazy(() =>
  import('./modules/PortalModule').then((m) => ({ default: m.PortalModule }))
);

function AppShell() {
  const {
    authReady,
    currentUser,
    permissions,
    activeModule,
    setActiveModule,
    announcementListCategory,
    setAnnouncementListCategory,
    showChangePasswordModal,
    setShowChangePasswordModal,
    mustChangePassword,
    data,
    toast,
    clearToast,
  } = useSchool();

  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [statsAnnId, setStatsAnnId] = useState<string | null>(null);
  const [statsTab, setStatsTab] = useState<'read' | 'unread'>('read');
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishDefaultCat, setPublishDefaultCat] = useState<AnnouncementCategory | undefined>(
    undefined
  );
  const loginInputRef = useRef<HTMLInputElement | null>(null);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#d9f0ff] to-[#eef7ff] flex flex-col items-center justify-center gap-3 p-6">
        <div className="h-10 w-10 rounded-full border-4 border-[#0b6be0] border-t-transparent animate-spin" />
        <p className="text-sm font-bold text-[#0d2d7a]">
          Đang khởi tạo hệ thống {SCHOOL_NAME}...
        </p>
      </div>
    );
  }

  const selectedAnnouncement = selectedAnnId
    ? data.announcements.find((a) => a.id === selectedAnnId) || null
    : null;
  const statsAnnouncement = statsAnnId
    ? data.announcements.find((a) => a.id === statsAnnId) || null
    : null;

  const handleOpenAnnouncement = (ann: Announcement) => setSelectedAnnId(ann.id);
  const handleOpenStats = (ann: Announcement, tab: 'read' | 'unread' = 'read') => {
    setStatsAnnId(ann.id);
    setStatsTab(tab);
  };
  const handleOpenPublish = (cat?: AnnouncementCategory) => {
    setPublishDefaultCat(cat);
    setShowPublishModal(true);
  };
  const handleFocusLogin = () => {
    setTimeout(() => loginInputRef.current?.focus(), 80);
  };

  const publicModules = new Set(['dashboard', 'gallery', 'portal']);
  const needsAuthForCurrent = !currentUser && !publicModules.has(activeModule);

  const renderModule = () => {
    if (needsAuthForCurrent) {
      return (
        <div className="mx-auto max-w-lg rounded-2xl border-2 border-white bg-white p-8 text-center shadow-lg my-6">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-700">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-extrabold text-[#0d2d7a]">
            Vui lòng đăng nhập để truy cập phân hệ này
          </h2>
          <p className="mt-1.5 text-xs text-slate-600">
            Dữ liệu học sinh, nhân sự, lịch công tác và quản trị được bảo vệ theo phân quyền Admin, Ban giám hiệu, Tổ trưởng và Giáo viên.
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveModule('dashboard');
              handleFocusLogin();
            }}
            className="mt-4 rounded-full bg-[#0b6be0] px-5 py-2 text-xs font-extrabold text-white hover:bg-blue-700 cursor-pointer"
          >
            Quay về trang chủ để đăng nhập
          </button>
        </div>
      );
    }

    switch (activeModule) {
      case 'dashboard':
        return (
          <DashboardModule
            onOpenAnnouncement={handleOpenAnnouncement}
            onOpenStats={handleOpenStats}
            onOpenPublish={() => handleOpenPublish(undefined)}
            usernameInputRef={loginInputRef}
          />
        );
      case 'students':
      case 'classes':
        return <ClassesStudentsModule />;
      case 'staff':
        return <StaffModule />;
      case 'teams':
        return <TeamsModule onOpenPublish={handleOpenPublish} />;
      case 'party':
        return permissions.canAccessParty ? (
          <PartyModule onOpenPublish={handleOpenPublish} />
        ) : (
          <DashboardModule
            onOpenAnnouncement={handleOpenAnnouncement}
            onOpenStats={handleOpenStats}
            onOpenPublish={() => handleOpenPublish(undefined)}
            usernameInputRef={loginInputRef}
          />
        );
      case 'tasks':
        return <TasksModule />;
      case 'assets':
        return <AssetsModule />;
      case 'documents':
        return <DocumentsModule onOpenPublish={handleOpenPublish} />;
      case 'gallery':
        return <GalleryModule />;
      case 'ai_tools':
        return <AiToolsModule />;
      case 'utilities':
        return <UtilitiesModule />;
      case 'reports':
        return <ReportsModule />;
      case 'admin':
        return <AdminModule />;
      case 'portal':
        return <PortalModule onOpenPublish={handleOpenPublish} />;
      default:
        return (
          <DashboardModule
            onOpenAnnouncement={handleOpenAnnouncement}
            onOpenStats={handleOpenStats}
            onOpenPublish={() => handleOpenPublish(undefined)}
            usernameInputRef={loginInputRef}
          />
        );
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-gradient-to-b from-[#d9f0ff] via-[#ecf7ff] to-[#dff1ff] flex flex-col">
      <LayoutHeader
        onOpenAnnouncement={handleOpenAnnouncement}
        onFocusLogin={handleFocusLogin}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 sm:px-4 py-3.5">
        <Suspense
          fallback={
            <div className="flex flex-col items-center justify-center py-16 gap-3">
              <div className="h-8 w-8 rounded-full border-4 border-[#0b6be0] border-t-transparent animate-spin" />
              <p className="text-xs font-bold text-[#0d2d7a]">Đang tải phân hệ...</p>
            </div>
          }
        >
          {renderModule()}
        </Suspense>
      </main>

      {/* Subtle official blue bottom ribbon matching mockup footer */}
      <footer className="mt-auto border-t border-sky-300/60 bg-gradient-to-r from-[#0a6fe2] via-[#1b8bf7] to-[#0657c0] py-2 text-center text-[11px] font-semibold text-white/95">
        <span>
          © 2026 {SCHOOL_NAME} · Phường Hoài Nhơn, Tỉnh Gia Lai — Hệ thống Quản lý và Điều hành Nhà trường
        </span>
      </footer>

      {/* Shared Modals */}
      {announcementListCategory && (
        <AnnouncementsDirectoryModal
          initialCategory={announcementListCategory}
          onClose={() => setAnnouncementListCategory(null)}
          onOpenAnnouncement={handleOpenAnnouncement}
          onOpenStats={handleOpenStats}
          onOpenPublish={(cat) =>
            handleOpenPublish(
              cat ?? (announcementListCategory === 'ALL' ? undefined : announcementListCategory)
            )
          }
        />
      )}

      {selectedAnnouncement && (
        <AnnouncementDetailModal
          announcement={selectedAnnouncement}
          onClose={() => setSelectedAnnId(null)}
          onOpenStats={(ann, tab) => {
            setStatsAnnId(ann.id);
            setStatsTab(tab);
            setSelectedAnnId(null);
          }}
        />
      )}

      {statsAnnouncement && (
        <ReadStatsModal
          announcement={statsAnnouncement}
          initialTab={statsTab}
          onClose={() => setStatsAnnId(null)}
        />
      )}

      {showPublishModal && (permissions.canPushDispatch || permissions.canPublishAnnouncement) && (
        <PublishAnnouncementModal
          defaultCategory={publishDefaultCat}
          onClose={() => setShowPublishModal(false)}
        />
      )}

      {(showChangePasswordModal || mustChangePassword) && currentUser && (
        <ChangePasswordModal
          onClose={() => {
            if (!mustChangePassword) setShowChangePasswordModal(false);
          }}
        />
      )}

      {/* Floating Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm">
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-xl ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : toast.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-sky-200 bg-sky-50 text-sky-900'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : toast.type === 'error' ? (
              <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <Info className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-snug">{toast.text}</span>
            <button
              type="button"
              onClick={clearToast}
              aria-label="Đóng thông báo"
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SchoolProvider>
        <AppShell />
      </SchoolProvider>
    </ErrorBoundary>
  );
}
