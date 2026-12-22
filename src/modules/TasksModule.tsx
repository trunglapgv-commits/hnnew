import React, { useState } from 'react';
import { ClipboardCheck, Plus, MessageSquare, Send, Trash2, Lock } from 'lucide-react';
import type { TaskDomainScope, TaskItem } from '../types/school';
import { useSchool } from '../context/SchoolContext';
import { resolveTaskDomainScope } from '../utils/schoolLogic';

const SCOPE_LABELS: Record<TaskDomainScope, { label: string; badgeClass: string }> = {
  school: { label: 'Nhà trường', badgeClass: 'bg-sky-50 text-sky-800 border-sky-200' },
  professional: { label: 'Chuyên môn', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  party: { label: 'Đảng bộ', badgeClass: 'bg-rose-50 text-rose-800 border-rose-200' },
};

export function TasksModule() {
  const {
    data,
    permissions,
    selectedSchoolYear,
    tasksScopeFilter,
    setTasksScopeFilter,
    addTask,
    updateTask,
    deleteTask,
    addTaskComment,
  } = useSchool();
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [domainScope, setDomainScope] = useState<TaskDomainScope>(
    tasksScopeFilter === 'ALL' ? 'school' : tasksScopeFilter
  );
  const [assigneeName, setAssigneeName] = useState(data.staff[0]?.fullName || '');
  const [assigneeDepartment, setAssigneeDepartment] = useState('Ban giám hiệu');
  const [targetType, setTargetType] = useState<TaskItem['targetType']>('Tổ chuyên môn');
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [linkedDoc, setLinkedDoc] = useState('');
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  const accessibleTasks = data.tasks.filter((t) => {
    const scope = resolveTaskDomainScope(t);
    if (scope === 'party' && !permissions.canAccessParty) return false;
    return true;
  });

  const activeScope =
    tasksScopeFilter === 'party' && !permissions.canAccessParty ? 'ALL' : tasksScopeFilter;

  const visibleTasks = accessibleTasks.filter((t) => {
    const scopeMatch = activeScope === 'ALL' || resolveTaskDomainScope(t) === activeScope;
    const statusMatch = statusFilter === 'ALL' || t.taskStatus === statusFilter;
    return scopeMatch && statusMatch;
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || permissions.isTeacherOnly) return;
    const safeScope: TaskDomainScope =
      domainScope === 'party' && !permissions.canManageParty ? 'school' : domainScope;
    await addTask({
      title: title.trim(),
      description: description.trim(),
      domainScope: safeScope,
      assigneeName: assigneeName.trim() || 'Ban giám hiệu',
      assigneeDepartment,
      targetType,
      dueDate,
      progress: 0,
      taskStatus: 'Mới giao',
      linkedDocumentNumber: linkedDoc.trim() || undefined,
      schoolYear: selectedSchoolYear,
    });
    setTitle('');
    setDescription('');
    setLinkedDoc('');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">07. Quản lý Công việc & Nhiệm vụ</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Phân hệ Nhà trường · Chuyên môn {permissions.canAccessParty ? '· Đảng bộ ' : ''}— Tự động đồng bộ thống kê trang chủ
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Domain scope tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-sky-50 border border-sky-200 rounded-lg">
            {(
              [
                { id: 'ALL', label: `Tất cả (${accessibleTasks.length})` },
                { id: 'school', label: 'Nhà trường' },
                { id: 'professional', label: 'Chuyên môn' },
                ...(permissions.canAccessParty ? [{ id: 'party', label: 'Đảng bộ' }] : []),
              ] as { id: 'ALL' | TaskDomainScope; label: string }[]
            ).map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setTasksScopeFilter(sc.id)}
                className={`px-2.5 py-1 text-xs font-bold rounded-md cursor-pointer ${
                  activeScope === sc.id
                    ? 'bg-[#0b6be0] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {['ALL', 'Mới giao', 'Đang thực hiện', 'Chờ duyệt', 'Hoàn thành', 'Quá hạn'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {st === 'ALL' ? 'Mọi trạng thái' : st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Assign Task Form — Admin, BGH, Tổ trưởng */}
      {!permissions.isTeacherOnly ? (
        <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="lg:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">Tên nhiệm vụ mới *</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Rà soát danh sách học sinh thi IOE cấp tỉnh..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Phân hệ thống kê</label>
            <select value={domainScope} onChange={(e) => setDomainScope(e.target.value as TaskDomainScope)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold">
              <option value="school">Nhà trường</option>
              <option value="professional">Chuyên môn</option>
              {permissions.canManageParty && <option value="party">Đảng bộ</option>}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Giao đến đối tượng</label>
            <select value={targetType} onChange={(e) => setTargetType(e.target.value as TaskItem['targetType'])} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
              <option value="Ban giám hiệu">Ban giám hiệu</option>
              <option value="Tổ chuyên môn">Tổ chuyên môn</option>
              <option value="Tổ Văn phòng">Tổ Văn phòng</option>
              <option value="Giáo viên">Giáo viên</option>
              <option value="Nhân viên">Nhân viên</option>
              <option value="Cá nhân">Cá nhân</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Người phụ trách</label>
            <select value={assigneeName} onChange={(e) => setAssigneeName(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
              {data.staff.map((s) => (
                <option key={s.id} value={s.fullName}>{s.fullName} ({s.teamName})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Bộ phận</label>
            <select value={assigneeDepartment} onChange={(e) => setAssigneeDepartment(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
              <option value="Ban giám hiệu">Ban giám hiệu</option>
              {data.teams.map((t) => (
                <option key={t.id} value={t.name}>{t.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Thời hạn hoàn thành</label>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Số văn bản liên kết</label>
            <input value={linkedDoc} onChange={(e) => setLinkedDoc(e.target.value)} placeholder="VD: 2456/SGDĐT-GDTH" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Mô tả yêu cầu, kết quả đầu ra cần đạt..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div className="flex items-end">
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold rounded-lg cursor-pointer">
              <Plus className="w-4 h-4" />
              Giao công việc
            </button>
          </div>
        </form>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
          <Lock className="h-4 w-4 text-slate-500 shrink-0" />
          <span>
            <strong>Chế độ Giáo viên / Nhân viên:</strong> Bạn có thể nhận nhiệm vụ, cập nhật trạng thái xử lý, tiến độ và báo cáo kết quả cho công việc được phân công.
          </span>
        </div>
      )}

      {/* Task Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {visibleTasks.map((t) => {
          const scope = resolveTaskDomainScope(t);
          const scopeMeta = SCOPE_LABELS[scope];
          return (
          <div key={t.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <span className={`px-2 py-0.5 rounded border font-bold ${scopeMeta.badgeClass}`}>
                    {scopeMeta.label}
                  </span>
                  <span className="font-semibold text-blue-800">{t.targetType}</span>
                  <span>·</span>
                  <span>{t.assigneeDepartment}</span>
                  {t.linkedDocumentNumber && (
                    <>
                      <span>·</span>
                      <span className="font-mono-num text-slate-700">VB: {t.linkedDocumentNumber}</span>
                    </>
                  )}
                </div>
                <h3 className="text-sm font-bold text-slate-900 mt-1 flex items-center gap-1.5">
                  <ClipboardCheck className="w-4 h-4 text-blue-700 shrink-0" />
                  {t.title}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  aria-label={`Trạng thái công việc ${t.title}`}
                  value={t.taskStatus}
                  onChange={(e) => {
                    const nextStatus = e.target.value as TaskItem['taskStatus'];
                    updateTask(t.id, {
                      taskStatus: nextStatus,
                      progress: nextStatus === 'Hoàn thành' ? 100 : t.progress,
                    });
                  }}
                  className={`px-2.5 py-1 rounded-lg border font-semibold text-xs ${
                    t.taskStatus === 'Hoàn thành'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : t.taskStatus === 'Quá hạn'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <option value="Mới giao">Mới giao</option>
                  <option value="Đang thực hiện">Đang thực hiện</option>
                  <option value="Chờ duyệt">Chờ duyệt</option>
                  <option value="Hoàn thành">Hoàn thành</option>
                  <option value="Quá hạn">Quá hạn</option>
                </select>
                {permissions.canDeleteRecords && (
                  <button
                    type="button"
                    aria-label={`Xóa công việc ${t.title}`}
                    onClick={() => deleteTask(t.id)}
                    className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {t.description && <p className="text-slate-600 leading-relaxed">{t.description}</p>}

            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
              <span>Phụ trách: <strong className="text-slate-900">{t.assigneeName}</strong></span>
              <span>Hạn: <strong className="font-mono-num text-slate-900">{t.dueDate}</strong></span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Tiến độ thực hiện</span>
                <span className="font-mono-num font-bold text-blue-800">{t.progress}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                aria-label={`Tiến độ ${t.title}`}
                value={t.progress}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  updateTask(t.id, {
                    progress: val,
                    taskStatus: val === 100 ? 'Hoàn thành' : val > 0 ? 'Đang thực hiện' : 'Mới giao',
                  });
                }}
                className="w-full accent-blue-800"
              />
            </div>

            {/* Comments */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <MessageSquare className="w-3.5 h-3.5" />
                Trao đổi & Báo cáo tiến độ ({t.comments.length})
              </div>
              {t.comments.map((c) => (
                <div key={c.id} className="bg-slate-50 rounded-lg px-3 py-2 text-[11px]">
                  <strong className="text-slate-800">{c.author}:</strong> <span className="text-slate-600">{c.text}</span>
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={commentDrafts[t.id] || ''}
                  onChange={(e) => setCommentDrafts((d) => ({ ...d, [t.id]: e.target.value }))}
                  placeholder="Thêm bình luận / báo cáo kết quả..."
                  className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!commentDrafts[t.id]?.trim()) return;
                    addTaskComment(t.id, commentDrafts[t.id]);
                    setCommentDrafts((d) => ({ ...d, [t.id]: '' }));
                  }}
                  aria-label="Gửi bình luận"
                  className="px-3 py-1.5 bg-slate-100 hover:bg-blue-100 text-blue-800 font-semibold rounded-lg cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
          );
        })}
      </div>
    </div>
  );
}
