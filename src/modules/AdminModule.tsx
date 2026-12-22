import React, { useState } from 'react';
import {
  Settings,
  ShieldCheck,
  Database,
  Download,
  Upload,
  History,
  Building2,
  Calendar,
  CloudUpload,
  Plus,
  RotateCcw,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import type { RoleCode } from '../types/school';
import { useSchool } from '../context/SchoolContext';
import { ROLE_LABELS } from '../utils/schoolLogic';

const ALL_ROLES = Object.keys(ROLE_LABELS) as RoleCode[];

export function AdminModule() {
  const {
    data,
    permissions,
    firebaseUser,
    authToken,
    syncLabel,
    adminTab: tab,
    setAdminTab: setTab,
    updateUserRoles,
    adminResetUserPassword,
    updateCampusName,
    addCampus,
    deleteCampus,
    addSchoolYear,
    syncSeedToFirestore,
    exportBackupJson,
    restoreBackupJson,
    showToast,
  } = useSchool();

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [draftRoles, setDraftRoles] = useState<RoleCode[]>([]);
  const [draftParty, setDraftParty] = useState(false);
  const [resettingUserId, setResettingUserId] = useState<string | null>(null);

  const [campusEdits, setCampusEdits] = useState<Record<string, { name: string; address: string }>>({});
  const [newCampusName, setNewCampusName] = useState('');
  const [newCampusAddr, setNewCampusAddr] = useState('');
  const [campusFormError, setCampusFormError] = useState('');
  const [deletingCampusId, setDeletingCampusId] = useState<string | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState<string>('');

  const [newYearLabel, setNewYearLabel] = useState('2027-2028');
  const [newYearStart, setNewYearStart] = useState('2027-09-05');
  const [newYearEnd, setNewYearEnd] = useState('2028-05-31');

  const handleDownloadBackup = () => {
    const content = exportBackupJson();
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EDU_HOAI_NHON_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', 'Đã tải xuống tệp sao lưu toàn bộ dữ liệu hệ thống (.json).');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = restoreBackupJson(text);
    if (!res.ok) {
      showToast('error', res.error || 'Không thể phục hồi dữ liệu.');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-800" />
            13. Quản trị Hệ thống, Phân quyền Đa vai trò & Sao lưu
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Cấp nhiều vai trò độc lập cho 1 cá nhân · Cấu hình Điểm trường & Năm học · Sao lưu/Phục hồi & Nhật ký
          </p>
        </div>

        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl text-xs">
          {[
            { id: 'rbac', label: 'Tài khoản & Đa vai trò (14 quyền)', icon: ShieldCheck },
            { id: 'campuses', label: 'Điểm trường & Năm học', icon: Building2 },
            { id: 'backup', label: 'Sao lưu & Đồng bộ Cloud', icon: Database },
            { id: 'logs', label: `Nhật ký hoạt động (${data.auditLogs.length})`, icon: History },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 font-semibold rounded-lg cursor-pointer ${
                tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Multi-Role RBAC */}
      {tab === 'rbac' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
            <span>
              Quản trị nhà trường dùng tài khoản <strong className="text-blue-800">admin</strong>. Tài khoản nhân sự đăng nhập theo <strong>Email</strong> (mật khẩu mặc định <code className="font-mono font-bold text-blue-800">Hoainhon2026@</code>, nhân sự tự đổi sau khi đăng nhập).
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Họ và tên / Email</th>
                  <th className="py-2.5 px-3 font-semibold">Đơn vị</th>
                  <th className="py-2.5 px-3 font-semibold">Các vai trò được cấp</th>
                  <th className="py-2.5 px-3 font-semibold">Quyền Đảng bộ</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.users.map((u) => {
                  const isEditing = editingUserId === u.uid;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50 align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-bold text-slate-900">{u.fullName}</div>
                        <div className="text-[11px] font-mono text-blue-700">
                          TK: {u.uid === 'u-admin' || u.username === 'admin' ? 'admin' : u.email}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">{u.department}</td>
                      <td className="py-3 px-3">
                        {isEditing ? (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 py-1">
                            {ALL_ROLES.map((rc) => (
                              <label key={rc} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={draftRoles.includes(rc)}
                                  onChange={(e) => {
                                    setDraftRoles((prev) =>
                                      e.target.checked ? [...prev, rc] : prev.filter((r) => r !== rc)
                                    );
                                  }}
                                  className="accent-blue-800"
                                />
                                {ROLE_LABELS[rc]}
                              </label>
                            ))}
                          </div>
                        ) : (
                          <div className="text-slate-700">
                            {u.roles.map((r) => ROLE_LABELS[r]).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {isEditing ? (
                          <label className="flex items-center gap-1.5 font-semibold text-rose-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={draftParty}
                              onChange={(e) => setDraftParty(e.target.checked)}
                              className="accent-rose-700"
                            />
                            Truy cập Đảng bộ
                          </label>
                        ) : (
                          <span className={u.isPartyMember ? 'font-bold text-rose-700' : 'text-slate-400'}>
                            {u.isPartyMember ? 'Được phép (Đảng viên)' : 'Không truy cập'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {permissions.canManageUsers ? (
                          isEditing ? (
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={async () => {
                                  await updateUserRoles(u.uid, draftRoles.length ? draftRoles : ['teacher'], draftParty);
                                  setEditingUserId(null);
                                }}
                                className="px-3 py-1 bg-[#123675] text-white font-semibold rounded-md cursor-pointer"
                              >
                                Lưu
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingUserId(null)}
                                className="px-2.5 py-1 bg-slate-100 text-slate-600 font-semibold rounded-md cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingUserId(u.uid);
                                  setDraftRoles([...u.roles]);
                                  setDraftParty(u.isPartyMember);
                                }}
                                className="px-3 py-1 bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold rounded-md cursor-pointer"
                              >
                                Phân quyền
                              </button>
                              {authToken && (
                                <button
                                  type="button"
                                  disabled={resettingUserId === u.uid}
                                  onClick={async () => {
                                    setResettingUserId(u.uid);
                                    await adminResetUserPassword(u.uid, { resetToDefault: true });
                                    setResettingUserId(null);
                                  }}
                                  title="Khôi phục về mật khẩu mặc định"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold rounded-md disabled:opacity-50 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Đặt lại MK
                                </button>
                              )}
                            </div>
                          )
                        ) : (
                          <span className="text-slate-400">Chỉ QTV</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Campuses & School Years */}
      {tab === 'campuses' && (
        <div className="grid lg:grid-cols-2 gap-5 text-xs">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-800" />
                Quản lý Điểm trường ({data.campuses.length} điểm)
              </h2>
              <span className="text-[11px] text-slate-500">
                Thêm, đổi tên hoặc xóa điểm trường đồng bộ toàn hệ thống
              </span>
            </div>

            <div className="space-y-2.5">
              {data.campuses.map((c) => {
                const draft = campusEdits[c.id] || { name: c.name, address: c.address };
                const clsCount = data.classes.filter((cl) => cl.campusId === c.id).length;
                const stCount = data.students.filter((st) => st.campusId === c.id).length;
                const assetCount = data.assets.filter((as) => as.campusId === c.id).length;
                const hasLinked = clsCount > 0 || stCount > 0 || assetCount > 0;
                const isConfirmingDelete = deletingCampusId === c.id;
                const otherCampuses = data.campuses.filter((oc) => oc.id !== c.id);
                const canDelete = (permissions.isAdmin || permissions.isLeadership) && data.campuses.length > 1;

                return (
                  <div key={c.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-blue-800">{c.code}</span>
                        {c.isMain && (
                          <span className="px-1.5 py-0.5 bg-blue-100 text-blue-800 font-semibold rounded">
                            Điểm chính
                          </span>
                        )}
                      </div>
                      <span className="text-slate-500 font-mono-num">
                        {clsCount} lớp · {stCount} HS · {assetCount} tài sản
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        value={draft.name}
                        onChange={(e) =>
                          setCampusEdits((p) => ({ ...p, [c.id]: { ...draft, name: e.target.value } }))
                        }
                        aria-label={`Tên ${c.name}`}
                        className="flex-1 min-w-[140px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold"
                      />
                      <input
                        value={draft.address}
                        onChange={(e) =>
                          setCampusEdits((p) => ({ ...p, [c.id]: { ...draft, address: e.target.value } }))
                        }
                        aria-label={`Địa chỉ ${c.name}`}
                        className="flex-1 min-w-[150px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await updateCampusName(c.id, draft.name.trim() || c.name, draft.address.trim());
                          if (res.ok) {
                            setCampusEdits((p) => {
                              const next = { ...p };
                              delete next[c.id];
                              return next;
                            });
                          }
                        }}
                        className="px-3 py-1.5 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold rounded-lg cursor-pointer"
                      >
                        Lưu
                      </button>
                      <button
                        type="button"
                        disabled={!canDelete}
                        aria-label={`Xóa ${c.name}`}
                        title={
                          data.campuses.length <= 1
                            ? 'Không thể xóa điểm trường cuối cùng'
                            : `Xóa ${c.name}`
                        }
                        onClick={() => {
                          setDeletingCampusId(c.id);
                          const defaultTarget = otherCampuses.find((oc) => oc.isMain)?.id || otherCampuses[0]?.id || '';
                          setReassignTargetId(defaultTarget);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold rounded-lg disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Xóa
                      </button>
                    </div>

                    {isConfirmingDelete && (
                      <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-2.5">
                        <div className="flex items-start gap-2 text-rose-900">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold">Xác nhận xóa điểm trường “{c.name}”?</p>
                            {hasLinked ? (
                              <p className="text-[11px] text-rose-800 mt-0.5">
                                Điểm trường này hiện đang có {clsCount} lớp, {stCount} học sinh và {assetCount} tài sản. Vui lòng chọn điểm trường tiếp nhận để không mất dữ liệu:
                              </p>
                            ) : (
                              <p className="text-[11px] text-rose-800 mt-0.5">
                                Điểm trường này chưa có lớp, học sinh hay tài sản gắn kèm và có thể xóa ngay.
                              </p>
                            )}
                          </div>
                        </div>

                        {hasLinked && otherCampuses.length > 0 && (
                          <label className="block space-y-1">
                            <span className="text-[11px] font-semibold text-slate-700">
                              Chuyển dữ liệu sang điểm trường:
                            </span>
                            <select
                              aria-label={`Chọn điểm trường nhận dữ liệu khi xóa ${c.name}`}
                              value={reassignTargetId}
                              onChange={(e) => setReassignTargetId(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-white border border-rose-300 rounded-lg text-xs font-semibold text-slate-900"
                            >
                              {otherCampuses.map((oc) => (
                                <option key={oc.id} value={oc.id}>
                                  {oc.name} ({oc.address})
                                </option>
                              ))}
                            </select>
                          </label>
                        )}

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDeletingCampusId(null)}
                            className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold rounded-lg cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await deleteCampus(c.id, reassignTargetId || undefined);
                              if (res.ok) {
                                setDeletingCampusId(null);
                              }
                            }}
                            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-lg cursor-pointer"
                          >
                            Xác nhận xóa
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setCampusFormError('');
                if (!newCampusName.trim()) {
                  setCampusFormError('Vui lòng nhập tên điểm trường mới.');
                  return;
                }
                const nextNum = data.campuses.length + 1;
                const res = await addCampus({
                  code: `DT${nextNum}`,
                  name: newCampusName.trim(),
                  address: newCampusAddr.trim() || 'Phường Hoài Nhơn, Tỉnh Gia Lai',
                  isMain: false,
                });
                if (res.ok) {
                  setNewCampusName('');
                  setNewCampusAddr('');
                } else if (res.error) {
                  setCampusFormError(res.error);
                }
              }}
              className="pt-3 border-t border-slate-200 space-y-2"
            >
              <div className="text-xs font-bold text-slate-800">Thêm điểm trường mới</div>
              <div className="flex flex-wrap gap-2">
                <input
                  value={newCampusName}
                  onChange={(e) => {
                    setNewCampusName(e.target.value);
                    if (campusFormError) setCampusFormError('');
                  }}
                  aria-label="Tên điểm trường mới"
                  placeholder="Tên điểm trường mới (VD: Điểm trường số 4)..."
                  className="flex-1 min-w-[180px] px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  value={newCampusAddr}
                  onChange={(e) => setNewCampusAddr(e.target.value)}
                  aria-label="Địa chỉ điểm trường mới"
                  placeholder="Địa chỉ..."
                  className="flex-1 min-w-[160px] px-3 py-2 border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm điểm trường
                </button>
              </div>
              {campusFormError && (
                <p role="alert" className="text-[11px] font-semibold text-rose-600">
                  {campusFormError}
                </p>
              )}
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-800" />
              Quản lý Năm học (Lưu trữ xuyên suốt, không mất dữ liệu cũ)
            </h2>
            <div className="space-y-2">
              {data.schoolYears.map((sy) => (
                <div key={sy.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                  <div>
                    <div className="font-bold text-slate-900">Năm học {sy.label}</div>
                    <div className="text-[11px] font-mono-num text-slate-500">
                      {sy.startDate} → {sy.endDate}
                    </div>
                  </div>
                  <span className={sy.isCurrent ? 'font-bold text-emerald-700' : 'text-slate-500'}>
                    {sy.isCurrent ? 'Đang áp dụng' : 'Lưu trữ lịch sử'}
                  </span>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newYearLabel.trim()) return;
                await addSchoolYear(newYearLabel.trim(), newYearStart, newYearEnd);
              }}
              className="pt-3 border-t border-slate-200 grid sm:grid-cols-3 gap-2"
            >
              <input value={newYearLabel} onChange={(e) => setNewYearLabel(e.target.value)} placeholder="2027-2028" className="px-3 py-2 border border-slate-300 rounded-lg" />
              <input type="date" value={newYearStart} onChange={(e) => setNewYearStart(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" />
              <input type="date" value={newYearEnd} onChange={(e) => setNewYearEnd(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" />
              <button type="submit" className="sm:col-span-3 py-2 bg-[#123675] text-white font-semibold rounded-lg cursor-pointer">
                Tạo Năm học mới
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: Backup, Restore & Firestore Cloud Sync */}
      {tab === 'backup' && (
        <div className="grid md:grid-cols-2 gap-5 text-xs">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-800" />
              Sao lưu & Phục hồi dữ liệu định kỳ (JSON)
            </h2>
            <p className="text-slate-600 leading-relaxed">
              Tải bản sao lưu đầy đủ toàn bộ 34 nhóm dữ liệu (Học sinh, Lớp, Nhân sự, 6 Tổ CM, Đảng bộ, Công việc, CSVC, Văn bản, Trung tâm thông báo & Lịch sử xác nhận đã đọc).
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold rounded-lg cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Xuất bản sao lưu (.json)
              </button>
              <label className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-semibold rounded-lg cursor-pointer">
                <Upload className="w-4 h-4" />
                Phục hồi từ tệp sao lưu
                <input type="file" accept=".json" onChange={handleRestoreFile} className="hidden" />
              </label>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CloudUpload className="w-4 h-4 text-emerald-700" />
              Lưu trữ & Đồng bộ Trực tiếp Cơ sở dữ liệu
            </h2>
            <p className="text-slate-600 leading-relaxed">
              Trạng thái đồng bộ:{' '}
              <strong className={authToken || firebaseUser ? 'text-emerald-700' : 'text-amber-700'}>
                {firebaseUser
                  ? `Đã kết nối Firebase Auth (${firebaseUser.email}) & Máy chủ lưu trữ`
                  : authToken
                    ? `${syncLabel} — Dữ liệu tự động lưu & đồng bộ trực tiếp sau khi đẩy lên`
                    : 'Đang ở chế độ Xem trước cục bộ (Đăng nhập admin hoặc Google để đồng bộ trực tuyến)'}
              </strong>
            </p>
            <button
              type="button"
              onClick={syncSeedToFirestore}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg cursor-pointer"
            >
              <CloudUpload className="w-4 h-4" />
              Đẩy & Đồng bộ ngay lên Cơ sở dữ liệu
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: Audit Logs */}
      {tab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
            Nhật ký đăng nhập, chỉnh sửa & xác nhận đã đọc (bất biến)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Thời gian</th>
                  <th className="py-2.5 px-3">Người thực hiện</th>
                  <th className="py-2.5 px-3">Phân hệ</th>
                  <th className="py-2.5 px-3">Hành động</th>
                  <th className="py-2.5 px-4">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono-num text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('vi-VN')}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                      {log.actorName}
                    </td>
                    <td className="py-2.5 px-3 text-blue-800 font-semibold whitespace-nowrap">{log.module}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">{log.action}</td>
                    <td className="py-2.5 px-4 text-slate-600">{log.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
