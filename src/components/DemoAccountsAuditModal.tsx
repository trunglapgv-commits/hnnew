import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserX,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import type { DemoAccountAuditItem } from '../types/school';

export function DemoAccountsAuditModal({ onClose }: { onClose: () => void }) {
  const { fetchDemoAuditReport, deactivateDemoAccounts, showToast } = useSchool();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<DemoAccountAuditItem[]>([]);
  const [officialRegistryCount, setOfficialRegistryCount] = useState(112);
  const [counts, setCounts] = useState<{
    total: number;
    official: number;
    confirmedDemo: number;
    unclassified: number;
    alreadyInactiveDemo: number;
  }>({ total: 0, official: 0, confirmedDemo: 0, unclassified: 0, alreadyInactiveDemo: 0 });
  const [groupTab, setGroupTab] = useState<'confirmed_demo' | 'unclassified' | 'official'>('confirmed_demo');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [reason, setReason] = useState('Vô hiệu hóa tài khoản thử nghiệm / demo không thuộc danh sách nhân sự chính thức');
  const [submitting, setSubmitting] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    const res = await fetchDemoAuditReport();
    setLoading(false);
    if (res.ok) {
      setItems(res.items);
      if (res.officialRegistryCount) setOfficialRegistryCount(res.officialRegistryCount);
      if (res.counts) setCounts(res.counts);
      const activeDemos = res.items
        .filter((i) => i.classification === 'confirmed_demo' && i.status !== 'inactive')
        .map((i) => i.uid);
      setSelectedUids(activeDemos);
    } else if (res.error) {
      showToast('error', res.error);
    }
  }, [fetchDemoAuditReport, showToast]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const visibleItems = items.filter((i) => i.classification === groupTab);

  const handleDeactivate = async () => {
    if (selectedUids.length === 0) return;
    const confirmed = window.confirm(
      `Xác nhận VÔ HIỆU HÓA MỀM ${selectedUids.length} tài khoản đã chọn?\n\nHệ thống sẽ:\n1. Tự động tạo bản sao lưu CSDL an toàn trước khi thao tác.\n2. Khóa đăng nhập & thu hồi ngay mọi phiên hoạt động của các tài khoản này.\n3. Giữ nguyên 100% lịch sử văn bản, thông báo, công việc và nhật ký hoạt động.\n4. Tuyệt đối không tác động đến nhân sự chính thức.`
    );
    if (!confirmed) return;
    setSubmitting(true);
    const res = await deactivateDemoAccounts(selectedUids, reason);
    setSubmitting(false);
    if (res.ok) {
      setSelectedUids([]);
      await loadReport();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden text-xs">
        <div className="px-5 py-3.5 bg-[#123675] text-white flex items-center justify-between">
          <div className="font-bold text-sm flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" />
            Rà soát & Làm sạch Nhân sự Demo – Bảo toàn Danh sách Chính thức
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Safety Protocol Banner */}
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-[11px] leading-relaxed">
              <strong>Quy trình làm sạch an toàn 8 bước:</strong> Đối chiếu đa tiêu chí với danh sách gốc{' '}
              <strong>{officialRegistryCount} nhân sự chính thức</strong> (mã nhân sự + email + miền demo + lịch sử liên quan).{' '}
              <strong>Không bao giờ xóa cứng ngay</strong>, luôn tự động sao lưu CSDL và chỉ vô hiệu hóa mềm (thu hồi phiên đăng nhập, giữ nguyên 100% lịch sử văn bản/nhật ký).
            </div>
          </div>

          {/* 3-Group Summary Cards */}
          <div className="grid sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setGroupTab('official')}
              className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                groupTab === 'official'
                  ? 'border-emerald-600 bg-emerald-50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-bold text-emerald-800">Nhóm 1: Nhân sự chính thức (Giữ nguyên)</div>
              <div className="text-2xl font-extrabold text-emerald-900 mt-1">{counts.official}</div>
              <div className="text-[10px] text-emerald-700">Khớp danh sách {officialRegistryCount} CBGVNV chính thức</div>
            </button>

            <button
              type="button"
              onClick={() => setGroupTab('confirmed_demo')}
              className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                groupTab === 'confirmed_demo'
                  ? 'border-rose-600 bg-rose-50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-bold text-rose-800">Nhóm 2: Tài khoản demo chắc chắn</div>
              <div className="text-2xl font-extrabold text-rose-900 mt-1">{counts.confirmedDemo}</div>
              <div className="text-[10px] text-rose-700">
                Đã vô hiệu hóa: {counts.alreadyInactiveDemo} · Cần xử lý:{' '}
                {Math.max(0, counts.confirmedDemo - counts.alreadyInactiveDemo)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setGroupTab('unclassified')}
              className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                groupTab === 'unclassified'
                  ? 'border-amber-600 bg-amber-50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-bold text-amber-800">Nhóm 3: Chưa xác định (Giữ nguyên – Kiểm tra)</div>
              <div className="text-2xl font-extrabold text-amber-900 mt-1">{counts.unclassified}</div>
              <div className="text-[10px] text-amber-700">Không tự động vô hiệu hóa nếu chưa xác minh</div>
            </button>
          </div>

          {/* Account Classification Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-slate-800">
                Danh sách tài khoản thuộc{' '}
                {groupTab === 'official'
                  ? 'Nhóm 1 (Chính thức)'
                  : groupTab === 'confirmed_demo'
                    ? 'Nhóm 2 (Demo chắc chắn)'
                    : 'Nhóm 3 (Chưa xác định)'}{' '}
                ({visibleItems.length})
              </span>
              <button
                type="button"
                onClick={() => loadReport()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-800 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                Quét lại
              </button>
            </div>

            {loading ? (
              <div className="p-8 text-center text-slate-500">Đang đối chiếu toàn bộ tài khoản & dữ liệu liên quan...</div>
            ) : visibleItems.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <div className="font-bold text-slate-900">
                  {groupTab === 'confirmed_demo'
                    ? 'Hệ thống sạch! Không phát hiện tài khoản demo nào trong cơ sở dữ liệu.'
                    : groupTab === 'unclassified'
                      ? 'Không có tài khoản chưa xác định — 100% tài khoản khớp danh sách nhân sự chính thức.'
                      : 'Không có bản ghi.'}
                </div>
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-left text-slate-600">
                    <tr>
                      {groupTab !== 'official' && <th className="py-2 px-3 w-8">Chọn</th>}
                      <th className="py-2 px-3">Họ tên / Tài khoản</th>
                      <th className="py-2 px-3">Chức vụ / Tổ</th>
                      <th className="py-2 px-3">Trạng thái</th>
                      <th className="py-2 px-3">Dữ liệu lịch sử liên quan</th>
                      <th className="py-2 px-3">Cơ sở đối chiếu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleItems.map((it) => {
                      const canSelect = groupTab !== 'official' && it.status !== 'inactive';
                      const checked = selectedUids.includes(it.uid);
                      return (
                        <tr key={it.uid} className="hover:bg-slate-50">
                          {groupTab !== 'official' && (
                            <td className="py-2 px-3">
                              <input
                                type="checkbox"
                                disabled={!canSelect}
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedUids((prev) =>
                                    e.target.checked ? [...prev, it.uid] : prev.filter((x) => x !== it.uid)
                                  )
                                }
                                className="accent-rose-600"
                              />
                            </td>
                          )}
                          <td className="py-2 px-3">
                            <div className="font-bold text-slate-900">{it.fullName}</div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {it.email || it.username || it.uid} {it.staffId ? `· ${it.staffId}` : ''}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-slate-700">
                            <div>{it.position}</div>
                            <div className="text-[10px] text-slate-500">{it.teamName}</div>
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                it.status === 'inactive'
                                  ? 'bg-slate-200 text-slate-600'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {it.status === 'inactive' ? 'Đã vô hiệu hóa' : 'Đang hoạt động'}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-[10px] text-slate-600">
                            TB: {it.linkedRecords.announcements} · CV: {it.linkedRecords.tasks} · VB:{' '}
                            {it.linkedRecords.documents} · Lớp: {it.linkedRecords.homeroomClasses} · Log:{' '}
                            {it.linkedRecords.auditLogs}
                          </td>
                          <td className="py-2 px-3 text-slate-600">{it.reasons.join(' ')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {selectedUids.length > 0 && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
              <div className="font-bold text-rose-900 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                Vô hiệu hóa mềm {selectedUids.length} tài khoản đã chọn (bảo toàn 100% lịch sử)
              </div>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Lý do vô hiệu hóa (ghi vào nhật ký kiểm toán)..."
                className="w-full px-3 py-1.5 bg-white border border-rose-300 rounded-lg text-xs"
              />
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            Tuyệt đối không xóa cứng hoặc mất lịch sử văn bản/nhật ký của bất kỳ tài khoản nào.
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white border border-slate-300 rounded-lg font-semibold cursor-pointer"
            >
              Đóng
            </button>
            {selectedUids.length > 0 && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDeactivate}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white font-bold rounded-lg cursor-pointer"
              >
                <UserX className="w-3.5 h-3.5" />
                {submitting ? 'Đang sao lưu & vô hiệu hóa...' : `Vô hiệu hóa mềm (${selectedUids.length})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
