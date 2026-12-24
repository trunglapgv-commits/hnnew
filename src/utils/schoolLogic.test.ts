import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ADMIN_PASSWORD,
  DEFAULT_ADMIN_USERNAME,
  DEFAULT_LEARNING_MATERIAL_CATEGORIES,
  DEFAULT_STAFF_PASSWORD,
  announcementMatchesCategory,
  autoDetectHomeroomColumns,
  autoDetectStudentColumns,
  buildSchoolWeeksList,
  buildWeeklyScheduleGrid,
  canUserAccessLearningMaterial,
  canUserEditClassRoster,
  canUserManageLearningMaterial,
  canUserManageWeeklyTracking,
  canUserUpdateWeeklyScheduleStatus,
  classifyDemoAndOfficialAccounts,
  computeAggregateReadStats,
  computeAnnouncementReadStats,
  computeAuditDashboardStats,
  computeBellNotifications,
  computeEquipmentReportStats,
  computePartyOverviewStats,
  computeSystemOverviewStats,
  computeWeeklyAttendanceSummary,
  ensureNguyenDucDuDualRoles,
  extractGoogleSheetId,
  filterAnnouncementsBySection,
  findDuplicateStudent,
  findLoginAccount,
  formatFileSize,
  formatStructuredNotification,
  formatVietnameseDayDate,
  generateStudentCredentials,
  getMondayOfDate,
  getVisibleAnnouncements,
  getVisibleClassesForUser,
  getVisibleStudentsForUser,
  inferRolesFromStaff,
  initializeOfficialCampusesAndClasses,
  isAdminAccount,
  isSafeExternalUrl,
  isSafeImageUrl,
  maskCccd,
  matchesVietnameseSearch,
  normalizePartyPositions,
  parseClassStudentsExcelRows,
  parseCsvToRecords,
  parseSchoolStudentsExcelRows,
  parseStaffExcelRows,
  parseStaffJsonData,
  parseWeeklyScheduleExcelRows,
  previewHomeroomImportRows,
  previewStudentImportRows,
  removeCampusAndReassign,
  resolveModuleNotificationCategory,
  resolvePartyPermissions,
  resolvePermissions,
  resolveTaskDomainScope,
  sanitizeAuditText,
  scopePartyDataForUser,
  scopeSchoolStateForAccess,
  suggestInitialPartyLeadership,
  summarizeWeeklySchedule,
  syncPartyMembersWithStaff,
  syncUsersWithStaff,
  validateCampusName,
  validateCccd,
  validatePasswordChange,
  validateReadReceiptSubmission,
  validateSuperAdminProtection,
} from './schoolLogic';
import { createInitialSchoolData } from '../data/initialData';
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
      equipmentReports: [],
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

  // Principal alone has school/professional permissions, NOT automatic Party management
  const principal = resolvePermissions(mkUser(['principal'], true));
  assert.equal(principal.canPushDispatch, true);
  assert.equal(principal.canPublishCategory('school'), true);
  assert.equal(principal.canPublishCategory('professional'), true);
  assert.equal(principal.canPublishCategory('party'), false);
  assert.equal(principal.canManageGalleryCategory('Đảng bộ'), false);

  // Principal who is ALSO explicitly appointed Party Secretary can publish Party notices & gallery
  const principalPartySec = resolvePermissions(mkUser(['principal', 'party_secretary'], true));
  assert.equal(principalPartySec.canPublishCategory('party'), true);
  assert.equal(principalPartySec.canManageGalleryCategory('Đảng bộ'), true);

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

test('Official 112-staff directory and Hoainhon2026@ login rules resolve admin and every staff email', () => {
  assert.equal(DEFAULT_ADMIN_USERNAME, 'admin');
  assert.equal(DEFAULT_ADMIN_PASSWORD, 'Hoainhon2026@');
  assert.equal(DEFAULT_STAFF_PASSWORD, 'Hoainhon2026@');

  const initial = createInitialSchoolData();
  assert.equal(initial.staff.length, 112);
  assert.equal(initial.users.length, 112);

  // Admin logs in via 'admin' (case-insensitive) or linked email
  const adminByUsername = findLoginAccount(initial.users, 'admin');
  assert.ok(adminByUsername);
  assert.equal(adminByUsername.uid, 'u-admin');
  assert.equal(isAdminAccount(adminByUsername), true);
  assert.equal(findLoginAccount(initial.users, 'ADMIN')?.uid, 'u-admin');
  assert.equal(findLoginAccount(initial.users, 'trunglapgv@gmail.com')?.uid, 'u-admin');

  // Every single staff member has an active login account matching their Email
  const seenEmails = new Set<string>();
  for (const st of initial.staff) {
    const emailNorm = st.email.trim().toLowerCase();
    assert.ok(emailNorm, `Missing email for ${st.fullName}`);
    assert.equal(seenEmails.has(emailNorm), false, `Duplicate email ${emailNorm}`);
    seenEmails.add(emailNorm);

    const found = findLoginAccount(initial.users, emailNorm);
    assert.ok(found, `No login account found for ${st.fullName} (${emailNorm})`);
    assert.equal(found.status, 'active');
    if (found.uid !== 'u-admin') {
      assert.equal(found.username, emailNorm);
    }
  }

  // Verify specific leadership accounts from the official list
  const principal = findLoginAccount(initial.users, 'ducdutqb1@gmail.com');
  assert.ok(principal);
  assert.equal(principal.fullName, 'Nguyễn Đức Dư');
  assert.ok(principal.roles.includes('principal'));

  const vp = findLoginAccount(initial.users, 'tamthht2@gmail.com');
  assert.ok(vp);
  assert.equal(vp.fullName, 'Nguyễn Thị Tâm');
  assert.ok(vp.roles.includes('vice_principal'));
  assert.equal(vp.isPartyMember, true);

  // Verify official Excel header compatibility in parseStaffExcelRows
  const parsed = parseStaffExcelRows(
    [
      {
        'Mã cán bộ': 'TEST-01',
        'Họ và tên': 'Nguyễn Văn Kiểm Thử',
        'Số điện thoại cán bộ': '0912345678',
        'Tên tổ bộ môn': 'Tổ 3',
        'Ngày sinh': '13-06-1986',
        'Tên môn dạy chính': 'Tin học',
        'Giới tính': 'Nam',
        'Ngày vào trường': '30-08-2026',
        'Chưc vụ': 'Giáo viên, quản trị hệ thống',
        'Địa chỉ email': 'test.teacher@gmail.com',
        'Vị trí việc làm': 'Giáo viên',
        'Ngày vào đảng': '14-09-2014',
      },
    ],
    {
      teams: initial.teams,
      existingStaff: [],
      schoolYear: '2026-2027',
    }
  );
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].staffCode, 'TEST-01');
  assert.equal(parsed.items[0].email, 'test.teacher@gmail.com');
  assert.equal(parsed.items[0].teamId, 'team-3');
  assert.equal(parsed.items[0].isPartyMember, true);
  assert.ok(inferRolesFromStaff(parsed.items[0]).includes('system_admin'));
});

test('3 campuses & 54 official classes initialize idempotently with zero duplicates on re-run', () => {
  const initial = createInitialSchoolData();
  assert.equal(initial.campuses.length, 3);
  assert.equal(initial.classes.length, 54);
  assert.equal(initial.classes.filter((c) => c.campusId === 'cp-main').length, 24);
  assert.equal(initial.classes.filter((c) => c.campusId === 'cp-ph1').length, 12);
  assert.equal(initial.classes.filter((c) => c.campusId === 'cp-ph2').length, 18);

  // Re-running initialization must not add any duplicate campus or class
  const rerun = initializeOfficialCampusesAndClasses({
    existingCampuses: initial.campuses,
    existingClasses: initial.classes,
    schoolYear: '2026-2027',
    actorUid: 'u-admin',
  });
  assert.equal(rerun.addedCampuses, 0);
  assert.equal(rerun.addedClasses, 0);
  assert.equal(rerun.skippedClasses, 54);
  assert.equal(rerun.classes.length, 54);

  // Starting from empty arrays initializes all 3 campuses & 54 classes cleanly
  const fromScratch = initializeOfficialCampusesAndClasses({
    existingCampuses: [],
    existingClasses: [],
    schoolYear: '2026-2027',
    actorUid: 'u-admin',
  });
  assert.equal(fromScratch.addedCampuses, 3);
  assert.equal(fromScratch.addedClasses, 54);
  assert.equal(fromScratch.campuses.length, 3);
  assert.equal(fromScratch.classes.length, 54);
});

test('parseSchoolStudentsExcelRows routes multi-class CSDL Ngành rows accurately across campuses', () => {
  const initial = createInitialSchoolData();
  const parsed = parseSchoolStudentsExcelRows(
    [
      {
        'Mã học sinh': '0520190001',
        'Họ tên': 'Nguyễn Minh Khôi',
        'Ngày sinh': '12/05/2019',
        'Giới tính': 'Nam',
        'Mã lớp': '1A1',
        'Họ tên cha': 'Nguyễn Văn A',
        'Số điện thoại': '0911111111',
      },
      {
        'Mã học sinh': '0520170002',
        'Họ tên': 'Trần Ngọc Diệp',
        'Ngày sinh': '22/08/2017',
        'Giới tính': 'Nữ',
        'Mã lớp': '3B2',
        'Họ tên mẹ': 'Lê Thị B',
        'Số điện thoại': '0922222222',
      },
      {
        'Mã học sinh': '0520150003',
        'Họ tên': 'Phạm Gia Huy',
        'Ngày sinh': '05/03/2015',
        'Giới tính': 'Nam',
        'Mã lớp': '5C4',
        'Số điện thoại': '0933333333',
      },
      {
        'Mã học sinh': '0520150004',
        'Họ tên': 'Học sinh lớp lạ',
        'Ngày sinh': '01/01/2015',
        'Mã lớp': '9Z9',
      },
    ],
    initial.classes,
    null,
    '2026-2027'
  );
  assert.equal(parsed.items.length, 3);
  assert.equal(parsed.skipped, 1);
  assert.deepEqual(parsed.unmatchedClasses, ['9Z9']);
  assert.equal(parsed.items[0].campusId, 'cp-main');
  assert.equal(parsed.items[0].className, '1A1');
  assert.equal(parsed.items[1].campusId, 'cp-ph1');
  assert.equal(parsed.items[1].className, '3B2');
  assert.equal(parsed.items[2].campusId, 'cp-ph2');
  assert.equal(parsed.items[2].className, '5C4');
});

test('5-stage equipment defect stats, 5-area multi-department notices, and audit text redaction work accurately', () => {
  const stats = computeEquipmentReportStats([
    {
      id: 'er-1',
      reportCode: 'CSVC-01',
      equipmentName: 'Quạt trần',
      campusId: 'cp-main',
      campusName: 'Điểm trường chính',
      roomOrClass: 'Lớp 1A1',
      description: 'Không quay',
      reportedDate: '2026-12-20',
      priority: 'Cao',
      reportStatus: 'Mới báo hỏng',
      reportedByUid: 'u3',
      reportedByName: 'Lê Hoàng Nam',
      assignedDepartment: 'Bộ phận Cơ sở vật chất',
      statusHistory: [],
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u3',
      createdAt: '2026-12-20T08:00:00Z',
    },
    {
      id: 'er-2',
      reportCode: 'CSVC-02',
      equipmentName: 'Máy chiếu',
      campusId: 'cp-ph1',
      campusName: 'Phân hiệu 1',
      roomOrClass: 'Lớp 3B1',
      description: 'Mờ bóng đèn',
      reportedDate: '2026-12-19',
      priority: 'Khẩn',
      reportStatus: 'Đề xuất thay thế',
      reportedByUid: 'u2',
      reportedByName: 'Trần Thị Hoa',
      assignedDepartment: 'Bộ phận Cơ sở vật chất',
      statusHistory: [],
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u2',
      createdAt: '2026-12-19T08:00:00Z',
    },
    {
      id: 'er-3',
      reportCode: 'CSVC-03',
      equipmentName: 'Bảng từ',
      campusId: 'cp-ph2',
      campusName: 'Phân hiệu 2',
      roomOrClass: 'Lớp 5C1',
      description: 'Đã thay mới',
      reportedDate: '2026-12-18',
      priority: 'Bình thường',
      reportStatus: 'Đã sửa xong',
      reportedByUid: 'u3',
      reportedByName: 'Lê Hoàng Nam',
      assignedDepartment: 'Bộ phận Cơ sở vật chất',
      statusHistory: [],
      schoolYear: '2026-2027',
      schoolId: 'TH_HOAINHON',
      status: 'active',
      createdBy: 'u3',
      createdAt: '2026-12-18T08:00:00Z',
    },
  ]);
  assert.equal(stats.total, 3);
  assert.equal(stats.newlyReported, 1);
  assert.equal(stats.replaceProposed, 1);
  assert.equal(stats.repaired, 1);
  assert.equal(stats.openCount, 2);

  // Multi-department announcement distribution (school + union)
  const multiDeptAnn: Announcement = {
    ...sampleAnnouncement,
    id: 'ann-union-1',
    category: 'union',
    additionalCategories: ['school'],
    title: 'Thông báo tổ chức Hội thi văn nghệ Công đoàn',
  };
  assert.equal(announcementMatchesCategory(multiDeptAnn, 'union'), true);
  assert.equal(announcementMatchesCategory(multiDeptAnn, 'school'), true);
  assert.equal(announcementMatchesCategory(multiDeptAnn, 'party'), false);

  const bell = computeBellNotifications([multiDeptAnn], sampleUsers, [], sampleUsers[2]);
  assert.equal(bell.byDepartment.union.totalCount, 1);
  assert.equal(bell.byDepartment.school.totalCount, 1);

  // Union leader permissions
  const unionLeaderPerms = resolvePermissions({ ...sampleUsers[2], roles: ['union_leader'] });
  assert.equal(unionLeaderPerms.canPublishCategory('union'), true);
  assert.equal(unionLeaderPerms.canPublishCategory('party'), false);
  assert.equal(unionLeaderPerms.canManageBackups, false);

  // Audit secret redaction
  const redacted = sanitizeAuditText(
    'Login error password=Hoainhon2026@ Authorization: Bearer eyJhbGci.12345 key=AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234'
  );
  assert.equal(redacted.includes('Hoainhon2026@'), false);
  assert.equal(redacted.includes('eyJhbGci'), false);
  assert.equal(redacted.includes('AIzaSyAbCdEfGh'), false);
});

test('Party Committee sync links real staff by unique staffId without duplication and keeps positions independent', () => {
  const seed = createInitialSchoolData();
  const realPartyStaffCount = seed.staff.filter((s) => s.isPartyMember).length;
  assert.ok(realPartyStaffCount >= 25, 'Should sync all real party staff from OFFICIAL_STAFF_2026_2027');
  assert.equal(seed.partyMembers.length, realPartyStaffCount);

  // Changing professional position does NOT alter independent Party positions
  const target = seed.partyMembers[0];
  target.partyPositions = ['Ủy viên Đảng bộ', 'Bí thư Chi bộ'];
  target.partyPosition = 'Ủy viên Đảng bộ, Bí thư Chi bộ';

  const updatedStaff = seed.staff.map((s) =>
    s.id === target.staffId ? { ...s, position: 'Phó Hiệu trưởng' } : s
  );
  const resync = syncPartyMembersWithStaff({
    staff: updatedStaff,
    existingPartyMembers: seed.partyMembers,
    partyBranches: seed.partyBranches,
  });
  assert.equal(resync.createdCount, 0);
  const afterTarget = resync.partyMembers.find((m) => m.staffId === target.staffId)!;
  assert.deepEqual(normalizePartyPositions(afterTarget), ['Ủy viên Đảng bộ', 'Bí thư Chi bộ']);

  // Stats & non-binding initial leadership suggestions
  const stats = computePartyOverviewStats(resync.partyMembers, seed.partyBranches);
  assert.equal(stats.totalMembers, realPartyStaffCount);
  assert.equal(stats.activeBranchesCount, 3);
  assert.ok(stats.committeeLeadersCount >= 1);

  const suggestions = suggestInitialPartyLeadership(updatedStaff, resync.partyMembers);
  assert.ok(suggestions.principalStaff);
});

test('Party CCCD validation, masking, and 7-role branch-isolated RBAC enforce strict security', () => {
  assert.equal(maskCccd('052088001234'), '********1234');
  assert.equal(maskCccd(''), 'Chưa cập nhật');
  assert.equal(validateCccd('052088001234').ok, true);
  assert.equal(validateCccd('abc123').ok, false);

  const seed = createInitialSchoolData();
  const br1Member = seed.partyMembers.find((m) => m.branchId === 'pb-1')!;
  const br2Member = seed.partyMembers.find((m) => m.branchId === 'pb-2')!;
  assert.ok(br1Member && br2Member);

  // Branch 1 Secretary: can manage pb-1, STRICTLY blocked from pb-2
  const br1SecUser: UserProfile = {
    ...sampleUsers[1],
    uid: 'u-br1-sec',
    staffId: br1Member.staffId,
    fullName: br1Member.fullName,
    roles: ['branch_secretary', 'teacher'],
    isPartyMember: true,
  };
  const br1Perms = resolvePartyPermissions(br1SecUser, seed.partyMembers, seed.partyBranches);
  assert.equal(br1Perms.partyRoleLevel, 'branch_secretary');
  assert.equal(br1Perms.canEditBranch('pb-1'), true);
  assert.equal(br1Perms.canEditBranch('pb-2'), false);
  assert.equal(br1Perms.canEditMember(br1Member), true);
  assert.equal(br1Perms.canEditMember(br2Member), false);
  assert.equal(br1Perms.canViewFullCccd('pb-1'), true);
  assert.equal(br1Perms.canViewFullCccd('pb-2'), false);
  assert.equal(br1Perms.canExportFullCccd, false);

  // Scope check: encrypted CCCD is NEVER sent and pb-2 internal notes are redacted for pb-1 secretary
  br1Member.cccdEncrypted = 'enc:v1:secret1';
  br2Member.cccdEncrypted = 'enc:v1:secret2';
  br2Member.notes = 'Ghi chú nội bộ Chi bộ 2';
  const scopedForBr1 = scopePartyDataForUser({
    state: seed,
    user: br1SecUser,
    canAccessParty: true,
  });
  const scopedM1 = scopedForBr1.partyMembers.find((m) => m.id === br1Member.id)!;
  const scopedM2 = scopedForBr1.partyMembers.find((m) => m.id === br2Member.id)!;
  assert.equal('cccdEncrypted' in scopedM1, false);
  assert.equal('cccdEncrypted' in scopedM2, false);
  assert.equal(scopedM2.notes, undefined);
  assert.equal(scopedM2.cccdMasked, '********');

  // Party Secretary has full access
  const secPerms = resolvePartyPermissions(
    { ...sampleUsers[0], roles: ['party_secretary'] },
    seed.partyMembers,
    seed.partyBranches
  );
  assert.equal(secPerms.canManagePartyStructure, true);
  assert.equal(secPerms.canExportFullCccd, true);
  assert.equal(secPerms.canEditBranch('pb-2'), true);
});

test('SUPER ADMIN protection prevents locking or stripping the last active SUPER ADMIN', () => {
  const users: UserProfile[] = [
    { ...sampleUsers[0], uid: 'u-admin', roles: ['system_admin'], status: 'active' },
    { ...sampleUsers[2], uid: 'u-teacher', roles: ['teacher'], status: 'active' },
  ];

  const stripLast = validateSuperAdminProtection({
    users,
    targetUid: 'u-admin',
    nextRoles: ['teacher'],
    nextStatus: 'active',
  });
  assert.equal(stripLast.ok, false);

  const lockLast = validateSuperAdminProtection({
    users,
    targetUid: 'u-admin',
    nextRoles: ['system_admin'],
    nextStatus: 'inactive',
  });
  assert.equal(lockLast.ok, false);

  // Root admin (`u-admin`) is permanently protected; a secondary SUPER ADMIN (`u-admin-2`) can be modified safely
  const withTwoAdmins: UserProfile[] = [
    ...users,
    { ...sampleUsers[1], uid: 'u-admin-2', roles: ['system_admin'], status: 'active' },
  ];
  assert.equal(
    validateSuperAdminProtection({
      users: withTwoAdmins,
      targetUid: 'u-admin',
      nextRoles: ['teacher'],
      nextStatus: 'active',
    }).ok,
    false
  );
  assert.equal(
    validateSuperAdminProtection({
      users: withTwoAdmins,
      targetUid: 'u-admin-2',
      nextRoles: ['teacher'],
      nextStatus: 'active',
    }).ok,
    true
  );
  assert.equal(
    validateSuperAdminProtection({
      users: withTwoAdmins,
      targetUid: 'u-admin-2',
      nextRoles: ['system_admin'],
      nextStatus: 'inactive',
    }).ok,
    true
  );
});

test('Professional title does not auto-grant Party/System Admin and customPermissions apply cleanly', () => {
  const principalOnly: UserProfile = {
    ...sampleUsers[0],
    roles: ['principal'],
    isPartyMember: false,
  };
  const principalPerms = resolvePermissions(principalOnly);
  assert.equal(principalPerms.isLeadership, true);
  assert.equal(principalPerms.isAdmin, false);
  assert.equal(principalPerms.canManageUsers, false);
  assert.equal(principalPerms.canManageParty, false);
  assert.equal(principalPerms.canAccessParty, false);

  // Explicit per-user customPermissions grant scoped capabilities without changing code
  const delegatedTeacher: UserProfile = {
    ...sampleUsers[2],
    roles: ['teacher'],
    customPermissions: {
      audit_logs: ['view', 'export'],
      backups: ['manage', 'restore'],
      staff: ['delete'],
    },
  };
  const customPerms = resolvePermissions(delegatedTeacher);
  assert.equal(customPerms.canViewAuditLogs, true);
  assert.equal(customPerms.canExportAuditLogs, true);
  assert.equal(customPerms.canManageBackups, true);
  assert.equal(customPerms.canDeleteRecords, true);
  assert.equal(customPerms.canManageUsers, false);
});

test('Audit dashboard stats accurately aggregate daily, login, edit, delete, and admin actions', () => {
  const nowIso = new Date().toISOString();
  const oldIso = '2025-01-01T08:00:00.000Z';
  const stats = computeAuditDashboardStats([
    {
      id: 'l1',
      actorUid: 'u-admin',
      actorName: 'Admin',
      actorEmail: 'admin@hoainhon.edu.vn',
      actorRole: 'system_admin',
      actionType: 'auth_login',
      action: 'Đăng nhập thành công',
      module: 'auth',
      targetType: 'user',
      targetId: 'u-admin',
      detail: 'Đăng nhập thành công',
      result: 'success',
      createdAt: nowIso,
      schoolId: 'TH_HOAINHON',
      status: 'immutable',
      createdBy: 'u-admin',
    },
    {
      id: 'l2',
      actorUid: 'u-admin',
      actorName: 'Admin',
      actorEmail: 'admin@hoainhon.edu.vn',
      actorRole: 'system_admin',
      actionType: 'update_permissions',
      action: 'Cập nhật phân quyền tài khoản',
      module: 'admin',
      targetType: 'user',
      targetId: 'u2',
      detail: 'Cập nhật ma trận quyền',
      result: 'success',
      createdAt: nowIso,
      schoolId: 'TH_HOAINHON',
      status: 'immutable',
      createdBy: 'u-admin',
    },
    {
      id: 'l3',
      actorUid: 'u-admin',
      actorName: 'Admin',
      actorEmail: 'admin@hoainhon.edu.vn',
      actorRole: 'system_admin',
      actionType: 'auth_login_failed',
      action: 'Đăng nhập thất bại',
      module: 'auth',
      targetType: 'user',
      targetId: 'u2',
      detail: 'Sai mật khẩu',
      result: 'failed',
      createdAt: oldIso,
      schoolId: 'TH_HOAINHON',
      status: 'immutable',
      createdBy: 'u-admin',
    },
    {
      id: 'l4',
      actorUid: 'u-admin',
      actorName: 'Admin',
      actorEmail: 'admin@hoainhon.edu.vn',
      actorRole: 'system_admin',
      actionType: 'delete_campus',
      action: 'Xóa điểm trường',
      module: 'admin',
      targetType: 'campus',
      targetId: 'cp-3',
      detail: 'Xóa điểm trường',
      result: 'success',
      createdAt: oldIso,
      schoolId: 'TH_HOAINHON',
      status: 'immutable',
      createdBy: 'u-admin',
    },
  ]);

  assert.equal(stats.total, 4);
  assert.equal(stats.todayCount, 2);
  assert.equal(stats.loginSuccessCount, 1);
  assert.equal(stats.loginFailedCount, 1);
  assert.equal(stats.editCount, 1);
  assert.equal(stats.deleteCount, 1);
  assert.equal(stats.adminActionsCount, 1);
});

test('Google Sheets ID extraction, CSV parsing, and Homeroom Excel/Sheets preview validate against official staff', () => {
  assert.equal(
    extractGoogleSheetId('https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(extractGoogleSheetId('not-a-valid-id'), null);

  const csv = 'Năm học,Khối,Lớp,Mã giáo viên,Họ và tên GVCN,Sĩ số,Ghi chú\n2026-2027,1,1A2,st-001,"Trần Thị Ngọc Anh",32,"GVCN chính"\n2026-2027,1,1A3,,Giáo viên không tồn tại,30,\n';
  const parsed = parseCsvToRecords(csv);
  assert.equal(parsed.headers.length, 7);
  assert.equal(parsed.rows.length, 2);

  const map = autoDetectHomeroomColumns(parsed.headers);
  assert.equal(map.className, 'Lớp');
  assert.equal(map.teacherName, 'Họ và tên GVCN');

  const seed = createInitialSchoolData();
  const preview = previewHomeroomImportRows({
    rows: parsed.rows,
    mapping: map,
    classes: seed.classes,
    staff: seed.staff,
    users: seed.users,
    defaultSchoolYear: '2026-2027',
  });
  assert.equal(preview.summary.validUpdate, 1);
  assert.equal(preview.summary.invalid, 1);
});

test('Controlled Student Import detects duplicates by code and identity without auto-transferring classes', () => {
  const seed = createInitialSchoolData();
  const existing = seed.students[0];
  const headers = ['Mã học sinh', 'Họ và tên', 'Ngày sinh', 'Giới tính', 'Khối', 'Lớp', 'Họ tên cha/mẹ', 'SĐT'];
  const map = autoDetectStudentColumns(headers);
  assert.equal(map.studentCode, 'Mã học sinh');
  assert.equal(map.fullName, 'Họ và tên');
  assert.equal(map.className, 'Lớp');

  const preview = previewStudentImportRows({
    rows: [
      {
        'Mã học sinh': existing.studentCode,
        'Họ và tên': existing.fullName,
        'Ngày sinh': existing.dob,
        'Giới tính': existing.gender,
        Khối: '2',
        Lớp: '2A1',
        'Họ tên cha/mẹ': existing.parentName,
        SĐT: existing.parentPhone,
      },
      {
        'Mã học sinh': '',
        'Họ và tên': 'Nguyễn Học Sinh Mới',
        'Ngày sinh': '15/03/2019',
        'Giới tính': 'Nam',
        Khối: '1',
        Lớp: '1A1',
        'Họ tên cha/mẹ': 'Nguyễn Văn B',
        SĐT: '0911222333',
      },
    ],
    mapping: map,
    existingStudents: seed.students,
    classes: seed.classes,
    defaultSchoolYear: '2026-2027',
    allowClassTransfer: false,
  });

  assert.equal(preview.summary.validNew, 1);
  assert.equal(preview.summary.duplicateCode, 1);
  assert.equal(preview.summary.classChangedCount, 1);
  assert.ok(preview.items[0].reason.includes('GIỮ NGUYÊN LỚP'));
});

test('Learning Materials RBAC & 16 default categories enforce owner/team/leadership boundaries', () => {
  assert.equal(DEFAULT_LEARNING_MATERIAL_CATEGORIES.length, 16);
  const teacherA: UserProfile = {
    ...sampleUsers[2],
    uid: 'u-ta',
    department: 'TỔ CHUYÊN MÔN 1',
    roles: ['teacher'],
  };
  const teacherB: UserProfile = {
    ...sampleUsers[2],
    uid: 'u-tb',
    department: 'TỔ CHUYÊN MÔN 2',
    roles: ['teacher'],
  };
  const leader1: UserProfile = {
    ...sampleUsers[1],
    uid: 'u-tl1',
    department: 'TỔ CHUYÊN MÔN 1',
    roles: ['team_leader', 'teacher'],
  };

  const teamMat = {
    id: 'mat-1',
    title: 'Giáo án Tổ 1',
    description: '',
    category: 'Giáo án',
    subject: 'Toán',
    grade: 'Khối 1',
    schoolYear: '2026-2027',
    teamName: 'TỔ CHUYÊN MÔN 1',
    accessScope: 'team_only' as const,
    fileName: 'giao-an.pdf',
    mimeType: 'application/pdf',
    ext: '.pdf',
    sizeBytes: 1024,
    storageKey: 'mat-1-v1.pdf',
    checksumSha256: 'abc',
    uploadedByUid: 'u-ta',
    uploadedByName: 'GV A',
    uploadedAt: new Date().toISOString(),
    version: 1,
    downloadCount: 0,
    status: 'active' as const,
    schoolId: 'TH_HOAINHON',
  };

  assert.equal(canUserAccessLearningMaterial(teacherA, teamMat, resolvePermissions(teacherA)), true);
  assert.equal(canUserAccessLearningMaterial(teacherB, teamMat, resolvePermissions(teacherB)), false);
  assert.equal(canUserManageLearningMaterial(teacherB, teamMat, resolvePermissions(teacherB)), false);
  assert.equal(canUserManageLearningMaterial(leader1, teamMat, resolvePermissions(leader1)), true);
});

test('Demo account multi-signal classifier separates official staff, confirmed demos, and unclassified accounts', () => {
  const seed = createInitialSchoolData();
  const officialIds = new Set(seed.staff.map((s) => s.id));
  const officialEmails = new Set(seed.staff.map((s) => s.email.trim().toLowerCase()));

  const demoUser: UserProfile = {
    ...sampleUsers[2],
    uid: 'u-demo-01',
    staffId: undefined,
    fullName: 'Tài khoản Demo Thử nghiệm',
    email: 'demo1@hoainhon.edu.vn',
    roles: ['teacher'],
    status: 'active',
  };
  const unknownUser: UserProfile = {
    ...sampleUsers[2],
    uid: 'u-ext-01',
    staffId: undefined,
    fullName: 'Nguyễn Văn Chưa Rõ',
    email: 'nguyenvanchuaro@gmail.com',
    roles: ['teacher'],
    status: 'active',
  };

  const report = classifyDemoAndOfficialAccounts({
    users: [...seed.users, demoUser, unknownUser],
    staff: seed.staff,
    officialStaffIds: officialIds,
    officialStaffEmails: officialEmails,
    state: seed,
  });

  assert.equal(report.counts.official, seed.users.length);
  assert.equal(report.counts.confirmedDemo, 1);
  assert.equal(report.counts.unclassified, 1);
});

test('Nguyễn Đức Dư (st-012) dual independent positions (Hiệu trưởng + Bí thư Đảng bộ) without system_admin escalation', () => {
  const seed = createInitialSchoolData();
  const res = ensureNguyenDucDuDualRoles(seed);
  const st = res.state.staff.find((s) => s.id === 'st-012')!;
  const pm = res.state.partyMembers.find((m) => m.staffId === 'st-012')!;
  const u = res.state.users.find((x) => x.staffId === 'st-012')!;

  assert.equal(st.fullName, 'Nguyễn Đức Dư');
  assert.equal(st.position, 'Hiệu trưởng');
  assert.equal(st.isPartyMember, true);
  assert.ok(pm);
  assert.ok(pm.partyPositions?.includes('Bí thư Đảng bộ'));
  assert.equal(res.state.partyCommittee.secretaryStaffId, 'st-012');
  assert.equal(res.state.partyCommittee.secretaryName, 'Nguyễn Đức Dư');

  // Linked account has Principal + Party Secretary permissions, NEVER auto-granted system_admin!
  assert.equal(u.roles.includes('principal'), true);
  assert.equal(u.roles.includes('party_secretary'), true);
  assert.equal(u.roles.includes('system_admin'), false);

  const perms = resolvePermissions(u);
  assert.equal(perms.isLeadership, true);
  assert.equal(perms.isPrincipal, true);
  assert.equal(perms.canAccessParty, true);
  assert.equal(perms.canManageParty, true);
  assert.equal(perms.isAdmin, false);
  assert.equal(perms.canManageUsers, false);

  const partyPerms = resolvePartyPermissions(u, res.state.partyMembers, res.state.partyBranches);
  assert.equal(partyPerms.canManagePartyStructure, true);
  assert.equal(partyPerms.canExportFullCccd, true);

  // Diacritic-insensitive Vietnamese search works seamlessly
  assert.equal(matchesVietnameseSearch('Nguyễn Đức Dư - Hiệu trưởng', 'nguyen duc du'), true);
  assert.equal(matchesVietnameseSearch('Nguyễn Đức Dư - Hiệu trưởng', 'hieu truong'), true);
  assert.equal(matchesVietnameseSearch('Nguyễn Đức Dư - Hiệu trưởng', 'pho hieu truong'), false);
});

test('Root admin account holds absolute highest full permissions and unified Hoainhon2026@ default password', () => {
  assert.equal(DEFAULT_ADMIN_PASSWORD, 'Hoainhon2026@');
  assert.equal(DEFAULT_STAFF_PASSWORD, 'Hoainhon2026@');

  const seed = createInitialSchoolData();
  const adminUser = seed.users.find((u) => u.uid === 'u-admin')!;
  assert.ok(adminUser);
  assert.equal(adminUser.username, 'admin');
  assert.equal(adminUser.status, 'active');

  // Even if someone passes a stripped root admin into syncUsersWithStaff, full roles & active status are enforced
  const resynced = syncUsersWithStaff(
    [{ ...adminUser, roles: ['teacher'], isPartyMember: false, status: 'inactive' }],
    seed.staff,
    '2026-2027'
  );
  const hardenedAdmin = resynced.find((u) => u.uid === 'u-admin')!;
  assert.equal(hardenedAdmin.status, 'active');
  assert.equal(hardenedAdmin.isPartyMember, true);
  assert.equal(hardenedAdmin.roles.includes('system_admin'), true);
  assert.equal(hardenedAdmin.roles.includes('principal'), true);
  assert.equal(hardenedAdmin.roles.includes('party_secretary'), true);

  // Full permissions across every school & Party domain
  const perms = resolvePermissions(hardenedAdmin);
  assert.equal(perms.isAdmin, true);
  assert.equal(perms.isPrincipal, true);
  assert.equal(perms.isLeadership, true);
  assert.equal(perms.canManageUsers, true);
  assert.equal(perms.canManageBackups, true);
  assert.equal(perms.canAccessParty, true);
  assert.equal(perms.canManageParty, true);
  assert.equal(perms.canDeleteRecords, true);
  assert.equal(perms.canPublishCategory('school'), true);
  assert.equal(perms.canPublishCategory('professional'), true);
  assert.equal(perms.canPublishCategory('party'), true);
  assert.equal(perms.canManageGalleryCategory('Nhà trường'), true);
  assert.equal(perms.canManageGalleryCategory('Chuyên môn'), true);
  assert.equal(perms.canManageGalleryCategory('Đảng bộ'), true);

  const partyPerms = resolvePartyPermissions(hardenedAdmin, seed.partyMembers, seed.partyBranches);
  assert.equal(partyPerms.canAccessParty, true);
  assert.equal(partyPerms.canManagePartyStructure, true);
  assert.equal(partyPerms.canManageAllBranches, true);
  assert.equal(partyPerms.canExportFullCccd, true);
  assert.equal(partyPerms.canManagePartyBackups, true);

  // Root admin can never be locked or stripped of system_admin even if another system_admin exists
  const withSecondAdmin = [
    hardenedAdmin,
    { ...seed.users[1], roles: ['system_admin' as const] },
  ];
  assert.equal(
    validateSuperAdminProtection({ users: withSecondAdmin, targetUid: 'u-admin', nextStatus: 'inactive' }).ok,
    false
  );
  assert.equal(
    validateSuperAdminProtection({ users: withSecondAdmin, targetUid: 'u-admin', nextRoles: ['teacher'] }).ok,
    false
  );
});





