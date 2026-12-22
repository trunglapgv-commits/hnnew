import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSchoolWeeksList,
  buildWeeklyScheduleGrid,
  canUserEditClassRoster,
  canUserManageWeeklyTracking,
  canUserUpdateWeeklyScheduleStatus,
  computeAggregateReadStats,
  computeAnnouncementReadStats,
  computeBellNotifications,
  computeSystemOverviewStats,
  computeWeeklyAttendanceSummary,
  filterAnnouncementsBySection,
  findDuplicateStudent,
  formatFileSize,
  formatStructuredNotification,
  formatVietnameseDayDate,
  generateStudentCredentials,
  getMondayOfDate,
  getVisibleAnnouncements,
  getVisibleClassesForUser,
  getVisibleStudentsForUser,
  inferRolesFromStaff,
  isSafeExternalUrl,
  isSafeImageUrl,
  parseClassStudentsExcelRows,
  parseStaffExcelRows,
  parseStaffJsonData,
  parseWeeklyScheduleExcelRows,
  removeCampusAndReassign,
  resolveModuleNotificationCategory,
  resolvePermissions,
  resolveTaskDomainScope,
  scopeSchoolStateForAccess,
  summarizeWeeklySchedule,
  syncUsersWithStaff,
  validateCampusName,
  validatePasswordChange,
  validateReadReceiptSubmission,
} from './schoolLogic';
import type {
  Announcement,
  AnnouncementReadReceipt,
  AssetItem,
  Campus,
  ProfessionalTeam,
  ScheduleEvent,
  SchoolClass,
  StaffMember,
  Student,
  TaskItem,
  UserProfile,
} from '../types/school';

const sampleUsers: UserProfile[] = [
  {
    id: 'u1',
    uid: 'u1',
    email: 'hieutruong@hoainhon.edu.vn',
    fullName: 'Nguyễn Văn Minh',
    title: 'Hiệu trưởng – Bí thư Đảng ủy',
    department: 'Ban giám hiệu',
    roles: ['principal', 'party_secretary'],
    isPartyMember: true,
    status: 'active',
    schoolId: 'TH_HOAINHON',
    schoolYear: '2026-2027',
    createdBy: 'u1',
    createdAt: '2026-09-01T07:00:00Z',
  },
  {
    id: 'u2',
    uid: 'u2',
    email: 'gv1@hoainhon.edu.vn',
    fullName: 'Trần Thị Hoa',
    title: 'Tổ trưởng CM 1 – Bí thư Chi bộ 1',
    department: 'Tổ chuyên môn 1',
    roles: ['team_leader', 'branch_secretary'],
    isPartyMember: true,
    status: 'active',
    schoolId: 'TH_HOAINHON',
    schoolYear: '2026-2027',
    createdBy: 'u1',
    createdAt: '2026-09-01T07:00:00Z',
  },
  {
    id: 'u3',
    uid: 'u3',
    email: 'gv2@hoainhon.edu.vn',
    fullName: 'Lê Hoàng Nam',
    title: 'Giáo viên',
    department: 'Tổ chuyên môn 2',
    roles: ['teacher'],
    isPartyMember: false,
    status: 'active',
    schoolId: 'TH_HOAINHON',
    schoolYear: '2026-2027',
    createdBy: 'u1',
    createdAt: '2026-09-01T07:00:00Z',
  },
];

const sampleAnnouncement: Announcement = {
  id: 'ann-1',
  code: 'TB-CM-01',
  category: 'professional',
  title: 'Kế hoạch thao giảng học kỳ I',
  summary: 'Tổ chức thao giảng cấp trường tháng 12.',
  content: 'Nội dung chi tiết kế hoạch thao giảng.',
  targetScope: 'Toàn thể CBGVNV',
  recipientUserIds: ['u1', 'u2', 'u3'],
  priority: 'Cao',
  version: 2,
  versions: [],
  authorName: 'Nguyễn Văn Minh',
  authorDepartment: 'Ban giám hiệu',
  status: 'published',
  schoolYear: '2026-2027',
  schoolId: 'TH_HOAINHON',
  createdBy: 'u1',
  createdAt: '2026-12-01T08:00:00Z',
};

test('read receipt stats deduplicate users and strictly scope to current version', () => {
  const receipts: AnnouncementReadReceipt[] = [
    // Version 1 receipt (old version - must NOT count for version 2)
    {
      id: 'r-old',
      announcementId: 'ann-1',
      announcementVersion: 1,
      userId: 'u3',
      fullName: 'Lê Hoàng Nam',
      department: 'Tổ chuyên môn 2',
      confirmedAt: '2026-12-01T09:00:00Z',
      schoolId: 'TH_HOAINHON',
    },
    // Version 2 receipt for u1
    {
      id: 'r-v2-1',
      announcementId: 'ann-1',
      announcementVersion: 2,
      userId: 'u1',
      fullName: 'Nguyễn Văn Minh',
      department: 'Ban giám hiệu',
      confirmedAt: '2026-12-02T09:00:00Z',
      schoolId: 'TH_HOAINHON',
    },
    // Duplicate version 2 receipt for u1 (must NOT double count)
    {
      id: 'r-v2-dup',
      announcementId: 'ann-1',
      announcementVersion: 2,
      userId: 'u1',
      fullName: 'Nguyễn Văn Minh',
      department: 'Ban giám hiệu',
      confirmedAt: '2026-12-02T09:05:00Z',
      schoolId: 'TH_HOAINHON',
    },
  ];

  const stats = computeAnnouncementReadStats(sampleAnnouncement, sampleUsers, receipts);
  assert.equal(stats.totalRecipients, 3);
  assert.equal(stats.readCount, 1);
  assert.equal(stats.unreadCount, 2);
  assert.equal(stats.readCount + stats.unreadCount, stats.totalRecipients);
  assert.equal(stats.readPercent, 33.3);
  assert.equal(stats.unreadPercent, 66.7);
  assert.deepEqual(
    stats.unreadUsers.map((u) => u.userId),
    ['u2', 'u3']
  );
});

test('read receipt submission enforces explicit checkbox, self-only confirmation, and no duplicates', () => {
  const noCheck = validateReadReceiptSubmission({
    actingUserId: 'u3',
    targetUserId: 'u3',
    announcement: sampleAnnouncement,
    existingReceipts: [],
    checkboxChecked: false,
  });
  assert.equal(noCheck.ok, false);

  const proxyAttempt = validateReadReceiptSubmission({
    actingUserId: 'u1',
    targetUserId: 'u3',
    announcement: sampleAnnouncement,
    existingReceipts: [],
    checkboxChecked: true,
  });
  assert.equal(proxyAttempt.ok, false);

  const validConfirm = validateReadReceiptSubmission({
    actingUserId: 'u3',
    targetUserId: 'u3',
    announcement: sampleAnnouncement,
    existingReceipts: [],
    checkboxChecked: true,
  });
  assert.equal(validConfirm.ok, true);

  const duplicateConfirm = validateReadReceiptSubmission({
    actingUserId: 'u3',
    targetUserId: 'u3',
    announcement: sampleAnnouncement,
    existingReceipts: [
      {
        id: 'r3',
        announcementId: 'ann-1',
        announcementVersion: 2,
        userId: 'u3',
        fullName: 'Lê Hoàng Nam',
        department: 'Tổ chuyên môn 2',
        confirmedAt: '2026-12-02T10:00:00Z',
        schoolId: 'TH_HOAINHON',
      },
    ],
    checkboxChecked: true,
  });
  assert.equal(duplicateConfirm.ok, false);
});

test('Party announcements are strictly hidden from non-Party accounts', () => {
  const partyAnn: Announcement = {
    ...sampleAnnouncement,
    id: 'ann-party',
    category: 'party',
    title: 'Nghị quyết chi bộ tháng 12',
    recipientUserIds: ['u1', 'u2', 'u3'],
  };

  const teacherVisible = getVisibleAnnouncements([sampleAnnouncement, partyAnn], sampleUsers[2]);
  assert.equal(teacherVisible.length, 1);
  assert.equal(teacherVisible[0].id, 'ann-1');

  const partyMemberVisible = getVisibleAnnouncements([sampleAnnouncement, partyAnn], sampleUsers[1]);
  assert.equal(partyMemberVisible.length, 2);

  // Party stats must exclude non-party user u3 even if accidentally listed
  const partyStats = computeAnnouncementReadStats(partyAnn, sampleUsers, []);
  assert.equal(partyStats.totalRecipients, 2);
});

test('Multi-role RBAC resolves independent combined permissions', () => {
  const comboPerms = resolvePermissions(sampleUsers[1]); // team_leader + branch_secretary
  assert.equal(comboPerms.canAccessParty, true);
  assert.equal(comboPerms.canManageParty, true);
  assert.equal(comboPerms.canPublishCategory('professional'), true);
  assert.equal(comboPerms.canPublishCategory('party'), true);
  assert.equal(comboPerms.isLeadership, false);

  const teacherPerms = resolvePermissions(sampleUsers[2]);
  assert.equal(teacherPerms.canAccessParty, false);
  assert.equal(teacherPerms.canPublishAnnouncement, false);
});

test('Duplicate student check catches duplicate code and duplicate identity', () => {
  const existing: Student[] = [
    {
      id: 'st-1',
      studentCode: 'HS26001',
      fullName: 'Nguyễn Minh An',
      dob: '2018-05-12',
      gender: 'Nam',
      ethnicity: 'Kinh',
      address: 'Phường Hoài Nhơn',
      parentName: 'Nguyễn Văn Bình',
      parentPhone: '0912345678',
      classId: 'c-1a',
      className: '1A',
      grade: 1,
      campusId: 'cp-main',
      campusName: 'Điểm trường chính',
      schoolYear: '2026-2027',
      studyStatus: 'Đang học',
      isDisability: false,
      isPolicyStudent: false,
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
      createdAt: '2026-09-01T07:00:00Z',
    },
  ];

  assert.ok(
    findDuplicateStudent(
      { studentCode: 'hs26001', fullName: 'Khác tên', dob: '2019-01-01', className: '1B' },
      existing
    )
  );
  assert.ok(
    findDuplicateStudent(
      { studentCode: 'HS99999', fullName: 'nguyễn minh an', dob: '2018-05-12', className: '1A' },
      existing
    )
  );
  assert.equal(
    findDuplicateStudent(
      { studentCode: 'HS26002', fullName: 'Trần Bảo Châu', dob: '2018-06-01', className: '1A' },
      existing
    ),
    undefined
  );
});

test('External URL validation only permits HTTPS URLs', () => {
  assert.equal(isSafeExternalUrl('https://c-lex.moj.gov.vn/'), true);
  assert.equal(isSafeExternalUrl('https://moet.gov.vn/'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('http://insecure.example.com'), false);
});

test('Campus validation rejects empty and duplicate names case-insensitively', () => {
  const campuses: Campus[] = [
    {
      id: 'cp-main',
      code: 'DTC',
      name: 'Điểm trường chính',
      address: 'Hoài Nhơn',
      isMain: true,
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
  ];
  assert.equal(validateCampusName('   ', campuses).ok, false);
  assert.equal(validateCampusName('điểm trường chính', campuses).ok, false);
  assert.equal(validateCampusName('Điểm trường chính', campuses, 'cp-main').ok, true);
  assert.equal(validateCampusName('Điểm trường số 4', campuses).ok, true);
});

test('Deleting a campus blocks deleting the last campus and reassigns linked records safely', () => {
  const campuses: Campus[] = [
    {
      id: 'cp-main',
      code: 'DTC',
      name: 'Điểm trường chính',
      address: 'Khu phố 1',
      isMain: true,
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
    {
      id: 'cp-3',
      code: 'DT3',
      name: 'Điểm trường số 3',
      address: 'Khu phố 5',
      isMain: false,
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
  ];
  const classes: SchoolClass[] = [
    {
      id: 'cl-4b',
      name: '4B',
      grade: 4,
      campusId: 'cp-3',
      campusName: 'Điểm trường số 3',
      homeroomTeacherId: 'st-1',
      homeroomTeacherName: 'GV A',
      schoolYear: '2026-2027',
      capacity: 35,
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
  ];
  const students: Student[] = [
    {
      id: 'st-9',
      studentCode: 'HN26009',
      fullName: 'Ngô Tấn Phát',
      dob: '2017-08-25',
      gender: 'Nam',
      ethnicity: 'Gia Rai',
      address: 'Hoài Nhơn',
      parentName: 'Ngô Minh Hải',
      parentPhone: '0912345009',
      classId: 'cl-4b',
      className: '4B',
      grade: 4,
      campusId: 'cp-3',
      campusName: 'Điểm trường số 3',
      schoolYear: '2026-2027',
      studyStatus: 'Đang học',
      isDisability: false,
      isPolicyStudent: false,
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
      createdAt: '2026-09-01T07:00:00Z',
    },
  ];
  const assets: AssetItem[] = [
    {
      id: 'as-3',
      assetCode: 'TB-03',
      name: 'Bảng tương tác',
      category: 'Thiết bị dạy học',
      location: 'Phòng 4B',
      campusId: 'cp-3',
      campusName: 'Điểm trường số 3',
      quantity: 1,
      condition: 'Tốt',
      maintenanceNote: '',
      lastCheckedDate: '2026-12-01',
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
  ];

  // Cannot delete when only 1 campus exists
  const singleRes = removeCampusAndReassign({
    campusId: 'cp-main',
    campuses: [campuses[0]],
    classes: [],
    students: [],
    assets: [],
  });
  assert.equal(singleRes.ok, false);

  // Deleting cp-3 reassigns linked class, student, and asset to cp-main
  const delRes = removeCampusAndReassign({
    campusId: 'cp-3',
    targetCampusId: 'cp-main',
    campuses,
    classes,
    students,
    assets,
  });
  assert.equal(delRes.ok, true);
  assert.equal(delRes.campuses?.length, 1);
  assert.equal(delRes.classes?.[0].campusId, 'cp-main');
  assert.equal(delRes.classes?.[0].campusName, 'Điểm trường chính');
  assert.equal(delRes.students?.[0].campusId, 'cp-main');
  assert.equal(delRes.assets?.[0].campusId, 'cp-main');
  assert.deepEqual(delRes.reassignedCounts, { classes: 1, students: 1, assets: 1 });
});

test('formatVietnameseDayDate converts ISO dates accurately without UTC shift', () => {
  assert.deepEqual(formatVietnameseDayDate('2026-12-21'), {
    dayOfWeek: 'Thứ Hai',
    formattedDate: '21/12/2026',
    display: 'Thứ Hai, 21/12/2026',
  });
  assert.deepEqual(formatVietnameseDayDate('2026-12-25'), {
    dayOfWeek: 'Thứ Sáu',
    formattedDate: '25/12/2026',
    display: 'Thứ Sáu, 25/12/2026',
  });
  assert.deepEqual(formatVietnameseDayDate('2026-12-27'), {
    dayOfWeek: 'Chủ Nhật',
    formattedDate: '27/12/2026',
    display: 'Chủ Nhật, 27/12/2026',
  });
});

test('summarizeWeeklySchedule filters by week, status, search and enforces Party isolation', () => {
  const sampleSchedules: ScheduleEvent[] = [
    {
      id: 's1',
      title: 'Giao ban đầu tuần',
      scheduleType: 'Lịch công tác tuần',
      weekNumber: 17,
      weekLabel: 'Tuần 17 (21/12 – 27/12/2026)',
      date: '2026-12-21',
      timeRange: '07:30 – 08:30',
      location: 'Phòng Hội đồng',
      participants: 'BGH, 6 Tổ trưởng',
      hostName: 'Nguyễn Trung Lập',
      assigneeName: 'Nguyễn Trung Lập',
      workStatus: 'Đã xử lý',
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
    {
      id: 's2',
      title: 'Kiểm tra hồ sơ chuyên môn',
      scheduleType: 'Lịch công tác tuần',
      weekNumber: 17,
      weekLabel: 'Tuần 17 (21/12 – 27/12/2026)',
      date: '2026-12-23',
      timeRange: '14:00 – 16:00',
      location: 'Phòng Chuyên môn',
      participants: 'Các Tổ trưởng',
      hostName: 'Trần Thị Bích Hạnh',
      assigneeName: 'Trần Thị Bích Hạnh',
      workStatus: 'Chờ xử lý',
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
    {
      id: 's3',
      title: 'Họp Đảng ủy cuối năm',
      scheduleType: 'Lịch sinh hoạt Đảng',
      weekNumber: 17,
      weekLabel: 'Tuần 17 (21/12 – 27/12/2026)',
      date: '2026-12-24',
      timeRange: '15:30 – 17:00',
      location: 'Phòng họp Đảng ủy',
      participants: 'Đảng ủy',
      hostName: 'Nguyễn Trung Lập',
      assigneeName: 'Nguyễn Trung Lập',
      workStatus: 'Chưa xử lý',
      isPartyOnly: true,
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
    {
      id: 's4',
      title: 'Hội thi Hùng biện Tiếng Anh',
      scheduleType: 'Lịch công tác tuần',
      weekNumber: 18,
      weekLabel: 'Tuần 18 (28/12/2026 – 03/01/2027)',
      date: '2026-12-30',
      timeRange: '07:30 – 10:30',
      location: 'Sân trường chính',
      participants: 'GV & HS khối 3-5',
      hostName: 'Trần Thị Bích Hạnh',
      assigneeName: 'Tổ Chuyên môn 5',
      workStatus: 'Chưa xử lý',
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
  ];

  // Non-Party user in Tuần 17 must NOT see s3
  const nonPartyW17 = summarizeWeeklySchedule(sampleSchedules, {
    weekLabel: 'Tuần 17 (21/12 – 27/12/2026)',
    canAccessParty: false,
  });
  assert.equal(nonPartyW17.counts.total, 2);
  assert.equal(nonPartyW17.counts.done, 1);
  assert.equal(nonPartyW17.counts.waiting, 1);
  assert.equal(nonPartyW17.counts.unprocessed, 0);
  assert.deepEqual(
    nonPartyW17.items.map((x) => x.id),
    ['s1', 's2']
  );

  // Party user in Tuần 17 sees all 3 statuses accurately
  const partyW17 = summarizeWeeklySchedule(sampleSchedules, {
    weekLabel: 'Tuần 17 (21/12 – 27/12/2026)',
    status: 'Chưa xử lý',
    canAccessParty: true,
  });
  assert.equal(partyW17.counts.total, 3);
  assert.equal(partyW17.counts.unprocessed, 1);
  assert.deepEqual(
    partyW17.items.map((x) => x.id),
    ['s3']
  );

  // Search across all weeks finds s4
  const searchRes = summarizeWeeklySchedule(sampleSchedules, {
    weekLabel: 'ALL',
    search: 'hùng biện',
    canAccessParty: true,
  });
  assert.deepEqual(
    searchRes.items.map((x) => x.id),
    ['s4']
  );
});

test('Weekly schedule RBAC restricts create/edit/delete to Principal and status updates to Principal or assigned user', () => {
  const principalPerms = resolvePermissions(sampleUsers[0]); // principal
  const teamLeaderPerms = resolvePermissions(sampleUsers[1]); // team_leader (not principal)
  const teacherPerms = resolvePermissions(sampleUsers[2]); // teacher

  assert.equal(principalPerms.canManageWeeklySchedule, true);
  assert.equal(teamLeaderPerms.canManageWeeklySchedule, false);
  assert.equal(teacherPerms.canManageWeeklySchedule, false);

  const taskAssignedToTeacher: ScheduleEvent = {
    id: 'ws-1',
    title: 'Chuẩn bị học liệu STEM lớp 2',
    scheduleType: 'Lịch công tác tuần',
    weekNumber: 17,
    date: '2026-12-22',
    session: 'Sáng',
    timeRange: '08:00 – 10:00',
    location: 'Phòng 2A',
    participants: 'Lê Hoàng Nam',
    hostName: 'Lê Hoàng Nam',
    assigneeName: 'Lê Hoàng Nam',
    assigneeUserId: 'u3',
    workStatus: 'Chưa xử lý',
    schoolYear: '2026-2027',
    schoolId: 'TH_HOAINHON',
    status: 'active',
    createdBy: 'u1',
  };

  // Principal can update any task status
  assert.equal(canUserUpdateWeeklyScheduleStatus(sampleUsers[0], taskAssignedToTeacher), true);
  // Assigned teacher (u3) CAN update status
  assert.equal(canUserUpdateWeeklyScheduleStatus(sampleUsers[2], taskAssignedToTeacher), true);
  // Unassigned team leader (u2) CANNOT update status
  assert.equal(canUserUpdateWeeklyScheduleStatus(sampleUsers[1], taskAssignedToTeacher), false);
});

test('buildWeeklyScheduleGrid produces full 7-day Monday-Sunday Sáng/Chiều structure', () => {
  assert.equal(getMondayOfDate('2026-12-24'), '2026-12-21');
  assert.equal(getMondayOfDate('2026-12-27'), '2026-12-21');

  const events: ScheduleEvent[] = [
    {
      id: 'g1',
      title: 'Giao ban đầu tuần',
      scheduleType: 'Lịch công tác tuần',
      date: '2026-12-21',
      session: 'Sáng',
      timeRange: '07:30 – 08:30',
      location: 'Phòng Hội đồng',
      participants: 'BGH',
      hostName: 'Nguyễn Văn Minh',
      assigneeName: 'Nguyễn Văn Minh',
      assigneeUserId: 'u1',
      workStatus: 'Đã xử lý',
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
    {
      id: 'g2',
      title: 'Sinh hoạt chuyên đề chiều thứ Hai',
      scheduleType: 'Lịch công tác tuần',
      date: '2026-12-21',
      session: 'Chiều',
      timeRange: '14:00 – 16:00',
      location: 'Phòng 1A',
      participants: 'Tổ 1',
      hostName: 'Trần Thị Hoa',
      assigneeName: 'Trần Thị Hoa',
      assigneeUserId: 'u2',
      workStatus: 'Chờ xử lý',
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
  ];

  const grid = buildWeeklyScheduleGrid(events, '2026-12-21', {
    currentUser: sampleUsers[1],
    canAccessParty: true,
  });
  assert.equal(grid.days.length, 7);
  assert.equal(grid.days[0].shortDay, 'Hai');
  assert.equal(grid.days[0].formattedDate, '21/12/2026');
  assert.equal(grid.days[6].shortDay, 'Chủ nhật');
  assert.equal(grid.days[6].formattedDate, '27/12/2026');
  assert.equal(grid.days[0].sang.length, 1);
  assert.equal(grid.days[0].chieu.length, 1);
  assert.equal(grid.counts.total, 2);
  assert.equal(grid.counts.done, 1);
  assert.equal(grid.counts.waiting, 1);
  assert.equal(grid.counts.assignedToMe, 1);
});

test('parseWeeklyScheduleExcelRows parses dd/MM/yyyy, merged empty dates for Chiều, status normalization, and user matching', () => {
  const rows = [
    {
      'Tuần': '17',
      'Thứ/ngày': 'Hai 21/12/2026',
      'Buổi': 'Sáng',
      'Nội dung công việc': 'Chào cờ đầu tuần và triển khai kế hoạch tuần 17',
      'Người thực hiện': 'Nguyễn Văn Minh',
      'Trạng thái': 'Đã xử lý',
    },
    {
      'Tuần': '',
      'Thứ/ngày': '', // Blank merged cell in Excel -> inherits 2026-12-21
      'Buổi': 'Chiều',
      'Nội dung công việc': 'Kiểm tra hồ sơ sổ sách Tổ chuyên môn 2',
      'Người thực hiện': 'Lê Hoàng Nam',
      'Trạng thái': 'Chờ xử lý',
    },
    {
      'Tuần': '17',
      'Thứ/ngày': '22/12/2026',
      'Buổi': 'Sáng',
      'Nội dung công việc': '', // Blank row should be skipped
      'Người thực hiện': '',
      'Trạng thái': '',
    },
  ];

  const parsed = parseWeeklyScheduleExcelRows(rows, {
    defaultWeekNumber: 17,
    defaultWeekStartDate: '2026-12-21',
    users: sampleUsers,
    schoolYear: '2026-2027',
  });

  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.skipped, 1);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.items[0].date, '2026-12-21');
  assert.equal(parsed.items[0].session, 'Sáng');
  assert.equal(parsed.items[0].assigneeUserId, 'u1');
  assert.equal(parsed.items[0].workStatus, 'Đã xử lý');
  assert.equal(parsed.items[1].date, '2026-12-21');
  assert.equal(parsed.items[1].session, 'Chiều');
  assert.equal(parsed.items[1].assigneeUserId, 'u3');
  assert.equal(parsed.items[1].workStatus, 'Chờ xử lý');
});

test('GVCN only sees their own homeroom classes and students while Admin sees all', () => {
  const classes: SchoolClass[] = [
    {
      id: 'cl-1a',
      name: '1A',
      grade: 1,
      campusId: 'cp-main',
      campusName: 'Điểm trường chính',
      homeroomTeacherId: 'st-2',
      homeroomTeacherUserId: 'u2',
      homeroomTeacherName: 'Trần Thị Hoa',
      schoolYear: '2026-2027',
      capacity: 35,
      isLocked: true,
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
    {
      id: 'cl-2a',
      name: '2A',
      grade: 2,
      campusId: 'cp-main',
      campusName: 'Điểm trường chính',
      homeroomTeacherId: 'st-3',
      homeroomTeacherUserId: 'u3',
      homeroomTeacherName: 'Lê Hoàng Nam',
      schoolYear: '2026-2027',
      capacity: 35,
      isLocked: false,
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
  ];
  const students: Student[] = [
    {
      id: 's1',
      studentCode: 'HN26001',
      fullName: 'Bé An',
      dob: '2020-03-14',
      gender: 'Nam',
      ethnicity: 'Kinh',
      address: 'Hoài Nhơn',
      parentName: 'PH An',
      parentPhone: '0911111111',
      classId: 'cl-1a',
      className: '1A',
      grade: 1,
      campusId: 'cp-main',
      campusName: 'Điểm trường chính',
      schoolYear: '2026-2027',
      studyStatus: 'Đang học',
      isDisability: false,
      isPolicyStudent: false,
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
      createdAt: '2026-09-01T07:00:00Z',
    },
    {
      id: 's2',
      studentCode: 'HN26002',
      fullName: 'Bé Bình',
      dob: '2019-05-10',
      gender: 'Nữ',
      ethnicity: 'Kinh',
      address: 'Hoài Nhơn',
      parentName: 'PH Bình',
      parentPhone: '0922222222',
      classId: 'cl-2a',
      className: '2A',
      grade: 2,
      campusId: 'cp-main',
      campusName: 'Điểm trường chính',
      schoolYear: '2026-2027',
      studyStatus: 'Đang học',
      isDisability: false,
      isPolicyStudent: false,
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
      createdAt: '2026-09-01T07:00:00Z',
    },
  ];

  // Principal/Admin (u1) sees all classes and students
  assert.equal(getVisibleClassesForUser(classes, sampleUsers[0]).length, 2);
  assert.equal(getVisibleStudentsForUser(students, classes, sampleUsers[0]).length, 2);

  // GVCN u2 only sees class 1A and student s1
  assert.deepEqual(
    getVisibleClassesForUser(classes, sampleUsers[1]).map((c) => c.id),
    ['cl-1a']
  );
  assert.deepEqual(
    getVisibleStudentsForUser(students, classes, sampleUsers[1]).map((s) => s.id),
    ['s1']
  );

  // GVCN u3 only sees class 2A and student s2
  assert.deepEqual(
    getVisibleClassesForUser(classes, sampleUsers[2]).map((c) => c.id),
    ['cl-2a']
  );
  assert.deepEqual(
    getVisibleStudentsForUser(students, classes, sampleUsers[2]).map((s) => s.id),
    ['s2']
  );
});

test('Class lock blocks GVCN from editing roster while still allowing weekly attendance & comments', () => {
  const lockedClass: SchoolClass = {
    id: 'cl-1a',
    name: '1A',
    grade: 1,
    campusId: 'cp-main',
    campusName: 'Điểm trường chính',
    homeroomTeacherId: 'st-2',
    homeroomTeacherUserId: 'u2',
    homeroomTeacherName: 'Trần Thị Hoa',
    schoolYear: '2026-2027',
    capacity: 35,
    isLocked: true,
    schoolId: 'TH_HOAINHON',
    status: 'active',
    createdBy: 'u1',
  };
  const unlockedClass: SchoolClass = {
    ...lockedClass,
    id: 'cl-2a',
    name: '2A',
    homeroomTeacherUserId: 'u3',
    homeroomTeacherName: 'Lê Hoàng Nam',
    isLocked: false,
  };

  // Locked class: GVCN u2 CANNOT edit roster, CAN still enter weekly attendance/comments
  assert.equal(canUserEditClassRoster(sampleUsers[1], lockedClass), false);
  assert.equal(canUserManageWeeklyTracking(sampleUsers[1], lockedClass), true);

  // Locked class: School leadership (u1) CAN still manage roster & unlock
  assert.equal(canUserEditClassRoster(sampleUsers[0], lockedClass), true);

  // Unlocked class: Assigned GVCN u3 CAN edit roster & weekly tracking, unrelated u2 CANNOT
  assert.equal(canUserEditClassRoster(sampleUsers[2], unlockedClass), true);
  assert.equal(canUserEditClassRoster(sampleUsers[1], unlockedClass), false);
  assert.equal(canUserManageWeeklyTracking(sampleUsers[1], unlockedClass), false);
});

test('Student credentials generator and class Excel import assign unique login accounts', () => {
  const cred = generateStudentCredentials('HN26001', '2020-03-14');
  assert.equal(cred.accountUsername, 'hs.hn26001');
  assert.ok(cred.accountPassword.length >= 6);

  const targetClass: SchoolClass = {
    id: 'cl-2a',
    name: '2A',
    grade: 2,
    campusId: 'cp-main',
    campusName: 'Điểm trường chính',
    homeroomTeacherId: 'st-3',
    homeroomTeacherUserId: 'u3',
    homeroomTeacherName: 'Lê Hoàng Nam',
    schoolYear: '2026-2027',
    capacity: 35,
    isLocked: false,
    schoolId: 'TH_HOAINHON',
    status: 'active',
    createdBy: 'u1',
  };

  const parsed = parseClassStudentsExcelRows(
    [
      {
        'Mã học sinh': 'HN26201',
        'Họ và tên': 'Nguyễn Gia Bảo',
        'Ngày sinh': '15/04/2019',
        'Giới tính': 'Nam',
        'Dân tộc': 'Kinh',
        'Phụ huynh': 'Nguyễn Văn Cường',
        'Số điện thoại': '0987654321',
      },
      {
        'Mã học sinh': 'HN26202',
        'Họ và tên': 'Trần Minh Thư',
        'Ngày sinh': '2019-08-20',
        'Giới tính': 'Nữ',
        'Tài khoản': 'hs.minhthu2a',
        'Mật khẩu': 'Thu@2026',
      },
      {
        'Họ và tên': '', // blank row skipped
      },
    ],
    targetClass,
    '2026-2027'
  );

  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.skipped, 1);
  assert.equal(parsed.items[0].classId, 'cl-2a');
  assert.equal(parsed.items[0].dob, '2019-04-15');
  assert.equal(parsed.items[0].accountUsername, 'hs.hn26201');
  assert.ok(parsed.items[0].accountPassword.startsWith('HN@'));
  assert.equal(parsed.items[1].accountUsername, 'hs.minhthu2a');
  assert.equal(parsed.items[1].accountPassword, 'Thu@2026');
});

test('School weeks list aligns Tuần 17 with 21/12/2026 – 27/12/2026 and attendance summary counts accurately', () => {
  const weeks = buildSchoolWeeksList();
  assert.equal(weeks.length, 35);
  const w17 = weeks.find((w) => w.weekNumber === 17);
  assert.ok(w17);
  assert.equal(w17.startDate, '2026-12-21');
  assert.equal(w17.endDate, '2026-12-27');
  assert.equal(w17.label, 'Tuần 17 (21/12/2026 – 27/12/2026)');

  const summary = computeWeeklyAttendanceSummary({
    mon: 'C',
    tue: 'P',
    wed: 'C',
    thu: 'M',
    fri: 'K',
  });
  assert.deepEqual(summary, { present: 2, excused: 1, unexcused: 1, late: 1 });
});

test('computeSystemOverviewStats calculates live counts across School, Professional, and Party pillars with RBAC', () => {
  const staff: StaffMember[] = [
    {
      id: 'st-1',
      staffCode: 'CB01',
      fullName: 'Nguyễn Văn Minh',
      dob: '1980-01-01',
      gender: 'Nam',
      position: 'Hiệu trưởng',
      staffType: 'Cán bộ quản lý',
      teamId: 'tm-vp',
      teamName: 'Tổ Văn phòng',
      subject: 'Quản lý',
      qualification: 'Đại học',
      phone: '0901',
      email: 'ht@hoainhon.edu.vn',
      joinDate: '2010-09-01',
      workStatus: 'Đang công tác',
      isPartyMember: true,
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
  ];
  const assets: AssetItem[] = [
    {
      id: 'a1',
      assetCode: 'TS01',
      name: 'Máy chiếu',
      category: 'Máy chiếu',
      campusId: 'cp-main',
      campusName: 'Điểm chính',
      location: '1A',
      quantity: 1,
      condition: 'Hư hỏng',
      maintenanceNote: 'Hỏng đèn',
      lastCheckedDate: '2026-12-01',
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
    {
      id: 'a2',
      assetCode: 'TS02',
      name: 'Tivi 65 inch',
      category: 'Tivi',
      campusId: 'cp-main',
      campusName: 'Điểm chính',
      location: '2A',
      quantity: 1,
      condition: 'Tốt',
      maintenanceNote: '',
      lastCheckedDate: '2026-12-01',
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
  ];
  const tasks: TaskItem[] = [
    {
      id: 't1',
      title: 'Kiểm kê tài sản',
      description: '',
      assigneeName: 'VP',
      assigneeDepartment: 'Tổ Văn phòng',
      targetType: 'Tổ Văn phòng',
      domainScope: 'school',
      dueDate: '2026-12-25',
      progress: 40,
      taskStatus: 'Đang thực hiện',
      comments: [],
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
      createdAt: '2026-12-01',
    },
    {
      id: 't2',
      title: 'Tổ chức thao giảng STEM',
      description: '',
      assigneeName: 'Tổ 1',
      assigneeDepartment: 'Tổ chuyên môn 1',
      targetType: 'Tổ chuyên môn',
      dueDate: '2026-12-26',
      progress: 100,
      taskStatus: 'Hoàn thành',
      comments: [],
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
      createdAt: '2026-12-01',
    },
    {
      id: 't3',
      title: 'Tổng kết công tác Chi bộ tháng 12',
      description: '',
      assigneeName: 'Chi bộ 1',
      assigneeDepartment: 'Đảng ủy',
      targetType: 'Ban giám hiệu',
      domainScope: 'party',
      dueDate: '2026-12-28',
      progress: 50,
      taskStatus: 'Đang thực hiện',
      comments: [],
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
      createdAt: '2026-12-01',
    },
  ];

  assert.equal(resolveTaskDomainScope(tasks[0]), 'school');
  assert.equal(resolveTaskDomainScope(tasks[1]), 'professional');
  assert.equal(resolveTaskDomainScope(tasks[2]), 'party');

  const withParty = computeSystemOverviewStats(
    { staff, classes: [], students: [], assets, tasks },
    true
  );
  assert.equal(withParty.school.staffCount, 1);
  assert.equal(withParty.school.assetsNeedRepair, 1);
  assert.equal(withParty.school.assetsTotal, 2);
  assert.equal(withParty.school.tasksIncomplete, 1);
  assert.equal(withParty.professional.tasksCompleted, 1);
  assert.equal(withParty.party.tasksIncomplete, 1);

  // Non-party users must receive 0 party task stats
  const withoutParty = computeSystemOverviewStats(
    { staff, classes: [], students: [], assets, tasks },
    false
  );
  assert.equal(withoutParty.party.tasksIncomplete, 0);
  assert.equal(withoutParty.party.tasksCompleted, 0);
});

test('computeAggregateReadStats and isSafeImageUrl enforce accurate tracking and safe URLs', () => {
  const agg = computeAggregateReadStats(
    [sampleAnnouncement],
    sampleUsers,
    [
      {
        id: 'r-1',
        announcementId: 'ann-1',
        announcementVersion: 2,
        userId: 'u1',
        fullName: 'Nguyễn Văn Minh',
        department: 'Ban giám hiệu',
        confirmedAt: '2026-12-02T09:00:00Z',
        schoolId: 'TH_HOAINHON',
      },
    ]
  );
  assert.equal(agg.totalExpected, 3);
  assert.equal(agg.totalRead, 1);
  assert.equal(agg.totalUnread, 2);
  assert.equal(agg.latestReadCount, 1);
  assert.equal(agg.latestTotalRecipients, 3);

  assert.equal(isSafeImageUrl('/assets/school/activity-stem.jpg'), true);
  assert.equal(isSafeImageUrl('https://example.edu.vn/photo.jpg'), true);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl('/assets/../secret.txt'), false);
});

test('4-tier RBAC resolves Admin, BGH, Tổ trưởng, and Giáo viên permissions cleanly', () => {
  const adminUser: UserProfile = {
    ...sampleUsers[0],
    uid: 'u-adm',
    roles: ['system_admin'],
  };
  const adminPerms = resolvePermissions(adminUser);
  assert.equal(adminPerms.roleGroupLabel, 'Admin');
  assert.equal(adminPerms.canManageUsers, true);
  assert.equal(adminPerms.canDeleteRecords, true);
  assert.equal(adminPerms.canManageTeam('Tổ chuyên môn 2'), true);

  const leaderPerms = resolvePermissions(sampleUsers[1]); // Tổ chuyên môn 1
  assert.equal(leaderPerms.roleGroupLabel, 'Tổ trưởng');
  assert.equal(leaderPerms.canManageTeam('Tổ chuyên môn 1'), true);
  assert.equal(leaderPerms.canManageTeam('Tổ chuyên môn 2'), false);
  assert.equal(leaderPerms.canDeleteRecords, false);

  const teacherPerms = resolvePermissions(sampleUsers[2]);
  assert.equal(teacherPerms.roleGroupLabel, 'Giáo viên');
  assert.equal(teacherPerms.isTeacherOnly, true);
  assert.equal(teacherPerms.canManageAssets, false);
  assert.equal(teacherPerms.canManageGallery, false);
  assert.equal(teacherPerms.canManageTeam('Tổ chuyên môn 2'), false);
});

test('computeBellNotifications groups by department and drops badgeCount to 0 once all staff finish reading', () => {
  const schoolAnn: Announcement = {
    ...sampleAnnouncement,
    id: 'ann-school',
    category: 'school',
    title: 'Thông báo Nhà trường',
    issuedDate: '2026-12-20',
    version: 1,
    recipientUserIds: ['u1', 'u2', 'u3'],
  };
  const profAnn: Announcement = {
    ...sampleAnnouncement,
    id: 'ann-prof',
    category: 'professional',
    title: 'Thông báo Chuyên môn',
    issuedDate: '2026-12-19',
    version: 1,
    recipientUserIds: ['u1', 'u2', 'u3'],
  };
  const partyAnn: Announcement = {
    ...sampleAnnouncement,
    id: 'ann-party',
    category: 'party',
    title: 'Thông báo Đảng bộ',
    issuedDate: '2026-12-21',
    version: 1,
    recipientUserIds: ['u1', 'u2'],
  };

  // Initially nobody read -> Party member sees 3 pending, non-Party teacher sees 2 pending
  const initialParty = computeBellNotifications(
    [schoolAnn, profAnn, partyAnn],
    sampleUsers,
    [],
    sampleUsers[0]
  );
  assert.equal(initialParty.badgeCount, 3);
  assert.equal(initialParty.allStaffFinishedReading, false);
  assert.equal(initialParty.byDepartment.school.pendingCount, 1);
  assert.equal(initialParty.byDepartment.professional.pendingCount, 1);
  assert.equal(initialParty.byDepartment.party.pendingCount, 1);

  const initialTeacher = computeBellNotifications(
    [schoolAnn, profAnn, partyAnn],
    sampleUsers,
    [],
    sampleUsers[2]
  );
  assert.equal(initialTeacher.badgeCount, 2);
  assert.equal(initialTeacher.byDepartment.party.totalCount, 0);

  // When all 3 staff read schoolAnn, school department pendingCount becomes 0 and badge drops by 1
  const receiptsPartial: AnnouncementReadReceipt[] = ['u1', 'u2', 'u3'].map((uid, idx) => ({
    id: `rc-s-${idx}`,
    announcementId: 'ann-school',
    announcementVersion: 1,
    userId: uid,
    fullName: sampleUsers[idx].fullName,
    department: sampleUsers[idx].department,
    confirmedAt: '2026-12-20T09:00:00Z',
    schoolId: 'TH_HOAINHON',
  }));
  const afterSchoolRead = computeBellNotifications(
    [schoolAnn, profAnn, partyAnn],
    sampleUsers,
    receiptsPartial,
    sampleUsers[0]
  );
  assert.equal(afterSchoolRead.badgeCount, 2);
  assert.equal(afterSchoolRead.byDepartment.school.pendingCount, 0);
  assert.equal(afterSchoolRead.byDepartment.school.allStaffRead, true);

  // Once ALL assigned staff finish reading EVERY visible announcement, badgeCount is 0!
  const receiptsAll: AnnouncementReadReceipt[] = [
    ...receiptsPartial,
    ...['u1', 'u2', 'u3'].map((uid, idx) => ({
      id: `rc-p-${idx}`,
      announcementId: 'ann-prof',
      announcementVersion: 1,
      userId: uid,
      fullName: sampleUsers[idx].fullName,
      department: sampleUsers[idx].department,
      confirmedAt: '2026-12-20T10:00:00Z',
      schoolId: 'TH_HOAINHON',
    })),
    ...['u1', 'u2'].map((uid, idx) => ({
      id: `rc-d-${idx}`,
      announcementId: 'ann-party',
      announcementVersion: 1,
      userId: uid,
      fullName: sampleUsers[idx].fullName,
      department: sampleUsers[idx].department,
      confirmedAt: '2026-12-21T10:00:00Z',
      schoolId: 'TH_HOAINHON',
    })),
  ];
  const allReadParty = computeBellNotifications(
    [schoolAnn, profAnn, partyAnn],
    sampleUsers,
    receiptsAll,
    sampleUsers[0]
  );
  assert.equal(allReadParty.badgeCount, 0);
  assert.equal(allReadParty.allStaffFinishedReading, true);
  assert.equal(allReadParty.pendingAnnouncements.length, 0);
});

test('parseStaffExcelRows and parseStaffJsonData parse Vietnamese headers, resolve teams, and skip duplicates', () => {
  const teams: ProfessionalTeam[] = [
    {
      id: 'team-1',
      code: 'TCM1',
      name: 'Tổ Chuyên môn 1',
      leaderId: 'st-1',
      leaderName: 'A',
      description: '',
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
    {
      id: 'team-vp',
      code: 'TVP',
      name: 'Tổ Văn phòng',
      leaderId: 'st-2',
      leaderName: 'B',
      description: '',
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u1',
    },
  ];

  const existing = [{ staffCode: 'NS-001', email: 'existing@hoainhon.edu.vn' }];

  const excelRes = parseStaffExcelRows(
    [
      {
        'Mã NS': 'NS-001',
        'Họ và tên': 'Người Trùng Mã',
        Email: 'other@hoainhon.edu.vn',
      },
      {
        'Mã NS': 'NS-099',
        'Họ và tên': 'Phạm Minh Khoa',
        'Ngày sinh': '15/08/1992',
        'Giới tính': 'Nam',
        'Chức vụ': 'Kế toán trưởng',
        'Tổ chuyên môn': 'Văn phòng',
        'Môn giảng dạy': 'Tài chính kế toán',
        'Trình độ': 'Đại học Kế toán',
        'Điện thoại': '0987654321',
        Email: 'khoapm@hoainhon.edu.vn',
        'Đảng viên': 'Có',
      },
      {
        'Họ và tên': '',
      },
    ],
    { teams, existingStaff: existing, schoolYear: '2026-2027' }
  );

  assert.equal(excelRes.duplicates, 1);
  assert.equal(excelRes.skipped, 1);
  assert.equal(excelRes.items.length, 1);
  assert.equal(excelRes.items[0].staffCode, 'NS-099');
  assert.equal(excelRes.items[0].dob, '1992-08-15');
  assert.equal(excelRes.items[0].staffType, 'Nhân viên');
  assert.equal(excelRes.items[0].teamId, 'team-vp');
  assert.equal(excelRes.items[0].isPartyMember, true);

  const jsonRes = parseStaffJsonData(
    JSON.stringify({
      staff: [
        {
          staffCode: 'NS-100',
          fullName: 'Đặng Thị Lan',
          gender: 'Nữ',
          position: 'Giáo viên',
          teamName: 'Tổ Chuyên môn 1',
          email: 'landt@hoainhon.edu.vn',
        },
      ],
    }),
    { teams, existingStaff: existing, schoolYear: '2026-2027' }
  );
  assert.equal(jsonRes.ok, true);
  assert.equal(jsonRes.result?.items.length, 1);
  assert.equal(jsonRes.result?.items[0].fullName, 'Đặng Thị Lan');
  assert.equal(jsonRes.result?.items[0].teamId, 'team-1');

  const badJson = parseStaffJsonData('{invalid', {
    teams,
    existingStaff: existing,
    schoolYear: '2026-2027',
  });
  assert.equal(badJson.ok, false);
});

test('Section-scoped notifications strictly filter announcements per section and map modules accurately', () => {
  assert.equal(resolveModuleNotificationCategory('dashboard', true), 'ALL');
  assert.equal(resolveModuleNotificationCategory('staff', true), 'school');
  assert.equal(resolveModuleNotificationCategory('classes', false), 'school');
  assert.equal(resolveModuleNotificationCategory('teams', true), 'professional');
  assert.equal(resolveModuleNotificationCategory('party', true), 'party');
  assert.equal(resolveModuleNotificationCategory('party', false), 'school');
  assert.equal(resolveModuleNotificationCategory('documents', true), 'directive');
  assert.equal(resolveModuleNotificationCategory('portal', false), 'directive');

  const mixed: Announcement[] = [
    { ...sampleAnnouncement, id: 'a-school', category: 'school', title: 'TB Nhà trường' },
    { ...sampleAnnouncement, id: 'a-prof', category: 'professional', title: 'TB Chuyên môn' },
    { ...sampleAnnouncement, id: 'a-party', category: 'party', title: 'TB Đảng bộ' },
    { ...sampleAnnouncement, id: 'a-dir', category: 'directive', title: 'Công văn Sở' },
  ];

  assert.deepEqual(
    filterAnnouncementsBySection(mixed, 'school', sampleUsers[0]).map((a) => a.id),
    ['a-school']
  );
  assert.deepEqual(
    filterAnnouncementsBySection(mixed, 'professional', sampleUsers[0]).map((a) => a.id),
    ['a-prof']
  );
  assert.deepEqual(
    filterAnnouncementsBySection(mixed, 'directive', sampleUsers[0]).map((a) => a.id),
    ['a-dir']
  );
  assert.deepEqual(
    filterAnnouncementsBySection(mixed, 'party', sampleUsers[0]).map((a) => a.id),
    ['a-party']
  );
  // Non-party user cannot see party announcements even if requesting 'party'
  assert.deepEqual(filterAnnouncementsBySection(mixed, 'party', sampleUsers[2]), []);
});

test('syncUsersWithStaff maps admin to admin and provisions email login accounts for all staff', () => {
  const adminProfile: UserProfile = {
    ...sampleUsers[0],
    id: 'u-admin',
    uid: 'u-admin',
    username: 'admin',
    email: 'trunglapgv@gmail.com',
    staffId: 'st-01',
    roles: ['system_admin', 'principal', 'party_secretary'],
  };

  const staffList: StaffMember[] = [
    {
      id: 'st-01',
      staffCode: 'NS-001',
      fullName: 'Nguyễn Trung Lập',
      dob: '1978-04-12',
      gender: 'Nam',
      position: 'Hiệu trưởng',
      staffType: 'Cán bộ quản lý',
      teamId: 'team-6',
      teamName: 'TỔ VĂN PHÒNG',
      subject: 'QLGD',
      qualification: 'Thạc sĩ',
      phone: '0914',
      email: 'trunglapgv@gmail.com',
      joinDate: '2001-09-01',
      workStatus: 'Đang công tác',
      isPartyMember: true,
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u-admin',
    },
    {
      id: 'st-99',
      staffCode: 'NS-099',
      fullName: 'Nguyễn Thị Lan',
      dob: '1992-05-10',
      gender: 'Nữ',
      position: 'Tổ trưởng CM 1',
      staffType: 'Giáo viên',
      teamId: 'team-1',
      teamName: 'TỔ CHUYÊN MÔN 1',
      subject: 'Văn hóa',
      qualification: 'ĐH',
      phone: '0988',
      email: 'LanNT@HoaiNhon.edu.vn',
      joinDate: '2016-09-01',
      workStatus: 'Đang công tác',
      isPartyMember: true,
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u-admin',
    },
  ];

  const synced = syncUsersWithStaff([adminProfile], staffList, '2026-2027');
  assert.equal(synced.length, 2);
  assert.equal(synced[0].username, 'admin');
  assert.equal(synced[1].username, 'lannt@hoainhon.edu.vn');
  assert.equal(synced[1].email, 'LanNT@HoaiNhon.edu.vn');
  assert.equal(synced[1].isPartyMember, true);
  assert.ok(synced[1].roles.includes('team_leader'));
  assert.ok(synced[1].roles.includes('teacher'));
  assert.ok(synced[1].roles.includes('party_member'));

  assert.deepEqual(
    inferRolesFromStaff({ staffType: 'Nhân viên', position: 'Văn thư', isPartyMember: false }).sort(),
    ['clerk', 'staff_member']
  );
});

test('validatePasswordChange and scopeSchoolStateForAccess enforce password & Party security', () => {
  assert.equal(validatePasswordChange('', 'NewPass123', 'NewPass123').ok, false);
  assert.equal(validatePasswordChange('Hoainhon2026@', '12345', '12345').ok, false);
  assert.equal(validatePasswordChange('Hoainhon2026@', 'NewPass123', 'Different1').ok, false);
  assert.equal(validatePasswordChange('Hoainhon2026@', 'Hoainhon2026@', 'Hoainhon2026@').ok, false);
  assert.equal(validatePasswordChange('Hoainhon2026@', 'NewPass2026@', 'NewPass2026@').ok, true);

  const scoped = scopeSchoolStateForAccess(
    {
      users: sampleUsers,
      campuses: [],
      schoolYears: [],
      students: [],
      classes: [],
      studentWeeklyRecords: [],
      staff: [],
      teams: [],
      plans: [],
      teamMeetings: [],
      partyCommittee: {
        id: 'pc',
        name: 'Đảng bộ',
        term: '2025-2030',
        secretaryName: 'A',
        viceSecretaryName: 'B',
        committeeMembers: [],
        workProgram: '',
        partyScope: 'DANG_BO_TH_HOAINHON',
        schoolId: 'TH_HOAINHON',
        status: 'active',
        createdBy: 'u1',
      },
      partyBranches: [
        {
          id: 'pb-1',
          name: 'Chi bộ 1',
          secretaryName: 'A',
          viceSecretaryName: 'B',
          committeeMemberName: 'C',
          meetingSchedule: '',
          partyScope: 'DANG_BO_TH_HOAINHON',
          schoolId: 'TH_HOAINHON',
          status: 'active',
          createdBy: 'u1',
        },
      ],
      partyMembers: [],
      partyMeetings: [],
      tasks: [],
      assets: [],
      documents: [],
      schedules: [],
      activityPhotos: [
        {
          id: 'p1',
          title: 'Ảnh Đảng bộ',
          category: 'Đảng bộ',
          imageUrl: '/assets/school/a.jpg',
          description: '',
          eventDate: '2026-12-20',
          views: 1,
          uploadedByName: 'A',
          schoolYear: '2026-2027',
          schoolId: 'TH_HOAINHON',
          status: 'active',
          createdBy: 'u1',
          createdAt: '2026-12-20',
        },
        {
          id: 'p2',
          title: 'Ảnh Nhà trường',
          category: 'Nhà trường',
          imageUrl: '/assets/school/b.jpg',
          description: '',
          eventDate: '2026-12-20',
          views: 1,
          uploadedByName: 'A',
          schoolYear: '2026-2027',
          schoolId: 'TH_HOAINHON',
          status: 'active',
          createdBy: 'u1',
          createdAt: '2026-12-20',
        },
      ],
      announcements: [
        { ...sampleAnnouncement, id: 'a1', category: 'party' },
        { ...sampleAnnouncement, id: 'a2', category: 'school' },
      ],
      readReceipts: [],
      reminders: [],
      savedPrompts: [],
      auditLogs: [],
    },
    false
  );
  assert.equal(scoped.partyBranches.length, 0);
  assert.deepEqual(
    scoped.announcements.map((a) => a.id),
    ['a2']
  );
  assert.deepEqual(
    scoped.activityPhotos.map((p) => p.id),
    ['p2']
  );
});

test('Dispatch & Gallery RBAC enforces exact role permissions and safe formatting helpers', () => {
  const mkUser = (roles: UserProfile['roles'], isPartyMember = false): UserProfile => ({
    ...sampleUsers[2],
    uid: `u-${roles.join('-')}`,
    roles,
    isPartyMember,
  });

  const principal = resolvePermissions(mkUser(['principal'], true));
  assert.equal(principal.canPushDispatch, true);
  assert.equal(principal.canPublishCategory('school'), true);
  assert.equal(principal.canPublishCategory('professional'), true);
  assert.equal(principal.canPublishCategory('party'), true);
  assert.equal(principal.canManageGalleryCategory('Đảng bộ'), true);

  const teamLeader = resolvePermissions(mkUser(['team_leader', 'teacher'], false));
  assert.equal(teamLeader.canPushDispatch, true);
  assert.equal(teamLeader.canPublishCategory('professional'), true);
  assert.equal(teamLeader.canPublishCategory('school'), false);
  assert.equal(teamLeader.canPublishCategory('party'), false);
  assert.equal(teamLeader.canManageGalleryCategory('Chuyên môn'), true);
  assert.equal(teamLeader.canManageGalleryCategory('Đảng bộ'), false);

  const branchSec = resolvePermissions(mkUser(['branch_secretary', 'teacher'], true));
  assert.equal(branchSec.canPushDispatch, true);
  assert.equal(branchSec.canPublishCategory('party'), true);
  assert.equal(branchSec.canPublishCategory('school'), false);

  const teacher = resolvePermissions(mkUser(['teacher'], false));
  assert.equal(teacher.canPushDispatch, false);
  assert.equal(teacher.canPublishCategory('school'), false);
  assert.equal(teacher.canPublishCategory('professional'), false);
  assert.equal(teacher.canPublishCategory('party'), false);

  const formatted = formatStructuredNotification({
    summary: 'Triển khai kế hoạch kiểm tra HK1',
    actionRequirements: '',
    targetAudience: '',
    deadline: '',
    importantNotes: '',
  });
  assert.ok(formatted.includes('NỘI DUNG THÔNG BÁO'));
  assert.ok(formatted.includes('Triển khai kế hoạch kiểm tra HK1'));
  assert.ok(formatted.includes('Chưa có thông tin trong công văn'));

  assert.equal(isSafeImageUrl('/api/files/gallery/img-12345'), true);
  assert.equal(isSafeImageUrl('/api/files/gallery/../secret'), false);
  assert.equal(formatFileSize(2048), '2.0 KB');
});




