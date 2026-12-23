import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Lock,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveSessionInfo } from '../types/school';
import { useSchool } from '../context/SchoolContext';
import { validatePasswordChange } from '../utils/schoolLogic';

interface ChangePasswordModalProps {
  onClose: () => void;
}

export function ChangePasswordModal({ onClose }: ChangePasswordModalProps) {
  const {
    currentUser,
    authToken,
    isPreviewSession,
    mustChangePassword,
    twoFactorEnabled,
    changePassword,
    setupTwoFactor,
    verifyEnableTwoFactor,
    disableTwoFactor,
    fetchActiveSessions,
    revokeSession,
  } = useSchool();

  const [tab, setTab] = useState<'password' | '2fa' | 'sessions'>('password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // 2FA state
  const [pendingSecret, setPendingSecret] = useState('');
  const [otpauthUrl, setOtpauthUrl] = useState('');
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [disablePw, setDisablePw] = useState('');
  const [twoFaBusy, setTwoFaBusy] = useState(false);

  // Active sessions state
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  useEffect(() => {
    if (tab === 'sessions') {
      setLoadingSessions(true);
      void fetchActiveSessions().then((res) => {
        if (res.ok) setSessions(res.sessions);
        setLoadingSessions(false);
      });
    }
  }, [tab, fetchActiveSessions]);

  if (!currentUser) return null;

  const loginAccountLabel =
    currentUser.uid === 'u-admin' || currentUser.username === 'admin'
      ? 'admin'
      : currentUser.email || currentUser.username || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const validation = validatePasswordChange(currentPassword, newPassword, confirmPassword);
    if (!validation.ok) {
      setErrorMsg(validation.error || 'Thông tin mật khẩu chưa hợp lệ.');
      return;
    }

    setSubmitting(true);
    const res = await changePassword(currentPassword.trim(), newPassword.trim());
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Không thể thay đổi mật khẩu.');
      return;
    }

    setSuccessMsg(
      res.message || 'Đã thay đổi mật khẩu thành công! Mật khẩu mới đã được lưu và đồng bộ.'
    );
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleStart2fa = async () => {
    setErrorMsg('');
    setTwoFaBusy(true);
    const res = await setupTwoFactor();
    setTwoFaBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Không thể khởi tạo 2FA.');
      return;
    }
    setPendingSecret(res.secret || '');
    setOtpauthUrl(res.otpauthUrl || '');
    setRecoveryCodes([]);
  };

  const handleConfirm2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setTwoFaBusy(true);
    const res = await verifyEnableTwoFactor(totpVerifyCode.trim());
    setTwoFaBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Mã 6 số không chính xác.');
      return;
    }
    setRecoveryCodes(res.recoveryCodes || []);
    setPendingSecret('');
    setTotpVerifyCode('');
  };

  const handleDisable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setTwoFaBusy(true);
    const res = await disableTwoFactor(disablePw.trim());
    setTwoFaBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Không thể tắt 2FA.');
      return;
    }
    setDisablePw('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Bảo mật tài khoản và Đổi mật khẩu"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#0b6be0] to-[#1a84f2] px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5" />
            <div>
              <h3 className="text-sm font-extrabold uppercase">
                {mustChangePassword
                  ? 'Bắt buộc đổi mật khẩu lần đầu'
                  : 'Bảo mật tài khoản, 2FA & Phiên đăng nhập'}
              </h3>
              <p className="text-[11px] text-sky-100">
                {currentUser.fullName} · TK: {loginAccountLabel}
              </p>
            </div>
          </div>
          {!mustChangePassword && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ bảo mật tài khoản"
              className="rounded-full p-1 hover:bg-white/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Sub-tabs (hidden during mandatory first-login password change) */}
        {!mustChangePassword && authToken && !isPreviewSession && (
          <div className="flex border-b border-slate-200 bg-slate-50 px-4 pt-2 gap-1 text-xs">
            {[
              { id: 'password' as const, label: 'Đổi mật khẩu', icon: KeyRound },
              { id: '2fa' as const, label: `Xác thực 2 lớp (${twoFactorEnabled ? 'Bật' : 'Tắt'})`, icon: Smartphone },
              { id: 'sessions' as const, label: 'Phiên đăng nhập', icon: Laptop },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setSuccessMsg('');
                    setTab(t.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 font-bold border-b-2 rounded-t-lg cursor-pointer ${
                    tab === t.id
                      ? 'border-blue-700 text-blue-800 bg-white'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="p-5 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
          {mustChangePassword && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Tài khoản quản trị cấp cao (SUPER ADMIN) đang sử dụng mật khẩu khởi tạo. Theo chính sách bảo mật bắt buộc, bạn cần đổi sang mật khẩu riêng mạnh trước khi tiếp tục sử dụng hệ thống.
              </span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700"
            >
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 font-semibold text-emerald-800"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {!authToken && isPreviewSession ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-900 space-y-1.5">
              <p className="font-bold">Bạn đang ở chế độ Xem nhanh</p>
              <p className="leading-relaxed">
                Để thay đổi mật khẩu hoặc cấu hình 2FA, vui lòng đăng xuất và đăng nhập bằng{' '}
                <strong>Email nhân sự</strong> (hoặc <strong>admin</strong>) kèm mật khẩu hiện tại.
              </p>
            </div>
          ) : tab === 'password' ? (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-[11px] text-blue-900">
                Mật khẩu mới có độ dài tối thiểu <strong>6 ký tự</strong> (khuyên dùng chữ hoa, chữ thường, số và ký tự đặc biệt) và được băm mật mã an toàn phía máy chủ (scrypt).
              </div>

              <div>
                <label htmlFor="cp-current-pw" className="mb-1 block font-bold text-slate-700">
                  Mật khẩu hiện tại *
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="cp-current-pw"
                    type={showCurrent ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Nhập mật khẩu đang sử dụng"
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-9 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((v) => !v)}
                    aria-label={showCurrent ? 'Ẩn mật khẩu hiện tại' : 'Hiện mật khẩu hiện tại'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-blue-700 cursor-pointer"
                  >
                    {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="cp-new-pw" className="mb-1 block font-bold text-slate-700">
                  Mật khẩu mới (tối thiểu 6 ký tự) *
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="cp-new-pw"
                    type={showNew ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Nhập mật khẩu mới"
                    required
                    minLength={6}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-9 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-blue-700 cursor-pointer"
                  >
                    {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="cp-confirm-pw" className="mb-1 block font-bold text-slate-700">
                  Xác nhận mật khẩu mới *
                </label>
                <div className="relative">
                  <ShieldCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="cp-confirm-pw"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu mới"
                    required
                    minLength={6}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-9 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Ẩn xác nhận mật khẩu' : 'Hiện xác nhận mật khẩu'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-blue-700 cursor-pointer"
                  >
                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                {!mustChangePassword && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Đóng
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b6be0] px-4 py-2 font-extrabold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {submitting ? 'Đang lưu...' : 'Lưu mật khẩu mới'}
                </button>
              </div>
            </form>
          ) : tab === '2fa' ? (
            <div className="space-y-3.5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1">
                <div className="font-extrabold text-slate-900 flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-blue-700" />
                  Xác thực hai lớp chuẩn TOTP (Google Authenticator / Microsoft Authenticator)
                </div>
                <p className="text-slate-600">
                  Trạng thái hiện tại:{' '}
                  <strong className={twoFactorEnabled ? 'text-emerald-700' : 'text-amber-700'}>
                    {twoFactorEnabled ? 'Đang bật (Bảo vệ nâng cao)' : 'Chưa kích hoạt'}
                  </strong>
                </p>
              </div>

              {recoveryCodes.length > 0 && (
                <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50 p-3.5 space-y-2">
                  <div className="font-extrabold text-emerald-900">
                    Lưu ngay 06 mã khôi phục dự phòng (chỉ hiển thị duy nhất 01 lần):
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono font-bold text-emerald-950">
                    {recoveryCodes.map((c) => (
                      <div key={c} className="rounded bg-white border border-emerald-200 px-2.5 py-1 text-center">
                        {c}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!twoFactorEnabled ? (
                pendingSecret ? (
                  <form onSubmit={handleConfirm2fa} className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
                    <div>
                      <div className="font-bold text-blue-950 mb-1">
                        Bước 1: Nhập khóa bí mật sau vào ứng dụng Authenticator:
                      </div>
                      <div className="rounded-lg bg-white border border-blue-200 px-3 py-2 font-mono font-bold text-blue-900 select-all break-all">
                        {pendingSecret}
                      </div>
                      {otpauthUrl && (
                        <div className="text-[10px] text-slate-500 mt-1 break-all">
                          URI: {otpauthUrl}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1">
                        Bước 2: Nhập mã 6 chữ số từ ứng dụng để kích hoạt *
                      </label>
                      <div className="flex gap-2">
                        <input
                          required
                          value={totpVerifyCode}
                          onChange={(e) => setTotpVerifyCode(e.target.value)}
                          placeholder="000000"
                          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono font-bold"
                        />
                        <button
                          type="submit"
                          disabled={twoFaBusy}
                          className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                        >
                          Kích hoạt 2FA
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    disabled={twoFaBusy}
                    onClick={handleStart2fa}
                    className="w-full py-2.5 rounded-xl bg-[#0b6be0] hover:bg-blue-700 text-white font-extrabold cursor-pointer"
                  >
                    Bắt đầu thiết lập xác thực 2 lớp (2FA)
                  </button>
                )
              ) : (
                <form onSubmit={handleDisable2fa} className="space-y-2.5 rounded-xl border border-rose-200 bg-rose-50/50 p-3.5">
                  <div className="font-bold text-rose-900">Tắt xác thực 2 lớp (cần nhập mật khẩu hiện tại):</div>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      required
                      value={disablePw}
                      onChange={(e) => setDisablePw(e.target.value)}
                      placeholder="Mật khẩu hiện tại..."
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                    <button
                      type="submit"
                      disabled={twoFaBusy}
                      className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer"
                    >
                      Tắt 2FA
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="font-bold text-slate-800">
                Các phiên đăng nhập đang hoạt động ({sessions.length})
              </div>
              {loadingSessions ? (
                <div className="py-6 text-center text-slate-500">Đang tải danh sách phiên...</div>
              ) : sessions.length === 0 ? (
                <div className="py-6 text-center text-slate-500">Không có phiên hoạt động nào.</div>
              ) : (
                <div className="space-y-2">
                  {sessions.map((s) => (
                    <div
                      key={s.sid}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <span>{s.fullName}</span>
                          <span className="font-mono text-[10px] text-blue-700">({s.username})</span>
                          {s.isCurrent && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              Phiên hiện tại
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          IP: {s.ipAddress} · Hoạt động: {new Date(s.lastActiveAt).toLocaleString('vi-VN')}
                        </div>
                      </div>
                      {!s.isCurrent && (
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await revokeSession(s.sid);
                            if (r.ok) setSessions((prev) => prev.filter((x) => x.sid !== s.sid));
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                          Thu hồi
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
