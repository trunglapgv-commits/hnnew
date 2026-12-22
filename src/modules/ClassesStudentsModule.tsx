import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  Lock,
  Plus,
  Printer,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { AttendanceCode, SchoolClass, Student, StudentWeeklyRecord } from '../types/school';
import { useSchool } from '../context/SchoolContext';
import {
  ATTENDANCE_META,
  buildSchoolWeeksList,
  canUserEditClassRoster,
  canUserManageWeeklyTracking,
  computeWeeklyAttendanceSummary,
  generateStudentCredentials,
  getVisibleClassesForUser,
  getVisibleStudentsForUser,
  makeStudentWeeklyRecordId,
  parseClassStudentsExcelRows,
} from '../utils/schoolLogic';
import { exportRowsToExcel, parseExcelFile, printOfficialSchoolReport } from '../utils/exportUtils';

type WorkspaceTab = 'roster' | 'weekly';
type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri';

const DAY_COLUMNS: { key: DayKey; label: string }[] = [
  { key: 'mon', label: 'Thứ 2' },
  { key: 'tue', label: 'Thứ 3' },
  { key: 'wed', label: 'Thứ 4' },
  { key: 'thu', label: 'Thứ 5' },
  { key: 'fri', label: 'Thứ 6' },
];

const ATTENDANCE_STYLE: Record<AttendanceCode, string> = {
  C: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  P: 'bg-amber-50 text-amber-800 border-amber-200',
  K: 'bg-rose-50 text-rose-800 border-rose-200',
  M: 'bg-sky-50 text-sky-800 border-sky-200',
};

const EMPTY_STUDENT_FORM = {
  studentCode: '',
  fullName: '',
  dob: '2019-09-01',
  gender: 'Nam' as 'Nam' | 'Nữ',
  ethnicity: 'Kinh',
  address: 'Phường Hoài Nhơn, Tỉnh Gia Lai',
  parentName: '',
  parentPhone: '',
  studyStatus: 'Đang học' as Student['studyStatus'],
  isDisability: false,
  isPolicyStudent: false,
  policyNote: '',
  accountUsername: '',
  accountPassword: '',
};

export function ClassesStudentsModule() {
  const {
    currentUser,
    permissions,
    data,
    selectedSchoolYear,
    addClass,
    updateClass,
    toggleClassLock,
    addStudent,
    updateStudent,
    deleteStudent,
    importStudentsBulk,
    upsertStudentWeeklyRecord,
    showToast,
  } = useSchool();

  const schoolWeeks = useMemo(() => buildSchoolWeeksList('2026-08-31', 35), []);

  // Strict RBAC scoping: Admin/Leadership see all; GVCN sees ONLY their own classes & students
  const visibleClasses = useMemo(
    () => getVisibleClassesForUser(data.classes, currentUser),
    [data.classes, currentUser]
  );

  const visibleStudents = useMemo(
    () => getVisibleStudentsForUser(data.students, data.classes, currentUser),
    [data.students, data.classes, currentUser]
  );

  const isSchoolAdmin = permissions.isAdmin || permissions.isLeadership;

  // Navigation & Filter States
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('roster');

  // Create Class Form (Admin/Leadership only)
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassGrade, setNewClassGrade] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [newClassCampusId, setNewClassCampusId] = useState(data.campuses[0]?.id || 'cp-main');
  const [newClassTeacherId, setNewClassTeacherId] = useState('');
  const [newClassCapacity, setNewClassCapacity] = useState(35);

  // Roster Tab States
  const [search, setSearch] = useState('');
  const [specialFilter, setSpecialFilter] = useState<'ALL' | 'DISABILITY' | 'POLICY'>('ALL');
  const [showPasswords, setShowPasswords] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteStudentId, setConfirmDeleteStudentId] = useState<string | null>(null);
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [studentForm, setStudentForm] = useState(EMPTY_STUDENT_FORM);
  const excelInputRef = useRef<HTMLInputElement>(null);

  // Weekly Attendance & Comments Tab States
  const [selectedWeekNum, setSelectedWeekNum] = useState<number>(17);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [savedBadges, setSavedBadges] = useState<Record<string, boolean>>({});

  const teachers = useMemo(
    () => data.staff.filter((s) => s.staffType === 'Giáo viên'),
    [data.staff]
  );

  const filteredClasses = useMemo(() => {
    return visibleClasses.filter((c) => gradeFilter === 'ALL' || String(c.grade) === gradeFilter);
  }, [visibleClasses, gradeFilter]);

  // Keep selectedClassId synced when account switches or grade filter changes
  useEffect(() => {
    if (filteredClasses.length === 0) {
      if (selectedClassId) setSelectedClassId('');
      return;
    }
    if (!filteredClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(filteredClasses[0].id);
    }
  }, [filteredClasses, selectedClassId]);

  const selectedClass: SchoolClass | null = useMemo(
    () => filteredClasses.find((c) => c.id === selectedClassId) || filteredClasses[0] || null,
    [filteredClasses, selectedClassId]
  );

  const canEditRoster = useMemo(
    () => (selectedClass ? canUserEditClassRoster(currentUser, selectedClass) : false),
    [currentUser, selectedClass]
  );

  const canTrackWeekly = useMemo(
    () => (selectedClass ? canUserManageWeeklyTracking(currentUser, selectedClass) : false),
    [currentUser, selectedClass]
  );

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    return visibleStudents
      .filter((s) => s.classId === selectedClass.id)
      .sort((a, b) => a.studentCode.localeCompare(b.studentCode));
  }, [visibleStudents, selectedClass]);

  const filteredClassStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classStudents.filter((s) => {
      if (specialFilter === 'DISABILITY' && !s.isDisability) return false;
      if (specialFilter === 'POLICY' && !s.isPolicyStudent) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        (s.accountUsername || '').toLowerCase().includes(q) ||
        s.parentName.toLowerCase().includes(q) ||
        s.parentPhone.includes(q)
      );
    });
  }, [classStudents, search, specialFilter]);

  const activeWeek = useMemo(
    () => schoolWeeks.find((w) => w.weekNumber === selectedWeekNum) || schoolWeeks[16] || schoolWeeks[0],
    [schoolWeeks, selectedWeekNum]
  );

  const weeklyRecordMap = useMemo(() => {
    const map = new Map<string, StudentWeeklyRecord>();
    if (!selectedClass) return map;
    for (const r of data.studentWeeklyRecords) {
      if (r.classId === selectedClass.id && r.weekNumber === selectedWeekNum) {
        map.set(r.studentId, r);
      }
    }
    return map;
  }, [data.studentWeeklyRecords, selectedClass, selectedWeekNum]);

  // Reset comment drafts when switching class or week so inputs reflect persisted state
  useEffect(() => {
    setCommentDrafts({});
    setSavedBadges({});
  }, [selectedClass?.id, selectedWeekNum]);

  const weeklyClassStats = useMemo(() => {
    let fullAttendance = 0;
    let excusedCount = 0;
    let unexcusedCount = 0;
    let lateCount = 0;
    let commentedCount = 0;

    for (const st of classStudents) {
      const rec = weeklyRecordMap.get(st.id);
      const sum = computeWeeklyAttendanceSummary(rec);
      if (sum.present === 5) fullAttendance++;
      excusedCount += sum.excused;
      unexcusedCount += sum.unexcused;
      lateCount += sum.late;
      if (rec?.comment?.trim()) commentedCount++;
    }

    return {
      total: classStudents.length,
      fullAttendance,
      excusedCount,
      unexcusedCount,
      lateCount,
      commentedCount,
    };
  }, [classStudents, weeklyRecordMap]);

  // Handlers: Class Management (Admin/Leadership)
  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) {
      showToast('error', 'Vui lòng nhập tên lớp (VD: 1C, 2C...).');
      return;
    }
    const campus = data.campuses.find((c) => c.id === newClassCampusId) || data.campuses[0];
    const teacher = teachers.find((t) => t.id === newClassTeacherId) || teachers[0];
    const matchedUser = data.users.find(
      (u) =>
        (teacher && u.staffId === teacher.id) ||
        (teacher && u.fullName.trim().toLowerCase() === teacher.fullName.trim().toLowerCase())
    );
    await addClass({
      name: newClassName.trim().toUpperCase(),
      grade: newClassGrade,
      campusId: campus.id,
      campusName: campus.name,
      homeroomTeacherId: teacher?.id || '',
      homeroomTeacherUserId: matchedUser?.uid,
      homeroomTeacherName: teacher?.fullName || 'Chưa phân công',
      schoolYear: selectedSchoolYear,
      capacity: newClassCapacity,
      isLocked: false,
    });
    setNewClassName('');
    setShowCreateClass(false);
  };

  const handleReassignTeacher = async (cls: SchoolClass, staffId: string) => {
    const teacher = teachers.find((t) => t.id === staffId);
    if (!teacher) return;
    const matchedUser = data.users.find(
      (u) =>
        u.staffId === teacher.id ||
        u.fullName.trim().toLowerCase() === teacher.fullName.trim().toLowerCase()
    );
    await updateClass(cls.id, {
      homeroomTeacherId: teacher.id,
      homeroomTeacherUserId: matchedUser?.uid,
      homeroomTeacherName: teacher.fullName,
    });
  };

  const handlePromoteGrade = async (cls: SchoolClass) => {
    if (cls.grade >= 5) return;
    const nextGrade = (cls.grade + 1) as 1 | 2 | 3 | 4 | 5;
    const nextName = cls.name.replace(/^\d/, String(nextGrade));
    await updateClass(cls.id, { grade: nextGrade, name: nextName });
  };

  // Handlers: Student Roster & Credentials
  const openAddStudentModal = () => {
    if (!selectedClass || !canEditRoster) return;
    const suggestedCode = `HN${selectedSchoolYear.slice(2, 4)}${String(data.students.length + 1).padStart(3, '0')}`;
    const creds = generateStudentCredentials(suggestedCode, '2019-09-01');
    setEditingStudentId(null);
    setStudentForm({
      ...EMPTY_STUDENT_FORM,
      studentCode: suggestedCode,
      accountUsername: creds.accountUsername,
      accountPassword: creds.accountPassword,
    });
    setShowStudentModal(true);
  };

  const openEditStudentModal = (st: Student) => {
    if (!canEditRoster) return;
    const fallbackCreds = generateStudentCredentials(st.studentCode, st.dob);
    setEditingStudentId(st.id);
    setStudentForm({
      studentCode: st.studentCode,
      fullName: st.fullName,
      dob: st.dob,
      gender: st.gender,
      ethnicity: st.ethnicity,
      address: st.address,
      parentName: st.parentName,
      parentPhone: st.parentPhone,
      studyStatus: st.studyStatus,
      isDisability: st.isDisability,
      isPolicyStudent: st.isPolicyStudent,
      policyNote: st.policyNote || '',
      accountUsername: st.accountUsername || fallbackCreds.accountUsername,
      accountPassword: st.accountPassword || fallbackCreds.accountPassword,
    });
    setShowStudentModal(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClass) return;
    if (!studentForm.studentCode.trim() || !studentForm.fullName.trim()) {
      showToast('error', 'Vui lòng nhập đầy đủ Mã học sinh và Họ và tên.');
      return;
    }
    const payload = {
      studentCode: studentForm.studentCode.trim().toUpperCase(),
      fullName: studentForm.fullName.trim(),
      dob: studentForm.dob,
      gender: studentForm.gender,
      ethnicity: studentForm.ethnicity.trim() || 'Kinh',
      address: studentForm.address.trim(),
      parentName: studentForm.parentName.trim(),
      parentPhone: studentForm.parentPhone.trim(),
      classId: selectedClass.id,
      className: selectedClass.name,
      grade: selectedClass.grade,
      campusId: selectedClass.campusId,
      campusName: selectedClass.campusName,
      schoolYear: selectedSchoolYear,
      studyStatus: studentForm.studyStatus,
      isDisability: studentForm.isDisability,
      isPolicyStudent: studentForm.isPolicyStudent,
      policyNote: studentForm.policyNote.trim() || undefined,
      accountUsername: studentForm.accountUsername.trim(),
      accountPassword: studentForm.accountPassword.trim(),
    };
    const res = editingStudentId
      ? await updateStudent(editingStudentId, payload)
      : await addStudent(payload);
    if (res.ok) {
      setShowStudentModal(false);
    }
  };

  const handleDownloadExcelTemplate = () => {
    if (!selectedClass) return;
    exportRowsToExcel(
      [
        {
          'Mã học sinh': `HN26${selectedClass.name}01`,
          'Họ và tên': 'Nguyễn Gia Bảo',
          'Ngày sinh': '15/04/2019',
          'Giới tính': 'Nam',
          'Dân tộc': 'Kinh',
          'Địa chỉ': 'Khu phố 1, Phường Hoài Nhơn',
          'Phụ huynh': 'Nguyễn Văn Cường',
          'Số điện thoại': '0987654321',
          'Khuyết tật': 'Không',
          'Chính sách': 'Không',
          'Ghi chú': '',
          'Tài khoản': '',
          'Mật khẩu': '',
        },
        {
          'Mã học sinh': `HN26${selectedClass.name}02`,
          'Họ và tên': 'Trần Minh Thư',
          'Ngày sinh': '20/08/2019',
          'Giới tính': 'Nữ',
          'Dân tộc': 'Kinh',
          'Địa chỉ': 'Khu phố 2, Phường Hoài Nhơn',
          'Phụ huynh': 'Trần Văn Minh',
          'Số điện thoại': '0912345678',
          'Khuyết tật': 'Không',
          'Chính sách': 'Có',
          'Ghi chú': 'Hộ cận nghèo',
          'Tài khoản': '',
          'Mật khẩu': '',
        },
      ],
      `Mau_DS_Lop_${selectedClass.name}`,
      `Mau_Nhap_Hoc_Sinh_Lop_${selectedClass.name}.xlsx`
    );
    showToast('info', 'Đã tải file Excel mẫu (để trống cột Tài khoản/Mật khẩu để hệ thống tự cấp riêng cho từng học sinh).');
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedClass) return;
    if (!canEditRoster) {
      showToast('error', `Lớp ${selectedClass.name} đã chốt danh sách — không thể nhập Excel.`);
      e.target.value = '';
      return;
    }
    try {
      const rawRows = await parseExcelFile(file);
      const parsed = parseClassStudentsExcelRows(
        rawRows,
        selectedClass,
        selectedSchoolYear,
        classStudents.length
      );
      if (parsed.items.length === 0) {
        showToast('error', 'Không tìm thấy dòng học sinh hợp lệ nào trong tệp Excel (cần cột "Họ và tên").');
      } else {
        await importStudentsBulk(parsed.items);
      }
    } catch {
      showToast('error', 'Không thể đọc tệp Excel. Vui lòng sử dụng tệp .xlsx/.xls đúng định dạng.');
    }
    e.target.value = '';
  };

  const handleExportClassExcel = () => {
    if (!selectedClass) return;
    exportRowsToExcel(
      filteredClassStudents.map((s, idx) => {
        const fallback = generateStudentCredentials(s.studentCode, s.dob);
        return {
          STT: idx + 1,
          'Mã học sinh': s.studentCode,
          'Họ và tên': s.fullName,
          'Ngày sinh': s.dob,
          'Giới tính': s.gender,
          'Lớp': s.className,
          'GVCN': selectedClass.homeroomTeacherName,
          'Điểm trường': s.campusName,
          'Phụ huynh': s.parentName,
          'SĐT Phụ huynh': s.parentPhone,
          'Tài khoản HS': s.accountUsername || fallback.accountUsername,
          'Mật khẩu HS': s.accountPassword || fallback.accountPassword,
          'Tình trạng': s.studyStatus,
        };
      }),
      `DS_Lop_${selectedClass.name}`,
      `Danh_Sach_Va_Tai_Khoan_Lop_${selectedClass.name}.xlsx`
    );
    showToast('success', `Đã xuất danh sách & tài khoản học sinh lớp ${selectedClass.name} ra Excel.`);
  };

  const handlePrintClassPdf = () => {
    if (!selectedClass) return;
    printOfficialSchoolReport({
      title: `DANH SÁCH HỌC SINH LỚP ${selectedClass.name}`,
      subtitle: `GVCN: ${selectedClass.homeroomTeacherName} · ${selectedClass.campusName} · Trạng thái: ${selectedClass.isLocked ? 'Đã chốt danh sách' : 'Đang mở'}`,
      schoolYear: selectedSchoolYear,
      headers: ['STT', 'Mã HS', 'Họ và tên', 'Ngày sinh', 'Giới tính', 'Phụ huynh & SĐT', 'Tài khoản HS', 'Tình trạng'],
      rows: filteredClassStudents.map((s, idx) => {
        const fallback = generateStudentCredentials(s.studentCode, s.dob);
        return [
          idx + 1,
          s.studentCode,
          s.fullName,
          s.dob,
          s.gender,
          `${s.parentName} (${s.parentPhone})`,
          s.accountUsername || fallback.accountUsername,
          s.studyStatus,
        ];
      }),
      summaryItems: [
        { label: 'Lớp', value: selectedClass.name },
        { label: 'GVCN', value: selectedClass.homeroomTeacherName },
        { label: 'Sĩ số', value: `${classStudents.length}/${selectedClass.capacity}` },
      ],
    });
  };

  const handleCopyCredentials = async (st: Student) => {
    const fallback = generateStudentCredentials(st.studentCode, st.dob);
    const username = st.accountUsername || fallback.accountUsername;
    const password = st.accountPassword || fallback.accountPassword;
    try {
      await navigator.clipboard.writeText(`Học sinh: ${st.fullName} | Tài khoản: ${username} | Mật khẩu: ${password}`);
      setCopiedId(st.id);
      setTimeout(() => setCopiedId((prev) => (prev === st.id ? null : prev)), 1800);
      showToast('success', `Đã sao chép tài khoản học sinh ${st.fullName}.`);
    } catch {
      showToast('info', `Tài khoản: ${username} · Mật khẩu: ${password}`);
    }
  };

  // Handlers: Weekly Attendance & Comments
  const getStudentWeekState = (studentId: string) => {
    const rec = weeklyRecordMap.get(studentId);
    const draftKey = `${studentId}_${selectedWeekNum}`;
    return {
      mon: rec?.mon || ('C' as AttendanceCode),
      tue: rec?.tue || ('C' as AttendanceCode),
      wed: rec?.wed || ('C' as AttendanceCode),
      thu: rec?.thu || ('C' as AttendanceCode),
      fri: rec?.fri || ('C' as AttendanceCode),
      comment: draftKey in commentDrafts ? commentDrafts[draftKey] : rec?.comment || '',
      persistedComment: rec?.comment || '',
      updatedByName: rec?.updatedByName || '',
      recordId: makeStudentWeeklyRecordId(selectedClass?.id || '', studentId, selectedWeekNum),
    };
  };

  const handleAttendanceChange = async (studentId: string, dayKey: DayKey, code: AttendanceCode) => {
    if (!selectedClass || !canTrackWeekly) return;
    const cur = getStudentWeekState(studentId);
    const next = {
      mon: cur.mon,
      tue: cur.tue,
      wed: cur.wed,
      thu: cur.thu,
      fri: cur.fri,
      [dayKey]: code,
    };
    const res = await upsertStudentWeeklyRecord({
      classId: selectedClass.id,
      studentId,
      weekNumber: activeWeek.weekNumber,
      weekLabel: activeWeek.label,
      ...next,
      comment: cur.comment,
    });
    if (res.ok) {
      setSavedBadges((prev) => ({ ...prev, [studentId]: true }));
      setTimeout(() => {
        setSavedBadges((prev) => ({ ...prev, [studentId]: false }));
      }, 2000);
    }
  };

  const handleSaveComment = async (studentId: string, notifyToast = false) => {
    if (!selectedClass || !canTrackWeekly) return;
    const cur = getStudentWeekState(studentId);
    const res = await upsertStudentWeeklyRecord({
      classId: selectedClass.id,
      studentId,
      weekNumber: activeWeek.weekNumber,
      weekLabel: activeWeek.label,
      mon: cur.mon,
      tue: cur.tue,
      wed: cur.wed,
      thu: cur.thu,
      fri: cur.fri,
      comment: cur.comment,
    });
    if (res.ok) {
      setSavedBadges((prev) => ({ ...prev, [studentId]: true }));
      setTimeout(() => {
        setSavedBadges((prev) => ({ ...prev, [studentId]: false }));
      }, 2200);
      if (notifyToast) {
        showToast('success', `Đã lưu nhận xét ${activeWeek.label.split('(')[0].trim()}.`);
      }
    }
  };

  const handleExportWeeklyExcel = () => {
    if (!selectedClass) return;
    exportRowsToExcel(
      classStudents.map((st, idx) => {
        const state = getStudentWeekState(st.id);
        const sum = computeWeeklyAttendanceSummary(state);
        return {
          STT: idx + 1,
          'Mã HS': st.studentCode,
          'Họ và tên': st.fullName,
          'Tuần': activeWeek.label,
          'Thứ 2': state.mon,
          'Thứ 3': state.tue,
          'Thứ 4': state.wed,
          'Thứ 5': state.thu,
          'Thứ 6': state.fri,
          'Có mặt': `${sum.present}/5`,
          'Nghỉ phép (P)': sum.excused,
          'Không phép (K)': sum.unexcused,
          'Đi muộn (M)': sum.late,
          'Nhận xét tuần của GVCN': state.comment,
        };
      }),
      `ChuyenCan_T${activeWeek.weekNumber}_${selectedClass.name}`,
      `Chuyen_Can_Nhan_Xet_Lop_${selectedClass.name}_Tuan_${activeWeek.weekNumber}.xlsx`
    );
    showToast('success', `Đã xuất sổ chuyên cần & nhận xét ${activeWeek.label.split('(')[0].trim()} lớp ${selectedClass.name}.`);
  };

  const handlePrintWeeklyPdf = () => {
    if (!selectedClass) return;
    printOfficialSchoolReport({
      title: `SỔ CHUYÊN CẦN & NHẬN XÉT TUẦN ${activeWeek.weekNumber} – LỚP ${selectedClass.name}`,
      subtitle: `${activeWeek.label} · GVCN: ${selectedClass.homeroomTeacherName} · ${selectedClass.campusName}`,
      schoolYear: selectedSchoolYear,
      headers: ['STT', 'Mã HS', 'Họ và tên', 'T2', 'T3', 'T4', 'T5', 'T6', 'Có mặt', 'Nhận xét tuần của GVCN'],
      rows: classStudents.map((st, idx) => {
        const state = getStudentWeekState(st.id);
        const sum = computeWeeklyAttendanceSummary(state);
        return [
          idx + 1,
          st.studentCode,
          st.fullName,
          state.mon,
          state.tue,
          state.wed,
          state.thu,
          state.fri,
          `${sum.present}/5`,
          state.comment || '—',
        ];
      }),
      summaryItems: [
        { label: 'Sĩ số lớp', value: weeklyClassStats.total },
        { label: 'Chuyên cần đủ 5/5', value: weeklyClassStats.fullAttendance },
        { label: 'Nghỉ phép (P)', value: weeklyClassStats.excusedCount },
        { label: 'Không phép (K)', value: weeklyClassStats.unexcusedCount },
        { label: 'Đã nhận xét', value: `${weeklyClassStats.commentedCount}/${weeklyClassStats.total}` },
      ],
      footerNote: 'Ký hiệu: C = Có mặt · P = Nghỉ có phép · K = Nghỉ không phép · M = Đi muộn.',
    });
  };

  const lockedClassesCount = visibleClasses.filter((c) => c.isLocked).length;

  return (
    <div className="space-y-5">
      {/* Header & Role Scope Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-[#123675]" />
            <h1 className="text-lg font-extrabold text-slate-900">
              02. Quản lý Lớp học, Học sinh, Chuyên cần & Nhận xét theo tuần
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {isSchoolAdmin
              ? `Toàn trường: ${visibleClasses.length} lớp học · ${visibleStudents.length} học sinh · ${lockedClassesCount} lớp đã chốt danh sách · Năm học ${selectedSchoolYear}`
              : visibleClasses.length > 0
                ? `Phạm vi GVCN (${currentUser?.fullName}): phụ trách ${visibleClasses.length} lớp (${visibleClasses
                    .map((c) => c.name)
                    .join(', ')}) — Chỉ hiển thị học sinh thuộc lớp chủ nhiệm.`
                : `Tài khoản ${currentUser?.fullName} hiện chưa được phân công chủ nhiệm lớp nào.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSchoolAdmin && (
            <button
              type="button"
              onClick={() => setShowCreateClass((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tạo lớp mới
            </button>
          )}
        </div>
      </div>

      {/* Create Class Panel (Admin/Leadership Only) */}
      {isSchoolAdmin && showCreateClass && (
        <form
          onSubmit={handleCreateClass}
          className="bg-white border border-blue-200 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tên lớp *</label>
            <input
              type="text"
              required
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              placeholder="VD: 1C, 3C..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Khối</label>
            <select
              value={newClassGrade}
              onChange={(e) => setNewClassGrade(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            >
              {[1, 2, 3, 4, 5].map((g) => (
                <option key={g} value={g}>
                  Khối {g}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Điểm trường</label>
            <select
              value={newClassCampusId}
              onChange={(e) => setNewClassCampusId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            >
              {data.campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Giáo viên chủ nhiệm</label>
            <select
              value={newClassTeacherId}
              onChange={(e) => setNewClassTeacherId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Sĩ số tối đa</label>
            <input
              type="number"
              min={10}
              max={50}
              value={newClassCapacity}
              onChange={(e) => setNewClassCapacity(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Lưu lớp
            </button>
            <button
              type="button"
              onClick={() => setShowCreateClass(false)}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Hủy
            </button>
          </div>
        </form>
      )}

      {/* Empty State for Non-Homeroom Staff */}
      {visibleClasses.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <Lock className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-bold text-slate-900">
            Bạn không có lớp chủ nhiệm nào được phân công
          </h2>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Theo phân quyền bảo mật học sinh của nhà trường, giáo viên chủ nhiệm chỉ nhìn thấy lớp
            và danh sách học sinh do mình trực tiếp phụ trách. Vui lòng liên hệ Ban giám hiệu nếu
            cần phân công lớp chủ nhiệm.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT RAIL: Visible Classes Selector */}
          <aside className="xl:col-span-3 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                Danh sách lớp ({filteredClasses.length})
              </h2>
              {isSchoolAdmin && (
                <select
                  aria-label="Lọc lớp theo khối"
                  value={gradeFilter}
                  onChange={(e) => setGradeFilter(e.target.value)}
                  className="px-2 py-1 text-xs border border-slate-300 rounded-md"
                >
                  <option value="ALL">Tất cả khối</option>
                  {[1, 2, 3, 4, 5].map((g) => (
                    <option key={g} value={String(g)}>
                      Khối {g}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2 max-h-[680px] overflow-y-auto pr-0.5">
              {filteredClasses.map((cls) => {
                const count = visibleStudents.filter((s) => s.classId === cls.id).length;
                const isSelected = selectedClass?.id === cls.id;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => setSelectedClassId(cls.id)}
                    aria-pressed={isSelected}
                    className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/80 border-[#123675] ring-1 ring-[#123675]'
                        : 'bg-white border-slate-200 hover:border-blue-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-sm font-extrabold ${
                            isSelected ? 'text-[#123675]' : 'text-slate-900'
                          }`}
                        >
                          Lớp {cls.name}
                        </span>
                        <span className="text-[11px] text-slate-500">Khối {cls.grade}</span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          cls.isLocked
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {cls.isLocked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                        {cls.isLocked ? 'Đã chốt' : 'Đang mở'}
                      </span>
                    </div>

                    <div className="mt-1.5 text-xs text-slate-700 truncate">
                      GVCN: <strong className="font-semibold">{cls.homeroomTeacherName}</strong>
                    </div>

                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span className="truncate">{cls.campusName}</span>
                      <span className="font-mono-num font-bold text-slate-800 shrink-0 ml-2">
                        {count}/{cls.capacity} HS
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* RIGHT WORKSPACE: Selected Class Detail, Student Roster & Weekly Attendance/Comments */}
          {selectedClass && (
            <section className="xl:col-span-9 space-y-4">
              {/* Selected Class Info & Admin Lock Control Card */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-xl font-extrabold text-[#0d2a5c]">
                        Lớp {selectedClass.name}
                      </h2>
                      <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-md">
                        Khối {selectedClass.grade} · {selectedClass.campusName}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold ${
                          selectedClass.isLocked
                            ? 'bg-amber-100 text-amber-900 border border-amber-200'
                            : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                        }`}
                      >
                        {selectedClass.isLocked ? (
                          <Lock className="w-3 h-3" />
                        ) : (
                          <Unlock className="w-3 h-3" />
                        )}
                        {selectedClass.isLocked ? 'Đã chốt danh sách lớp' : 'Chưa chốt (đang mở)'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-blue-700" />
                        GVCN:{' '}
                        <strong className="text-slate-900">{selectedClass.homeroomTeacherName}</strong>
                      </span>
                      <span>
                        Số lượng học sinh:{' '}
                        <strong className="font-mono-num text-[#123675]">
                          {classStudents.length} / {selectedClass.capacity}
                        </strong>
                      </span>
                      {selectedClass.isLocked && selectedClass.lockedBy && (
                        <span className="text-amber-800">
                          Chốt bởi: <strong>{selectedClass.lockedBy}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Admin Controls: Reassign GVCN, Promote, Lock/Unlock */}
                  {isSchoolAdmin && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1.5 text-xs text-slate-600">
                        <span className="hidden sm:inline font-medium">Đổi GVCN:</span>
                        <select
                          aria-label={`Phân công GVCN lớp ${selectedClass.name}`}
                          value={selectedClass.homeroomTeacherId}
                          onChange={(e) => handleReassignTeacher(selectedClass, e.target.value)}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
                        >
                          {teachers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.fullName}
                            </option>
                          ))}
                        </select>
                      </label>

                      {selectedClass.grade < 5 && (
                        <button
                          type="button"
                          onClick={() => handlePromoteGrade(selectedClass)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-800 text-xs font-semibold rounded-lg border border-slate-200 cursor-pointer"
                          title="Chuyển khối lên lớp cho năm học mới"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          Lên lớp
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => toggleClassLock(selectedClass.id, !selectedClass.isLocked)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                          selectedClass.isLocked
                            ? 'bg-amber-600 hover:bg-amber-700 text-white'
                            : 'bg-[#123675] hover:bg-[#0d2a5c] text-white'
                        }`}
                      >
                        {selectedClass.isLocked ? (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            Mở khóa lớp
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            Chốt danh sách lớp
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {/* Lock Enforcement Notice for GVCN */}
                {selectedClass.isLocked && !isSchoolAdmin && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900"
                  >
                    <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <strong>Lớp và danh sách học sinh đã được Quản trị nhà trường chốt.</strong>{' '}
                      Giáo viên chủ nhiệm không thể thay đổi thông tin lớp hoặc thêm/sửa/xóa danh
                      sách học sinh — chỉ thực hiện <strong>Điểm danh chuyên cần</strong> và{' '}
                      <strong>Nhập nhận xét theo tuần</strong>.
                    </div>
                  </div>
                )}

                {/* Sub-tabs inside Selected Class */}
                <div
                  role="tablist"
                  aria-label="Chức năng quản lý lớp học"
                  className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'roster'}
                    onClick={() => setActiveTab('roster')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      activeTab === 'roster'
                        ? 'bg-[#123675] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    Danh sách học sinh & Tài khoản ({classStudents.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'weekly'}
                    onClick={() => setActiveTab('weekly')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      activeTab === 'weekly'
                        ? 'bg-[#123675] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Chuyên cần & Nhận xét theo tuần
                  </button>
                </div>
              </div>

              {/* ============================================================ */}
              {/* SUB-TAB 1: DANH SÁCH HỌC SINH & TÀI KHOẢN RIÊNG              */}
              {/* ============================================================ */}
              {activeTab === 'roster' && (
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  {/* Toolbar */}
                  <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                      <div className="relative flex-1 max-w-xs">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Tìm tên, mã HS, tài khoản, phụ huynh..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <select
                        aria-label="Lọc đối tượng học sinh"
                        value={specialFilter}
                        onChange={(e) =>
                          setSpecialFilter(e.target.value as 'ALL' | 'DISABILITY' | 'POLICY')
                        }
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      >
                        <option value="ALL">Tất cả HS ({classStudents.length})</option>
                        <option value="DISABILITY">HS khuyết tật</option>
                        <option value="POLICY">HS chính sách</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setShowPasswords((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        {showPasswords ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            Ẩn mật khẩu
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            Hiện mật khẩu
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canEditRoster && (
                        <>
                          <button
                            type="button"
                            onClick={handleDownloadExcelTemplate}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            File mẫu Excel
                          </button>

                          <input
                            ref={excelInputRef}
                            type="file"
                            accept=".xlsx,.xls,.csv"
                            aria-label="Chọn tệp Excel danh sách học sinh"
                            onChange={handleImportExcel}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => excelInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            Đẩy DS từ Excel
                          </button>

                          <button
                            type="button"
                            onClick={openAddStudentModal}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#123675] hover:bg-[#0d2a5c] text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Thêm học sinh
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={handleExportClassExcel}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        Xuất Excel
                      </button>
                      <button
                        type="button"
                        onClick={handlePrintClassPdf}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        In PDF
                      </button>
                    </div>
                  </div>

                  {/* Student Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
                          <th className="py-2.5 px-3 font-bold w-10 text-center">STT</th>
                          <th className="py-2.5 px-3 font-bold">Mã HS</th>
                          <th className="py-2.5 px-3 font-bold">Họ và tên</th>
                          <th className="py-2.5 px-3 font-bold">Ngày sinh / GT</th>
                          <th className="py-2.5 px-3 font-bold">Phụ huynh / SĐT</th>
                          <th className="py-2.5 px-3 font-bold">Tài khoản & Mật khẩu HS</th>
                          <th className="py-2.5 px-3 font-bold">Tình trạng</th>
                          {canEditRoster && <th className="py-2.5 px-3 font-bold text-right">Thao tác</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredClassStudents.length === 0 ? (
                          <tr>
                            <td
                              colSpan={canEditRoster ? 8 : 7}
                              className="py-10 text-center text-slate-500"
                            >
                              {classStudents.length === 0
                                ? `Lớp ${selectedClass.name} chưa có học sinh nào.${
                                    canEditRoster
                                      ? ' Nhấn "Đẩy DS từ Excel" hoặc "Thêm học sinh" để cập nhật danh sách.'
                                      : ''
                                  }`
                                : 'Không tìm thấy học sinh phù hợp với từ khóa tìm kiếm.'}
                            </td>
                          </tr>
                        ) : (
                          filteredClassStudents.map((st, idx) => {
                            const fallbackCred = generateStudentCredentials(st.studentCode, st.dob);
                            const username = st.accountUsername || fallbackCred.accountUsername;
                            const password = st.accountPassword || fallbackCred.accountPassword;
                            return (
                              <tr key={st.id} className="hover:bg-slate-50/80">
                                <td className="py-2.5 px-3 text-center font-mono-num text-slate-500">
                                  {idx + 1}
                                </td>
                                <td className="py-2.5 px-3 font-mono-num font-bold text-blue-900 whitespace-nowrap">
                                  {st.studentCode}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-slate-900">{st.fullName}</div>
                                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                                    <span>{st.ethnicity}</span>
                                    {st.isDisability && (
                                      <span className="text-amber-700 font-semibold">· Khuyết tật</span>
                                    )}
                                    {st.isPolicyStudent && (
                                      <span className="text-blue-700 font-semibold">· Chính sách</span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                                  <div className="font-mono-num">{st.dob}</div>
                                  <div className="text-[11px] text-slate-500">{st.gender}</div>
                                </td>
                                <td className="py-2.5 px-3 text-slate-700">
                                  <div className="font-medium">{st.parentName || '—'}</div>
                                  <div className="font-mono-num text-[11px] text-slate-500">
                                    {st.parentPhone || 'Chưa có SĐT'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="flex items-center gap-2">
                                    <div className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 min-w-[165px]">
                                      <div className="flex items-center gap-1 text-[11px]">
                                        <KeyRound className="w-3 h-3 text-blue-700 shrink-0" />
                                        <span className="font-mono-num font-bold text-slate-900">
                                          {username}
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                                        MK:{' '}
                                        <span className="font-semibold text-slate-800">
                                          {showPasswords ? password : '••••••••'}
                                        </span>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyCredentials(st)}
                                      aria-label={`Sao chép tài khoản học sinh ${st.fullName}`}
                                      title="Sao chép tài khoản & mật khẩu"
                                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-slate-600 hover:text-blue-800 cursor-pointer"
                                    >
                                      {copiedId === st.id ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span className="font-semibold text-emerald-700">
                                    {st.studyStatus}
                                  </span>
                                </td>
                                {canEditRoster && (
                                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                    {confirmDeleteStudentId === st.id ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await deleteStudent(st.id);
                                            setConfirmDeleteStudentId(null);
                                          }}
                                          className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold rounded cursor-pointer"
                                        >
                                          Xác nhận xóa
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteStudentId(null)}
                                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold rounded cursor-pointer"
                                        >
                                          Hủy
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => openEditStudentModal(st)}
                                          aria-label={`Sửa hồ sơ học sinh ${st.fullName}`}
                                          className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-600 hover:text-blue-800 cursor-pointer"
                                        >
                                          <Edit3 className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteStudentId(st.id)}
                                          aria-label={`Xóa học sinh ${st.fullName}`}
                                          className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-600 hover:text-rose-700 cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                )}
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* ============================================================ */}
              {/* SUB-TAB 2: CHUYÊN CẦN & NHẬN XÉT THEO TUẦN                   */}
              {/* ============================================================ */}
              {activeTab === 'weekly' && (
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  {/* Week Picker & Export Toolbar */}
                  <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedWeekNum((w) => Math.max(1, w - 1))}
                          disabled={selectedWeekNum <= 1}
                          aria-label="Xem tuần trước"
                          className="p-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-700 cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>

                        <label className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-700 whitespace-nowrap">
                            Chọn tuần:
                          </span>
                          <select
                            aria-label="Chọn tuần xem chuyên cần và nhận xét"
                            value={selectedWeekNum}
                            onChange={(e) => setSelectedWeekNum(Number(e.target.value))}
                            className="px-3 py-2 text-xs font-bold text-[#0d2a5c] bg-white border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            {schoolWeeks.map((w) => (
                              <option key={w.weekNumber} value={w.weekNumber}>
                                {w.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <button
                          type="button"
                          onClick={() => setSelectedWeekNum((w) => Math.min(35, w + 1))}
                          disabled={selectedWeekNum >= 35}
                          aria-label="Xem tuần sau"
                          className="p-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-700 cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleExportWeeklyExcel}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          Xuất Excel tuần {activeWeek.weekNumber}
                        </button>
                        <button
                          type="button"
                          onClick={handlePrintWeeklyPdf}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          In PDF tuần
                        </button>
                      </div>
                    </div>

                    {/* Weekly Summary Strip + Legend */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80 text-xs">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-slate-600">
                          Sĩ số:{' '}
                          <strong className="font-mono-num text-slate-900">
                            {weeklyClassStats.total}
                          </strong>
                        </span>
                        <span className="text-emerald-700">
                          Đủ 5/5:{' '}
                          <strong className="font-mono-num">{weeklyClassStats.fullAttendance}</strong>
                        </span>
                        <span className="text-amber-700">
                          Nghỉ phép (P):{' '}
                          <strong className="font-mono-num">{weeklyClassStats.excusedCount}</strong>
                        </span>
                        <span className="text-rose-700">
                          Không phép (K):{' '}
                          <strong className="font-mono-num">{weeklyClassStats.unexcusedCount}</strong>
                        </span>
                        <span className="text-sky-700">
                          Muộn (M):{' '}
                          <strong className="font-mono-num">{weeklyClassStats.lateCount}</strong>
                        </span>
                        <span className="text-blue-800">
                          Đã nhận xét:{' '}
                          <strong className="font-mono-num">
                            {weeklyClassStats.commentedCount}/{weeklyClassStats.total}
                          </strong>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-emerald-700">C: Có mặt</span>
                        <span>·</span>
                        <span className="font-semibold text-amber-700">P: Có phép</span>
                        <span>·</span>
                        <span className="font-semibold text-rose-700">K: Không phép</span>
                        <span>·</span>
                        <span className="font-semibold text-sky-700">M: Đi muộn</span>
                      </div>
                    </div>
                  </div>

                  {/* Weekly Attendance & Comments Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
                          <th className="py-2.5 px-3 font-bold w-10 text-center">STT</th>
                          <th className="py-2.5 px-3 font-bold min-w-[175px]">Học sinh</th>
                          {DAY_COLUMNS.map((d) => (
                            <th key={d.key} className="py-2.5 px-1.5 font-bold text-center w-[66px]">
                              {d.label}
                            </th>
                          ))}
                          <th className="py-2.5 px-2 font-bold text-center w-[58px]">Chuyên cần</th>
                          <th className="py-2.5 px-3 font-bold min-w-[290px]">
                            Nhận xét tuần {activeWeek.weekNumber} của GVCN
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {classStudents.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="py-10 text-center text-slate-500">
                              Lớp {selectedClass.name} chưa có học sinh để điểm danh.
                            </td>
                          </tr>
                        ) : (
                          classStudents.map((st, idx) => {
                            const state = getStudentWeekState(st.id);
                            const sum = computeWeeklyAttendanceSummary(state);
                            const draftKey = `${st.id}_${selectedWeekNum}`;
                            const isDirty = state.comment.trim() !== state.persistedComment.trim();
                            const justSaved = savedBadges[st.id];

                            return (
                              <tr key={st.id} className="hover:bg-slate-50/70 align-middle">
                                <td className="py-2.5 px-3 text-center font-mono-num text-slate-500">
                                  {idx + 1}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-slate-900">{st.fullName}</div>
                                  <div className="text-[11px] font-mono-num text-slate-500">
                                    {st.studentCode}
                                  </div>
                                </td>

                                {DAY_COLUMNS.map((day) => {
                                  const code = state[day.key];
                                  return (
                                    <td key={day.key} className="py-2 px-1 text-center">
                                      <select
                                        aria-label={`Điểm danh ${day.label} của ${st.fullName}`}
                                        disabled={!canTrackWeekly}
                                        value={code}
                                        onChange={(e) =>
                                          handleAttendanceChange(
                                            st.id,
                                            day.key,
                                            e.target.value as AttendanceCode
                                          )
                                        }
                                        className={`w-14 px-1.5 py-1.5 text-xs font-extrabold text-center rounded-lg border cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 ${ATTENDANCE_STYLE[code]}`}
                                        title={ATTENDANCE_META[code].fullLabel}
                                      >
                                        <option value="C">C</option>
                                        <option value="P">P</option>
                                        <option value="K">K</option>
                                        <option value="M">M</option>
                                      </select>
                                    </td>
                                  );
                                })}

                                <td className="py-2.5 px-2 text-center font-mono-num font-bold">
                                  <span
                                    className={
                                      sum.present === 5
                                        ? 'text-emerald-700'
                                        : sum.unexcused > 0
                                          ? 'text-rose-700'
                                          : 'text-amber-700'
                                    }
                                  >
                                    {sum.present}/5
                                  </span>
                                </td>

                                <td className="py-2 px-3">
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      aria-label={`Nhận xét tuần ${activeWeek.weekNumber} cho ${st.fullName}`}
                                      disabled={!canTrackWeekly}
                                      value={state.comment}
                                      onChange={(e) =>
                                        setCommentDrafts((prev) => ({
                                          ...prev,
                                          [draftKey]: e.target.value,
                                        }))
                                      }
                                      onBlur={() => {
                                        if (isDirty) {
                                          handleSaveComment(st.id, false);
                                        }
                                      }}
                                      placeholder="Nhập nhận xét học tập, rèn luyện tuần này..."
                                      className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                                    />
                                    {canTrackWeekly && (
                                      <button
                                        type="button"
                                        onClick={() => handleSaveComment(st.id, true)}
                                        aria-label={`Lưu nhận xét cho ${st.fullName}`}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors shrink-0 cursor-pointer ${
                                          justSaved
                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                            : isDirty
                                              ? 'bg-[#123675] hover:bg-[#0d2a5c] text-white'
                                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                        }`}
                                      >
                                        {justSaved ? (
                                          <>
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            Đã lưu
                                          </>
                                        ) : (
                                          <>
                                            <Save className="w-3.5 h-3.5" />
                                            Lưu
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Add / Edit Student Modal (Only reachable when canEditRoster) */}
      {showStudentModal && selectedClass && canEditRoster && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {editingStudentId
                    ? `Cập nhật hồ sơ học sinh – Lớp ${selectedClass.name}`
                    : `Thêm học sinh mới vào Lớp ${selectedClass.name}`}
                </h3>
                <p className="text-xs text-slate-500">
                  Mỗi học sinh được cấp tài khoản và mật khẩu riêng · Điểm trường:{' '}
                  {selectedClass.campusName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStudentModal(false)}
                aria-label="Đóng cửa sổ học sinh"
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mã học sinh *
                  </label>
                  <input
                    type="text"
                    required
                    value={studentForm.studentCode}
                    onChange={(e) => {
                      const nextCode = e.target.value;
                      const creds = generateStudentCredentials(nextCode, studentForm.dob);
                      setStudentForm((prev) => ({
                        ...prev,
                        studentCode: nextCode,
                        accountUsername: editingStudentId ? prev.accountUsername : creds.accountUsername,
                        accountPassword: editingStudentId ? prev.accountPassword : creds.accountPassword,
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Họ và tên học sinh *
                  </label>
                  <input
                    type="text"
                    required
                    value={studentForm.fullName}
                    onChange={(e) => setStudentForm({ ...studentForm, fullName: e.target.value })}
                    placeholder="Nguyễn Văn An"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày sinh
                  </label>
                  <input
                    type="date"
                    value={studentForm.dob}
                    onChange={(e) => setStudentForm({ ...studentForm, dob: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Giới tính
                  </label>
                  <select
                    value={studentForm.gender}
                    onChange={(e) =>
                      setStudentForm({ ...studentForm, gender: e.target.value as 'Nam' | 'Nữ' })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  >
                    <option value="Nam">Nam</option>
                    <option value="Nữ">Nữ</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Họ tên phụ huynh
                  </label>
                  <input
                    type="text"
                    value={studentForm.parentName}
                    onChange={(e) => setStudentForm({ ...studentForm, parentName: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại phụ huynh
                  </label>
                  <input
                    type="tel"
                    value={studentForm.parentPhone}
                    onChange={(e) => setStudentForm({ ...studentForm, parentPhone: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Dân tộc
                  </label>
                  <input
                    type="text"
                    value={studentForm.ethnicity}
                    onChange={(e) => setStudentForm({ ...studentForm, ethnicity: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tình trạng học tập
                  </label>
                  <select
                    value={studentForm.studyStatus}
                    onChange={(e) =>
                      setStudentForm({
                        ...studentForm,
                        studyStatus: e.target.value as Student['studyStatus'],
                      })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  >
                    <option value="Đang học">Đang học</option>
                    <option value="Chuyển đến">Chuyển đến</option>
                    <option value="Chuyển đi">Chuyển đi</option>
                    <option value="Bảo lưu">Bảo lưu</option>
                    <option value="Hoàn thành">Hoàn thành</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Địa chỉ</label>
                  <input
                    type="text"
                    value={studentForm.address}
                    onChange={(e) => setStudentForm({ ...studentForm, address: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Student Login Credentials Box */}
              <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-blue-900 mb-1">
                    Tài khoản đăng nhập riêng của HS
                  </label>
                  <input
                    type="text"
                    value={studentForm.accountUsername}
                    onChange={(e) =>
                      setStudentForm({ ...studentForm, accountUsername: e.target.value })
                    }
                    placeholder="Tự động tạo theo mã HS"
                    className="w-full px-3 py-2 text-xs font-mono-num bg-white border border-blue-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-blue-900 mb-1">
                    Mật khẩu riêng của HS
                  </label>
                  <input
                    type="text"
                    value={studentForm.accountPassword}
                    onChange={(e) =>
                      setStudentForm({ ...studentForm, accountPassword: e.target.value })
                    }
                    placeholder="Tự động tạo"
                    className="w-full px-3 py-2 text-xs font-mono-num bg-white border border-blue-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={studentForm.isDisability}
                    onChange={(e) =>
                      setStudentForm({ ...studentForm, isDisability: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  <span className="font-medium text-slate-700">Học sinh khuyết tật hòa nhập</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={studentForm.isPolicyStudent}
                    onChange={(e) =>
                      setStudentForm({ ...studentForm, isPolicyStudent: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  <span className="font-medium text-slate-700">Học sinh diện chính sách</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowStudentModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {editingStudentId ? 'Lưu cập nhật' : 'Thêm học sinh'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
