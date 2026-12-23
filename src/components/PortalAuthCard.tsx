import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  CloudCheck,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  PlusCircle,
  Settings,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { isAdminAccount, resolvePermissions } from '../utils/schoolLogic';

interface AuthDirectoryItem {
  uid: string;
  username: string;
  email: string;
  fullName: string;
  roleGroup: string;
}

interface PortalAuthCardProps {
  usernameInputRef?: React.RefObject<HTMLInputElement | null>;
  onOpenPublish: () => void;
}

export function PortalAuthCard({ usernameInputRef, onOpenPublish }: PortalAuthCardProps) {
  const {
    currentUser,
    permissions,
    isPreviewSession,
    syncStatus,
    syncLabel,
    data,
    setActiveModule,
    openAdminTab,
    setShowChangePasswordModal,
    loginWithCredentials,
    loginWithGoogle,
    enterPreviewMode,
    switchPreviewAccount,
    logout,
  } = useSchool();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [requires2FA, setRequires2FA] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [accounts, setAccounts] = useState<AuthDirectoryItem[]>([]);
  const [accountQuery, setAccountQuery] = useState('');
  const [showForgotModal, setShowForgotModal] = useState(false);

  useEffect(() => {
    let active = true;
    const fallbackAccounts: AuthDirectoryItem[] = data.users
      .filter((u) => u.status !== 'inactive')
      .map((u) => ({
        uid: u.uid,
        username: isAdminAccount(u) ? 'admin' : u.email.trim().toLowerCase(),
        email: u.email,
        fullName: u.fullName,
        roleGroup: resolvePermissions(u).roleGroupLabel,
      }));

    setAccounts(fallbackAccounts);

    fetch('/api/auth/status')
      .then((res) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        return res.ok && ct.includes('application/json') ? res.json() : null;
      })
      .then((body) => {
        if (active && body && Array.isArray(body.accounts) && body.accounts.length > 0) {
          setAccounts(body.accounts);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [data.users]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!username.trim() || !password.trim()) {
      setErrorMsg('Vui lòng nhập đầy đủ Tên đăng nhập (admin hoặc email nhân sự) và Mật khẩu.');
      return;
    }
    setSubmitting(true);
    const clean2fa = totpCode.trim();
    const secondFactor = requires2FA
      ? clean2fa.includes('-')
        ? { recoveryCode: clean2fa }
        : { totpCode: clean2fa }
      : undefined;
    const res = await loginWithCredentials(username.trim(), password, rememberMe, secondFactor);
    setSubmitting(false);
    if (res.requires2FA) {
      setRequires2FA(true);
      setErrorMsg(res.error || 'Vui lòng nhập mã xác thực 2FA (6 số) hoặc mã khôi phục.');
      return;
    }
    if (!res.ok) {
      setErrorMsg(res.error || 'Đăng nhập không thành công.');
      return;
    }
    setPassword('');
    setTotpCode('');
    setRequires2FA(false);
    if (!rememberMe) {
      setUsername('');
    }
  };

  // Logged-in Workspace Card
  if (currentUser) {
    const unreadCount = data.announcements.filter((ann) => {
      if (ann.status !== 'published') return false;
      if (ann.category === 'party' && !permissions.canAccessParty) return false;
      if (!ann.recipientUserIds.includes(currentUser.uid)) return false;
      return !data.readReceipts.some(
        (r) =>
          r.announcementId === ann.id &&
          r.announcementVersion === ann.version &&
          r.userId === currentUser.uid
      );
    }).length;

    const loginIdentifier =
      currentUser.uid === 'u-admin' || currentUser.username === 'admin'
        ? 'admin'
        : currentUser.email || currentUser.username || '';

    return (
      <div className="flex h-full flex-col justify-between rounded-2xl border-2 border-white bg-gradient-to-b from-[#f3faff] via-white to-[#e8f4ff] p-3.5 shadow-[0_6px_18px_rgba(11,107,224,0.14)]">
        <div>
          <div className="flex flex-col items-center text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-b from-[#1e90ff] to-[#065fd4] text-sm font-black text-white shadow-md ring-2 ring-white">
              {currentUser.fullName
                .split(' ')
                .slice(-2)
                .map((w) => w[0])
                .join('')
                .toUpperCase()}
            </div>
            <h2 className="mt-1.5 text-xs font-black uppercase tracking-tight text-[#0d2d7a]">
              {currentUser.fullName}
            </h2>
            <p className="text-[11px] font-semibold text-slate-600 line-clamp-1">{currentUser.title}</p>
            <p className="text-[10px] font-mono text-slate-500 truncate max-w-full">{loginIdentifier}</p>
            <div className="mt-1.5 flex flex-wrap justify-center gap-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                <ShieldCheck className="h-3 w-3" />
                {permissions.roleGroupLabel}
              </span>
              {permissions.canAccessParty && (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                  Đảng viên
                </span>
              )}
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            {(permissions.canPushDispatch || permissions.canPublishAnnouncement) && (
              <button
                type="button"
                onClick={onOpenPublish}
                className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#0d7cf2] to-[#0454bd] px-2.5 py-1.5 text-[11px] font-extrabold text-white shadow-xs hover:brightness-105 cursor-pointer"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Đẩy Công văn / Đăng Thông báo
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveModule('tasks')}
              className="flex items-center justify-center gap-1 rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-[11px] font-bold text-[#0c3c8c] hover:bg-sky-50 cursor-pointer"
            >
              <ClipboardList className="h-3.5 w-3.5 text-blue-600" />
              Công việc
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('reports')}
              className="flex items-center justify-center gap-1 rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-[11px] font-bold text-[#0c3c8c] hover:bg-sky-50 cursor-pointer"
            >
              <BarChart3 className="h-3.5 w-3.5 text-emerald-600" />
              Báo cáo
            </button>
            {permissions.isLeadership && (
              <button
                type="button"
                onClick={() => openAdminTab('rbac')}
                className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-1.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
                Quản trị hệ thống & Phân quyền
              </button>
            )}
          </div>

          {unreadCount > 0 ? (
            <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 text-center">
              Còn <strong>{unreadCount}</strong> thông báo chờ xác nhận đọc
            </div>
          ) : (
            <div className="mt-2 flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Đã đọc đủ thông báo hiện hành
            </div>
          )}

          <div className="mt-1.5 flex items-center justify-center gap-1 text-[10px] font-semibold text-slate-500">
            <CloudCheck
              className={`h-3.5 w-3.5 ${
                syncStatus === 'synced'
                  ? 'text-emerald-600'
                  : syncStatus === 'syncing'
                    ? 'text-blue-600 animate-pulse'
                    : 'text-amber-600'
              }`}
            />
            <span className="truncate">{syncLabel}</span>
          </div>
        </div>

        <div className="mt-2.5 space-y-1.5 border-t border-sky-100 pt-2">
          {isPreviewSession && (
            <div>
              <label htmlFor="portal-quick-role" className="sr-only">
                Chuyển tài khoản phân quyền
              </label>
              <select
                id="portal-quick-role"
                value={currentUser.uid}
                onChange={(e) => switchPreviewAccount(e.target.value)}
                className="w-full rounded-lg border border-sky-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
              >
                {data.users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.fullName} ({u.username || u.email})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setShowChangePasswordModal(true)}
              className="flex items-center justify-center gap-1 rounded-full border border-blue-200 bg-blue-50/90 px-2.5 py-1.5 text-[11px] font-extrabold text-blue-800 hover:bg-blue-100 transition-colors cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Đổi mật khẩu
            </button>
            <button
              type="button"
              onClick={logout}
              className="flex items-center justify-center gap-1 rounded-full border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Đăng xuất
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Logged-Out Official Login Card
  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border-2 border-white bg-gradient-to-b from-[#eaf6ff] via-[#f6fbff] to-[#e3f2ff] p-3.5 shadow-[0_6px_18px_rgba(11,107,224,0.16)]">
      <div>
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-b from-[#2596ff] to-[#0862d8] text-white shadow-md ring-2 ring-white">
            <Users className="h-5 w-5" />
          </div>
          <h2 className="mt-1.5 text-sm font-black uppercase tracking-tight text-[#0d2d7a]">
            ĐĂNG NHẬP HỆ THỐNG
          </h2>
          <p className="mt-0.5 text-[10px] font-semibold text-slate-500">
            Quản trị: <strong className="text-blue-700">admin</strong> · Nhân sự: <strong className="text-blue-700">Email</strong>
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleLoginSubmit} className="mt-2.5 space-y-2">
          <div className="relative">
            <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0b6be0]" />
            <label htmlFor="portal-login-username" className="sr-only">
              Tên đăng nhập hoặc Email nhân sự
            </label>
            <input
              ref={usernameInputRef}
              id="portal-login-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin hoặc email nhân sự"
              className="w-full rounded-full border border-sky-200 bg-white py-1.5 pl-9 pr-3 text-xs text-slate-800 shadow-inner placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0b6be0]" />
            <label htmlFor="portal-login-password" className="sr-only">
              Mật khẩu
            </label>
            <input
              id="portal-login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mật khẩu"
              className="w-full rounded-full border border-sky-200 bg-white py-1.5 pl-9 pr-9 text-xs text-slate-800 shadow-inner placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-blue-700 cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>

          {requires2FA && (
            <div className="space-y-1">
              <label htmlFor="portal-login-2fa" className="block pl-1 text-[10px] font-bold text-blue-900">
                Mã xác thực 2 lớp (6 số TOTP hoặc mã khôi phục XXXX-XXXX)
              </label>
              <input
                id="portal-login-2fa"
                type="text"
                inputMode="text"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="Nhập mã 6 số 2FA..."
                className="w-full rounded-full border-2 border-blue-400 bg-white py-1.5 px-3 text-xs font-mono font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}

          <label className="flex items-center gap-1.5 pl-1 text-[11px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-blue-400 text-blue-600 focus:ring-blue-500"
            />
            Ghi nhớ đăng nhập
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#1e96ff] via-[#0a74eb] to-[#0453bd] py-2 text-xs font-extrabold text-white shadow-[0_4px_10px_rgba(4,83,189,0.35)] hover:brightness-105 disabled:opacity-60 transition-all cursor-pointer"
          >
            <ArrowRight className="h-4 w-4" />
            <span>{submitting ? 'Đang xác thực...' : 'Đăng nhập'}</span>
          </button>
        </form>
      </div>

      <div className="mt-2.5 space-y-1.5 border-t border-sky-200/70 pt-2 text-center">
        <button
          type="button"
          onClick={() => setShowForgotModal(true)}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#095ec7] hover:underline cursor-pointer"
        >
          <KeyRound className="h-3 w-3" />
          Quên mật khẩu / Hướng dẫn đăng nhập?
        </button>

        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={loginWithGoogle}
            className="rounded-lg border border-sky-200 bg-white px-2 py-1 text-[10px] font-bold text-[#0c3c8c] hover:bg-sky-50 cursor-pointer"
          >
            Google / Cloud
          </button>
          <button
            type="button"
            onClick={() => enterPreviewMode('u-admin')}
            className="rounded-lg border border-blue-200 bg-blue-50/90 px-2 py-1 text-[10px] font-bold text-blue-800 hover:bg-blue-100 cursor-pointer"
          >
            Xem nhanh (BGH)
          </button>
        </div>
      </div>

      {showForgotModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Hỗ trợ tài khoản và mật khẩu"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-200 text-left">
            <div className="flex items-center justify-between bg-[#0b6be0] px-4 py-3 text-white">
              <h3 className="text-xs font-extrabold uppercase">Hướng dẫn tài khoản & Quên mật khẩu</h3>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                aria-label="Đóng hỗ trợ mật khẩu"
                className="rounded-full p-1 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 space-y-2.5 text-xs text-slate-700">
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-2.5 space-y-1">
                <p className="font-bold text-blue-900">Quy định tài khoản đăng nhập:</p>
                <p>
                  • <strong>Quản trị hệ thống (SUPER ADMIN):</strong> Đăng nhập bằng tài khoản <code className="font-mono font-bold">admin</code> với mật khẩu bảo mật được bàn giao riêng (bắt buộc đổi mật khẩu ngay lần đăng nhập đầu tiên và hỗ trợ bật 2FA).
                </p>
                <p>
                  • <strong>Toàn bộ Cán bộ, Giáo viên, Nhân viên:</strong> Tên đăng nhập là <strong>Email công vụ</strong> trong hồ sơ nhân sự. Mật khẩu cấp lần đầu được Văn phòng nhà trường thông báo nội bộ và nhân sự tự đổi ngay sau khi đăng nhập.
                </p>
              </div>
              <p>
                Nếu quên mật khẩu hoặc cần mở khóa tài khoản, vui lòng liên hệ{' '}
                <strong>SUPER ADMIN (Văn phòng Trường Tiểu học Hoài Nhơn)</strong> để đặt lại mật khẩu an toàn.
              </p>
              {accounts.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-slate-800">Danh sách tài khoản hiện có ({accounts.length}):</p>
                  </div>
                  <input
                    type="search"
                    value={accountQuery}
                    onChange={(e) => setAccountQuery(e.target.value)}
                    placeholder="Tìm theo họ tên hoặc email..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                  <div className="max-h-44 overflow-y-auto space-y-1 text-[11px]">
                    {accounts
                      .filter((acc) => {
                        const q = accountQuery.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          acc.username.toLowerCase().includes(q) ||
                          acc.email.toLowerCase().includes(q) ||
                          acc.fullName.toLowerCase().includes(q)
                        );
                      })
                      .map((acc) => (
                        <button
                          key={acc.uid}
                          type="button"
                          onClick={() => {
                            setUsername(acc.username);
                            setShowForgotModal(false);
                            setTimeout(() => usernameInputRef?.current?.focus(), 50);
                          }}
                          className="w-full flex items-center justify-between gap-2 rounded bg-white hover:bg-blue-50 px-2 py-1 border border-slate-200 text-left cursor-pointer"
                        >
                          <div className="min-w-0">
                            <span className="font-extrabold text-blue-700 block truncate">{acc.username}</span>
                            <span className="text-[10px] text-slate-500">{acc.fullName}</span>
                          </div>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {acc.roleGroup}
                          </span>
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-4 py-2.5">
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="rounded-lg bg-[#0b6be0] px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
