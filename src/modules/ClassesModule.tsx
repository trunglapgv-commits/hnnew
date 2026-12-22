import React, { useState } from 'react';
import { Plus, Trash2, Users, School, ArrowUpRight } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';

export function ClassesModule() {
  const { data, permissions, selectedSchoolYear, addClass, updateClass, deleteClass, openAdminTab, showToast } =
    useSchool();
  const [gradeFilter, setGradeFilter] = useState<'ALL' | 1 | 2 | 3 | 4 | 5>('ALL');
  const [name, setName] = useState('');
  const [grade, setGrade] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [campusId, setCampusId] = useState(data.campuses[0]?.id || 'cp-main');
  const [teacherId, setTeacherId] = useState(data.staff.find((s) => s.staffType === 'Giáo viên')?.id || '');
  const [capacity, setCapacity] = useState(35);

  const teachers = data.staff.filter((s) => s.staffType === 'Giáo viên');
  const visibleClasses = data.classes.filter((c) => gradeFilter === 'ALL' || c.grade === gradeFilter);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const campus = data.campuses.find((cp) => cp.id === campusId) || data.campuses[0];
    const teacher = teachers.find((t) => t.id === teacherId) || teachers[0];
    await addClass({
      name: name.trim().toUpperCase(),
      grade,
      campusId: campus.id,
      campusName: campus.name,
      homeroomTeacherId: teacher?.id || '',
      homeroomTeacherName: teacher?.fullName || 'Chưa phân công',
      schoolYear: selectedSchoolYear,
      capacity: Number(capacity) || 35,
    });
    setName('');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">03. Quản lý Lớp học (Khối 1 – Khối 5)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tổng {data.classes.length} lớp tại {data.campuses.length} điểm trường · Năm học {selectedSchoolYear}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['ALL', 1, 2, 3, 4, 5] as const).map((g) => (
            <button
              key={String(g)}
              type="button"
              onClick={() => setGradeFilter(g)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                gradeFilter === g ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {g === 'ALL' ? 'Tất cả' : `Khối ${g}`}
            </button>
          ))}
        </div>
      </div>

      {/* Create New Class Form */}
      {permissions.isLeadership && (
        <form
          onSubmit={handleCreate}
          className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end text-xs"
        >
          <div>
            <label className="block font-bold text-slate-700 mb-1">Tên lớp *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: 1C, 4C"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Khối</label>
            <select
              value={grade}
              onChange={(e) => setGrade(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {[1, 2, 3, 4, 5].map((g) => (
                <option key={g} value={g}>
                  Khối {g}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Điểm trường</label>
            <select
              value={campusId}
              onChange={(e) => setCampusId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {data.campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Giáo viên chủ nhiệm</label>
            <select
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Chỉ tiêu sĩ số</label>
            <input
              type="number"
              min={10}
              max={50}
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tạo lớp mới
          </button>
        </form>
      )}

      {/* Class Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {visibleClasses.map((cl) => {
          const studentsInClass = data.students.filter((s) => s.classId === cl.id);
          return (
            <div key={cl.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-800 font-extrabold text-sm">
                    {cl.name}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Lớp {cl.name}</h3>
                    <p className="text-xs text-slate-500">Khối {cl.grade} · {cl.campusName}</p>
                  </div>
                </div>
                {permissions.isLeadership && (
                  <button
                    type="button"
                    onClick={() => deleteClass(cl.id)}
                    aria-label={`Xóa lớp ${cl.name}`}
                    className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="text-xs space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">GV chủ nhiệm:</span>
                  <strong className="text-slate-800">{cl.homeroomTeacherName}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Sĩ số hiện tại:</span>
                  <strong className="font-mono-num text-blue-800">
                    {studentsInClass.length} / {cl.capacity} HS
                  </strong>
                </div>
              </div>

              {permissions.isLeadership && (
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <select
                    aria-label={`Đổi GVCN lớp ${cl.name}`}
                    value={cl.homeroomTeacherId}
                    onChange={(e) => {
                      const t = teachers.find((x) => x.id === e.target.value);
                      if (t) {
                        updateClass(cl.id, { homeroomTeacherId: t.id, homeroomTeacherName: t.fullName });
                      }
                    }}
                    className="flex-1 px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  >
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        GVCN: {t.fullName}
                      </option>
                    ))}
                  </select>
                  {cl.grade < 5 && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextGrade = (cl.grade + 1) as 2 | 3 | 4 | 5;
                        const suffix = cl.name.replace(/^\d+/, '');
                        updateClass(cl.id, { grade: nextGrade, name: `${nextGrade}${suffix}` });
                        showToast('success', `Đã thực hiện lên lớp ${cl.name} → ${nextGrade}${suffix}.`);
                      }}
                      title="Lên lớp năm học mới"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold rounded-lg cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      Lên lớp
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Campus overview table */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <School className="w-4 h-4 text-blue-800" />
            Tổng hợp phân bố lớp và sĩ số theo {data.campuses.length} điểm trường
          </h2>
          {permissions.isLeadership && (
            <button
              type="button"
              onClick={() => openAdminTab('campuses')}
              className="text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
            >
              Thêm / Sửa / Xóa điểm trường
            </button>
          )}
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {data.campuses.map((c) => {
            const clsCount = data.classes.filter((x) => x.campusId === c.id).length;
            const stCount = data.students.filter((x) => x.campusId === c.id).length;
            return (
              <div key={c.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="font-bold text-slate-900">{c.name}</div>
                <div className="text-[11px] text-slate-500 mt-0.5 truncate">{c.address}</div>
                <div className="mt-2.5 flex items-center justify-between text-blue-800 font-mono-num font-bold">
                  <span>{clsCount} lớp</span>
                  <span className="inline-flex items-center gap-1 text-slate-700">
                    <Users className="w-3 h-3" /> {stCount} HS
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
