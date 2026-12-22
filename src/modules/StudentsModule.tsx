import React, { useMemo, useState } from 'react';
import { Plus, Search, Upload, Download, Printer, Trash2, Edit3, X } from 'lucide-react';
import type { Student } from '../types/school';
import { useSchool } from '../context/SchoolContext';
import { exportRowsToExcel, parseExcelFile, printOfficialSchoolReport } from '../utils/exportUtils';

export function StudentsModule() {
  const {
    data,
    permissions,
    selectedSchoolYear,
    addStudent,
    updateStudent,
    deleteStudent,
    importStudentsBulk,
    showToast,
  } = useSchool();

  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [campusFilter, setCampusFilter] = useState('ALL');
  const [specialFilter, setSpecialFilter] = useState<'ALL' | 'disability' | 'policy'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);

  // Form state
  const [studentCode, setStudentCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('2018-09-01');
  const [gender, setGender] = useState<'Nam' | 'Nữ'>('Nam');
  const [ethnicity, setEthnicity] = useState('Kinh');
  const [address, setAddress] = useState('Phường Hoài Nhơn, Tỉnh Gia Lai');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [classId, setClassId] = useState(data.classes[0]?.id || 'cl-1a');
  const [studyStatus, setStudyStatus] = useState<Student['studyStatus']>('Đang học');
  const [isDisability, setIsDisability] = useState(false);
  const [isPolicyStudent, setIsPolicyStudent] = useState(false);
  const [policyNote, setPolicyNote] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.students.filter((s) => {
      if (gradeFilter !== 'ALL' && String(s.grade) !== gradeFilter) return false;
      if (campusFilter !== 'ALL' && s.campusId !== campusFilter) return false;
      if (specialFilter === 'disability' && !s.isDisability) return false;
      if (specialFilter === 'policy' && !s.isPolicyStudent) return false;
      if (q) {
        return (
          s.fullName.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q) ||
          s.parentName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.students, search, gradeFilter, campusFilter, specialFilter]);

  const openCreate = () => {
    setEditing(null);
    setStudentCode(`HN26${String(data.students.length + 1).padStart(3, '0')}`);
    setFullName('');
    setDob('2019-05-15');
    setGender('Nam');
    setEthnicity('Kinh');
    setAddress('Phường Hoài Nhơn, Tỉnh Gia Lai');
    setParentName('');
    setParentPhone('');
    setClassId(data.classes[0]?.id || 'cl-1a');
    setStudyStatus('Đang học');
    setIsDisability(false);
    setIsPolicyStudent(false);
    setPolicyNote('');
    setModalOpen(true);
  };

  const openEdit = (st: Student) => {
    setEditing(st);
    setStudentCode(st.studentCode);
    setFullName(st.fullName);
    setDob(st.dob);
    setGender(st.gender);
    setEthnicity(st.ethnicity);
    setAddress(st.address);
    setParentName(st.parentName);
    setParentPhone(st.parentPhone);
    setClassId(st.classId);
    setStudyStatus(st.studyStatus);
    setIsDisability(st.isDisability);
    setIsPolicyStudent(st.isPolicyStudent);
    setPolicyNote(st.policyNote || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cls = data.classes.find((c) => c.id === classId) || data.classes[0];
    const payload = {
      studentCode: studentCode.trim(),
      fullName: fullName.trim(),
      dob,
      gender,
      ethnicity: ethnicity.trim() || 'Kinh',
      address: address.trim(),
      parentName: parentName.trim(),
      parentPhone: parentPhone.trim(),
      classId: cls.id,
      className: cls.name,
      grade: cls.grade,
      campusId: cls.campusId,
      campusName: cls.campusName,
      schoolYear: selectedSchoolYear,
      studyStatus,
      isDisability,
      isPolicyStudent,
      policyNote: policyNote.trim(),
    };
    const res = editing ? await updateStudent(editing.id, payload) : await addStudent(payload);
    if (res.ok) {
      setModalOpen(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseExcelFile(file);
      if (rows.length === 0) {
        showToast('error', 'Tệp Excel không có dữ liệu.');
        return;
      }
      const mapped = rows.map((r, idx) => {
        const clsName = String(r['Lớp'] || r['className'] || '1A').trim();
        const matchedClass = data.classes.find((c) => c.name.toLowerCase() === clsName.toLowerCase()) || data.classes[0];
        return {
          studentCode: String(r['Mã học sinh'] || r['studentCode'] || `IMP${Date.now()}${idx}`).trim(),
          fullName: String(r['Họ tên'] || r['Họ và tên'] || r['fullName'] || '').trim(),
          dob: String(r['Ngày sinh'] || r['dob'] || '2019-01-01').trim(),
          gender: (String(r['Giới tính'] || '').trim() === 'Nữ' ? 'Nữ' : 'Nam') as 'Nam' | 'Nữ',
          ethnicity: String(r['Dân tộc'] || 'Kinh').trim(),
          address: String(r['Địa chỉ'] || 'Phường Hoài Nhơn').trim(),
          parentName: String(r['Phụ huynh'] || '').trim(),
          parentPhone: String(r['Số điện thoại'] || '').trim(),
          classId: matchedClass.id,
          className: matchedClass.name,
          grade: matchedClass.grade,
          campusId: matchedClass.campusId,
          campusName: matchedClass.campusName,
          schoolYear: selectedSchoolYear,
          studyStatus: 'Đang học' as const,
          isDisability: String(r['Khuyết tật'] || '').toLowerCase() === 'có',
          isPolicyStudent: String(r['Chính sách'] || '').toLowerCase() === 'có',
          policyNote: String(r['Ghi chú'] || '').trim(),
        };
      });
      await importStudentsBulk(mapped);
    } catch {
      showToast('error', 'Không đọc được tệp Excel. Vui lòng kiểm tra định dạng .xlsx/.xls.');
    } finally {
      e.target.value = '';
    }
  };

  const handleExportExcel = () => {
    exportRowsToExcel(
      filtered.map((s, idx) => ({
        STT: idx + 1,
        'Mã học sinh': s.studentCode,
        'Họ và tên': s.fullName,
        'Ngày sinh': s.dob,
        'Giới tính': s.gender,
        'Dân tộc': s.ethnicity,
        Lớp: s.className,
        'Điểm trường': s.campusName,
        'Phụ huynh': s.parentName,
        'Số điện thoại': s.parentPhone,
        'Tình trạng': s.studyStatus,
        'Khuyết tật': s.isDisability ? 'Có' : 'Không',
        'Chính sách': s.isPolicyStudent ? 'Có' : 'Không',
      })),
      'Hoc_Sinh',
      `Danh_sach_Hoc_sinh_${selectedSchoolYear}.xlsx`
    );
  };

  const handlePrintPdf = () => {
    printOfficialSchoolReport({
      title: 'DANH SÁCH HỒ SƠ HỌC SINH TOÀN TRƯỜNG',
      subtitle: `Năm học ${selectedSchoolYear} · Tổng cộng ${filtered.length} học sinh`,
      schoolYear: selectedSchoolYear,
      summaryItems: [
        { label: 'Tổng số', value: filtered.length },
        { label: 'Nam', value: filtered.filter((s) => s.gender === 'Nam').length },
        { label: 'Nữ', value: filtered.filter((s) => s.gender === 'Nữ').length },
        { label: 'HS Khuyết tật', value: filtered.filter((s) => s.isDisability).length },
        { label: 'HS Chính sách', value: filtered.filter((s) => s.isPolicyStudent).length },
      ],
      headers: ['STT', 'Mã HS', 'Họ tên', 'Ngày sinh', 'Giới tính', 'Lớp', 'Điểm trường', 'Phụ huynh', 'SĐT', 'Tình trạng'],
      rows: filtered.map((s, i) => [
        i + 1,
        s.studentCode,
        s.fullName,
        s.dob,
        s.gender,
        s.className,
        s.campusName,
        s.parentName,
        s.parentPhone,
        s.studyStatus,
      ]),
    });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">02. Quản lý Hồ sơ Học sinh</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tổng: <strong className="font-mono-num text-slate-900">{data.students.length}</strong> học sinh ·
            Khuyết tật: <strong className="font-mono-num text-amber-700">{data.students.filter((s) => s.isDisability).length}</strong> ·
            Chính sách: <strong className="font-mono-num text-blue-700">{data.students.filter((s) => s.isPolicyStudent).length}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Import Excel
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleImportExcel} className="hidden" />
          </label>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Xuất PDF / In
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#123675] hover:bg-[#0d2a5c] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm học sinh
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo mã HS, họ tên, lớp, phụ huynh..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <select
          aria-label="Lọc theo khối"
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="ALL">Tất cả Khối (1–5)</option>
          {[1, 2, 3, 4, 5].map((g) => (
            <option key={g} value={g}>
              Khối {g}
            </option>
          ))}
        </select>
        <select
          aria-label="Lọc theo điểm trường"
          value={campusFilter}
          onChange={(e) => setCampusFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="ALL">Tất cả Điểm trường</option>
          {data.campuses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'ALL', label: 'Tất cả' },
            { id: 'disability', label: 'Khuyết tật' },
            { id: 'policy', label: 'Chính sách' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSpecialFilter(tab.id as 'ALL' | 'disability' | 'policy')}
              className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                specialFilter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
              <tr>
                <th className="py-3 px-4 font-semibold">Mã HS</th>
                <th className="py-3 px-4 font-semibold">Họ và tên</th>
                <th className="py-3 px-3 font-semibold">Ngày sinh</th>
                <th className="py-3 px-3 font-semibold">Giới tính</th>
                <th className="py-3 px-3 font-semibold">Lớp / Điểm trường</th>
                <th className="py-3 px-3 font-semibold">Phụ huynh / SĐT</th>
                <th className="py-3 px-3 font-semibold">Tình trạng / Đặc thù</th>
                <th className="py-3 px-4 font-semibold text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono-num font-bold text-blue-800 whitespace-nowrap">
                    {s.studentCode}
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                    {s.fullName}
                    <div className="text-[11px] font-normal text-slate-500">Dân tộc: {s.ethnicity}</div>
                  </td>
                  <td className="py-3 px-3 font-mono-num text-slate-600 whitespace-nowrap">{s.dob}</td>
                  <td className="py-3 px-3 text-slate-700">{s.gender}</td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="font-bold text-slate-900">Lớp {s.className}</span>
                    <div className="text-[11px] text-slate-500">{s.campusName}</div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="text-slate-800">{s.parentName || '—'}</div>
                    <div className="text-[11px] font-mono-num text-slate-500">{s.parentPhone || '—'}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-emerald-700">{s.studyStatus}</div>
                    <div className="text-[11px] text-slate-500">
                      {[s.isDisability ? 'Khuyết tật' : '', s.isPolicyStudent ? 'Chính sách' : '']
                        .filter(Boolean)
                        .join(' · ') || 'Phổ thông'}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEdit(s)}
                      aria-label={`Sửa hồ sơ ${s.fullName}`}
                      className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {permissions.canDeleteRecords && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        aria-label={`Xóa hồ sơ ${s.fullName}`}
                        className="p-1.5 text-rose-700 hover:bg-rose-50 rounded-lg ml-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Không tìm thấy hồ sơ học sinh phù hợp bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Student Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editing ? `Cập nhật hồ sơ: ${editing.fullName}` : 'Thêm hồ sơ học sinh mới (tự kiểm tra trùng lặp)'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Đóng biểu mẫu học sinh"
                className="p-1 rounded hover:bg-slate-200 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 overflow-y-auto grid sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Mã học sinh *</label>
                <input
                  type="text"
                  required
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Họ và tên *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Ngày sinh *</label>
                <input
                  type="date"
                  required
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Giới tính</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'Nam' | 'Nữ')}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Lớp học (gắn Điểm trường)</label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {data.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      Lớp {c.name} — {c.campusName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tình trạng học tập</label>
                <select
                  value={studyStatus}
                  onChange={(e) => setStudyStatus(e.target.value as Student['studyStatus'])}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Đang học">Đang học</option>
                  <option value="Chuyển đến">Chuyển đến</option>
                  <option value="Chuyển đi">Chuyển đi</option>
                  <option value="Bảo lưu">Bảo lưu</option>
                  <option value="Hoàn thành">Hoàn thành</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Dân tộc</label>
                <input
                  type="text"
                  value={ethnicity}
                  onChange={(e) => setEthnicity(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Phụ huynh</label>
                <input
                  type="text"
                  value={parentName}
                  onChange={(e) => setParentName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Số điện thoại phụ huynh</label>
                <input
                  type="text"
                  value={parentPhone}
                  onChange={(e) => setParentPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Địa chỉ</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap gap-6 pt-1">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={isDisability}
                    onChange={(e) => setIsDisability(e.target.checked)}
                    className="w-4 h-4 accent-blue-800"
                  />
                  Học sinh khuyết tật hòa nhập
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={isPolicyStudent}
                    onChange={(e) => setIsPolicyStudent(e.target.checked)}
                    className="w-4 h-4 accent-blue-800"
                  />
                  Học sinh thuộc diện chính sách
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Ghi chú chính sách / theo dõi</label>
                <input
                  type="text"
                  value={policyNote}
                  onChange={(e) => setPolicyNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold rounded-lg cursor-pointer"
                >
                  {editing ? 'Lưu thay đổi' : 'Lưu hồ sơ học sinh'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900">Xác nhận xóa hồ sơ học sinh</h3>
            <p className="mt-2 text-sm text-slate-600">
              Bạn chắc chắn muốn xóa hồ sơ <strong>{deleteTarget.studentCode} – {deleteTarget.fullName}</strong>?
              Hành động này sẽ được ghi nhận vào nhật ký hệ thống.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-semibold bg-slate-100 rounded-lg"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteStudent(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
