import React, { useMemo, useState } from 'react';
import { Bell, Layers, Plus, Calendar, FileText, Users, Megaphone } from 'lucide-react';
import type { AnnouncementCategory, ProfessionalPlan } from '../types/school';
import { useSchool } from '../context/SchoolContext';
import { computeBellNotifications } from '../utils/schoolLogic';

export function TeamsModule({
  onOpenPublish,
}: {
  onOpenPublish?: (cat: AnnouncementCategory) => void;
}) {
  const {
    currentUser,
    data,
    permissions,
    selectedSchoolYear,
    setAnnouncementListCategory,
    addProfessionalPlan,
    addTeamMeeting,
  } = useSchool();

  const profPendingCount = useMemo(
    () =>
      computeBellNotifications(data.announcements, data.users, data.readReceipts, currentUser)
        .byDepartment.professional.pendingCount,
    [data.announcements, data.users, data.readReceipts, currentUser]
  );
  const [selectedTeamId, setSelectedTeamId] = useState(data.teams[0]?.id || 'team-1');
  const [tab, setTab] = useState<'members' | 'plans' | 'meetings'>('members');

  const [planTitle, setPlanTitle] = useState('');
  const [planType, setPlanType] = useState<ProfessionalPlan['periodType']>('Chuyên đề');
  const [planDate, setPlanDate] = useState(new Date().toISOString().slice(0, 10));
  const [planOwner, setPlanOwner] = useState('');
  const [planNotes, setPlanNotes] = useState('');

  const [meetTitle, setMeetTitle] = useState('');
  const [meetDate, setMeetDate] = useState(new Date().toISOString().slice(0, 10));
  const [meetAgenda, setMeetAgenda] = useState('');
  const [meetConclusion, setMeetConclusion] = useState('');

  const activeTeam = data.teams.find((t) => t.id === selectedTeamId) || data.teams[0];
  const members = data.staff.filter((s) => s.teamId === activeTeam.id);
  const plans = data.plans.filter((p) => p.teamId === activeTeam.id);
  const meetings = data.teamMeetings.filter((m) => m.teamId === activeTeam.id);

  const handleAddPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planTitle.trim()) return;
    await addProfessionalPlan({
      teamId: activeTeam.id,
      teamName: activeTeam.name,
      periodType: planType,
      title: planTitle.trim(),
      date: planDate,
      ownerName: planOwner.trim() || activeTeam.leaderName,
      progress: 20,
      notes: planNotes.trim(),
      schoolYear: selectedSchoolYear,
      status: 'Đang thực hiện',
    });
    setPlanTitle('');
    setPlanNotes('');
  };

  const handleAddMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetTitle.trim()) return;
    await addTeamMeeting({
      teamId: activeTeam.id,
      teamName: activeTeam.name,
      title: meetTitle.trim(),
      meetingDate: meetDate,
      attendeesCount: members.length,
      agenda: meetAgenda.trim(),
      conclusion: meetConclusion.trim(),
      schoolYear: selectedSchoolYear,
      status: 'Đã hoàn thành',
    });
    setMeetTitle('');
    setMeetAgenda('');
    setMeetConclusion('');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">05. Quản lý 06 Tổ Chuyên môn & Tổ Văn phòng</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tổ chuyên môn 1–5 và Tổ Văn phòng · Tích hợp phát hành Thông báo Chuyên môn lên Dashboard
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAnnouncementListCategory('professional')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold rounded-lg cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            Thông báo Chuyên môn
            {profPendingCount > 0 && (
              <span className="rounded-full bg-rose-600 px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                {profPendingCount}
              </span>
            )}
          </button>
          {permissions.canPublishCategory('professional') && onOpenPublish && (
            <button
              type="button"
              onClick={() => onOpenPublish('professional')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5" />
              Đăng Thông báo Chuyên môn
            </button>
          )}
        </div>
      </div>

      {/* 6 Team Selector Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {data.teams.map((t) => {
          const count = data.staff.filter((s) => s.teamId === t.id).length;
          const active = t.id === activeTeam.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedTeamId(t.id)}
              className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[#123675] text-white border-[#123675]'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-blue-300'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] opacity-80">
                <span className="font-mono-num font-bold">{t.code}</span>
                <span>{count} TV</span>
              </div>
              <div className="mt-1 text-xs font-extrabold">{t.name}</div>
              <div className={`mt-1 text-[11px] truncate ${active ? 'text-blue-200' : 'text-slate-500'}`}>
                TT: {t.leaderName}
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Team Workspace */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-800" />
              {activeTeam.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tổ trưởng: <strong className="text-slate-800">{activeTeam.leaderName}</strong> · Tổ phó:{' '}
              <strong className="text-slate-800">{activeTeam.viceLeaderName || 'Chưa phân công'}</strong> ·{' '}
              {activeTeam.description}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {[
              { id: 'members', label: `Thành viên (${members.length})`, icon: Users },
              { id: 'plans', label: `Kế hoạch & Chuyên đề (${plans.length})`, icon: FileText },
              { id: 'meetings', label: `Sinh hoạt & Biên bản (${meetings.length})`, icon: Calendar },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as 'members' | 'plans' | 'meetings')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  tab === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6">
          {tab === 'members' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Mã NS</th>
                    <th className="py-2 px-3 font-semibold">Họ và tên</th>
                    <th className="py-2 px-3 font-semibold">Chức vụ</th>
                    <th className="py-2 px-3 font-semibold">Môn giảng dạy / Nhiệm vụ</th>
                    <th className="py-2 px-3 font-semibold">Trình độ</th>
                    <th className="py-2 pl-3 font-semibold">Email</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-mono-num font-bold text-blue-800">{m.staffCode}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{m.fullName}</td>
                      <td className="py-2.5 px-3 text-slate-700">{m.position}</td>
                      <td className="py-2.5 px-3 text-slate-700">{m.subject}</td>
                      <td className="py-2.5 px-3 text-slate-600">{m.qualification}</td>
                      <td className="py-2.5 pl-3 text-slate-500">{m.email}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'plans' && (
            <div className="space-y-5">
              {permissions.canManageTeam(activeTeam.name) && (
                <form onSubmit={handleAddPlan} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                  <input
                    required
                    value={planTitle}
                    onChange={(e) => setPlanTitle(e.target.value)}
                    placeholder="Tên kế hoạch / chuyên đề / dự giờ..."
                    className="sm:col-span-2 px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                  <select
                    value={planType}
                    onChange={(e) => setPlanType(e.target.value as ProfessionalPlan['periodType'])}
                    className="px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="Năm">Kế hoạch năm</option>
                    <option value="Tháng">Kế hoạch tháng</option>
                    <option value="Tuần">Kế hoạch tuần</option>
                    <option value="Chuyên đề">Chuyên đề</option>
                    <option value="Dự giờ">Dự giờ</option>
                    <option value="Thao giảng">Thao giảng / Hội giảng</option>
                  </select>
                  <input
                    type="date"
                    value={planDate}
                    onChange={(e) => setPlanDate(e.target.value)}
                    className="px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#123675] text-white font-semibold rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm kế hoạch
                  </button>
                  <input
                    value={planOwner}
                    onChange={(e) => setPlanOwner(e.target.value)}
                    placeholder="Người phụ trách (mặc định Tổ trưởng)"
                    className="sm:col-span-2 px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                  <input
                    value={planNotes}
                    onChange={(e) => setPlanNotes(e.target.value)}
                    placeholder="Ghi chú nội dung, lớp minh họa..."
                    className="sm:col-span-3 px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                </form>
              )}

              <div className="space-y-2.5">
                {plans.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">Chưa có kế hoạch chuyên môn cho tổ này.</p>
                ) : (
                  plans.map((p) => (
                    <div key={p.id} className="p-4 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="text-[11px] font-bold text-blue-800">
                          {p.periodType} · <span className="font-mono-num">{p.date}</span> · Phụ trách: {p.ownerName}
                        </div>
                        <div className="text-sm font-bold text-slate-900 mt-0.5">{p.title}</div>
                        {p.notes && <div className="text-slate-600 mt-0.5">{p.notes}</div>}
                      </div>
                      <div className="text-right">
                        <div className="font-mono-num font-bold text-emerald-700">{p.progress}%</div>
                        <div className="text-[11px] text-slate-500">{p.status}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'meetings' && (
            <div className="space-y-5">
              {permissions.canManageTeam(activeTeam.name) && (
                <form onSubmit={handleAddMeeting} className="grid sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                  <input
                    required
                    value={meetTitle}
                    onChange={(e) => setMeetTitle(e.target.value)}
                    placeholder="Tên buổi sinh hoạt tổ..."
                    className="px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                  <input
                    type="date"
                    value={meetDate}
                    onChange={(e) => setMeetDate(e.target.value)}
                    className="px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                  <input
                    value={meetAgenda}
                    onChange={(e) => setMeetAgenda(e.target.value)}
                    placeholder="Nội dung sinh hoạt chính..."
                    className="px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                  <input
                    value={meetConclusion}
                    onChange={(e) => setMeetConclusion(e.target.value)}
                    placeholder="Kết luận & phân công nhiệm vụ..."
                    className="px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#123675] text-white font-semibold rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Lưu biên bản sinh hoạt
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-3">
                {meetings.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">Chưa có biên bản sinh hoạt tổ nào.</p>
                ) : (
                  meetings.map((m) => (
                    <div key={m.id} className="p-4 border border-slate-200 rounded-xl text-xs space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-mono-num font-bold text-blue-800">{m.meetingDate}</span>
                        <span>Tham dự: {m.attendeesCount} thành viên</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900">{m.title}</div>
                      <p className="text-slate-600">Nội dung: {m.agenda}</p>
                      <p className="text-emerald-800 font-medium">Kết luận: {m.conclusion}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
