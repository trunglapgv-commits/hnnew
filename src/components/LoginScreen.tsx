import React from 'react';
import { ShieldCheck, Lock, Users, ArrowRight, CheckCircle2 } from 'lucide-react';
import {
  SCHOOL_LOGO_URL,
  SCHOOL_NAME,
  SCHOOL_SUBTITLE,
  SYSTEM_NAME,
  SYSTEM_SLOGAN,
} from '../types/school';
import { useSchool } from '../context/SchoolContext';

export function LoginScreen() {
  const { loginWithGoogle, enterPreviewMode, data } = useSchool();

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col lg:flex-row">
      {/* Left institutional identity panel */}
      <section className="lg:w-7/12 bg-gradient-to-br from-[#0b2451] via-[#123675] to-[#1a4fa0] text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-full bg-white p-1 shrink-0 shadow-md flex items-center justify-center">
              <img
                src={SCHOOL_LOGO_URL}
                alt={SCHOOL_NAME}
                className="w-full h-full rounded-full object-contain aspect-square"
              />
            </div>
            <div>
              <p className="text-xs font-semibold tracking-wider text-blue-200">{SCHOOL_SUBTITLE}</p>
              <h1 className="text-xl lg:text-2xl font-extrabold tracking-normal text-white">
                {SCHOOL_NAME}
              </h1>
              <p className="text-sm font-semibold text-amber-300 mt-0.5">{SYSTEM_NAME}</p>
            </div>
          </div>

          <div className="mt-12 max-w-xl">
            <h2 className="text-3xl lg:text-4xl font-extrabold leading-tight text-balance">
              {SYSTEM_SLOGAN}
            </h2>
            <p className="mt-4 text-blue-100/90 text-base leading-relaxed">
              Nền tảng quản trị tập trung phục vụ Ban giám hiệu, 06 tổ chuyên môn, Đảng bộ nhà trường,
              cán bộ giáo viên và nhân viên — liên thông cơ sở dữ liệu trực tuyến Cloud Firestore và
              trợ lý đọc, phân loại văn bản thông minh Gemini AI.
            </p>
          </div>

          <div className="mt-10 grid sm:grid-cols-2 gap-4 max-w-xl">
            <div className="bg-white/10 border border-white/15 rounded-xl p-4">
              <div className="flex items-center gap-2.5 text-white font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                Trung tâm Thông báo 4 nhóm
              </div>
              <p className="mt-1.5 text-xs text-blue-100/80 leading-relaxed">
                Chuyên môn, Đảng bộ, Nhà trường, Văn bản cấp trên với xác nhận đã đọc bắt buộc và thống kê tức thời.
              </p>
            </div>
            <div className="bg-white/10 border border-white/15 rounded-xl p-4">
              <div className="flex items-center gap-2.5 text-white font-semibold text-sm">
                <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                Phân quyền đa vai trò & Bảo mật Đảng
              </div>
              <p className="mt-1.5 text-xs text-blue-100/80 leading-relaxed">
                Kiểm soát quyền độc lập qua Firebase Security Rules. Dữ liệu và thông báo Đảng bộ bảo vệ riêng biệt.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-200/80">
          <span>© 2026 {SCHOOL_NAME} – {SCHOOL_SUBTITLE}</span>
          <span>14 Phân hệ quản trị liên thông</span>
        </div>
      </section>

      {/* Right login card */}
      <section className="lg:w-5/12 flex items-center justify-center p-6 sm:p-10 bg-slate-50">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <div className="text-center">
            <div className="w-24 h-24 mx-auto rounded-full bg-white border border-slate-200 p-1 shadow-sm">
              <img
                src={SCHOOL_LOGO_URL}
                alt={SCHOOL_NAME}
                className="w-full h-full rounded-full object-contain aspect-square"
              />
            </div>
            <h3 className="mt-4 text-xl font-bold text-slate-900">Đăng nhập {SYSTEM_NAME}</h3>
            <p className="mt-1 text-sm text-slate-500">
              Sử dụng tài khoản Google đã được nhà trường cấp quyền truy cập
            </p>
          </div>

          <div className="mt-7 space-y-4">
            <button
              type="button"
              onClick={loginWithGoogle}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              Đăng nhập bằng Google (Cloud Firestore)
            </button>

            <div className="relative py-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-3 text-slate-500">Hoặc kiểm thử phân quyền theo vai trò</span>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => enterPreviewMode('u-admin')}
                className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-xl text-left transition-colors cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Vào hệ thống với vai trò Hiệu trưởng – Bí thư Đảng ủy
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Toàn quyền 14 phân hệ, Đảng bộ, duyệt thông báo & quản trị
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-blue-700 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const nonPartyTeacher = data.users.find(
                    (u) => !u.isPartyMember && u.roles.includes('teacher')
                  );
                  enterPreviewMode(nonPartyTeacher?.uid || 'u-admin');
                }}
                className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition-colors cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-slate-500" />
                    Kiểm thử tài khoản Giáo viên (Không thuộc Đảng bộ)
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Tự động ẩn hoàn toàn phân hệ và ô thông báo Đảng
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
              </button>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
            <span>Năm học hiện hành: 2026–2027</span>
            <span>{data.users.length} tài khoản đã khởi tạo</span>
          </div>
        </div>
      </section>
    </div>
  );
}
