import React, { useMemo, useState } from 'react';
import { BarChart3, Download, Printer, Shield } from 'lucide-react';
import type { AnnouncementCategory } from '../types/school';
import { useSchool } from '../context/SchoolContext';
import { computeAnnouncementReadStats, getVisibleAnnouncements } from '../utils/schoolLogic';
import { exportRowsToExcel, printOfficialSchoolReport } from '../utils/exportUtils';
import { CATEGORY_META } from '../components/AnnouncementModals';

export function ReportsModule() {
  const { currentUser, permissions, data, selectedSchoolYear } = useSchool();
  const [catFilter, setCatFilter] = useState<'ALL' | AnnouncementCategory>('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');

  const visibleAnnouncements = useMemo(
    () => getVisibleAnnouncements(data.announcements, currentUser),
    [data.announcements, currentUser]
  );

  const filteredAnnouncements = useMemo(() => {
    return visibleAnnouncements.filter((a) => {
      if (catFilter !== 'ALL' && a.category !== catFilter) return false;
      if (monthFilter !== 'ALL') {
        const dt = (a.issuedDate || a.createdAt).slice(0, 7);
        if (dt !== monthFilter) return false;
      }
      return true;
    });
  }, [visibleAnnouncements, catFilter, monthFilter]);

  // Overall Read Receipt Analytics (Section 13)
  const analytics = useMemo(() => {
    let totalRecipientSlots = 0;
    let totalReadSlots = 0;
    const byDept = new Map<string, { dept: string; assigned: number; read: number }>();
    const byUser = new Map<string, { name: string; dept: string; assigned: number; read: number }>();

    for (const ann of filteredAnnouncements) {
      const st = computeAnnouncementReadStats(ann, data.users, data.readReceipts);
      for (const ru of st.readUsers) {
        if (deptFilter !== 'ALL' && ru.department !== deptFilter) continue;
        totalRecipientSlots++;
        totalReadSlots++;
        const dRec = byDept.get(ru.department) || { dept: ru.department, assigned: 0, read: 0 };
        dRec.assigned++;
        dRec.read++;
        byDept.set(ru.department, dRec);

        const uRec = byUser.get(ru.userId) || { name: ru.fullName, dept: ru.department, assigned: 0, read: 0 };
        uRec.assigned++;
        uRec.read++;
        byUser.set(ru.userId, uRec);
      }
      for (const uu of st.unreadUsers) {
        if (deptFilter !== 'ALL' && uu.department !== deptFilter) continue;
        totalRecipientSlots++;
        const dRec = byDept.get(uu.department) || { dept: uu.department, assigned: 0, read: 0 };
        dRec.assigned++;
        byDept.set(uu.department, dRec);

        const uRec = byUser.get(uu.userId) || { name: uu.fullName, dept: uu.department, assigned: 0, read: 0 };
        uRec.assigned++;
        byUser.set(uu.userId, uRec);
      }
    }

    const unreadSlots = totalRecipientSlots - totalReadSlots;
    const rate = totalRecipientSlots > 0 ? Math.round((totalReadSlots / totalRecipientSlots) * 1000) / 10 : 0;

    return {
      totalAnnouncements: filteredAnnouncements.length,
      totalRecipientSlots,
      totalReadSlots,
      unreadSlots,
      rate,
      deptRows: Array.from(byDept.values()).sort((a, b) => b.read / (b.assigned || 1) - a.read / (a.assigned || 1)),
      userRows: Array.from(byUser.values()).sort((a, b) => b.read / (b.assigned || 1) - a.read / (a.assigned || 1)),
    };
  }, [filteredAnnouncements, data.users, data.readReceipts, deptFilter]);

  const departments = Array.from(new Set(data.users.map((u) => u.department))).sort();

  const handleExportReadAnalyticsExcel = () => {
    exportRowsToExcel(
      analytics.userRows.map((u, i) => ({
        STT: i + 1,
        'Họ và tên': u.name,
        'Tổ / Bộ phận': u.dept,
        'Tổng TB nhận': u.assigned,
        'Đã xác nhận đọc': u.read,
        'Chưa đọc': u.assigned - u.read,
        'Tỷ lệ (%)': u.assigned > 0 ? `${Math.round((u.read / u.assigned) * 1000) / 10}%` : '0%',
      })),
      'Thong_Ke_Da_Doc',
      `Bao_cao_Xac_nhan_Da_doc_${selectedSchoolYear}.xlsx`
    );
  };

  const handlePrintReadReport = () => {
    printOfficialSchoolReport({
      title: 'BÁO CÁO THỐNG KÊ XÁC NHẬN ĐÃ ĐỌC THÔNG BÁO TOÀN TRƯỜNG',
      subtitle: `Năm học ${selectedSchoolYear} · Tổng hợp theo từng cá nhân và tổ chuyên môn`,
      schoolYear: selectedSchoolYear,
      summaryItems: [
        { label: 'Tổng thông báo', value: analytics.totalAnnouncements },
        { label: 'Tổng lượt nhận', value: analytics.totalRecipientSlots },
        { label: 'Lượt đã đọc', value: analytics.totalReadSlots },
        { label: 'Lượt chưa đọc', value: analytics.unreadSlots },
        { label: 'Tỷ lệ xác nhận', value: `${analytics.rate}%` },
      ],
      headers: ['STT', 'Họ và tên', 'Tổ / Bộ phận', 'Tổng TB nhận', 'Đã đọc', 'Chưa đọc', 'Tỷ lệ xác nhận'],
      rows: analytics.userRows.map((u, i) => [
        i + 1,
        u.name,
        u.dept,
        u.assigned,
        u.read,
        u.assigned - u.read,
        u.assigned > 0 ? `${Math.round((u.read / u.assigned) * 1000) / 10}%` : '0%',
      ]),
    });
  };

  const handlePrintSchoolSummary = () => {
    printOfficialSchoolReport({
      title: 'BÁO CÁO TỔNG HỢP SỐ LIỆU QUẢN TRỊ NHÀ TRƯỜNG',
      subtitle: `Trường Tiểu học Hoài Nhơn · Năm học ${selectedSchoolYear}`,
      schoolYear: selectedSchoolYear,
      headers: ['STT', 'Chỉ tiêu thống kê', 'Số lượng thực tế', 'Ghi chú'],
      rows: [
        [1, 'Tổng số học sinh toàn trường', data.students.length, `Nam: ${data.students.filter((s) => s.gender === 'Nam').length}, Nữ: ${data.students.filter((s) => s.gender === 'Nữ').length}`],
        [2, 'Học sinh khuyết tật hòa nhập', data.students.filter((s) => s.isDisability).length, 'Theo hồ sơ cập nhật'],
        [3, 'Tổng số lớp học (Khối 1–5)', data.classes.length, `Phân bố tại ${data.campuses.length} điểm trường`],
        [4, 'Tổng số Cán bộ, Giáo viên, Nhân viên', data.staff.length, `GV: ${data.staff.filter((s) => s.staffType === 'Giáo viên').length}, NV: ${data.staff.filter((s) => s.staffType === 'Nhân viên').length}`],
        [5, 'Số Tổ chuyên môn & Tổ Văn phòng', data.teams.length, 'Đủ 6 tổ theo cơ cấu'],
        [6, 'Tổng danh mục Cơ sở vật chất', data.assets.length, `Hư hỏng: ${data.assets.filter((a) => a.condition === 'Hư hỏng').length}`],
        [7, 'Công việc đã hoàn thành / Tổng công việc', `${data.tasks.filter((t) => t.taskStatus === 'Hoàn thành').length}/${data.tasks.length}`, `Quá hạn: ${data.tasks.filter((t) => t.taskStatus === 'Quá hạn').length}`],
        [8, 'Tổng số văn bản đến / đi lưu trữ', data.documents.length, `Chờ xử lý: ${data.documents.filter((d) => d.processingStatus === 'Chờ xử lý').length}`],
        [9, 'Tỷ lệ xác nhận đã đọc Trung tâm thông báo', `${analytics.rate}%`, `${analytics.totalReadSlots}/${analytics.totalRecipientSlots} lượt`],
      ],
    });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-800" />
            12. Báo cáo – Thống kê Tổng hợp & Xác nhận Đã đọc
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Số liệu thời gian thực từ cơ sở dữ liệu dùng chung · Xuất Excel, PDF chuẩn biểu mẫu Trường Tiểu học Hoài Nhơn
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handlePrintSchoolSummary}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            In Báo cáo Tổng hợp Trường (PDF)
          </button>
          <button
            type="button"
            onClick={handleExportReadAnalyticsExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất Excel Xác nhận đọc
          </button>
          <button
            type="button"
            onClick={handlePrintReadReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Xuất PDF Xác nhận đọc
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3 text-xs">
        <select aria-label="Lọc nhóm thông báo" value={catFilter} onChange={(e) => setCatFilter(e.target.value as 'ALL' | AnnouncementCategory)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
          <option value="ALL">Tất cả nhóm thông báo</option>
          <option value="professional">Chuyên môn</option>
          {permissions.canAccessParty && <option value="party">Đảng bộ (Theo quyền)</option>}
          <option value="school">Nhà trường</option>
          <option value="directive">Văn bản cấp trên</option>
        </select>
        <select aria-label="Lọc theo tổ / bộ phận" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
          <option value="ALL">Tất cả Tổ / Bộ phận</option>
          {departments.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select aria-label="Lọc theo tháng" value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
          <option value="ALL">Tất cả các tháng năm học {selectedSchoolYear}</option>
          <option value="2026-12">Tháng 12/2026</option>
          <option value="2026-11">Tháng 11/2026</option>
          <option value="2026-10">Tháng 10/2026</option>
        </select>
      </div>

      {/* Read Receipt KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Tổng thông báo</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-[#0d2a5c]">{analytics.totalAnnouncements}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Tổng lượt người nhận</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-slate-900">{analytics.totalRecipientSlots}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Lượt đã xác nhận đọc</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-emerald-700">{analytics.totalReadSlots}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Lượt chưa đọc</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-rose-700">{analytics.unreadSlots}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Tỷ lệ xác nhận chung</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-blue-800">{analytics.rate}%</div>
        </div>
      </div>

      {/* Team & Individual Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Thống kê xác nhận đọc theo từng Tổ / Bộ phận</h2>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2">Tổ / Bộ phận</th>
                <th className="py-2 text-right">Đã đọc / Tổng</th>
                <th className="py-2 text-right">Tỷ lệ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analytics.deptRows.map((d) => {
                const pct = d.assigned > 0 ? Math.round((d.read / d.assigned) * 1000) / 10 : 0;
                return (
                  <tr key={d.dept}>
                    <td className="py-2.5 font-semibold text-slate-800">{d.dept}</td>
                    <td className="py-2.5 text-right font-mono-num text-slate-700">
                      {d.read} / {d.assigned}
                    </td>
                    <td className="py-2.5 text-right font-mono-num font-bold text-blue-800">{pct}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Thống kê xác nhận đọc theo từng cá nhân</h2>
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2">Họ và tên</th>
                  <th className="py-2">Bộ phận</th>
                  <th className="py-2 text-right">Đã đọc</th>
                  <th className="py-2 text-right">Chưa đọc</th>
                  <th className="py-2 text-right">Tỷ lệ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.userRows.map((u) => {
                  const pct = u.assigned > 0 ? Math.round((u.read / u.assigned) * 1000) / 10 : 0;
                  return (
                    <tr key={u.name}>
                      <td className="py-2 font-semibold text-slate-900">{u.name}</td>
                      <td className="py-2 text-slate-500">{u.dept}</td>
                      <td className="py-2 text-right font-mono-num text-emerald-700 font-bold">{u.read}</td>
                      <td className="py-2 text-right font-mono-num text-rose-700 font-bold">{u.assigned - u.read}</td>
                      <td className="py-2 text-right font-mono-num font-bold text-slate-800">{pct}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Per-Announcement Summary Table */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-slate-900">Chi tiết tỷ lệ đọc từng thông báo</h2>
          {permissions.canAccessParty && (
            <span className="inline-flex items-center gap-1 text-xs text-rose-700 font-semibold">
              <Shield className="w-3.5 h-3.5" /> Đã bao gồm báo cáo Đảng theo quyền
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Mã TB</th>
                <th className="py-2 px-3">Nhóm</th>
                <th className="py-2 px-3">Tiêu đề</th>
                <th className="py-2 px-3 text-right">Tổng nhận</th>
                <th className="py-2 px-3 text-right">Đã đọc</th>
                <th className="py-2 px-3 text-right">Chưa đọc</th>
                <th className="py-2 pl-3 text-right">Tỷ lệ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAnnouncements.map((a) => {
                const st = computeAnnouncementReadStats(a, data.users, data.readReceipts);
                return (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-3 font-mono-num font-bold text-blue-800 whitespace-nowrap">
                      {a.code} (v{a.version})
                    </td>
                    <td className={`py-2.5 px-3 font-semibold whitespace-nowrap ${CATEGORY_META[a.category].color}`}>
                      {CATEGORY_META[a.category].shortLabel}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{a.title}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{st.totalRecipients}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700 font-bold">{st.readCount}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-rose-700 font-bold">{st.unreadCount}</td>
                    <td className="py-2.5 pl-3 text-right font-mono-num font-bold">{st.readPercent}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
