import React, { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { validatePasswordChange } from '../utils/schoolLogic';

interface ChangePasswordModalProps {
  onClose: () => void;
}

export function ChangePasswordModal({ onClose }: ChangePasswordModalProps) {
  const { currentUser, authToken, isPreviewSession, changePassword } = useSchool();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Đổi mật khẩu tài khoản"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#0b6be0] to-[#1a84f2] px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5" />
            <div>
              <h3 className="text-sm font-extrabold uppercase">Đổi mật khẩu tài khoản</h3>
              <p className="text-[11px] text-sky-100">
                {currentUser.fullName} · TK: {loginAccountLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ đổi mật khẩu"
            className="rounded-full p-1 hover:bg-white/20 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {!authToken && isPreviewSession ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-900 space-y-1.5">
              <p className="font-bold">Bạn đang ở chế độ Xem nhanh</p>
              <p className="leading-relaxed">
                Để thay đổi mật khẩu tài khoản nhân sự hoặc quản trị, vui lòng đăng xuất và đăng nhập bằng{' '}
                <strong>Email nhân sự</strong> (hoặc <strong>admin</strong>) kèm mật khẩu hiện tại.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-[11px] text-blue-900">
                Mật khẩu mới có độ dài tối thiểu <strong>6 ký tự</strong> và được mã hóa lưu trữ đồng bộ trực tuyến ngay lập tức.
              </div>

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

              <div>
                <label
                  htmlFor="cp-current-pw"
                  className="mb-1 block font-bold text-slate-700"
                >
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
                <label
                  htmlFor="cp-new-pw"
                  className="mb-1 block font-bold text-slate-700"
                >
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
                <label
                  htmlFor="cp-confirm-pw"
                  className="mb-1 block font-bold text-slate-700"
                >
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
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Đóng
                </button>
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
          )}
        </div>
      </div>
    </div>
  );
}
