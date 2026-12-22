import React, { useMemo, useState } from 'react';
import { Bell, Shield, Lock, Plus, Download, Printer, Megaphone } from 'lucide-react';
import type { AnnouncementCategory, PartyMeeting } from '../types/school';
import { useSchool } from '../context/SchoolContext';
import { exportRowsToExcel, printOfficialSchoolReport } from '../utils/exportUtils';
import { computeBellNotifications } from '../utils/schoolLogic';

export function PartyModule({
  onOpenPublish,
}: {
  onOpenPublish?: (cat: AnnouncementCategory) => void;
}) {
  const {
    currentUser,
    data,
    permissions,
    selectedSchoolYear,
    partyTab,
    setPartyTab,
    setAnnouncementListCategory,
    addPartyBranch,
    addPartyMember,
    addPartyMeeting,
  } = useSchool();

  const partyPendingCount = useMemo(
    () =>
      computeBellNotifications(data.announcements, data.users, data.readReceipts, currentUser)
        .byDepartment.party.pendingCount,
    [data.announcements, data.users, data.readReceipts, currentUser]
  );

  const tab = partyTab;
  const setTab = setPartyTab;
  const [branchFilter, setBranchFilter] = useState('ALL');

  // Add branch state (flexible structure, unlimited branches)
  const [branchName, setBranchName] = useState('');
  const [branchSec, setBranchSec] = useState('');
  const [branchVice, setBranchVice] = useState('');
  const [branchMember, setBranchMember] = useState('');
  const [branchSchedule, setBranchSchedule] = useState('Ngày 03 hàng tháng');

  // Add party member state
  const [recordCode, setRecordCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [joinPartyDate, setJoinPartyDate] = useState('2020-05-19');
  const [officialDate, setOfficialDate] = useState('2021-05-19');
  const [memberBranchId, setMemberBranchId] = useState(data.partyBranches[0]?.id || 'pb-1');
  const [partyPosition, setPartyPosition] = useState('Đảng viên');
  const [memberType, setMemberType] = useState<'Chính thức' | 'Dự bị'>('Chính thức');

  // Add meeting / resolution
  const [meetTitle, setMeetTitle] = useState('');
  const [meetType, setMeetType] = useState<PartyMeeting['meetingType']>('Sinh hoạt định kỳ');
  const [meetBranchId, setMeetBranchId] = useState(data.partyBranches[0]?.id || 'pb-1');
  const [meetDate, setMeetDate] = useState(new Date().toISOString().slice(0, 10));
  const [meetSummary, setMeetSummary] = useState('');

  if (!permissions.canAccessParty) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-10 text-center max-w-xl mx-auto my-8">
        <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-700 mx-auto flex items-center justify-center">
          <Lock className="w-7 h-7" />
        </div>
        <h1 className="mt-4 text-lg font-extrabold text-slate-900">
          Khu vực bảo mật riêng – Đảng bộ Trường Tiểu học Hoài Nhơn
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Dữ liệu hồ sơ đảng viên, chi bộ, nghị quyết và thông báo Đảng chỉ hiển thị với tài khoản
          Đảng viên hoặc Cấp ủy được phân quyền.
        </p>
      </div>
    );
  }

  const officialCount = data.partyMembers.filter((m) => m.memberType === 'Chính thức').length;
  const reserveCount = data.partyMembers.filter((m) => m.memberType === 'Dự bị').length;
  const filteredMembers = data.partyMembers.filter(
    (m) => branchFilter === 'ALL' || m.branchId === branchFilter
  );

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchName.trim()) return;
    await addPartyBranch({
      name: branchName.trim(),
      secretaryName: branchSec.trim() || 'Đang kiện toàn',
      viceSecretaryName: branchVice.trim() || 'Đang kiện toàn',
      committeeMemberName: branchMember.trim() || '—',
      meetingSchedule: branchSchedule.trim(),
    });
    setBranchName('');
    setBranchSec('');
    setBranchVice('');
    setBranchMember('');
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    const br = data.partyBranches.find((b) => b.id === memberBranchId) || data.partyBranches[0];
    await addPartyMember({
      recordCode: recordCode.trim() || `DV-${String(data.partyMembers.length + 1).padStart(3, '0')}`,
      fullName: fullName.trim(),
      dob: '1988-01-01',
      joinPartyDate,
      officialDate,
      branchId: br.id,
      branchName: br.name,
      partyPosition: partyPosition.trim(),
      qualification: 'Trung cấp LLCT',
      memberType,
      transferHistory: 'Đang sinh hoạt tại Đảng bộ nhà trường',
      status: 'Đang sinh hoạt',
    });
    setFullName('');
    setRecordCode('');
  };

  const handleAddMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetTitle.trim()) return;
    const br = data.partyBranches.find((b) => b.id === meetBranchId) || data.partyBranches[0];
    await addPartyMeeting({
      branchId: br.id,
      branchName: br.name,
      meetingType: meetType,
      title: meetTitle.trim(),
      date: meetDate,
      resolutionSummary: meetSummary.trim(),
      evaluationResult: 'Đã ban hành và lưu trữ bảo mật',
      status: 'Hoàn thành',
    });
    setMeetTitle('');
    setMeetSummary('');
  };

  const handleExportPartyExcel = () => {
    exportRowsToExcel(
      filteredMembers.map((m, i) => ({
        STT: i + 1,
        'Mã hồ sơ': m.recordCode,
        'Họ và tên': m.fullName,
        'Chi bộ': m.branchName,
        'Chức vụ Đảng': m.partyPosition,
        'Ngày vào Đảng': m.joinPartyDate,
        'Ngày chính thức': m.officialDate,
        'Phân loại': m.memberType,
        'Trình độ LLCT': m.qualification,
        'Trạng thái': m.status,
      })),
      'Dang_Vien',
      `Danh_sach_Dang_vien_TH_Hoai_Nhon.xlsx`
    );
  };

  const handlePrintPartyReport = () => {
    printOfficialSchoolReport({
      title: 'BÁO CÁO THỐNG KÊ ĐẢNG BỘ VÀ DANH SÁCH ĐẢNG VIÊN',
      subtitle: `${data.partyCommittee.name} · ${data.partyCommittee.term} (Tài liệu nội bộ Đảng bộ)`,
      schoolYear: selectedSchoolYear,
      summaryItems: [
        { label: 'Số Chi bộ trực thuộc', value: data.partyBranches.length },
        { label: 'Tổng số Đảng viên', value: data.partyMembers.length },
        { label: 'Đảng viên chính thức', value: officialCount },
        { label: 'Đảng viên dự bị', value: reserveCount },
      ],
      headers: ['STT', 'Mã HS', 'Họ và tên', 'Chi bộ', 'Chức vụ Đảng', 'Ngày vào Đảng', 'Chính thức', 'Loại'],
      rows: filteredMembers.map((m, i) => [
        i + 1,
        m.recordCode,
        m.fullName,
        m.branchName,
        m.partyPosition,
        m.joinPartyDate,
        m.officialDate,
        m.memberType,
      ]),
    });
  };

  return (
    <div className="space-y-5">
      {/* Party Header */}
      <div className="bg-white border border-rose-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-700 shrink-0">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-bold text-rose-700">
              {data.partyCommittee.term} · Bảo mật riêng theo phân quyền Đảng bộ
            </div>
            <h1 className="text-lg font-extrabold text-slate-900">
              06. {data.partyCommittee.name}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Bí thư: <strong>{data.partyCommittee.secretaryName}</strong> · Phó Bí thư:{' '}
              <strong>{data.partyCommittee.viceSecretaryName}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAnnouncementListCategory('party')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            Thông báo Đảng bộ
            {partyPendingCount > 0 && (
              <span className="rounded-full bg-rose-600 px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                {partyPendingCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={handleExportPartyExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất Excel Đảng
          </button>
          <button
            type="button"
            onClick={handlePrintPartyReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Báo cáo PDF
          </button>
          {permissions.canManageParty && onOpenPublish && (
            <button
              type="button"
              onClick={() => onOpenPublish('party')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5" />
              Đăng Thông báo Đảng
            </button>
          )}
        </div>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Chi bộ trực thuộc (linh hoạt)</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-rose-800">
            {data.partyBranches.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Tổng số Đảng viên</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-rose-800">
            {data.partyMembers.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Đảng viên chính thức</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-emerald-700">
            {officialCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Đảng viên dự bị</div>
          <div className="mt-1 text-2xl font-extrabold font-mono-num text-amber-700">
            {reserveCount}
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
        {[
          { id: 'overview', label: `Cơ cấu Đảng bộ & Chi bộ (${data.partyBranches.length})` },
          { id: 'members', label: `Hồ sơ Đảng viên (${data.partyMembers.length})` },
          { id: 'meetings', label: `Sinh hoạt & Nghị quyết (${data.partyMeetings.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as 'overview' | 'members' | 'meetings')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 text-xs space-y-2">
            <h2 className="text-sm font-bold text-slate-900">Ban chấp hành Đảng bộ & Chương trình công tác</h2>
            <p className="text-slate-700">
              <strong>Cấp ủy viên:</strong> {data.partyCommittee.committeeMembers.join(', ')}
            </p>
            <p className="text-slate-600 leading-relaxed">{data.partyCommittee.workProgram}</p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.partyBranches.map((br) => {
              const count = data.partyMembers.filter((m) => m.branchId === br.id).length;
              return (
                <div key={br.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-rose-800">{br.name}</h3>
                    <span className="font-mono-num font-bold text-slate-700">{count} ĐV</span>
                  </div>
                  <div className="text-slate-600 space-y-1 pt-2 border-t border-slate-100">
                    <div>Bí thư: <strong className="text-slate-900">{br.secretaryName}</strong></div>
                    <div>Phó Bí thư: <strong className="text-slate-900">{br.viceSecretaryName}</strong></div>
                    <div>Chi ủy viên: <strong className="text-slate-900">{br.committeeMemberName}</strong></div>
                    <div>Lịch sinh hoạt: <strong className="text-slate-900">{br.meetingSchedule}</strong></div>
                  </div>
                </div>
              );
            })}
          </div>

          {permissions.canManageParty && (
            <form onSubmit={handleAddBranch} className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end text-xs">
              <div className="lg:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Thêm Chi bộ trực thuộc mới *</label>
                <input required value={branchName} onChange={(e) => setBranchName(e.target.value)} placeholder="VD: Chi bộ trực thuộc 4" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Bí thư chi bộ</label>
                <input value={branchSec} onChange={(e) => setBranchSec(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Phó Bí thư</label>
                <input value={branchVice} onChange={(e) => setBranchVice(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Lịch sinh hoạt</label>
                <input value={branchSchedule} onChange={(e) => setBranchSchedule(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white font-semibold rounded-lg cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                Thêm Chi bộ
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'members' && (
        <div className="space-y-4">
          {permissions.canManageParty && (
            <form onSubmit={handleAddMember} className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <input value={recordCode} onChange={(e) => setRecordCode(e.target.value)} placeholder="Mã hồ sơ (tự sinh nếu trống)" className="px-3 py-2 border border-slate-300 rounded-lg" />
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Họ và tên đảng viên *" className="px-3 py-2 border border-slate-300 rounded-lg" />
              <select value={memberBranchId} onChange={(e) => setMemberBranchId(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                {data.partyBranches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <input value={partyPosition} onChange={(e) => setPartyPosition(e.target.value)} placeholder="Chức vụ Đảng" className="px-3 py-2 border border-slate-300 rounded-lg" />
              <input type="date" value={joinPartyDate} onChange={(e) => setJoinPartyDate(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" title="Ngày vào Đảng" />
              <input type="date" value={officialDate} onChange={(e) => setOfficialDate(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" title="Ngày chính thức" />
              <select value={memberType} onChange={(e) => setMemberType(e.target.value as 'Chính thức' | 'Dự bị')} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="Chính thức">Đảng viên chính thức</option>
                <option value="Dự bị">Đảng viên dự bị</option>
              </select>
              <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white font-semibold rounded-lg cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                Thêm Đảng viên
              </button>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">Danh sách hồ sơ Đảng viên</span>
              <select
                aria-label="Lọc theo chi bộ"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Tất cả Chi bộ</option>
                {data.partyBranches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Mã HS</th>
                    <th className="py-2.5 px-4 font-semibold">Họ và tên</th>
                    <th className="py-2.5 px-3 font-semibold">Chi bộ</th>
                    <th className="py-2.5 px-3 font-semibold">Chức vụ Đảng</th>
                    <th className="py-2.5 px-3 font-semibold">Vào Đảng / Chính thức</th>
                    <th className="py-2.5 px-3 font-semibold">Loại</th>
                    <th className="py-2.5 px-4 font-semibold">Lịch sử chuyển SH</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMembers.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono-num font-bold text-rose-800">{m.recordCode}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{m.fullName}</td>
                      <td className="py-2.5 px-3 text-slate-700">{m.branchName}</td>
                      <td className="py-2.5 px-3 text-slate-800">{m.partyPosition}</td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">
                        {m.joinPartyDate} / {m.officialDate}
                      </td>
                      <td className="py-2.5 px-3 font-semibold">
                        <span className={m.memberType === 'Chính thức' ? 'text-emerald-700' : 'text-amber-700'}>
                          {m.memberType}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-500">{m.transferHistory}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'meetings' && (
        <div className="space-y-4">
          {permissions.canManageParty && (
            <form onSubmit={handleAddMeeting} className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <input required value={meetTitle} onChange={(e) => setMeetTitle(e.target.value)} placeholder="Tiêu đề sinh hoạt / nghị quyết *" className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg" />
              <select value={meetType} onChange={(e) => setMeetType(e.target.value as PartyMeeting['meetingType'])} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="Sinh hoạt định kỳ">Sinh hoạt định kỳ</option>
                <option value="Sinh hoạt chuyên đề">Sinh hoạt chuyên đề</option>
                <option value="Họp cấp ủy">Họp cấp ủy</option>
                <option value="Phát triển Đảng">Phát triển Đảng</option>
                <option value="Kiểm tra giám sát">Kiểm tra, giám sát</option>
              </select>
              <input type="date" value={meetDate} onChange={(e) => setMeetDate(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" />
              <select value={meetBranchId} onChange={(e) => setMeetBranchId(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                {data.partyBranches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <input value={meetSummary} onChange={(e) => setMeetSummary(e.target.value)} placeholder="Nội dung nghị quyết, kết luận kiểm tra giám sát..." className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg" />
              <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-rose-700 text-white font-semibold rounded-lg cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                Lưu công tác Đảng
              </button>
            </form>
          )}

          <div className="space-y-3">
            {data.partyMeetings.map((mt) => (
              <div key={mt.id} className="bg-white border border-slate-200 rounded-2xl p-5 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-bold text-rose-700">{mt.meetingType} · {mt.branchName}</span>
                  <span className="font-mono-num">{mt.date}</span>
                </div>
                <h3 className="text-sm font-bold text-slate-900">{mt.title}</h3>
                <p className="text-slate-600">{mt.resolutionSummary}</p>
                <div className="text-emerald-700 font-medium">{mt.evaluationResult}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
