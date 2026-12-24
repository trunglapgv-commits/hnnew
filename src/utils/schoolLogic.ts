import {
  PARTY_SCOPE,
  SCHOOL_ID,
  type ActivityPhoto,
  type ActivityPhotoCategory,
  type Announcement,
  type AnnouncementCategory,
  type AnnouncementReadReceipt,
  type AssetItem,
  type AttendanceCode,
  type AuditLog,
  type Campus,
  type DemoAccountAuditItem,
  type DemoAuditClassification,
  type EquipmentDefectReport,
  type EquipmentReportStatus,
  type LearningMaterialItem,
  type ModuleId,
  type PartyBranch,
  type PartyChangeEventRecord,
  type PartyCommitteeInfo,
  type PartyMember,
  type PartyPositionHistoryRecord,
  type PartyPositionTitle,
  type PartyTransferHistoryRecord,
  type PermissionActionKey,
  type PermissionModuleKey,
  type ProfessionalTeam,
  type RoleCode,
  type ScheduleEvent,
  type SchoolClass,
  type SchoolStateData,
  type StaffMember,
  type Student,
  type StudentWeeklyRecord,
  type TaskDomainScope,
  type TaskItem,
  type UserProfile,
  type WeeklyScheduleSession,
  type WeeklyScheduleStatus,
} from '../types/school';

export const ROLE_LABELS: Record<RoleCode, string> = {
  system_admin: 'Quản trị hệ thống',
  principal: 'Hiệu trưởng',
  vice_principal: 'Phó Hiệu trưởng',
  team_leader: 'Tổ trưởng chuyên môn',
  team_vice_leader: 'Tổ phó chuyên môn',
  teacher: 'Giáo viên',
  staff_member: 'Nhân viên',
  party_secretary: 'Bí thư Đảng bộ',
  party_vice_secretary: 'Phó Bí thư Đảng bộ',
  party_committee_member: 'Ủy viên Đảng bộ',
  branch_secretary: 'Bí thư Chi bộ',
  branch_vice_secretary: 'Phó Bí thư Chi bộ',
  branch_committee_member: 'Ủy viên Chi bộ',
  party_member: 'Đảng viên',
  union_leader: 'Công đoàn / Đoàn thể',
  clerk: 'Văn thư',
};

export const PARTY_ROLES: RoleCode[] = [
  'system_admin',
  'party_secretary',
  'party_vice_secretary',
  'party_committee_member',
  'branch_secretary',
  'branch_vice_secretary',
  'branch_committee_member',
  'party_member',
];

export const PARTY_LEADER_ROLES: RoleCode[] = [
  'system_admin',
  'party_secretary',
  'party_vice_secretary',
  'party_committee_member',
  'branch_secretary',
  'branch_vice_secretary',
  'branch_committee_member',
];

export const LEADERSHIP_ROLES: RoleCode[] = [
  'system_admin',
  'principal',
  'vice_principal',
];

export const DISPATCH_ADMIN_ROLES: RoleCode[] = [
  'system_admin',
  'principal',
  'vice_principal',
  'team_leader',
  'party_secretary',
  'party_vice_secretary',
  'branch_secretary',
];

export const PUBLISHER_ROLES: RoleCode[] = [
  ...DISPATCH_ADMIN_ROLES,
  'union_leader',
  'clerk',
];

export type PrimaryRoleGroup = 'Admin' | 'Ban giám hiệu' | 'Tổ trưởng' | 'Giáo viên' | 'Nhân viên' | 'Khách';

export interface ResolvedPermissions {
  isAdmin: boolean;
  isPrincipal: boolean;
  isLeadership: boolean;
  isTeamLeader: boolean;
  isTeacherOnly: boolean;
  roleGroupLabel: PrimaryRoleGroup;
  canAccessParty: boolean;
  canManageParty: boolean;
  canPushDispatch: boolean;
  canPublishAnnouncement: boolean;
  canApproveAnnouncement: boolean;
  canPublishCategory: (category: AnnouncementCategory) => boolean;
  canViewAllReadStats: boolean;
  canViewAuditLogs: boolean;
  canExportAuditLogs: boolean;
  canManageBackups: boolean;
  canManageUsers: boolean;
  canDeleteRecords: boolean;
  canRestoreDeletedStudents: boolean;
  canManageWeeklySchedule: boolean;
  canManageAssets: boolean;
  canReportEquipmentDefect: boolean;
  canManageGallery: boolean;
  canManageGalleryCategory: (category: ActivityPhotoCategory) => boolean;
  canManageTeam: (teamDepartmentOrName?: string) => boolean;
}

export function resolvePermissions(user: UserProfile | null): ResolvedPermissions {
  if (!user) {
    return {
      isAdmin: false,
      isPrincipal: false,
      isLeadership: false,
      isTeamLeader: false,
      isTeacherOnly: false,
      roleGroupLabel: 'Khách',
      canAccessParty: false,
      canManageParty: false,
      canPushDispatch: false,
      canPublishAnnouncement: false,
      canApproveAnnouncement: false,
      canPublishCategory: () => false,
      canViewAllReadStats: false,
      canViewAuditLogs: false,
      canExportAuditLogs: false,
      canManageBackups: false,
      canManageUsers: false,
      canDeleteRecords: false,
      canRestoreDeletedStudents: false,
      canManageWeeklySchedule: false,
      canManageAssets: false,
      canReportEquipmentDefect: false,
      canManageGallery: false,
      canManageGalleryCategory: () => false,
      canManageTeam: () => false,
    };
  }

  const roleSet = new Set<RoleCode>(user.roles || []);
  const custom = user.customPermissions || {};
  const hasCustom = (mod: PermissionModuleKey, actions: PermissionActionKey[]) => {
    const list = custom[mod];
    return Array.isArray(list) && actions.some((a) => list.includes(a));
  };

  const isAdmin = isAdminAccount(user);
  const isPrincipal = isAdmin || roleSet.has('principal');
  const isLeadership = isAdmin || LEADERSHIP_ROLES.some((r) => roleSet.has(r));
  const isTeamLeader = roleSet.has('team_leader') || roleSet.has('team_vice_leader');
  const isTeacherOnly = !isAdmin && !isLeadership && !isTeamLeader && !roleSet.has('clerk') && roleSet.has('teacher');
  const canAccessParty =
    isAdmin || user.isPartyMember || PARTY_ROLES.some((r) => roleSet.has(r)) || hasCustom('party', ['view', 'manage']);
  const canManageParty =
    isAdmin || PARTY_LEADER_ROLES.some((r) => roleSet.has(r)) || hasCustom('party', ['manage', 'publish']);
  const canPushDispatch =
    isAdmin ||
    DISPATCH_ADMIN_ROLES.some((r) => roleSet.has(r)) ||
    hasCustom('school', ['publish']) ||
    hasCustom('professional', ['publish']) ||
    hasCustom('party', ['publish']) ||
    hasCustom('directives', ['publish']);
  const canPublishAnnouncement = isAdmin || PUBLISHER_ROLES.some((r) => roleSet.has(r)) || canPushDispatch;
  const canViewAllReadStats =
    isAdmin ||
    isLeadership ||
    roleSet.has('team_leader') ||
    canManageParty ||
    roleSet.has('clerk') ||
    hasCustom('statistics', ['view', 'export']);
  const canManageAssets = isAdmin || isLeadership || roleSet.has('clerk') || hasCustom('school', ['manage', 'edit']);
  const canManageGallery =
    isAdmin || isLeadership || isTeamLeader || canManageParty || roleSet.has('clerk') || hasCustom('school', ['create', 'publish']);

  const roleGroupLabel: PrimaryRoleGroup = isAdmin
    ? 'Admin'
    : isLeadership
      ? 'Ban giám hiệu'
      : isTeamLeader
        ? 'Tổ trưởng'
        : roleSet.has('teacher')
          ? 'Giáo viên'
          : 'Nhân viên';

  return {
    isAdmin,
    isPrincipal,
    isLeadership,
    isTeamLeader,
    isTeacherOnly,
    roleGroupLabel,
    canAccessParty,
    canManageParty,
    canPushDispatch,
    canPublishAnnouncement,
    canApproveAnnouncement:
      isAdmin ||
      isLeadership ||
      canManageParty ||
      roleSet.has('team_leader') ||
      hasCustom('school', ['approve']) ||
      hasCustom('professional', ['approve']) ||
      hasCustom('party', ['approve']),
    canPublishCategory: (category: AnnouncementCategory) => {
      if (isAdmin) return true;
      if (category === 'party') return canManageParty || hasCustom('party', ['publish', 'manage']);
      if (category === 'directive') return isLeadership || roleSet.has('clerk') || hasCustom('directives', ['publish', 'manage']);
      if (category === 'school') return isLeadership || roleSet.has('clerk') || hasCustom('school', ['publish', 'manage']);
      if (category === 'union') return isLeadership || roleSet.has('union_leader') || roleSet.has('clerk') || hasCustom('school', ['publish']);
      if (category === 'professional') return isLeadership || roleSet.has('team_leader') || hasCustom('professional', ['publish', 'manage']);
      return false;
    },
    canViewAllReadStats,
    canViewAuditLogs: isAdmin || isLeadership || isTeamLeader || canManageParty || hasCustom('audit_logs', ['view', 'manage']),
    canExportAuditLogs: isAdmin || isLeadership || hasCustom('audit_logs', ['export', 'manage']),
    canManageBackups: isAdmin || isPrincipal || roleSet.has('party_secretary') || hasCustom('backups', ['manage', 'restore']),
    canManageUsers: isAdmin || hasCustom('system_admin', ['manage']),
    canDeleteRecords: isAdmin || isLeadership || hasCustom('school', ['delete']) || hasCustom('staff', ['delete']),
    canRestoreDeletedStudents: isAdmin || isLeadership || hasCustom('backups', ['restore']),
    canManageWeeklySchedule: isAdmin || isPrincipal || hasCustom('school', ['manage']),
    canManageAssets,
    canReportEquipmentDefect: true,
    canManageGallery,
    canManageGalleryCategory: (category: ActivityPhotoCategory) => {
      if (isAdmin) return true;
      if (category === 'Đảng bộ') return canManageParty || hasCustom('party', ['publish', 'manage']);
      if (category === 'Chuyên môn') return isLeadership || isTeamLeader || hasCustom('professional', ['publish', 'manage']);
      return isLeadership || roleSet.has('clerk') || hasCustom('school', ['publish', 'manage']);
    },
    canManageTeam: (teamDepartmentOrName?: string) => {
      if (isAdmin || isLeadership || hasCustom('professional', ['manage'])) return true;
      if (!isTeamLeader) return false;
      if (!teamDepartmentOrName) return true;
      return user.department.trim().toLowerCase() === teamDepartmentOrName.trim().toLowerCase();
    },
  };
}

export interface ReadReceiptStats {
  totalRecipients: number;
  readCount: number;
  unreadCount: number;
  readPercent: number;
  unreadPercent: number;
  readUsers: {
    userId: string;
    fullName: string;
    department: string;
    title: string;
    confirmedAt: string;
  }[];
  unreadUsers: {
    userId: string;
    fullName: string;
    department: string;
    title: string;
    sentAt: string;
  }[];
}

/**
 * Pure calculation for Mandatory Read Receipt tracking (Section 2.7 - 2.12).
 * Guarantees:
 * - Version-scoped (only counts receipts matching announcement.version).
 * - Deduplicated by userId (one account counted at most once per version).
 * - Only counts recipients actually in announcement.recipientUserIds.
 * - readCount + unreadCount === totalRecipients always.
 */
export function computeAnnouncementReadStats(
  announcement: Announcement,
  allUsers: UserProfile[],
  allReceipts: AnnouncementReadReceipt[]
): ReadReceiptStats {
  const userMap = new Map<string, UserProfile>();
  for (const u of allUsers) {
    userMap.set(u.uid, u);
  }

  // Deduplicate recipientUserIds and ensure Party announcements only target Party-eligible users
  const uniqueRecipientIds = Array.from(new Set(announcement.recipientUserIds)).filter((uid) => {
    const user = userMap.get(uid);
    if (!user) return false;
    if (announcement.category === 'party') {
      return user.isPartyMember || user.roles.some((r) => PARTY_ROLES.includes(r));
    }
    return true;
  });

  // Deduplicate receipts strictly for this announcementId + current version
  const receiptByUser = new Map<string, AnnouncementReadReceipt>();
  for (const r of allReceipts) {
    if (
      r.announcementId === announcement.id &&
      r.announcementVersion === announcement.version &&
      !receiptByUser.has(r.userId)
    ) {
      receiptByUser.set(r.userId, r);
    }
  }

  const readUsers: ReadReceiptStats['readUsers'] = [];
  const unreadUsers: ReadReceiptStats['unreadUsers'] = [];

  for (const uid of uniqueRecipientIds) {
    const user = userMap.get(uid)!;
    const receipt = receiptByUser.get(uid);
    if (receipt) {
      readUsers.push({
        userId: uid,
        fullName: receipt.fullName || user.fullName,
        department: receipt.department || user.department,
        title: user.title,
        confirmedAt: receipt.confirmedAt,
      });
    } else {
      unreadUsers.push({
        userId: uid,
        fullName: user.fullName,
        department: user.department,
        title: user.title,
        sentAt: announcement.updatedAt || announcement.createdAt,
      });
    }
  }

  const totalRecipients = uniqueRecipientIds.length;
  const readCount = readUsers.length;
  const unreadCount = unreadUsers.length;
  const readPercent =
    totalRecipients > 0 ? Math.round((readCount / totalRecipients) * 1000) / 10 : 0;
  const unreadPercent =
    totalRecipients > 0 ? Math.round((unreadCount / totalRecipients) * 1000) / 10 : 0;

  return {
    totalRecipients,
    readCount,
    unreadCount,
    readPercent,
    unreadPercent,
    readUsers,
    unreadUsers,
  };
}

/**
 * Validates that a user can confirm a read receipt ONLY for themselves and ONLY once per version.
 */
export function validateReadReceiptSubmission(params: {
  actingUserId: string;
  targetUserId: string;
  announcement: Announcement;
  existingReceipts: AnnouncementReadReceipt[];
  checkboxChecked: boolean;
}): { ok: boolean; reason?: string } {
  const { actingUserId, targetUserId, announcement, existingReceipts, checkboxChecked } = params;

  if (!checkboxChecked) {
    return { ok: false, reason: 'Vui lòng tích vào ô "TÔI ĐÃ ĐỌC THÔNG BÁO NÀY" trước khi xác nhận.' };
  }
  if (!actingUserId || actingUserId !== targetUserId) {
    return { ok: false, reason: 'Không cho phép xác nhận đã đọc thay tài khoản khác.' };
  }
  if (!announcement.recipientUserIds.includes(actingUserId)) {
    return { ok: false, reason: 'Tài khoản của bạn không nằm trong danh sách người nhận thông báo này.' };
  }
  const alreadyConfirmed = existingReceipts.some(
    (r) =>
      r.announcementId === announcement.id &&
      r.announcementVersion === announcement.version &&
      r.userId === actingUserId
  );
  if (alreadyConfirmed) {
    return { ok: false, reason: 'Tài khoản đã xác nhận đọc phiên bản thông báo này rồi.' };
  }
  return { ok: true };
}

export function announcementMatchesCategory(
  ann: Pick<Announcement, 'category' | 'additionalCategories'>,
  category: AnnouncementCategory
): boolean {
  return ann.category === category || Boolean(ann.additionalCategories?.includes(category));
}

export function isPartyOnlyAnnouncement(
  ann: Pick<Announcement, 'category' | 'additionalCategories'>
): boolean {
  return ann.category === 'party' && (!ann.additionalCategories || ann.additionalCategories.length === 0);
}

/**
 * Filter announcements visible to the current user (strictly hides Party category if no Party access).
 */
export function getVisibleAnnouncements(
  announcements: Announcement[],
  user: UserProfile | null
): Announcement[] {
  const perms = resolvePermissions(user);
  return announcements.filter((a) => {
    if (a.status === 'archived' || a.status === 'recalled') {
      return perms.isLeadership;
    }
    if (a.category === 'party' && !perms.canAccessParty) {
      return false;
    }
    return a.status === 'published' || (user && a.createdBy === user.uid) || perms.isLeadership || perms.canApproveAnnouncement;
  });
}

/**
 * Check duplicate student record by studentCode or (fullName + dob + className).
 */
export function findDuplicateStudent(
  candidate: Pick<Student, 'studentCode' | 'fullName' | 'dob' | 'className'>,
  existingStudents: Student[],
  ignoreId?: string
): Student | undefined {
  const normCode = candidate.studentCode.trim().toUpperCase();
  const normName = candidate.fullName.trim().toLowerCase();
  return existingStudents.find((s) => {
    if (ignoreId && s.id === ignoreId) return false;
    if (s.studentCode.trim().toUpperCase() === normCode) return true;
    if (
      s.fullName.trim().toLowerCase() === normName &&
      s.dob === candidate.dob &&
      s.className.trim().toLowerCase() === candidate.className.trim().toLowerCase()
    ) {
      return true;
    }
    return false;
  });
}

/**
 * Validate safe HTTPS URLs for external AI tools and Government Portal links.
 */
export function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildTemplatePrompt(fields: {
  category: string;
  topic: string;
  objective: string;
  audience: string;
  grade: string;
  subject: string;
  duration: string;
  style: string;
  requirements: string;
}): string {
  return [
    `Đóng vai chuyên gia giáo dục tiểu học Việt Nam am hiểu Chương trình GDPT 2018 (Trường Tiểu học Hoài Nhơn, tỉnh Gia Lai).`,
    `Hãy xây dựng nội dung thuộc danh mục: ${fields.category}.`,
    `- Chủ đề: ${fields.topic}`,
    `- Mục tiêu cần đạt: ${fields.objective || 'Phát triển phẩm chất và năng lực học sinh tiểu học theo yêu cầu cần đạt'}`,
    `- Đối tượng áp dụng: ${fields.audience || 'Học sinh tiểu học'}`,
    `- Khối lớp: ${fields.grade || 'Khối 1–5'}`,
    `- Môn học / Lĩnh vực: ${fields.subject || 'Tổng hợp'}`,
    `- Thời lượng thực hiện: ${fields.duration || '35 phút (1 tiết)'}`,
    `- Phong cách trình bày: ${fields.style || 'Chuẩn mực sư phạm, trực quan, dễ áp dụng thực tế'}`,
    fields.requirements ? `- Yêu cầu cụ thể bổ sung: ${fields.requirements}` : '',
    `Định dạng đầu ra: trình bày rõ ràng theo từng mục, có bảng biểu hoặc gạch đầu dòng khoa học để áp dụng ngay trong công tác giảng dạy/quản trị.`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Validate adding or renaming a campus (non-empty and case-insensitive unique name).
 */
export function validateCampusName(
  name: string,
  existingCampuses: Campus[],
  ignoreId?: string
): { ok: boolean; error?: string } {
  const trimmed = name.trim();
  if (!trimmed) {
    return { ok: false, error: 'Vui lòng nhập tên điểm trường.' };
  }
  const duplicate = existingCampuses.find(
    (c) => c.id !== ignoreId && c.name.trim().toLowerCase() === trimmed.toLowerCase()
  );
  if (duplicate) {
    return { ok: false, error: `Điểm trường "${duplicate.name}" đã tồn tại trong hệ thống.` };
  }
  return { ok: true };
}

/**
 * Safely delete a campus while preserving at least 1 campus and atomically reassigning
 * any linked classes, students, and assets to a target remaining campus.
 */
export function removeCampusAndReassign(params: {
  campusId: string;
  targetCampusId?: string;
  campuses: Campus[];
  classes: SchoolClass[];
  students: Student[];
  assets: AssetItem[];
}): {
  ok: boolean;
  error?: string;
  deletedCampus?: Campus;
  fallbackCampus?: Campus;
  campuses?: Campus[];
  classes?: SchoolClass[];
  students?: Student[];
  assets?: AssetItem[];
  reassignedCounts?: { classes: number; students: number; assets: number };
} {
  const { campusId, targetCampusId, campuses, classes, students, assets } = params;
  const targetToDelete = campuses.find((c) => c.id === campusId);
  if (!targetToDelete) {
    return { ok: false, error: 'Không tìm thấy điểm trường cần xóa.' };
  }
  if (campuses.length <= 1) {
    return { ok: false, error: 'Không thể xóa điểm trường cuối cùng. Nhà trường phải có ít nhất 01 điểm trường.' };
  }

  const remaining = campuses.filter((c) => c.id !== campusId);
  const fallbackCampus =
    remaining.find((c) => c.id === targetCampusId) ||
    remaining.find((c) => c.isMain) ||
    remaining[0];

  const normalizedCampuses = targetToDelete.isMain
    ? remaining.map((c, idx) => (idx === 0 ? { ...c, isMain: true } : c))
    : remaining;

  let reassignedClasses = 0;
  const nextClasses = classes.map((cl) => {
    if (cl.campusId !== campusId) return cl;
    reassignedClasses++;
    return { ...cl, campusId: fallbackCampus.id, campusName: fallbackCampus.name };
  });

  let reassignedStudents = 0;
  const nextStudents = students.map((st) => {
    if (st.campusId !== campusId) return st;
    reassignedStudents++;
    return { ...st, campusId: fallbackCampus.id, campusName: fallbackCampus.name };
  });

  let reassignedAssets = 0;
  const nextAssets = assets.map((as) => {
    if (as.campusId !== campusId) return as;
    reassignedAssets++;
    return { ...as, campusId: fallbackCampus.id, campusName: fallbackCampus.name };
  });

  return {
    ok: true,
    deletedCampus: targetToDelete,
    fallbackCampus,
    campuses: normalizedCampuses,
    classes: nextClasses,
    students: nextStudents,
    assets: nextAssets,
    reassignedCounts: {
      classes: reassignedClasses,
      students: reassignedStudents,
      assets: reassignedAssets,
    },
  };
}

export const WEEKLY_SCHEDULE_STATUSES: WeeklyScheduleStatus[] = [
  'Chưa xử lý',
  'Chờ xử lý',
  'Đã xử lý',
];

const VI_WEEKDAYS = [
  'Chủ Nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
];

/**
 * Formats an ISO YYYY-MM-DD date string into Vietnamese day-of-week and dd/MM/yyyy
 * using local calendar date arithmetic (avoiding UTC midnight timezone shift).
 */
export function formatVietnameseDayDate(isoDate: string): {
  dayOfWeek: string;
  formattedDate: string;
  display: string;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) {
    return {
      dayOfWeek: '',
      formattedDate: isoDate || '',
      display: isoDate || 'Chưa chọn ngày',
    };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return {
      dayOfWeek: '',
      formattedDate: isoDate,
      display: isoDate,
    };
  }
  const dayOfWeek = VI_WEEKDAYS[dt.getDay()];
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  const formattedDate = `${dd}/${mm}/${year}`;
  return {
    dayOfWeek,
    formattedDate,
    display: `${dayOfWeek}, ${formattedDate}`,
  };
}

export interface WeeklyScheduleSummary {
  weekLabels: string[];
  items: ScheduleEvent[];
  counts: {
    total: number;
    done: number;
    waiting: number;
    unprocessed: number;
  };
}

/**
 * Pure filter, sort, and status counter for Weekly Work Schedule (Lịch công tác tuần).
 * Preserves Party isolation and computes status counts for the active week scope.
 */
export function summarizeWeeklySchedule(
  events: ScheduleEvent[],
  options: {
    weekLabel?: string;
    status?: WeeklyScheduleStatus | 'ALL';
    search?: string;
    canAccessParty?: boolean;
  } = {}
): WeeklyScheduleSummary {
  const { weekLabel = 'ALL', status = 'ALL', search = '', canAccessParty = false } = options;

  const accessible = events.filter((ev) => !ev.isPartyOnly || canAccessParty);

  const weekLabelSet = new Set<string>();
  for (const ev of accessible) {
    if (ev.weekLabel?.trim()) {
      weekLabelSet.add(ev.weekLabel.trim());
    }
  }
  const weekLabels = Array.from(weekLabelSet);

  const inSelectedWeek = accessible.filter(
    (ev) => weekLabel === 'ALL' || (ev.weekLabel || '').trim() === weekLabel
  );

  let done = 0;
  let waiting = 0;
  let unprocessed = 0;
  for (const ev of inSelectedWeek) {
    const st: WeeklyScheduleStatus = ev.workStatus || 'Chưa xử lý';
    if (st === 'Đã xử lý') done++;
    else if (st === 'Chờ xử lý') waiting++;
    else unprocessed++;
  }

  const normQuery = search.trim().toLowerCase();
  const items = inSelectedWeek
    .filter((ev) => {
      const st: WeeklyScheduleStatus = ev.workStatus || 'Chưa xử lý';
      if (status !== 'ALL' && st !== status) return false;
      if (!normQuery) return true;
      const hay = [
        ev.weekLabel || '',
        ev.title,
        ev.assigneeName || ev.hostName || '',
        ev.location || '',
        ev.scheduleType,
        ev.note || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(normQuery);
    })
    .sort((a, b) => {
      const cmpDate = (a.date || '').localeCompare(b.date || '');
      if (cmpDate !== 0) return cmpDate;
      return (a.timeRange || '').localeCompare(b.timeRange || '');
    });

  return {
    weekLabels,
    items,
    counts: {
      total: inSelectedWeek.length,
      done,
      waiting,
      unprocessed,
    },
  };
}

const VI_SHORT_WEEKDAYS = ['Chủ nhật', 'Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy'];

function parseIsoLocalDate(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function formatIsoLocalDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const dt = parseIsoLocalDate(isoDate);
  if (!dt) return isoDate;
  dt.setDate(dt.getDate() + days);
  return formatIsoLocalDate(dt);
}

/**
 * Returns the Monday (YYYY-MM-DD) of the ISO week containing isoDate.
 */
export function getMondayOfDate(isoDate: string): string {
  const dt = parseIsoLocalDate(isoDate);
  if (!dt) return isoDate;
  const day = dt.getDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  return formatIsoLocalDate(dt);
}

export function formatShortWeekdayDate(isoDate: string): {
  shortDay: string;
  formattedDate: string;
} {
  const dt = parseIsoLocalDate(isoDate);
  if (!dt) return { shortDay: '', formattedDate: isoDate };
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  return {
    shortDay: VI_SHORT_WEEKDAYS[dt.getDay()],
    formattedDate: `${dd}/${mm}/${dt.getFullYear()}`,
  };
}

export function formatWeekLabel(weekNumber: number, weekStartDate: string): string {
  const start = formatShortWeekdayDate(weekStartDate).formattedDate;
  const end = formatShortWeekdayDate(addDaysIso(weekStartDate, 6)).formattedDate;
  return `Tuần ${weekNumber} (${start} – ${end})`;
}

export function inferScheduleSession(ev: Pick<ScheduleEvent, 'session' | 'timeRange'>): WeeklyScheduleSession {
  if (ev.session === 'Sáng' || ev.session === 'Chiều') return ev.session;
  const m = /(\d{1,2})\s*[:hH]/.exec(ev.timeRange || '');
  if (m && Number(m[1]) >= 12) return 'Chiều';
  return 'Sáng';
}

/**
 * Strict RBAC for weekly schedule task assignment:
 * - Principal can always manage & update status.
 * - Teachers/staff can ONLY update status on tasks assigned to them (by UID, fullName, department, or school-wide).
 */
export function isTaskAssignedToUser(user: UserProfile | null, ev: ScheduleEvent): boolean {
  if (!user) return false;
  if (ev.assigneeUserId && ev.assigneeUserId === user.uid) return true;
  if (ev.assigneeUserIds && ev.assigneeUserIds.includes(user.uid)) return true;

  const assigneeText = (ev.assigneeName || ev.hostName || '').trim().toLowerCase();
  if (!assigneeText) return false;

  const fullNameNorm = user.fullName.trim().toLowerCase();
  if (fullNameNorm && assigneeText.includes(fullNameNorm)) return true;
  if (assigneeText.includes('toàn thể')) return true;

  const deptNorm = user.department.trim().toLowerCase();
  if (deptNorm && assigneeText.includes(deptNorm)) return true;

  return false;
}

export function canUserUpdateWeeklyScheduleStatus(
  user: UserProfile | null,
  ev: ScheduleEvent
): boolean {
  if (!user) return false;
  if (user.roles.includes('principal')) return true;
  return isTaskAssignedToUser(user, ev);
}

export interface WeeklyScheduleDayRow {
  isoDate: string;
  shortDay: string;
  formattedDate: string;
  sang: ScheduleEvent[];
  chieu: ScheduleEvent[];
}

export interface WeeklyScheduleGridResult {
  weekStartDate: string;
  weekEndDate: string;
  startFormatted: string;
  endFormatted: string;
  days: WeeklyScheduleDayRow[];
  counts: {
    total: number;
    done: number;
    waiting: number;
    unprocessed: number;
    assignedToMe: number;
  };
  allWeekItems: ScheduleEvent[];
}

/**
 * Builds the official 7-day (Monday..Sunday) Sáng/Chiều weekly work schedule table grid.
 */
export function buildWeeklyScheduleGrid(
  events: ScheduleEvent[],
  weekStartDate: string,
  options: {
    status?: WeeklyScheduleStatus | 'ALL';
    search?: string;
    onlyAssignedToMe?: boolean;
    currentUser?: UserProfile | null;
    canAccessParty?: boolean;
  } = {}
): WeeklyScheduleGridResult {
  const {
    status = 'ALL',
    search = '',
    onlyAssignedToMe = false,
    currentUser = null,
    canAccessParty = false,
  } = options;

  const monday = getMondayOfDate(weekStartDate);
  const sunday = addDaysIso(monday, 6);
  const startFormatted = formatShortWeekdayDate(monday).formattedDate;
  const endFormatted = formatShortWeekdayDate(sunday).formattedDate;

  const accessible = events.filter((ev) => !ev.isPartyOnly || canAccessParty);
  const inWeek = accessible.filter((ev) => ev.date >= monday && ev.date <= sunday);

  let done = 0;
  let waiting = 0;
  let unprocessed = 0;
  let assignedToMe = 0;

  for (const ev of inWeek) {
    const st: WeeklyScheduleStatus = ev.workStatus || 'Chưa xử lý';
    if (st === 'Đã xử lý') done++;
    else if (st === 'Chờ xử lý') waiting++;
    else unprocessed++;
    if (currentUser && isTaskAssignedToUser(currentUser, ev)) {
      assignedToMe++;
    }
  }

  const normQuery = search.trim().toLowerCase();
  const filtered = inWeek.filter((ev) => {
    const st: WeeklyScheduleStatus = ev.workStatus || 'Chưa xử lý';
    if (status !== 'ALL' && st !== status) return false;
    if (onlyAssignedToMe && (!currentUser || !isTaskAssignedToUser(currentUser, ev))) {
      return false;
    }
    if (!normQuery) return true;
    const hay = [
      ev.title,
      ev.assigneeName || ev.hostName || '',
      ev.location || '',
      ev.note || '',
      ev.scheduleType,
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(normQuery);
  });

  const days: WeeklyScheduleDayRow[] = Array.from({ length: 7 }, (_, idx) => {
    const isoDate = addDaysIso(monday, idx);
    const { shortDay, formattedDate } = formatShortWeekdayDate(isoDate);
    const dayItems = filtered
      .filter((ev) => ev.date === isoDate)
      .sort((a, b) => (a.timeRange || '').localeCompare(b.timeRange || ''));
    return {
      isoDate,
      shortDay,
      formattedDate,
      sang: dayItems.filter((ev) => inferScheduleSession(ev) === 'Sáng'),
      chieu: dayItems.filter((ev) => inferScheduleSession(ev) === 'Chiều'),
    };
  });

  return {
    weekStartDate: monday,
    weekEndDate: sunday,
    startFormatted,
    endFormatted,
    days,
    counts: {
      total: inWeek.length,
      done,
      waiting,
      unprocessed,
      assignedToMe,
    },
    allWeekItems: filtered,
  };
}

function normalizeHeaderKey(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseFlexibleExcelDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25569) {
    // Excel serial date (days since 1899-12-30)
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(raw).trim();
  if (!str) return null;

  // Match dd/MM/yyyy or dd-MM-yyyy anywhere in string (e.g. "Hai 21/12/2026" or "21/12/2026")
  const dmy = /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/.exec(str);
  if (dmy) {
    const day = String(Number(dmy[1])).padStart(2, '0');
    const month = String(Number(dmy[2])).padStart(2, '0');
    const year = dmy[3];
    const iso = `${year}-${month}-${day}`;
    return parseIsoLocalDate(iso) ? iso : null;
  }

  // Match yyyy-MM-dd
  const ymd = /(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/.exec(str);
  if (ymd) {
    const year = ymd[1];
    const month = String(Number(ymd[2])).padStart(2, '0');
    const day = String(Number(ymd[3])).padStart(2, '0');
    const iso = `${year}-${month}-${day}`;
    return parseIsoLocalDate(iso) ? iso : null;
  }

  return null;
}

function normalizeWorkStatus(raw: unknown): WeeklyScheduleStatus {
  const s = normalizeHeaderKey(String(raw || ''));
  if (s.includes('da xu ly') || s.includes('hoan thanh') || s === 'xong') return 'Đã xử lý';
  if (s.includes('cho xu ly') || s.includes('dang xu ly')) return 'Chờ xử lý';
  return 'Chưa xử lý';
}

function normalizeSession(raw: unknown): WeeklyScheduleSession {
  const s = normalizeHeaderKey(String(raw || ''));
  if (s.includes('chieu') || s === 'pm') return 'Chiều';
  return 'Sáng';
}

export interface ParsedWeeklyScheduleInput {
  title: string;
  scheduleType: ScheduleEvent['scheduleType'];
  weekNumber: number;
  weekLabel: string;
  weekStartDate: string;
  weekEndDate: string;
  date: string;
  session: WeeklyScheduleSession;
  timeRange: string;
  location: string;
  participants: string;
  hostName: string;
  assigneeName: string;
  assigneeUserId?: string;
  workStatus: WeeklyScheduleStatus;
  note?: string;
  isPartyOnly?: boolean;
  schoolYear: string;
}

/**
 * Parses rows from an uploaded Excel file into structured weekly schedule items.
 * Handles merged day cells (inherits previous row's date when date cell is blank),
 * dd/MM/yyyy and ISO dates, Excel serial dates, and auto-matches assignees to user accounts.
 */
export function parseWeeklyScheduleExcelRows(
  rawRows: Record<string, unknown>[],
  options: {
    defaultWeekNumber: number;
    defaultWeekStartDate: string;
    users: UserProfile[];
    schoolYear: string;
  }
): {
  items: ParsedWeeklyScheduleInput[];
  skipped: number;
  errors: string[];
} {
  const { defaultWeekNumber, defaultWeekStartDate, users, schoolYear } = options;
  const items: ParsedWeeklyScheduleInput[] = [];
  const errors: string[] = [];
  let skipped = 0;
  let lastValidDate = defaultWeekStartDate;

  rawRows.forEach((rawRow, index) => {
    const byNormKey = new Map<string, unknown>();
    for (const [k, v] of Object.entries(rawRow)) {
      byNormKey.set(normalizeHeaderKey(k), v);
    }

    const pick = (candidates: string[]): unknown => {
      for (const c of candidates) {
        if (byNormKey.has(c)) return byNormKey.get(c);
      }
      for (const [k, v] of byNormKey.entries()) {
        if (candidates.some((c) => k.includes(c))) return v;
      }
      return '';
    };

    const rawTitle = String(
      pick(['noi dung cong viec', 'noi dung', 'cong viec', 'title']) || ''
    ).trim();
    const rawDate = pick(['thu ngay', 'ngay', 'date']);
    const parsedDate = parseFlexibleExcelDate(rawDate);
    if (parsedDate) {
      lastValidDate = parsedDate;
    }

    if (!rawTitle) {
      skipped++;
      return;
    }

    const effectiveDate = parsedDate || lastValidDate;
    if (!effectiveDate || !parseIsoLocalDate(effectiveDate)) {
      errors.push(`Dòng ${index + 2}: Không nhận diện được ngày hợp lệ.`);
      skipped++;
      return;
    }

    const rawWeek = String(pick(['tuan', 'week']) || '').trim();
    const weekNumMatch = /(\d+)/.exec(rawWeek);
    const weekNumber = weekNumMatch ? Number(weekNumMatch[1]) : defaultWeekNumber;
    const weekStartDate = getMondayOfDate(effectiveDate);
    const weekEndDate = addDaysIso(weekStartDate, 6);
    const weekLabel = formatWeekLabel(weekNumber, weekStartDate);

    const session = normalizeSession(pick(['buoi', 'session']));
    const rawAssignee = String(
      pick(['nguoi thuc hien', 'phu trach', 'assignee', 'don vi thuc hien']) || ''
    ).trim();
    const assigneeName = rawAssignee || 'Ban giám hiệu';

    const matchedUser = users.find((u) => {
      const fn = u.fullName.trim().toLowerCase();
      return fn && assigneeName.toLowerCase().includes(fn);
    });

    const rawTime = String(pick(['khung gio', 'gio', 'thoi gian']) || '').trim();
    const rawLoc = String(pick(['dia diem', 'phong', 'location']) || '').trim();
    const rawNote = String(pick(['ghi chu', 'note']) || '').trim();
    const workStatus = normalizeWorkStatus(pick(['trang thai', 'status']));

    items.push({
      title: rawTitle,
      scheduleType: 'Lịch công tác tuần',
      weekNumber,
      weekLabel,
      weekStartDate,
      weekEndDate,
      date: effectiveDate,
      session,
      timeRange: rawTime || (session === 'Sáng' ? '07:30 – 11:00' : '13:30 – 16:30'),
      location: rawLoc || 'Trường Tiểu học Hoài Nhơn',
      participants: assigneeName,
      hostName: assigneeName,
      assigneeName,
      assigneeUserId: matchedUser?.uid,
      workStatus,
      note: rawNote || undefined,
      isPartyOnly: false,
      schoolYear,
    });
  });

  return { items, skipped, errors };
}

// =============================================================================
// Unified Class & Student Management: Credentials, GVCN Scoping, Lock & Weeks
// =============================================================================

export const ATTENDANCE_META: Record<
  AttendanceCode,
  { code: AttendanceCode; shortLabel: string; fullLabel: string }
> = {
  C: { code: 'C', shortLabel: 'C', fullLabel: 'Có mặt' },
  P: { code: 'P', shortLabel: 'P', fullLabel: 'Nghỉ có phép' },
  K: { code: 'K', shortLabel: 'K', fullLabel: 'Nghỉ không phép' },
  M: { code: 'M', shortLabel: 'M', fullLabel: 'Đi muộn' },
};

export interface SchoolWeekOption {
  weekNumber: number;
  startDate: string;
  endDate: string;
  startFormatted: string;
  endFormatted: string;
  label: string;
}

/**
 * Generates the list of 35 school weeks for selection in attendance & weekly comments.
 * Anchored at Monday 2026-08-31 so Week 17 aligns with 21/12/2026 – 27/12/2026.
 */
export function buildSchoolWeeksList(
  anchorWeek1Monday = '2026-08-31',
  totalWeeks = 35
): SchoolWeekOption[] {
  const weeks: SchoolWeekOption[] = [];
  for (let w = 1; w <= totalWeeks; w++) {
    const startDate = addDaysIso(anchorWeek1Monday, (w - 1) * 7);
    const endDate = addDaysIso(startDate, 6);
    const startFormatted = formatShortWeekdayDate(startDate).formattedDate;
    const endFormatted = formatShortWeekdayDate(endDate).formattedDate;
    weeks.push({
      weekNumber: w,
      startDate,
      endDate,
      startFormatted,
      endFormatted,
      label: `Tuần ${w} (${startFormatted} – ${endFormatted})`,
    });
  }
  return weeks;
}

/**
 * Deterministically creates an individual login account & password for each student.
 */
export function generateStudentCredentials(
  studentCode: string,
  dob?: string
): { accountUsername: string; accountPassword: string } {
  const cleanCode = (studentCode || 'HS0001')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const accountUsername = `hs.${cleanCode || 'hoainhon'}`;

  const digits = cleanCode.replace(/[^0-9]/g, '');
  const dobMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dob || '').trim());
  const suffix = dobMatch
    ? `${dobMatch[3]}${dobMatch[2]}`
    : digits.slice(-4).padStart(4, '0');
  const codeTail = digits.slice(-3).padStart(3, '0');
  const accountPassword = `HN@${codeTail}${suffix.slice(0, 2)}`;

  return { accountUsername, accountPassword };
}

/**
 * Determines whether a user is the assigned Homeroom Teacher (GVCN) of a given class.
 */
export function isUserHomeroomOfClass(
  user: UserProfile | null,
  cls: Pick<SchoolClass, 'homeroomTeacherUserId' | 'homeroomTeacherName' | 'homeroomTeacherId'>
): boolean {
  if (!user) return false;
  if (cls.homeroomTeacherUserId && cls.homeroomTeacherUserId === user.uid) {
    return true;
  }
  if (user.staffId && cls.homeroomTeacherId && user.staffId === cls.homeroomTeacherId) {
    return true;
  }
  const userName = user.fullName.trim().toLowerCase();
  const teacherName = (cls.homeroomTeacherName || '').trim().toLowerCase();
  return Boolean(userName && teacherName && userName === teacherName);
}

/**
 * Class visibility RBAC:
 * - School Admin / Leadership see all classes.
 * - Homeroom Teachers (GVCN) see ONLY their own homeroom class(es).
 * - Other staff without a homeroom assignment see [].
 */
export function getVisibleClassesForUser(
  classes: SchoolClass[],
  user: UserProfile | null
): SchoolClass[] {
  if (!user) return [];
  const perms = resolvePermissions(user);
  if (perms.isAdmin || perms.isLeadership) return classes;
  return classes.filter((cls) => isUserHomeroomOfClass(user, cls));
}

/**
 * Student visibility RBAC:
 * - School Admin / Leadership see all students.
 * - Homeroom Teachers (GVCN) see ONLY students belonging to their own class(es).
 */
export function getVisibleStudentsForUser(
  students: Student[],
  classes: SchoolClass[],
  user: UserProfile | null,
  includeDeleted = false
): Student[] {
  if (!user) return [];
  const base = includeDeleted ? students : students.filter((st) => st.status !== 'deleted');
  const perms = resolvePermissions(user);
  if (perms.isAdmin || perms.isLeadership) return base;
  const allowedClassIds = new Set(getVisibleClassesForUser(classes, user).map((c) => c.id));
  return base.filter((st) => allowedClassIds.has(st.classId));
}

/**
 * Class & Student roster mutation RBAC:
 * - School Admin / Leadership can manage classes & rosters (and lock/unlock).
 * - Once a class is locked (`isLocked === true`) by school administration, GVCN CANNOT
 *   modify class details or add/edit/delete/import students.
 * - While unlocked (`!cls.isLocked`), the class's GVCN may manage their class roster.
 */
export function canUserEditClassRoster(
  user: UserProfile | null,
  cls: SchoolClass
): boolean {
  if (!user) return false;
  const perms = resolvePermissions(user);
  if (perms.isAdmin || perms.isLeadership) return true;
  if (cls.isLocked) return false;
  return isUserHomeroomOfClass(user, cls);
}

/**
 * Weekly Attendance & Comment RBAC:
 * - Allowed for School Admin / Leadership AND the class's GVCN even after the class is locked!
 */
export function canUserManageWeeklyTracking(
  user: UserProfile | null,
  cls: SchoolClass
): boolean {
  if (!user) return false;
  const perms = resolvePermissions(user);
  if (perms.isAdmin || perms.isLeadership) return true;
  return isUserHomeroomOfClass(user, cls);
}

export function makeStudentWeeklyRecordId(
  classId: string,
  studentId: string,
  weekNumber: number
): string {
  return `${classId}_${studentId}_w${weekNumber}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function computeWeeklyAttendanceSummary(
  record?: Pick<StudentWeeklyRecord, 'mon' | 'tue' | 'wed' | 'thu' | 'fri'> | null
): { present: number; excused: number; unexcused: number; late: number } {
  const days: AttendanceCode[] = record
    ? [record.mon, record.tue, record.wed, record.thu, record.fri]
    : ['C', 'C', 'C', 'C', 'C'];
  let present = 0;
  let excused = 0;
  let unexcused = 0;
  let late = 0;
  for (const d of days) {
    if (d === 'P') excused++;
    else if (d === 'K') unexcused++;
    else if (d === 'M') late++;
    else present++;
  }
  return { present, excused, unexcused, late };
}

export interface ParsedClassStudentInput {
  studentCode: string;
  fullName: string;
  dob: string;
  gender: 'Nam' | 'Nữ';
  ethnicity: string;
  address: string;
  parentName: string;
  parentPhone: string;
  classId: string;
  className: string;
  grade: 1 | 2 | 3 | 4 | 5;
  campusId: string;
  campusName: string;
  schoolYear: string;
  studyStatus: Student['studyStatus'];
  isDisability: boolean;
  isPolicyStudent: boolean;
  policyNote?: string;
  accountUsername: string;
  accountPassword: string;
}

/**
 * Parses Excel rows directly into a specific class's student roster,
 * automatically generating an individual account username & password for every student.
 */
export function parseClassStudentsExcelRows(
  rawRows: Record<string, unknown>[],
  targetClass: SchoolClass,
  schoolYear: string,
  existingCount = 0
): {
  items: ParsedClassStudentInput[];
  skipped: number;
} {
  const items: ParsedClassStudentInput[] = [];
  let skipped = 0;

  rawRows.forEach((rawRow, idx) => {
    const byNormKey = new Map<string, unknown>();
    for (const [k, v] of Object.entries(rawRow)) {
      byNormKey.set(normalizeHeaderKey(k), v);
    }

    const pick = (candidates: string[]): unknown => {
      for (const c of candidates) {
        if (byNormKey.has(c)) return byNormKey.get(c);
      }
      for (const [k, v] of byNormKey.entries()) {
        if (candidates.some((c) => k.includes(c))) return v;
      }
      return '';
    };

    const fullName = String(pick(['ho va ten', 'ho ten', 'ten hoc sinh', 'fullname']) || '').trim();
    if (!fullName) {
      skipped++;
      return;
    }

    const rawCode = String(pick(['ma hoc sinh', 'ma hs', 'studentcode']) || '').trim();
    const studentCode =
      rawCode ||
      `HN${schoolYear.slice(2, 4)}${targetClass.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase()}${String(
        existingCount + idx + 1
      ).padStart(2, '0')}`;

    const rawDob = pick(['ngay sinh', 'dob']);
    const dob = parseFlexibleExcelDate(rawDob) || String(rawDob || '').trim() || '2019-01-01';

    const rawGender = normalizeHeaderKey(String(pick(['gioi tinh', 'gender']) || ''));
    const gender: 'Nam' | 'Nữ' = rawGender.includes('nu') || rawGender === 'f' ? 'Nữ' : 'Nam';

    const ethnicity = String(pick(['dan toc', 'ethnicity']) || '').trim() || 'Kinh';
    const address =
      String(pick(['dia chi', 'cho o', 'address']) || '').trim() ||
      'Phường Hoài Nhơn, Tỉnh Gia Lai';
    const parentName = String(pick(['phu huynh', 'ho ten phu huynh', 'cha me']) || '').trim();
    const parentPhone = String(pick(['so dien thoai', 'dien thoai', 'sdt', 'phone']) || '').trim();

    const rawDisability = normalizeHeaderKey(String(pick(['khuyet tat', 'disability']) || ''));
    const isDisability = rawDisability === 'co' || rawDisability === 'yes' || rawDisability === 'x' || rawDisability === 'true';

    const rawPolicy = normalizeHeaderKey(String(pick(['chinh sach', 'policy']) || ''));
    const isPolicyStudent = rawPolicy === 'co' || rawPolicy === 'yes' || rawPolicy === 'x' || rawPolicy === 'true';
    const policyNote = String(pick(['ghi chu chinh sach', 'ghi chu', 'note']) || '').trim() || undefined;

    const generated = generateStudentCredentials(studentCode, dob);
    const rawUsername = String(pick(['tai khoan', 'username', 'ten dang nhap']) || '').trim();
    const rawPassword = String(pick(['mat khau', 'password']) || '').trim();

    items.push({
      studentCode,
      fullName,
      dob,
      gender,
      ethnicity,
      address,
      parentName,
      parentPhone,
      classId: targetClass.id,
      className: targetClass.name,
      grade: targetClass.grade,
      campusId: targetClass.campusId,
      campusName: targetClass.campusName,
      schoolYear,
      studyStatus: 'Đang học',
      isDisability,
      isPolicyStudent,
      policyNote,
      accountUsername: rawUsername || generated.accountUsername,
      accountPassword: rawPassword || generated.accountPassword,
    });
  });

  return { items, skipped };
}

/**
 * Resolves the organizational domain scope ('school' | 'professional' | 'party') of any TaskItem
 * so both newly tagged tasks and legacy records are counted accurately in live dashboard stats.
 */
export function resolveTaskDomainScope(task: TaskItem): TaskDomainScope {
  if (task.domainScope === 'school' || task.domainScope === 'professional' || task.domainScope === 'party') {
    return task.domainScope;
  }
  const haystack = `${task.title} ${task.assigneeDepartment} ${task.description}`.toLowerCase();
  if (
    haystack.includes('đảng') ||
    haystack.includes('chi bộ') ||
    haystack.includes('đảng ủy') ||
    haystack.includes('nghị quyết')
  ) {
    return 'party';
  }
  if (
    task.targetType === 'Tổ chuyên môn' ||
    haystack.includes('tổ chuyên môn') ||
    haystack.includes('chuyên đề') ||
    haystack.includes('thao giảng') ||
    haystack.includes('stem') ||
    haystack.includes('dự giờ')
  ) {
    return 'professional';
  }
  return 'school';
}

export interface SystemOverviewStats {
  school: {
    staffCount: number;
    classCount: number;
    studentCount: number;
    assetsNeedRepair: number;
    assetsTotal: number;
    tasksIncomplete: number;
    tasksCompleted: number;
  };
  professional: {
    tasksIncomplete: number;
    tasksCompleted: number;
  };
  party: {
    tasksIncomplete: number;
    tasksCompleted: number;
  };
}

/**
 * Pure live computation for the official bottom "THỐNG KÊ TỔNG THỂ HỆ THỐNG" summary table.
 * Derived directly from real application/Firestore collections with zero hardcoded numbers.
 */
export function computeSystemOverviewStats(
  data: Pick<SchoolStateData, 'staff' | 'classes' | 'students' | 'assets' | 'tasks'> & {
    equipmentReports?: EquipmentDefectReport[];
  },
  canAccessParty: boolean
): SystemOverviewStats {
  const activeStaff = data.staff.filter((s) => s.status !== 'archived' && s.status !== 'deleted');
  const activeClasses = data.classes.filter((c) => c.status !== 'archived' && c.status !== 'deleted');
  const activeStudents = data.students.filter(
    (s) => s.status !== 'archived' && s.status !== 'deleted' && s.studyStatus !== 'Chuyển đi' && s.studyStatus !== 'Ngừng theo dõi'
  );
  const activeAssets = data.assets.filter((a) => a.status !== 'archived');
  const openDefectReports = (data.equipmentReports || []).filter(
    (r) => r.status !== 'archived' && r.reportStatus !== 'Đã sửa xong'
  ).length;
  const assetsNeedRepair =
    activeAssets.filter((a) => a.condition === 'Hư hỏng' || a.condition === 'Đang bảo trì').length +
    openDefectReports;

  let schoolIncomplete = 0;
  let schoolCompleted = 0;
  let profIncomplete = 0;
  let profCompleted = 0;
  let partyIncomplete = 0;
  let partyCompleted = 0;

  for (const task of data.tasks) {
    if (task.status === 'archived') continue;
    const scope = resolveTaskDomainScope(task);
    const isDone = task.taskStatus === 'Hoàn thành';
    if (scope === 'party') {
      if (canAccessParty) {
        if (isDone) partyCompleted++;
        else partyIncomplete++;
      }
    } else if (scope === 'professional') {
      if (isDone) profCompleted++;
      else profIncomplete++;
    } else {
      if (isDone) schoolCompleted++;
      else schoolIncomplete++;
    }
  }

  return {
    school: {
      staffCount: activeStaff.length,
      classCount: activeClasses.length,
      studentCount: activeStudents.length,
      assetsNeedRepair,
      assetsTotal: activeAssets.length,
      tasksIncomplete: schoolIncomplete,
      tasksCompleted: schoolCompleted,
    },
    professional: {
      tasksIncomplete: profIncomplete,
      tasksCompleted: profCompleted,
    },
    party: {
      tasksIncomplete: partyIncomplete,
      tasksCompleted: partyCompleted,
    },
  };
}

export interface AggregateReadStats {
  announcementCount: number;
  totalExpected: number;
  totalRead: number;
  totalUnread: number;
  latestReadCount: number;
  latestTotalRecipients: number;
  latestUnreadCount: number;
}

/**
 * Pure live read/unread statistics across a list of announcements (for Panel 1 & Panel 2 footers).
 */
export function computeAggregateReadStats(
  announcements: Announcement[],
  allUsers: UserProfile[],
  allReceipts: AnnouncementReadReceipt[]
): AggregateReadStats {
  let totalExpected = 0;
  let totalRead = 0;
  let totalUnread = 0;
  let latestReadCount = 0;
  let latestTotalRecipients = 0;
  let latestUnreadCount = 0;

  announcements.forEach((ann, idx) => {
    const s = computeAnnouncementReadStats(ann, allUsers, allReceipts);
    totalExpected += s.totalRecipients;
    totalRead += s.readCount;
    totalUnread += s.unreadCount;
    if (idx === 0) {
      latestReadCount = s.readCount;
      latestTotalRecipients = s.totalRecipients;
      latestUnreadCount = s.unreadCount;
    }
  });

  return {
    announcementCount: announcements.length,
    totalExpected,
    totalRead,
    totalUnread,
    latestReadCount,
    latestTotalRecipients,
    latestUnreadCount,
  };
}

/**
 * Validates photo image URLs: permits safe local `/assets/...`, access-controlled `/api/files/gallery/...`,
 * and `https://` URLs only.
 */
export function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (
    (trimmed.startsWith('/assets/') || trimmed.startsWith('/api/files/gallery/')) &&
    !trimmed.includes('..') &&
    !trimmed.includes('\\')
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getVisibleActivityPhotos(
  photos: ActivityPhoto[],
  canAccessParty: boolean
): ActivityPhoto[] {
  return photos
    .filter((p) => p.status !== 'archived' && (p.category !== 'Đảng bộ' || canAccessParty))
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate) || b.createdAt.localeCompare(a.createdAt));
}

// =============================================================================
// Department-Separated Announcements & Bell Badge Logic
// =============================================================================

export interface BellAnnouncementItem {
  announcement: Announcement;
  stats: ReturnType<typeof computeAnnouncementReadStats>;
  allStaffRead: boolean;
  isCurrentUserRead: boolean;
}

export interface DepartmentBellBucket {
  category: AnnouncementCategory;
  totalCount: number;
  pendingCount: number;
  allStaffRead: boolean;
  items: BellAnnouncementItem[];
  pendingItems: BellAnnouncementItem[];
}

export interface BellNotificationsSummary {
  badgeCount: number;
  allStaffFinishedReading: boolean;
  pendingAnnouncements: BellAnnouncementItem[];
  allVisibleWithStats: BellAnnouncementItem[];
  byDepartment: Record<AnnouncementCategory, DepartmentBellBucket>;
}

/**
 * Computes bell notifications grouped by department.
 * Rule:
 * - Shows the count of latest visible published announcements that STILL have unread staff (`stats.unreadCount > 0`).
 * - Once ALL assigned staff confirm reading an announcement (`stats.unreadCount === 0`), it is no longer counted on the bell.
 * - When all visible announcements have been read by all assigned staff, `badgeCount` becomes 0 so the bell hides its numeric badge completely.
 * - Enforces strict Party isolation for non-Party accounts and guests.
 */
export function computeBellNotifications(
  announcements: Announcement[],
  allUsers: UserProfile[],
  allReceipts: AnnouncementReadReceipt[],
  currentUser: UserProfile | null
): BellNotificationsSummary {
  const visible = currentUser
    ? getVisibleAnnouncements(announcements, currentUser)
    : announcements.filter((a) => a.status === 'published' && a.category !== 'party');

  const sorted = [...visible].sort((a, b) => {
    const dateA = a.issuedDate || a.createdAt.slice(0, 10);
    const dateB = b.issuedDate || b.createdAt.slice(0, 10);
    return dateB.localeCompare(dateA) || b.createdAt.localeCompare(a.createdAt);
  });

  const allVisibleWithStats: BellAnnouncementItem[] = sorted.map((ann) => {
    const stats = computeAnnouncementReadStats(ann, allUsers, allReceipts);
    const allStaffRead = stats.unreadCount === 0;
    const isCurrentUserRead = currentUser
      ? allReceipts.some(
          (r) =>
            r.announcementId === ann.id &&
            r.announcementVersion === ann.version &&
            r.userId === currentUser.uid
        )
      : false;
    return {
      announcement: ann,
      stats,
      allStaffRead,
      isCurrentUserRead,
    };
  });

  const pendingAnnouncements = allVisibleWithStats.filter((item) => item.stats.unreadCount > 0);

  const buildBucket = (cat: AnnouncementCategory): DepartmentBellBucket => {
    const items = allVisibleWithStats.filter(
      (item) => item.announcement.status === 'published' && announcementMatchesCategory(item.announcement, cat)
    );
    const pendingItems = items.filter((item) => item.stats.unreadCount > 0);
    return {
      category: cat,
      totalCount: items.length,
      pendingCount: pendingItems.length,
      allStaffRead: pendingItems.length === 0,
      items,
      pendingItems,
    };
  };

  const byDepartment: Record<AnnouncementCategory, DepartmentBellBucket> = {
    school: buildBucket('school'),
    professional: buildBucket('professional'),
    party: buildBucket('party'),
    union: buildBucket('union'),
    directive: buildBucket('directive'),
  };

  const publishedPending = pendingAnnouncements.filter((item) => item.announcement.status === 'published');

  return {
    badgeCount: publishedPending.length,
    allStaffFinishedReading: publishedPending.length === 0,
    pendingAnnouncements: publishedPending,
    allVisibleWithStats,
    byDepartment,
  };
}

// =============================================================================
// Staff File (Excel / CSV) & Database JSON Import Parser
// =============================================================================

export type ParsedStaffInput = Omit<StaffMember, 'id' | 'schoolId' | 'status' | 'createdBy'>;

export interface ParseStaffRowsResult {
  items: ParsedStaffInput[];
  duplicates: number;
  skipped: number;
}

function resolveStaffTeam(
  rawTeam: string,
  teams: ProfessionalTeam[]
): { teamId: string; teamName: string } {
  const fallback = teams[0] || { id: 'team-1', name: 'Tổ Chuyên môn 1' };
  const cleaned = normalizeHeaderKey(rawTeam);
  if (!cleaned) return { teamId: fallback.id, teamName: fallback.name };

  // Match exact or partial team name / code / id
  const direct = teams.find((t) => {
    const tName = normalizeHeaderKey(t.name);
    const tCode = normalizeHeaderKey(t.code);
    const tId = normalizeHeaderKey(t.id);
    return tName === cleaned || tCode === cleaned || tId === cleaned || tName.includes(cleaned) || cleaned.includes(tName);
  });
  if (direct) return { teamId: direct.id, teamName: direct.name };

  if (cleaned.includes('van phong') || cleaned === 'vp' || cleaned.includes('hanh chinh')) {
    const vp = teams.find((t) => normalizeHeaderKey(t.name).includes('van phong') || t.id === 'team-vp');
    if (vp) return { teamId: vp.id, teamName: vp.name };
  }

  const digitMatch = /\b([1-5])\b/.exec(cleaned);
  if (digitMatch) {
    const byNum = teams.find((t) => t.name.includes(digitMatch[1]) || t.id === `team-${digitMatch[1]}`);
    if (byNum) return { teamId: byNum.id, teamName: byNum.name };
  }

  return { teamId: fallback.id, teamName: fallback.name };
}

function resolveStaffType(rawType: string, position: string): StaffMember['staffType'] {
  const norm = normalizeHeaderKey(rawType);
  if (norm.includes('quan ly') || norm.includes('cbql') || norm.includes('bgh')) {
    return 'Cán bộ quản lý';
  }
  if (norm.includes('nhan vien') || norm === 'nv') {
    return 'Nhân viên';
  }
  if (norm.includes('giao vien') || norm === 'gv') {
    return 'Giáo viên';
  }
  const posNorm = normalizeHeaderKey(position);
  if (posNorm.includes('hieu truong') || posNorm.includes('pho hieu truong')) {
    return 'Cán bộ quản lý';
  }
  if (
    posNorm.includes('ke toan') ||
    posNorm.includes('van thu') ||
    posNorm.includes('thu vien') ||
    posNorm.includes('y te') ||
    posNorm.includes('bao ve') ||
    posNorm.includes('nhan vien')
  ) {
    return 'Nhân viên';
  }
  return 'Giáo viên';
}

function resolveWorkStatus(rawStatus: string): StaffMember['workStatus'] {
  const norm = normalizeHeaderKey(rawStatus);
  if (norm.includes('nghi phep')) return 'Nghỉ phép';
  if (norm.includes('chuyen')) return 'Chuyển công tác';
  if (norm.includes('nghi huu') || norm.includes('huu')) return 'Nghỉ hưu';
  return 'Đang công tác';
}

/**
 * Pure parser for Staff Excel / CSV rows.
 * Supports Vietnamese & English column headers, maps team names cleanly,
 * auto-generates missing codes/emails, and filters duplicate staff codes/emails.
 */
export function parseStaffExcelRows(
  rawRows: Record<string, unknown>[],
  options: {
    teams: ProfessionalTeam[];
    existingStaff: Pick<StaffMember, 'staffCode' | 'email'>[];
    schoolYear: string;
  }
): ParseStaffRowsResult {
  const items: ParsedStaffInput[] = [];
  let duplicates = 0;
  let skipped = 0;

  const seenCodes = new Set(
    options.existingStaff.map((s) => s.staffCode.trim().toLowerCase()).filter(Boolean)
  );
  const seenEmails = new Set(
    options.existingStaff.map((s) => s.email.trim().toLowerCase()).filter(Boolean)
  );
  let seq = options.existingStaff.length + 1;

  rawRows.forEach((rawRow) => {
    const byNormKey = new Map<string, unknown>();
    for (const [k, v] of Object.entries(rawRow)) {
      byNormKey.set(normalizeHeaderKey(k), v);
    }

    const pick = (candidates: string[]): unknown => {
      for (const c of candidates) {
        if (byNormKey.has(c)) return byNormKey.get(c);
      }
      for (const [k, v] of byNormKey.entries()) {
        if (candidates.some((c) => k.includes(c))) return v;
      }
      return '';
    };

    const fullName = String(
      pick(['ho va ten', 'ho ten', 'ten nhan su', 'ten giao vien', 'fullname', 'name']) || ''
    ).trim();
    if (!fullName) {
      skipped++;
      return;
    }

    let staffCode = String(
      pick(['ma can bo', 'ma ns', 'ma nhan su', 'ma cb', 'ma gv', 'staffcode', 'code']) || ''
    ).trim();
    if (!staffCode) {
      while (seenCodes.has(`ns-${String(seq).padStart(3, '0')}`)) {
        seq++;
      }
      staffCode = `NS-${String(seq).padStart(3, '0')}`;
      seq++;
    }

    const rawEmail = String(pick(['dia chi email', 'email', 'thu dien tu']) || '').trim();
    const email =
      rawEmail ||
      `${staffCode.toLowerCase().replace(/[^a-z0-9]/g, '')}@hoainhon.edu.vn`;

    const codeKey = staffCode.toLowerCase();
    const emailKey = email.toLowerCase();
    if (seenCodes.has(codeKey) || (rawEmail && seenEmails.has(emailKey))) {
      duplicates++;
      return;
    }

    seenCodes.add(codeKey);
    seenEmails.add(emailKey);

    const rawDob = pick(['ngay sinh', 'nam sinh', 'dob']);
    const dob = parseFlexibleExcelDate(rawDob) || String(rawDob || '').trim() || '1990-01-01';

    const rawGender = normalizeHeaderKey(String(pick(['gioi tinh', 'gender']) || ''));
    const gender: 'Nam' | 'Nữ' =
      rawGender.includes('nu') || rawGender === 'f' ? 'Nữ' : 'Nam';

    const position =
      String(pick(['chuc vu', 'chuc danh', 'position', 'title']) || '').trim() || 'Giáo viên';

    const rawStaffType = String(
      pick(['vi tri viec lam', 'phan loai', 'nhom nhan su', 'loai', 'stafftype']) || ''
    ).trim();
    const staffType = resolveStaffType(rawStaffType, position);

    const rawTeam = String(
      pick(['ten to bo mon', 'to chuyen mon', 'to cm', 'bo phan', 'phong ban', 'teamname', 'team', 'to']) || ''
    ).trim();
    const resolvedTeam = resolveStaffTeam(rawTeam, options.teams);

    const subject =
      String(
        pick(['ten mon day chinh', 'mon giang day', 'mon day', 'chuyen mon', 'nhiem vu', 'subject']) || ''
      ).trim() || (staffType === 'Nhân viên' ? 'Hành chính – Văn phòng' : 'Văn hóa tiểu học');

    const qualification =
      String(pick(['trinh do', 'bang cap', 'qualification']) || '').trim() || 'Đại học GDTH';

    const phone = String(
      pick(['so dien thoai can bo', 'so dien thoai', 'dien thoai', 'sdt', 'phone']) || ''
    ).trim();

    const rawJoinDate = pick(['ngay vao truong', 'ngay vao nganh', 'vao nganh', 'joindate']);
    const joinDate =
      parseFlexibleExcelDate(rawJoinDate) || String(rawJoinDate || '').trim() || '2020-09-01';

    const workStatus = resolveWorkStatus(
      String(pick(['trang thai', 'tinh trang', 'workstatus']) || '')
    );

    const rawParty = pick(['dang vien', 'la dang vien', 'ispartymember']);
    const rawPartyDate = String(pick(['ngay vao dang']) || '').trim();
    const rawPartyPlace = String(pick(['noi ket nap dang']) || '').trim();
    const partyNorm = normalizeHeaderKey(String(rawParty ?? ''));
    const isPartyMember =
      rawParty === true ||
      partyNorm === 'co' ||
      partyNorm === 'yes' ||
      partyNorm === 'x' ||
      partyNorm === 'true' ||
      partyNorm === '1' ||
      Boolean(rawPartyDate || rawPartyPlace);

    const homeroomClass =
      String(pick(['lop chu nhiem', 'chu nhiem', 'gvcn', 'homeroomclass']) || '').trim() ||
      undefined;

    items.push({
      staffCode,
      fullName,
      dob,
      gender,
      position,
      staffType,
      teamId: resolvedTeam.teamId,
      teamName: resolvedTeam.teamName,
      subject,
      qualification,
      phone,
      email,
      joinDate,
      workStatus,
      isPartyMember,
      ...(homeroomClass ? { homeroomClass } : {}),
      schoolYear: options.schoolYear,
    });
  });

  return { items, duplicates, skipped };
}

/**
 * Parses a JSON staff file (direct array, `{ staff: [...] }`, or `{ data: { staff: [...] } }`)
 * using the same validation and duplicate-prevention pipeline as Excel/CSV imports.
 */
export function parseStaffJsonData(
  rawJsonText: string,
  options: {
    teams: ProfessionalTeam[];
    existingStaff: Pick<StaffMember, 'staffCode' | 'email'>[];
    schoolYear: string;
  }
): { ok: boolean; error?: string; result?: ParseStaffRowsResult } {
  try {
    const parsed = JSON.parse(rawJsonText);
    const list: unknown = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.staff)
        ? parsed.staff
        : Array.isArray(parsed?.data?.staff)
          ? parsed.data.staff
          : null;
    if (!Array.isArray(list)) {
      return {
        ok: false,
        error: 'Tệp JSON phải là danh sách nhân sự (mảng hoặc thuộc tính "staff").',
      };
    }
    const rows = list.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
    return {
      ok: true,
      result: parseStaffExcelRows(rows, options),
    };
  } catch {
    return {
      ok: false,
      error: 'Định dạng JSON không hợp lệ. Vui lòng kiểm tra lại tệp nhân sự.',
    };
  }
}

// =============================================================================
// Section-Scoped Notifications, Staff-to-Account Sync & Password Validation
// =============================================================================

/**
 * Maps any active workspace module to its corresponding notification section
 * so each functional area surfaces notifications strictly related to that area.
 */
export function resolveModuleNotificationCategory(
  moduleId: ModuleId,
  canAccessParty: boolean
): AnnouncementCategory | 'ALL' {
  switch (moduleId) {
    case 'dashboard':
    case 'utilities':
    case 'ai_tools':
      return 'ALL';
    case 'teams':
      return 'professional';
    case 'party':
      return canAccessParty ? 'party' : 'school';
    case 'documents':
    case 'portal':
      return 'directive';
    case 'classes':
    case 'students':
    case 'staff':
    case 'assets':
    case 'tasks':
    case 'admin':
    case 'reports':
    case 'gallery':
    default:
      return 'school';
  }
}

/**
 * Filters announcements strictly for a given section while preserving Party RBAC isolation.
 * - Section 'school' returns ONLY 'school' announcements.
 * - Section 'professional' returns ONLY 'professional' announcements.
 * - Section 'party' returns ONLY 'party' announcements (and [] if user lacks Party access).
 * - Section 'directive' returns ONLY 'directive' announcements.
 * - Section 'ALL' returns all visible announcements for the user.
 */
export function filterAnnouncementsBySection(
  announcements: Announcement[],
  section: AnnouncementCategory | 'ALL',
  user: UserProfile | null
): Announcement[] {
  const visible = user
    ? getVisibleAnnouncements(announcements, user)
    : announcements.filter((a) => a.status === 'published' && a.category !== 'party');

  const sorted = [...visible].sort((a, b) => {
    const dateA = a.issuedDate || a.createdAt.slice(0, 10);
    const dateB = b.issuedDate || b.createdAt.slice(0, 10);
    return dateB.localeCompare(dateA) || b.createdAt.localeCompare(a.createdAt);
  });

  if (section === 'ALL') return sorted;
  return sorted.filter((a) => announcementMatchesCategory(a, section));
}

export const DEFAULT_ADMIN_UID = 'u-admin';
export const DEFAULT_ADMIN_USERNAME = 'admin';
export const DEFAULT_ADMIN_PASSWORD = 'Hoainhon2026@';
export const DEFAULT_STAFF_PASSWORD = 'Hoainhon2026@';

export function isAdminAccount(user: Pick<UserProfile, 'uid' | 'username' | 'roles'>): boolean {
  return (
    user.uid === DEFAULT_ADMIN_UID ||
    user.username?.toLowerCase() === DEFAULT_ADMIN_USERNAME ||
    user.roles.includes('system_admin')
  );
}

/**
 * Resolves a login identifier to an active user account:
 * - School Admin logs in with `admin` (or their linked email).
 * - All staff members log in with their Email address (case-insensitive).
 */
export function findLoginAccount(
  users: UserProfile[],
  identifier: string
): UserProfile | undefined {
  const norm = identifier.trim().toLowerCase();
  if (!norm) return undefined;
  if (norm === DEFAULT_ADMIN_USERNAME) {
    return users.find(
      (u) => u.uid === DEFAULT_ADMIN_UID || u.username?.toLowerCase() === DEFAULT_ADMIN_USERNAME
    );
  }
  return users.find(
    (u) =>
      u.email.trim().toLowerCase() === norm ||
      (u.username && u.username.trim().toLowerCase() === norm)
  );
}

/**
 * Infers default RBAC roles for a newly added/imported staff member based on
 * staffType, position, and Party membership.
 */
export function inferRolesFromStaff(
  staff: Pick<StaffMember, 'staffType' | 'position' | 'isPartyMember'>
): RoleCode[] {
  const roles = new Set<RoleCode>();
  const pos = normalizeHeaderKey(staff.position || '');

  if (pos.includes('quan tri he thong') || pos.includes('admin')) {
    roles.add('system_admin');
  }

  if (pos.includes('pho hieu truong')) {
    roles.add('vice_principal');
  } else if (pos.includes('hieu truong') || staff.staffType === 'Cán bộ quản lý') {
    roles.add('principal');
  }

  if (pos.includes('van thu')) {
    roles.add('clerk');
  }
  if (pos.includes('to truong')) {
    roles.add('team_leader');
  } else if (pos.includes('to pho')) {
    roles.add('team_vice_leader');
  }

  if (staff.staffType === 'Nhân viên') {
    roles.add('staff_member');
  } else if (staff.staffType === 'Giáo viên' || roles.size === 0) {
    roles.add('teacher');
  }

  if (staff.isPartyMember) {
    if (pos.includes('bi thu dang uy')) {
      roles.add('party_secretary');
    } else if (pos.includes('pho bi thu')) {
      roles.add('party_vice_secretary');
    } else if (pos.includes('bi thu chi bo')) {
      roles.add('branch_secretary');
    } else {
      roles.add('party_member');
    }
  }

  return Array.from(roles);
}

/**
 * Synchronizes user login accounts with the Staff directory (Single Source of Truth):
 * - Preserves the school admin account (`u-admin`, username `'admin'`).
 * - Ensures every staff member with an email has a login account whose `username` is their lowercase email.
 * - Preserves manually assigned multi-role permissions on existing users while updating profile metadata.
 */
export function syncUsersWithStaff(
  existingUsers: UserProfile[],
  staffList: StaffMember[],
  schoolYear: string
): UserProfile[] {
  const nowIso = new Date().toISOString();
  const nextUsers: UserProfile[] = existingUsers.map((u) => {
    const isRootAdmin = u.uid === DEFAULT_ADMIN_UID || u.username?.toLowerCase() === DEFAULT_ADMIN_USERNAME;
    if (isRootAdmin) {
      const guaranteedRoles = Array.from(
        new Set<RoleCode>([
          ...(u.roles || []),
          'system_admin',
          'principal',
          'party_secretary',
          'teacher',
        ])
      );
      return {
        ...u,
        username: DEFAULT_ADMIN_USERNAME,
        roles: guaranteedRoles,
        isPartyMember: true,
        status: 'active',
      };
    }
    return {
      ...u,
      username: (u.email || u.username || '').trim().toLowerCase(),
    };
  });

  if (!nextUsers.some((u) => u.uid === DEFAULT_ADMIN_UID || u.username?.toLowerCase() === DEFAULT_ADMIN_USERNAME)) {
    nextUsers.unshift({
      id: DEFAULT_ADMIN_UID,
      uid: DEFAULT_ADMIN_UID,
      username: DEFAULT_ADMIN_USERNAME,
      email: 'trunglapgv@gmail.com',
      fullName: 'Quản trị hệ thống (ADMIN)',
      title: 'Quản trị hệ thống – Toàn quyền cao nhất',
      department: 'Ban quản trị hệ thống',
      roles: ['system_admin', 'principal', 'party_secretary', 'teacher'],
      isPartyMember: true,
      status: 'active',
      schoolId: SCHOOL_ID,
      schoolYear,
      createdBy: DEFAULT_ADMIN_UID,
      createdAt: nowIso,
    });
  }

  const findUserIndex = (staff: StaffMember): number => {
    const normEmail = (staff.email || '').trim().toLowerCase();
    return nextUsers.findIndex(
      (u) =>
        (staff.id && u.staffId === staff.id) ||
        (normEmail && u.email.trim().toLowerCase() === normEmail)
    );
  };

  for (const st of staffList) {
    const cleanEmail = (st.email || '').trim();
    if (!cleanEmail) continue;
    const normEmail = cleanEmail.toLowerCase();
    const idx = findUserIndex(st);
    if (idx >= 0) {
      const existing = nextUsers[idx];
      const isAdminAccount = existing.uid === 'u-admin' || existing.username === 'admin';
      nextUsers[idx] = {
        ...existing,
        username: isAdminAccount ? 'admin' : normEmail,
        email: cleanEmail,
        fullName: st.fullName.trim() || existing.fullName,
        title: existing.title || st.position,
        department: st.teamName || existing.department,
        staffId: st.id,
        isPartyMember: existing.isPartyMember || Boolean(st.isPartyMember),
      };
    } else {
      const slug = (st.staffCode || st.id)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      let uid = `u-st-${slug || Math.random().toString(36).slice(2, 7)}`;
      while (nextUsers.some((u) => u.uid === uid)) {
        uid = `${uid}-${Math.random().toString(36).slice(2, 5)}`;
      }
      nextUsers.push({
        id: uid,
        uid,
        username: normEmail,
        email: cleanEmail,
        fullName: st.fullName.trim(),
        title: st.position || st.staffType,
        department: st.teamName || 'Trường Tiểu học Hoài Nhơn',
        staffId: st.id,
        roles: inferRolesFromStaff(st),
        isPartyMember: Boolean(st.isPartyMember),
        status: st.workStatus === 'Nghỉ hưu' || st.workStatus === 'Chuyển công tác' ? 'inactive' : 'active',
        schoolId: SCHOOL_ID,
        schoolYear: st.schoolYear || schoolYear,
        createdBy: st.createdBy || 'u-admin',
        createdAt: nowIso,
      });
    }
  }

  return nextUsers;
}

/**
 * Validates self-service password change inputs for staff and admin accounts.
 */
export function validatePasswordChange(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
): { ok: boolean; error?: string } {
  if (!currentPassword.trim()) {
    return { ok: false, error: 'Vui lòng nhập mật khẩu hiện tại.' };
  }
  const cleanNew = newPassword.trim();
  if (cleanNew.length < 6 || cleanNew.length > 100) {
    return { ok: false, error: 'Mật khẩu mới phải có độ dài từ 6 đến 100 ký tự.' };
  }
  if (cleanNew !== confirmPassword.trim()) {
    return { ok: false, error: 'Mật khẩu xác nhận không khớp với mật khẩu mới.' };
  }
  if (cleanNew === currentPassword.trim()) {
    return { ok: false, error: 'Mật khẩu mới phải khác mật khẩu hiện tại.' };
  }
  return { ok: true };
}

/**
 * Removes Party-restricted records from a state snapshot when serving guests or non-Party accounts.
 */
export function scopeSchoolStateForAccess(
  state: SchoolStateData,
  canAccessParty: boolean
): SchoolStateData {
  if (canAccessParty) {
    return {
      ...state,
      partyMembers: (state.partyMembers || []).map((m) => {
        const { cccdEncrypted: _ignored, ...safe } = m;
        return safe;
      }),
    };
  }
  return {
    ...state,
    announcements: state.announcements.filter((a) => a.category !== 'party'),
    activityPhotos: state.activityPhotos.filter((p) => p.category !== 'Đảng bộ'),
    schedules: state.schedules.filter((s) => !s.isPartyOnly && s.scheduleType !== 'Lịch sinh hoạt Đảng'),
    tasks: state.tasks.filter((t) => resolveTaskDomainScope(t) !== 'party'),
    partyBranches: [],
    partyMembers: [],
    partyMeetings: [],
    partyPositionHistory: [],
    partyTransferHistory: [],
    partyChangeEvents: [],
  };
}

/**
 * Formats an AI-extracted announcement strictly in the official 5-point school dispatch template.
 * Never fabricates missing information — leaves unspecified items clearly marked as not stated in the document.
 */
export function formatStructuredNotification(fields: {
  summary?: string;
  actionRequirements?: string;
  targetAudience?: string;
  deadline?: string;
  importantNotes?: string;
}): string {
  const fallback = 'Chưa có thông tin trong công văn';
  const clean = (v?: string) => (v && v.trim() ? v.trim() : fallback);
  return [
    'NỘI DUNG THÔNG BÁO',
    `- Trích yếu nội dung: ${clean(fields.summary)}`,
    `- Những nhiệm vụ cần thực hiện: ${clean(fields.actionRequirements)}`,
    `- Người hoặc bộ phận chịu trách nhiệm: ${clean(fields.targetAudience)}`,
    `- Thời hạn hoàn thành: ${clean(fields.deadline)}`,
    `- Lưu ý quan trọng: ${clean(fields.importantNotes)}`,
  ].join('\n');
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// =============================================================================
// Official 3 Campuses & 54 Named Classes (Idempotent Initialization)
// =============================================================================

export interface OfficialClassBlueprint {
  name: string;
  grade: 1 | 2 | 3 | 4 | 5;
  campusId: string;
}

export const OFFICIAL_CAMPUSES_3: Omit<Campus, 'schoolId' | 'status' | 'createdBy'>[] = [
  {
    id: 'cp-main',
    code: 'DTC',
    name: 'Điểm trường chính',
    address: 'Trung tâm Phường Hoài Nhơn, Tỉnh Gia Lai',
    isMain: true,
  },
  {
    id: 'cp-ph1',
    code: 'PH1',
    name: 'Phân hiệu 1',
    address: 'Phân hiệu 1 – Phường Hoài Nhơn, Tỉnh Gia Lai',
    isMain: false,
  },
  {
    id: 'cp-ph2',
    code: 'PH2',
    name: 'Phân hiệu 2',
    address: 'Phân hiệu 2 – Phường Hoài Nhơn, Tỉnh Gia Lai',
    isMain: false,
  },
];

export const OFFICIAL_CLASS_BLUEPRINTS: OfficialClassBlueprint[] = [
  // Điểm trường chính (Khối 1: 1A1..1A4; Khối 2-5: xA1..xA5)
  ...(['1A1', '1A2', '1A3', '1A4'] as const).map((name) => ({ name, grade: 1 as const, campusId: 'cp-main' })),
  ...(['2A1', '2A2', '2A3', '2A4', '2A5'] as const).map((name) => ({ name, grade: 2 as const, campusId: 'cp-main' })),
  ...(['3A1', '3A2', '3A3', '3A4', '3A5'] as const).map((name) => ({ name, grade: 3 as const, campusId: 'cp-main' })),
  ...(['4A1', '4A2', '4A3', '4A4', '4A5'] as const).map((name) => ({ name, grade: 4 as const, campusId: 'cp-main' })),
  ...(['5A1', '5A2', '5A3', '5A4', '5A5'] as const).map((name) => ({ name, grade: 5 as const, campusId: 'cp-main' })),
  // Phân hiệu 1 (12 lớp)
  ...(['1B1', '1B2'] as const).map((name) => ({ name, grade: 1 as const, campusId: 'cp-ph1' })),
  ...(['2B1', '2B2'] as const).map((name) => ({ name, grade: 2 as const, campusId: 'cp-ph1' })),
  ...(['3B1', '3B2', '3B3'] as const).map((name) => ({ name, grade: 3 as const, campusId: 'cp-ph1' })),
  ...(['4B1', '4B2', '4B3'] as const).map((name) => ({ name, grade: 4 as const, campusId: 'cp-ph1' })),
  ...(['5B1', '5B2'] as const).map((name) => ({ name, grade: 5 as const, campusId: 'cp-ph1' })),
  // Phân hiệu 2 (18 lớp)
  ...(['1C1', '1C2', '1C3'] as const).map((name) => ({ name, grade: 1 as const, campusId: 'cp-ph2' })),
  ...(['2C1', '2C2', '2C3'] as const).map((name) => ({ name, grade: 2 as const, campusId: 'cp-ph2' })),
  ...(['3C1', '3C2', '3C3', '3C4'] as const).map((name) => ({ name, grade: 3 as const, campusId: 'cp-ph2' })),
  ...(['4C1', '4C2', '4C3', '4C4'] as const).map((name) => ({ name, grade: 4 as const, campusId: 'cp-ph2' })),
  ...(['5C1', '5C2', '5C3', '5C4'] as const).map((name) => ({ name, grade: 5 as const, campusId: 'cp-ph2' })),
];

/**
 * Idempotent initialization of the 3 official campuses and all official classes.
 * Checks by campus ID/name and normalized class name so re-running NEVER creates duplicates.
 */
export function initializeOfficialCampusesAndClasses(params: {
  existingCampuses: Campus[];
  existingClasses: SchoolClass[];
  schoolYear: string;
  actorUid?: string;
}): {
  campuses: Campus[];
  classes: SchoolClass[];
  addedCampuses: number;
  addedClasses: number;
  skippedClasses: number;
} {
  const { existingCampuses, existingClasses, schoolYear, actorUid = 'u-admin' } = params;
  const nextCampuses: Campus[] = [...existingCampuses];
  let addedCampuses = 0;

  for (const bp of OFFICIAL_CAMPUSES_3) {
    const exists = nextCampuses.some(
      (c) => c.id === bp.id || c.name.trim().toLowerCase() === bp.name.toLowerCase()
    );
    if (!exists) {
      nextCampuses.push({
        ...bp,
        schoolId: SCHOOL_ID,
        status: 'active',
        createdBy: actorUid,
      });
      addedCampuses++;
    }
  }

  const campusById = new Map<string, Campus>();
  for (const c of nextCampuses) {
    campusById.set(c.id, c);
  }
  const resolveCampus = (campusId: string): Campus => {
    const direct = campusById.get(campusId);
    if (direct) return direct;
    const bp = OFFICIAL_CAMPUSES_3.find((b) => b.id === campusId);
    if (bp) {
      const byName = nextCampuses.find((c) => c.name.trim().toLowerCase() === bp.name.toLowerCase());
      if (byName) return byName;
    }
    return nextCampuses[0];
  };

  const existingClassNameSet = new Set(
    existingClasses
      .filter((c) => c.status !== 'archived' && c.status !== 'deleted')
      .map((c) => c.name.trim().toUpperCase())
  );

  const nextClasses: SchoolClass[] = [...existingClasses];
  let addedClasses = 0;
  let skippedClasses = 0;

  for (const bp of OFFICIAL_CLASS_BLUEPRINTS) {
    const normName = bp.name.trim().toUpperCase();
    if (existingClassNameSet.has(normName)) {
      skippedClasses++;
      continue;
    }
    const campus = resolveCampus(bp.campusId);
    nextClasses.push({
      id: `cl-${normName.toLowerCase()}`,
      name: normName,
      grade: bp.grade,
      campusId: campus.id,
      campusName: campus.name,
      homeroomTeacherId: '',
      homeroomTeacherName: 'Chưa phân công',
      schoolYear,
      capacity: 35,
      isLocked: false,
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: actorUid,
    });
    existingClassNameSet.add(normName);
    addedClasses++;
  }

  return {
    campuses: nextCampuses,
    classes: nextClasses,
    addedCampuses,
    addedClasses,
    skippedClasses,
  };
}

/**
 * Parses multi-class Excel/CSV student sheets (including official CSDL Ngành format with column "Mã lớp")
 * and routes every student automatically to their matching class & campus without creating duplicates.
 */
export function parseSchoolStudentsExcelRows(
  rawRows: Record<string, unknown>[],
  classes: SchoolClass[],
  fallbackClass: SchoolClass | null,
  schoolYear: string
): {
  items: ParsedClassStudentInput[];
  skipped: number;
  unmatchedClasses: string[];
} {
  const classByNormName = new Map<string, SchoolClass>();
  for (const cls of classes) {
    if (cls.status !== 'archived' && cls.status !== 'deleted') {
      classByNormName.set(cls.name.trim().toUpperCase(), cls);
    }
  }

  const items: ParsedClassStudentInput[] = [];
  let skipped = 0;
  const unmatchedSet = new Set<string>();

  rawRows.forEach((rawRow, idx) => {
    const byNormKey = new Map<string, unknown>();
    for (const [k, v] of Object.entries(rawRow)) {
      byNormKey.set(normalizeHeaderKey(k), v);
    }
    const pick = (candidates: string[]): unknown => {
      for (const c of candidates) {
        if (byNormKey.has(c)) return byNormKey.get(c);
      }
      for (const [k, v] of byNormKey.entries()) {
        if (candidates.some((c) => k.includes(c))) return v;
      }
      return '';
    };

    const fullName = String(pick(['ho va ten', 'ho ten', 'ten hoc sinh', 'fullname']) || '').trim();
    if (!fullName) {
      skipped++;
      return;
    }

    const rawClassCode = String(pick(['ma lop', 'ten lop', 'lop', 'class']) || '').trim().toUpperCase();
    const targetClass = (rawClassCode && classByNormName.get(rawClassCode)) || fallbackClass;
    if (!targetClass) {
      if (rawClassCode) unmatchedSet.add(rawClassCode);
      skipped++;
      return;
    }

    const rawCode = String(pick(['ma hoc sinh', 'ma hs', 'studentcode']) || '').trim();
    const studentCode =
      rawCode ||
      `HN${schoolYear.slice(2, 4)}${targetClass.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase()}${String(
        idx + 1
      ).padStart(3, '0')}`;

    const rawDob = pick(['ngay sinh', 'dob']);
    const dob = parseFlexibleExcelDate(rawDob) || String(rawDob || '').trim() || '2019-01-01';

    const rawGender = normalizeHeaderKey(String(pick(['gioi tinh', 'gender']) || ''));
    const gender: 'Nam' | 'Nữ' = rawGender.includes('nu') || rawGender === 'f' ? 'Nữ' : 'Nam';

    const ethnicity = String(pick(['dan toc', 'ethnicity']) || '').trim() || 'Kinh';
    const address =
      String(pick(['cho o hien nay', 'dia chi', 'cho o', 'address']) || '').trim() ||
      'Phường Hoài Nhơn, Tỉnh Gia Lai';

    const fatherName = String(pick(['ho ten cha']) || '').trim();
    const motherName = String(pick(['ho ten me']) || '').trim();
    const guardianName = String(pick(['ho ten nguoi giam ho']) || '').trim();
    const parentName =
      String(pick(['phu huynh', 'ho ten phu huynh', 'cha me']) || '').trim() ||
      fatherName ||
      motherName ||
      guardianName;

    const parentPhone = String(pick(['so dien thoai', 'dien thoai', 'sdt', 'phone']) || '').trim();

    const rawStatus = normalizeHeaderKey(String(pick(['trang thai hs', 'tinh trang', 'trang thai']) || ''));
    const studyStatus: Student['studyStatus'] = rawStatus.includes('chuyen di')
      ? 'Chuyển đi'
      : rawStatus.includes('chuyen den')
        ? 'Chuyển đến'
        : rawStatus.includes('bao luu')
          ? 'Bảo lưu'
          : rawStatus.includes('hoan thanh')
            ? 'Hoàn thành'
            : rawStatus.includes('thoi hoc') || rawStatus.includes('ngung')
              ? 'Ngừng theo dõi'
              : 'Đang học';

    const rawDisabilityVal = String(pick(['loai khuyet tat', 'khuyet tat', 'disability']) || '').trim();
    const disabilityNorm = normalizeHeaderKey(rawDisabilityVal);
    const isDisability =
      Boolean(disabilityNorm) &&
      disabilityNorm !== 'khong' &&
      disabilityNorm !== 'no' &&
      disabilityNorm !== 'false' &&
      disabilityNorm !== '0';

    const rawPolicyVal = String(pick(['doi tuong chinh sach', 'chinh sach', 'policy']) || '').trim();
    const policyNorm = normalizeHeaderKey(rawPolicyVal);
    const isPolicyStudent =
      Boolean(policyNorm) &&
      policyNorm !== 'khong' &&
      policyNorm !== 'no' &&
      policyNorm !== 'false' &&
      policyNorm !== '0';
    const policyNote =
      String(pick(['ghi chu chinh sach', 'ghi chu', 'note']) || '').trim() ||
      (isPolicyStudent && policyNorm !== 'co' && policyNorm !== 'x' ? rawPolicyVal : undefined);

    const generated = generateStudentCredentials(studentCode, dob);
    const rawUsername = String(pick(['tai khoan', 'username', 'ten dang nhap']) || '').trim();
    const rawPassword = String(pick(['mat khau', 'password']) || '').trim();

    items.push({
      studentCode,
      fullName,
      dob,
      gender,
      ethnicity,
      address,
      parentName,
      parentPhone,
      classId: targetClass.id,
      className: targetClass.name,
      grade: targetClass.grade,
      campusId: targetClass.campusId,
      campusName: targetClass.campusName,
      schoolYear,
      studyStatus,
      isDisability,
      isPolicyStudent,
      policyNote,
      accountUsername: rawUsername || generated.accountUsername,
      accountPassword: rawPassword || generated.accountPassword,
    });
  });

  return {
    items,
    skipped,
    unmatchedClasses: Array.from(unmatchedSet),
  };
}

export const EQUIPMENT_REPORT_STATUSES: EquipmentReportStatus[] = [
  'Mới báo hỏng',
  'Đã tiếp nhận',
  'Đang sửa chữa',
  'Đã sửa xong',
  'Đề xuất thay thế',
];

export interface EquipmentReportStats {
  total: number;
  newlyReported: number;
  received: number;
  inRepair: number;
  repaired: number;
  replaceProposed: number;
  openCount: number;
}

export function computeEquipmentReportStats(reports: EquipmentDefectReport[]): EquipmentReportStats {
  const active = reports.filter((r) => r.status !== 'archived' && r.status !== 'deleted');
  let newlyReported = 0;
  let received = 0;
  let inRepair = 0;
  let repaired = 0;
  let replaceProposed = 0;

  for (const r of active) {
    if (r.reportStatus === 'Mới báo hỏng') newlyReported++;
    else if (r.reportStatus === 'Đã tiếp nhận') received++;
    else if (r.reportStatus === 'Đang sửa chữa') inRepair++;
    else if (r.reportStatus === 'Đã sửa xong') repaired++;
    else if (r.reportStatus === 'Đề xuất thay thế') replaceProposed++;
  }

  return {
    total: active.length,
    newlyReported,
    received,
    inRepair,
    repaired,
    replaceProposed,
    openCount: newlyReported + received + inRepair + replaceProposed,
  };
}

/**
 * Strips any potential passwords, API keys, Bearer tokens, or secret strings before writing to Audit Logs.
 */
export function sanitizeAuditText(input?: string): string {
  if (!input) return '';
  return input
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(password|mat khau|mật khẩu|api[_-]?key|token|secret)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .slice(0, 600);
}

// =========================================================================
// Comprehensive Party Committee (ĐẢNG BỘ) Logic, Linkage, CCCD & RBAC
// =========================================================================

export const PARTY_POSITION_CATALOG: PartyPositionTitle[] = [
  'Bí thư Đảng bộ',
  'Phó Bí thư Đảng bộ',
  'Ủy viên Đảng bộ',
  'Bí thư Chi bộ',
  'Phó Bí thư Chi bộ',
  'Ủy viên Chi bộ',
  'Đảng viên',
];

export const PARTY_COMMITTEE_LEVEL_POSITIONS: PartyPositionTitle[] = [
  'Bí thư Đảng bộ',
  'Phó Bí thư Đảng bộ',
  'Ủy viên Đảng bộ',
];

export const PARTY_BRANCH_LEADER_POSITIONS: PartyPositionTitle[] = [
  'Bí thư Chi bộ',
  'Phó Bí thư Chi bộ',
  'Ủy viên Chi bộ',
];

export function maskCccd(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return 'Chưa cập nhật';
  if (digits.length <= 4) return '*'.repeat(digits.length);
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

export function validateCccd(raw?: string | null): { ok: boolean; normalized: string; error?: string } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { ok: true, normalized: '' };
  const digits = trimmed.replace(/\s+/g, '');
  if (!/^\d{9,12}$/.test(digits)) {
    return {
      ok: false,
      normalized: '',
      error: 'Số định danh (CCCD/CMND) phải gồm 9 đến 12 chữ số.',
    };
  }
  return { ok: true, normalized: digits };
}

export function normalizePartyPositions(member: Pick<PartyMember, 'partyPositions' | 'partyPosition'>): PartyPositionTitle[] {
  if (Array.isArray(member.partyPositions) && member.partyPositions.length > 0) {
    const valid = member.partyPositions.filter((p): p is PartyPositionTitle =>
      PARTY_POSITION_CATALOG.includes(p)
    );
    if (valid.length > 0) return Array.from(new Set(valid));
  }
  const raw = (member.partyPosition || '').toLowerCase();
  const inferred: PartyPositionTitle[] = [];
  if (raw.includes('phó bí thư đảng')) inferred.push('Phó Bí thư Đảng bộ');
  else if (raw.includes('bí thư đảng')) inferred.push('Bí thư Đảng bộ');
  if (raw.includes('ủy viên đảng') || raw.includes('cấp ủy viên') || raw.includes('đảng ủy viên')) {
    inferred.push('Ủy viên Đảng bộ');
  }
  if (raw.includes('phó bí thư chi')) inferred.push('Phó Bí thư Chi bộ');
  else if (raw.includes('bí thư chi')) inferred.push('Bí thư Chi bộ');
  if (raw.includes('ủy viên chi') || raw.includes('chi ủy viên')) inferred.push('Ủy viên Chi bộ');
  return inferred.length > 0 ? inferred : ['Đảng viên'];
}

export function formatPartyPositionsLabel(positions: PartyPositionTitle[]): string {
  return positions.length > 0 ? positions.join(', ') : 'Đảng viên';
}

export function isPartyCommitteeMemberPosition(member: Pick<PartyMember, 'partyPositions' | 'partyPosition'>): boolean {
  const list = normalizePartyPositions(member);
  return list.some((p) => p !== 'Đảng viên');
}

export function isPartyProfileComplete(member: PartyMember): boolean {
  const hasJoinDate = Boolean(member.joinPartyDate && member.joinPartyDate.trim());
  const hasBranch = Boolean(member.branchId && member.branchName && member.branchName.trim());
  const hasOfficialIfOfficial =
    member.memberType === 'Dự bị' || Boolean(member.officialDate && member.officialDate.trim());
  const hasId = Boolean(member.hasCccd || (member.cccdMasked && member.cccdMasked !== 'Chưa cập nhật'));
  return hasJoinDate && hasBranch && hasOfficialIfOfficial && hasId;
}

export function mapPartyPositionsToRoleCodes(positions: PartyPositionTitle[]): RoleCode[] {
  const roles = new Set<RoleCode>(['party_member']);
  for (const p of positions) {
    if (p === 'Bí thư Đảng bộ') roles.add('party_secretary');
    else if (p === 'Phó Bí thư Đảng bộ') roles.add('party_vice_secretary');
    else if (p === 'Ủy viên Đảng bộ') roles.add('party_committee_member');
    else if (p === 'Bí thư Chi bộ') roles.add('branch_secretary');
    else if (p === 'Phó Bí thư Chi bộ') roles.add('branch_vice_secretary');
    else if (p === 'Ủy viên Chi bộ') roles.add('branch_committee_member');
  }
  return Array.from(roles);
}

export interface ResolvedPartyPermissions {
  canAccessParty: boolean;
  partyRoleLevel:
    | 'admin_or_secretary'
    | 'vice_secretary'
    | 'committee_member'
    | 'branch_secretary'
    | 'branch_vice_secretary'
    | 'branch_committee_member'
    | 'party_member'
    | 'none';
  partyRoleBadge: string;
  ownBranchId: string | null;
  managedBranchIds: string[];
  canManagePartyStructure: boolean;
  canAssignCommitteePositions: boolean;
  canChangePartyStatus: boolean;
  canViewAllBranchesManagement: boolean;
  canManageAllBranches: boolean;
  canEditBranch: (branchId: string) => boolean;
  canViewBranchManagement: (branchId: string) => boolean;
  canEditMember: (member: Pick<PartyMember, 'branchId' | 'staffId'>) => boolean;
  canAssignBranchPositions: (branchId: string) => boolean;
  canRecordTransfer: boolean;
  canAddMeeting: (branchId?: string) => boolean;
  canExportReports: boolean;
  canViewFullCccd: (branchId?: string) => boolean;
  canExportFullCccd: boolean;
  canManagePartyBackups: boolean;
}

export function resolvePartyPermissions(
  user: UserProfile | null,
  partyMembers: PartyMember[] = [],
  partyBranches: PartyBranch[] = []
): ResolvedPartyPermissions {
  const denied: ResolvedPartyPermissions = {
    canAccessParty: false,
    partyRoleLevel: 'none',
    partyRoleBadge: 'Không có quyền Đảng bộ',
    ownBranchId: null,
    managedBranchIds: [],
    canManagePartyStructure: false,
    canAssignCommitteePositions: false,
    canChangePartyStatus: false,
    canViewAllBranchesManagement: false,
    canManageAllBranches: false,
    canEditBranch: () => false,
    canViewBranchManagement: () => false,
    canEditMember: () => false,
    canAssignBranchPositions: () => false,
    canRecordTransfer: false,
    canAddMeeting: () => false,
    canExportReports: false,
    canViewFullCccd: () => false,
    canExportFullCccd: false,
    canManagePartyBackups: false,
  };
  if (!user) return denied;

  const linkedMember = partyMembers.find(
    (m) =>
      m.isActivePartyMember !== false &&
      ((user.staffId && m.staffId === user.staffId) ||
        m.fullName.trim().toLowerCase() === user.fullName.trim().toLowerCase())
  );

  const memberPositions = linkedMember ? normalizePartyPositions(linkedMember) : [];
  const roleSet = new Set<RoleCode>(user.roles || []);
  const isAdmin = isAdminAccount(user);
  const isPartySecretary =
    isAdmin || roleSet.has('party_secretary') || memberPositions.includes('Bí thư Đảng bộ');
  const isPartyViceSecretary =
    roleSet.has('party_vice_secretary') || memberPositions.includes('Phó Bí thư Đảng bộ');
  const isPartyCommitteeMember =
    roleSet.has('party_committee_member') || memberPositions.includes('Ủy viên Đảng bộ');
  const isBranchSecretary =
    roleSet.has('branch_secretary') || memberPositions.includes('Bí thư Chi bộ');
  const isBranchViceSecretary =
    roleSet.has('branch_vice_secretary') || memberPositions.includes('Phó Bí thư Chi bộ');
  const isBranchCommitteeMember =
    roleSet.has('branch_committee_member') || memberPositions.includes('Ủy viên Chi bộ');

  const canAccessParty =
    isAdmin ||
    user.isPartyMember ||
    Boolean(linkedMember) ||
    PARTY_ROLES.some((r) => roleSet.has(r));

  if (!canAccessParty) return denied;

  // Determine own branch & managed branches
  const ownBranchId = linkedMember?.branchId || null;
  const managedSet = new Set<string>();
  if (ownBranchId && (isBranchSecretary || isBranchViceSecretary || isBranchCommitteeMember)) {
    managedSet.add(ownBranchId);
  }
  for (const br of partyBranches) {
    if (
      (user.staffId &&
        (br.secretaryStaffId === user.staffId ||
          br.viceSecretaryStaffId === user.staffId ||
          (br.committeeMemberStaffIds || []).includes(user.staffId))) ||
      br.secretaryName?.trim().toLowerCase() === user.fullName.trim().toLowerCase() ||
      br.viceSecretaryName?.trim().toLowerCase() === user.fullName.trim().toLowerCase()
    ) {
      managedSet.add(br.id);
    }
  }
  const managedBranchIds = Array.from(managedSet);

  const partyRoleLevel: ResolvedPartyPermissions['partyRoleLevel'] = isPartySecretary
    ? 'admin_or_secretary'
    : isPartyViceSecretary
      ? 'vice_secretary'
      : isPartyCommitteeMember
        ? 'committee_member'
        : isBranchSecretary
          ? 'branch_secretary'
          : isBranchViceSecretary
            ? 'branch_vice_secretary'
            : isBranchCommitteeMember
              ? 'branch_committee_member'
              : 'party_member';

  const partyRoleBadge = isAdmin
    ? 'Quản trị hệ thống / Đảng bộ'
    : isPartySecretary
      ? 'Bí thư Đảng bộ'
      : isPartyViceSecretary
        ? 'Phó Bí thư Đảng bộ'
        : isPartyCommitteeMember
          ? 'Ủy viên Đảng bộ'
          : isBranchSecretary
            ? 'Bí thư Chi bộ'
            : isBranchViceSecretary
              ? 'Phó Bí thư Chi bộ'
              : isBranchCommitteeMember
                ? 'Ủy viên Chi bộ'
                : 'Đảng viên';

  const canManageAllBranches = isPartySecretary || isPartyViceSecretary;
  const canViewAllBranchesManagement = canManageAllBranches || isPartyCommitteeMember;

  return {
    canAccessParty: true,
    partyRoleLevel,
    partyRoleBadge,
    ownBranchId,
    managedBranchIds,
    canManagePartyStructure: isPartySecretary || isPartyViceSecretary,
    canAssignCommitteePositions: isPartySecretary || isPartyViceSecretary,
    canChangePartyStatus: isPartySecretary || isPartyViceSecretary,
    canViewAllBranchesManagement,
    canManageAllBranches,
    canEditBranch: (branchId: string) =>
      canManageAllBranches || (isBranchSecretary && managedBranchIds.includes(branchId)),
    canViewBranchManagement: (branchId: string) =>
      canViewAllBranchesManagement ||
      managedBranchIds.includes(branchId) ||
      (Boolean(ownBranchId) && ownBranchId === branchId),
    canEditMember: (member: Pick<PartyMember, 'branchId' | 'staffId'>) =>
      canManageAllBranches ||
      ((isBranchSecretary || isBranchViceSecretary) && managedBranchIds.includes(member.branchId)),
    canAssignBranchPositions: (branchId: string) =>
      canManageAllBranches || (isBranchSecretary && managedBranchIds.includes(branchId)),
    canRecordTransfer: isPartySecretary || isPartyViceSecretary || isBranchSecretary,
    canAddMeeting: (branchId?: string) => {
      if (canViewAllBranchesManagement) return true;
      if (isBranchSecretary || isBranchViceSecretary) {
        return !branchId || managedBranchIds.includes(branchId);
      }
      return false;
    },
    canExportReports:
      canViewAllBranchesManagement || isBranchSecretary || isBranchViceSecretary,
    canViewFullCccd: (branchId?: string) =>
      isPartySecretary ||
      isPartyViceSecretary ||
      (isBranchSecretary && Boolean(branchId) && managedBranchIds.includes(branchId!)),
    canExportFullCccd: isPartySecretary || isPartyViceSecretary,
    canManagePartyBackups: isPartySecretary,
  };
}

export function defaultBranchForTeam(teamName: string, branches: PartyBranch[]): PartyBranch | undefined {
  const activeBranches = branches.filter((b) => b.branchStatus !== 'Đã kết thúc' && b.status !== 'ended');
  if (activeBranches.length === 0) return branches[0];
  const lower = (teamName || '').toLowerCase();
  if (lower.includes('môn 1') || lower.includes('môn 2') || lower.includes('khối 1') || lower.includes('khối 2')) {
    return activeBranches[0];
  }
  if (lower.includes('môn 3') || lower.includes('môn 4') || lower.includes('khối 3') || lower.includes('khối 4')) {
    return activeBranches[1] || activeBranches[0];
  }
  return activeBranches[2] || activeBranches[activeBranches.length - 1];
}

/**
 * Safely synchronizes PartyMember records directly from the authoritative StaffMember list (by unique staffId).
 * - Never creates duplicate staff records.
 * - Keeps professional position (StaffMember.position) and Party position (PartyMember.partyPositions) strictly independent.
 * - Preserves existing Party history & fields; cleans up unlinked placeholder seed records (st-01..st-08) when real staff exist.
 */
export function syncPartyMembersWithStaff(params: {
  staff: StaffMember[];
  existingPartyMembers: PartyMember[];
  partyBranches: PartyBranch[];
  actorUid?: string;
}): { partyMembers: PartyMember[]; createdCount: number; migratedLegacyCount: number } {
  const { staff, existingPartyMembers, partyBranches, actorUid = 'u-admin' } = params;
  const staffById = new Map(staff.map((s) => [s.id, s]));
  const legacyPlaceholderIds = new Set(['st-01', 'st-02', 'st-03', 'st-04', 'st-05', 'st-06', 'st-07', 'st-08']);
  const hasRealStaff = staff.some((s) => /^st-\d{3,}$/.test(s.id));

  let migratedLegacyCount = 0;
  const byStaffId = new Map<string, PartyMember>();
  const keptNonStaffRecords: PartyMember[] = [];

  for (const pm of existingPartyMembers) {
    // Drop old unlinked placeholder seed rows (pm-1..pm-7 pointing to st-01..st-08) when real 112-staff data is loaded
    if (
      hasRealStaff &&
      pm.staffId &&
      legacyPlaceholderIds.has(pm.staffId) &&
      !staffById.has(pm.staffId)
    ) {
      migratedLegacyCount++;
      continue;
    }

    const normalizedPositions = normalizePartyPositions(pm);
    const syncedMember: PartyMember = {
      ...pm,
      partyPositions: normalizedPositions,
      partyPosition: formatPartyPositionsLabel(normalizedPositions),
      partyStatus: (pm.partyStatus || (pm.status as PartyMember['partyStatus']) || 'Đang sinh hoạt'),
      isActivePartyMember: pm.isActivePartyMember ?? true,
    };

    if (pm.staffId) {
      const linkedStaff = staffById.get(pm.staffId);
      if (linkedStaff) {
        // Refresh personal info from StaffMember ONLY; NEVER overwrite Party positions!
        syncedMember.fullName = linkedStaff.fullName;
        syncedMember.dob = linkedStaff.dob || syncedMember.dob;
        syncedMember.isActivePartyMember = linkedStaff.isPartyMember;
        if (!linkedStaff.isPartyMember && syncedMember.partyStatus === 'Đang sinh hoạt') {
          syncedMember.partyStatus = 'Ngừng sinh hoạt Đảng';
          syncedMember.status = 'Ngừng sinh hoạt Đảng';
        }
      }
      if (!byStaffId.has(pm.staffId)) {
        byStaffId.set(pm.staffId, syncedMember);
      }
    } else {
      keptNonStaffRecords.push(syncedMember);
    }
  }

  let createdCount = 0;
  let seq = byStaffId.size + keptNonStaffRecords.length;

  for (const st of staff) {
    if (!st.isPartyMember) continue;
    const existing = byStaffId.get(st.id);
    if (existing) {
      existing.isActivePartyMember = true;
      if (existing.partyStatus === 'Ngừng sinh hoạt Đảng') {
        existing.partyStatus = 'Đang sinh hoạt';
        existing.status = 'Đang sinh hoạt';
      }
      continue;
    }

    seq += 1;
    createdCount += 1;
    const defaultBranch = defaultBranchForTeam(st.teamName, partyBranches);
    const created: PartyMember = {
      id: `pm-${st.id}`,
      recordCode: `DV-${String(seq).padStart(3, '0')}`,
      staffId: st.id,
      fullName: st.fullName,
      dob: st.dob || '',
      joinPartyDate: '',
      officialDate: '',
      branchId: defaultBranch?.id || partyBranches[0]?.id || 'pb-1',
      branchName: defaultBranch?.name || partyBranches[0]?.name || 'Chi bộ trực thuộc 1',
      partyPosition: 'Đảng viên',
      partyPositions: ['Đảng viên'],
      qualification: st.qualification || '',
      memberType: 'Chính thức',
      transferHistory: 'Đang sinh hoạt tại Đảng bộ nhà trường',
      cccdMasked: 'Chưa cập nhật',
      hasCccd: false,
      attachments: [],
      partyStatus: 'Đang sinh hoạt',
      isActivePartyMember: true,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      status: 'Đang sinh hoạt',
      createdBy: actorUid,
    };
    byStaffId.set(st.id, created);
  }

  return {
    partyMembers: [...Array.from(byStaffId.values()), ...keptNonStaffRecords],
    createdCount,
    migratedLegacyCount,
  };
}

export interface PartyOverviewStats {
  totalMembers: number;
  officialCount: number;
  reserveCount: number;
  activeBranchesCount: number;
  committeeLeadersCount: number;
  incompleteProfileCount: number;
  inactiveHistoryCount: number;
}

export function computePartyOverviewStats(
  partyMembers: PartyMember[],
  partyBranches: PartyBranch[]
): PartyOverviewStats {
  const activeMembers = partyMembers.filter((m) => m.isActivePartyMember !== false);
  const inactiveHistoryCount = partyMembers.length - activeMembers.length;
  const officialCount = activeMembers.filter((m) => m.memberType === 'Chính thức').length;
  const reserveCount = activeMembers.filter((m) => m.memberType === 'Dự bị').length;
  const activeBranchesCount = partyBranches.filter(
    (b) => b.branchStatus !== 'Đã kết thúc' && b.status !== 'ended'
  ).length;
  const committeeLeadersCount = activeMembers.filter((m) => isPartyCommitteeMemberPosition(m)).length;
  const incompleteProfileCount = activeMembers.filter((m) => !isPartyProfileComplete(m)).length;

  return {
    totalMembers: activeMembers.length,
    officialCount,
    reserveCount,
    activeBranchesCount,
    committeeLeadersCount,
    incompleteProfileCount,
    inactiveHistoryCount,
  };
}

/**
 * Computes initial org suggestions ONLY (never auto-appoints without official decision confirmation).
 */
export function suggestInitialPartyLeadership(
  staff: StaffMember[],
  partyMembers: PartyMember[]
): {
  principalStaff: StaffMember | null;
  principalIsPartyMember: boolean;
  vicePrincipalStaff: StaffMember[];
  eligiblePartyVicePrincipals: StaffMember[];
} {
  const activePartyStaffIds = new Set(
    partyMembers.filter((m) => m.isActivePartyMember !== false && m.staffId).map((m) => m.staffId!)
  );
  const principalStaff =
    staff.find((s) => /^hiệu trưởng$/i.test(s.position.trim())) ||
    staff.find((s) => s.position.toLowerCase().includes('hiệu trưởng') && !s.position.toLowerCase().includes('phó')) ||
    null;
  const vicePrincipalStaff = staff.filter((s) => s.position.toLowerCase().includes('phó hiệu trưởng'));
  return {
    principalStaff,
    principalIsPartyMember: Boolean(
      principalStaff && (principalStaff.isPartyMember || activePartyStaffIds.has(principalStaff.id))
    ),
    vicePrincipalStaff,
    eligiblePartyVicePrincipals: vicePrincipalStaff.filter(
      (vp) => vp.isPartyMember || activePartyStaffIds.has(vp.id)
    ),
  };
}

/**
 * Applies strict backend Party RBAC scoping before returning state to a client:
 * - Always strips encrypted CCCD ciphertext from every PartyMember.
 * - For non-all-branch users (branch leaders / regular party members), hides internal profile notes,
 *   attachments, and history of OTHER branches while keeping org chart overview intact.
 */
export function scopePartyDataForUser(params: {
  state: SchoolStateData;
  user: UserProfile | null;
  canAccessParty: boolean;
}): SchoolStateData {
  const { state, user, canAccessParty } = params;
  const base = scopeSchoolStateForAccess(state, canAccessParty);
  if (!canAccessParty || !user) return base;

  const partyPerms = resolvePartyPermissions(user, state.partyMembers || [], state.partyBranches || []);
  if (partyPerms.canViewAllBranchesManagement) {
    return base;
  }

  const allowedBranchIds = new Set<string>([
    ...partyPerms.managedBranchIds,
    ...(partyPerms.ownBranchId ? [partyPerms.ownBranchId] : []),
  ]);

  const scopedMembers = (base.partyMembers || []).map((m) => {
    const isOwnRecord = Boolean(user.staffId && m.staffId === user.staffId);
    const inAllowedBranch = allowedBranchIds.has(m.branchId);
    if (isOwnRecord || (inAllowedBranch && partyPerms.partyRoleLevel !== 'party_member')) {
      return m;
    }
    // Redact internal management details of other branches (or other members for plain Đảng viên)
    return {
      ...m,
      cccdMasked: '********',
      partyCardNumber: undefined,
      notes: undefined,
      partyWorkProcess: undefined,
      attachments: [],
      statusChangeReason: undefined,
    };
  });

  const scopedTransfers = (base.partyTransferHistory || []).filter((tr) => {
    if (user.staffId && tr.staffId === user.staffId) return true;
    if (partyPerms.partyRoleLevel === 'party_member') return false;
    return (
      (tr.fromBranchId && allowedBranchIds.has(tr.fromBranchId)) ||
      (tr.toBranchId && allowedBranchIds.has(tr.toBranchId))
    );
  });

  const scopedEvents = (base.partyChangeEvents || []).filter((ev) => {
    if (user.staffId && ev.staffId === user.staffId) return true;
    if (partyPerms.partyRoleLevel === 'party_member') return false;
    return Boolean(ev.branchId && allowedBranchIds.has(ev.branchId));
  });

  const scopedMeetings = (base.partyMeetings || []).filter(
    (mt) => allowedBranchIds.size === 0 || allowedBranchIds.has(mt.branchId)
  );

  return {
    ...base,
    partyMembers: scopedMembers,
    partyTransferHistory: scopedTransfers,
    partyChangeEvents: scopedEvents,
    partyMeetings: scopedMeetings,
  };
}

// =========================================================================
// Granular Per-User Permissions Matrix, SUPER ADMIN Guard & Audit KPIs
// =========================================================================

export const PERMISSION_MODULES: { key: PermissionModuleKey; label: string }[] = [
  { key: 'school', label: 'Nhà trường' },
  { key: 'professional', label: 'Chuyên môn' },
  { key: 'party', label: 'Đảng bộ' },
  { key: 'directives', label: 'Văn bản cấp trên' },
  { key: 'staff', label: 'Nhân sự' },
  { key: 'statistics', label: 'Thống kê' },
  { key: 'audit_logs', label: 'Nhật ký hoạt động' },
  { key: 'system_admin', label: 'Quản trị hệ thống' },
  { key: 'backups', label: 'Sao lưu & Phục hồi' },
];

export const PERMISSION_ACTIONS: { key: PermissionActionKey; label: string }[] = [
  { key: 'view', label: 'Xem' },
  { key: 'create', label: 'Thêm' },
  { key: 'edit', label: 'Sửa' },
  { key: 'delete', label: 'Xóa' },
  { key: 'approve', label: 'Duyệt' },
  { key: 'publish', label: 'Phát hành' },
  { key: 'manage', label: 'Quản lý' },
  { key: 'export', label: 'Xuất' },
  { key: 'restore', label: 'Khôi phục' },
];

/**
 * Guarantees the LAST active SUPER ADMIN account can NEVER be locked, deactivated, or stripped of system_admin.
 */
export function validateSuperAdminProtection(params: {
  users: UserProfile[];
  targetUid: string;
  nextStatus?: UserProfile['status'];
  nextRoles?: RoleCode[];
}): { ok: boolean; error?: string } {
  const { users, targetUid, nextStatus, nextRoles } = params;
  const target = users.find((u) => u.uid === targetUid);
  if (!target) return { ok: false, error: 'Không tìm thấy tài khoản.' };

  const targetIsRootAdmin =
    target.uid === DEFAULT_ADMIN_UID || target.username?.toLowerCase() === DEFAULT_ADMIN_USERNAME;
  const targetCurrentlySuperAdmin =
    target.status !== 'inactive' && isAdminAccount(target);
  if (!targetCurrentlySuperAdmin && !targetIsRootAdmin) return { ok: true };

  const willStayActive = (nextStatus ?? target.status) !== 'inactive';
  const willKeepSuperAdmin = (nextRoles ?? target.roles).includes('system_admin');
  if (targetIsRootAdmin && (!willStayActive || !willKeepSuperAdmin)) {
    return {
      ok: false,
      error:
        'Tài khoản quản trị tối cao (admin) được bảo vệ toàn quyền tuyệt đối — không thể khóa hoặc thu hồi quyền SUPER ADMIN.',
    };
  }
  if (willStayActive && willKeepSuperAdmin) return { ok: true };

  const otherActiveSuperAdmins = users.filter(
    (u) => u.uid !== targetUid && u.status !== 'inactive' && isAdminAccount(u)
  );
  if (otherActiveSuperAdmins.length === 0) {
    return {
      ok: false,
      error:
        'Không thể khóa, vô hiệu hóa hoặc thu hồi quyền SUPER ADMIN của tài khoản quản trị cấp cao cuối cùng.',
    };
  }
  return { ok: true };
}

export interface AuditDashboardStats {
  total: number;
  todayCount: number;
  loginSuccessCount: number;
  loginFailedCount: number;
  editCount: number;
  deleteCount: number;
  adminActionsCount: number;
}

export function computeAuditDashboardStats(logs: AuditLog[]): AuditDashboardStats {
  const todayIso = new Date().toISOString().slice(0, 10);
  let todayCount = 0;
  let loginSuccessCount = 0;
  let loginFailedCount = 0;
  let editCount = 0;
  let deleteCount = 0;
  let adminActionsCount = 0;

  for (const log of logs) {
    if ((log.createdAt || '').slice(0, 10) === todayIso) todayCount++;
    const type = `${log.actionType || ''} ${log.action || ''}`.toLowerCase();
    if (type.includes('auth_login_failed') || (type.includes('đăng nhập') && log.result === 'failed')) {
      loginFailedCount++;
    } else if (type.includes('auth_login') || type.includes('đăng nhập')) {
      loginSuccessCount++;
    }
    if (
      type.includes('delete') ||
      type.includes('xóa') ||
      type.includes('revoke') ||
      type.includes('thu hồi')
    ) {
      deleteCount++;
    } else if (
      type.includes('update') ||
      type.includes('edit') ||
      type.includes('cập nhật') ||
      type.includes('sửa') ||
      type.includes('chuyển')
    ) {
      editCount++;
    }
    if (
      type.includes('role') ||
      type.includes('permission') ||
      type.includes('backup') ||
      type.includes('restore') ||
      type.includes('2fa') ||
      type.includes('status') ||
      type.includes('lock') ||
      type.includes('password') ||
      type.includes('phân quyền') ||
      type.includes('sao lưu') ||
      type.includes('phục hồi') ||
      type.includes('quản trị')
    ) {
      adminActionsCount++;
    }
  }

  return {
    total: logs.length,
    todayCount,
    loginSuccessCount,
    loginFailedCount,
    editCount,
    deleteCount,
    adminActionsCount,
  };
}

// =============================================================================
// SECTION II–V: HOMEROOM, STUDENT IMPORT, LEARNING MATERIALS & DEMO AUDIT LOGIC
// =============================================================================

export const DEFAULT_LEARNING_MATERIAL_CATEGORIES: string[] = [
  'Học liệu cấp trường',
  'Học liệu chuyên môn',
  'Học liệu tổ chuyên môn',
  'Học liệu lớp 1',
  'Học liệu lớp 2',
  'Học liệu lớp 3',
  'Học liệu lớp 4',
  'Học liệu lớp 5',
  'Giáo án',
  'Đề kiểm tra',
  'Ma trận và đặc tả đề kiểm tra',
  'Bài giảng điện tử',
  'Tài liệu tập huấn',
  'Học liệu STEM',
  'Học liệu AI và công nghệ',
  'Tài liệu tham khảo',
];

export function extractGoogleSheetId(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{15,})/);
  if (urlMatch) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{15,}$/.test(trimmed)) return trimmed;
  return null;
}

export function parseCsvToRecords(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const clean = String(csvText || '').replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) matrix.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) matrix.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== '')) matrix.push(row);

  if (matrix.length === 0) return { headers: [], rows: [] };
  const headers = matrix[0].map((h, idx) => h || `Cột ${idx + 1}`);
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (!line.some((v) => v && v.trim())) continue;
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (line[idx] ?? '').trim();
    });
    rows.push(obj);
  }
  return { headers, rows };
}

function normalizeHeaderForMatch(h: string): string {
  return String(h || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface HomeroomColumnMapping {
  schoolYear: string;
  grade: string;
  className: string;
  teacherCode: string;
  teacherName: string;
  studentCount: string;
  note: string;
}

export function autoDetectHomeroomColumns(headers: string[]): HomeroomColumnMapping {
  const pick = (patterns: RegExp[]): string => {
    for (const pat of patterns) {
      const found = headers.find((h) => pat.test(normalizeHeaderForMatch(h)));
      if (found) return found;
    }
    return '';
  };
  return {
    schoolYear: pick([/nam hoc/, /school year/, /^nam$/]),
    grade: pick([/^khoi/, /khoi lop/, /grade/]),
    className: pick([/ten lop/, /^lop$/, /^lop /, /class/]),
    teacherCode: pick([/ma gv/, /ma giao vien/, /ma nhan su/, /ma cb/, /teacher code/, /staff code/]),
    teacherName: pick([/gvcn/, /chu nhiem/, /ho va ten/, /ho ten/, /giao vien/, /teacher/]),
    studentCount: pick([/si so/, /so hs/, /so hoc sinh/, /capacity/, /count/]),
    note: pick([/ghi chu/, /note/, /mo ta/]),
  };
}

export interface HomeroomPreviewRow {
  rowIndex: number;
  schoolYear: string;
  grade: 1 | 2 | 3 | 4 | 5;
  className: string;
  classId?: string;
  teacherCode: string;
  teacherName: string;
  matchedStaffId?: string;
  matchedUserId?: string;
  matchedStaffName?: string;
  previousTeacherName?: string;
  studentCount?: number;
  note: string;
  status: 'new' | 'update' | 'duplicate' | 'invalid';
  reason: string;
}

function normalizeVnName(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function previewHomeroomImportRows(params: {
  rows: Record<string, unknown>[];
  mapping: HomeroomColumnMapping;
  classes: SchoolClass[];
  staff: StaffMember[];
  users: UserProfile[];
  defaultSchoolYear: string;
}): {
  items: HomeroomPreviewRow[];
  summary: { total: number; validNew: number; validUpdate: number; duplicate: number; invalid: number };
} {
  const { rows, mapping, classes, staff, users, defaultSchoolYear } = params;
  const classByKey = new Map<string, SchoolClass>();
  for (const c of classes) {
    classByKey.set(`${c.name.trim().toLowerCase()}__${c.schoolYear.trim()}`, c);
    classByKey.set(c.name.trim().toLowerCase(), c);
  }
  const staffByCode = new Map<string, StaffMember>();
  const staffByName = new Map<string, StaffMember>();
  for (const s of staff) {
    if (s.staffCode) staffByCode.set(s.staffCode.trim().toLowerCase(), s);
    staffByCode.set(s.id.trim().toLowerCase(), s);
    staffByName.set(normalizeVnName(s.fullName), s);
  }
  const userByStaffId = new Map<string, UserProfile>();
  for (const u of users) {
    if (u.staffId) userByStaffId.set(u.staffId, u);
  }

  const seenInBatch = new Set<string>();
  const items: HomeroomPreviewRow[] = [];

  rows.forEach((raw, idx) => {
    const get = (col: string) => (col ? String(raw[col] ?? '').trim() : '');
    const schoolYear = get(mapping.schoolYear) || defaultSchoolYear;
    const className = get(mapping.className).toUpperCase();
    const rawGrade = get(mapping.grade);
    const teacherCode = get(mapping.teacherCode);
    const teacherName = get(mapping.teacherName);
    const rawCount = get(mapping.studentCount);
    const note = get(mapping.note);

    const inferredGradeNum = Number((rawGrade || className).match(/[1-5]/)?.[0] || 0);
    const grade = (inferredGradeNum >= 1 && inferredGradeNum <= 5 ? inferredGradeNum : 1) as 1 | 2 | 3 | 4 | 5;
    const parsedCount =
      rawCount !== '' && Number.isFinite(Number(rawCount)) && Number(rawCount) >= 0
        ? Math.round(Number(rawCount))
        : undefined;

    if (!className) {
      items.push({
        rowIndex: idx + 2,
        schoolYear,
        grade,
        className: '(Thiếu tên lớp)',
        teacherCode,
        teacherName,
        studentCount: parsedCount,
        note,
        status: 'invalid',
        reason: 'Thiếu tên lớp.',
      });
      return;
    }

    if (!teacherCode && !teacherName) {
      items.push({
        rowIndex: idx + 2,
        schoolYear,
        grade,
        className,
        teacherCode,
        teacherName: '(Thiếu GVCN)',
        studentCount: parsedCount,
        note,
        status: 'invalid',
        reason: 'Thiếu mã giáo viên và họ tên giáo viên chủ nhiệm.',
      });
      return;
    }

    if (rawCount !== '' && parsedCount === undefined) {
      items.push({
        rowIndex: idx + 2,
        schoolYear,
        grade,
        className,
        teacherCode,
        teacherName,
        note,
        status: 'invalid',
        reason: `Sĩ số "${rawCount}" không đúng định dạng số nguyên.`,
      });
      return;
    }

    const batchKey = `${schoolYear.trim()}__${className.toLowerCase()}`;
    if (seenInBatch.has(batchKey)) {
      items.push({
        rowIndex: idx + 2,
        schoolYear,
        grade,
        className,
        teacherCode,
        teacherName,
        studentCount: parsedCount,
        note,
        status: 'duplicate',
        reason: `Trùng lặp lớp ${className} (${schoolYear}) ngay trong nguồn nhập.`,
      });
      return;
    }
    seenInBatch.add(batchKey);

    const matchedStaff =
      (teacherCode ? staffByCode.get(teacherCode.toLowerCase()) : undefined) ||
      (teacherName ? staffByName.get(normalizeVnName(teacherName)) : undefined);

    if (!matchedStaff) {
      items.push({
        rowIndex: idx + 2,
        schoolYear,
        grade,
        className,
        teacherCode,
        teacherName,
        studentCount: parsedCount,
        note,
        status: 'invalid',
        reason: `Không tìm thấy giáo viên "${teacherName || teacherCode}" trong danh sách nhân sự chính thức (112 CBGVNV).`,
      });
      return;
    }

    const matchedClass =
      classByKey.get(`${className.toLowerCase()}__${schoolYear.trim()}`) ||
      classByKey.get(className.toLowerCase());
    const matchedUser = userByStaffId.get(matchedStaff.id);

    if (!matchedClass) {
      items.push({
        rowIndex: idx + 2,
        schoolYear,
        grade,
        className,
        teacherCode: matchedStaff.staffCode || teacherCode,
        teacherName: matchedStaff.fullName,
        matchedStaffId: matchedStaff.id,
        matchedUserId: matchedUser?.uid,
        matchedStaffName: matchedStaff.fullName,
        studentCount: parsedCount,
        note,
        status: 'new',
        reason: `Lớp mới ${className} sẽ được tạo và phân công GVCN ${matchedStaff.fullName}.`,
      });
      return;
    }

    const sameTeacher =
      matchedClass.homeroomTeacherId === matchedStaff.id &&
      (parsedCount === undefined || (matchedClass.declaredStudentCount ?? matchedClass.capacity) === parsedCount) &&
      (!note || note === (matchedClass.homeroomNote || ''));

    items.push({
      rowIndex: idx + 2,
      schoolYear,
      grade: matchedClass.grade,
      className: matchedClass.name,
      classId: matchedClass.id,
      teacherCode: matchedStaff.staffCode || teacherCode,
      teacherName: matchedStaff.fullName,
      matchedStaffId: matchedStaff.id,
      matchedUserId: matchedUser?.uid,
      matchedStaffName: matchedStaff.fullName,
      previousTeacherName: matchedClass.homeroomTeacherName || 'Chưa phân công',
      studentCount: parsedCount,
      note,
      status: sameTeacher ? 'duplicate' : 'update',
      reason: sameTeacher
        ? 'Trùng khớp phân công hiện tại (không thay đổi).'
        : `Cập nhật GVCN: ${matchedClass.homeroomTeacherName || 'Chưa phân công'} → ${matchedStaff.fullName}.`,
    });
  });

  return {
    items,
    summary: {
      total: items.length,
      validNew: items.filter((i) => i.status === 'new').length,
      validUpdate: items.filter((i) => i.status === 'update').length,
      duplicate: items.filter((i) => i.status === 'duplicate').length,
      invalid: items.filter((i) => i.status === 'invalid').length,
    },
  };
}

export interface StudentColumnMapping {
  studentCode: string;
  fullName: string;
  dob: string;
  gender: string;
  grade: string;
  className: string;
  parentName: string;
  parentPhone: string;
  address: string;
  schoolYear: string;
  note: string;
}

export function autoDetectStudentColumns(headers: string[]): StudentColumnMapping {
  const pick = (patterns: RegExp[]): string => {
    for (const pat of patterns) {
      const found = headers.find((h) => pat.test(normalizeHeaderForMatch(h)));
      if (found) return found;
    }
    return '';
  };
  return {
    studentCode: pick([/ma hoc sinh/, /ma hs/, /ma dinh danh/, /student code/]),
    fullName: pick([/ho va ten/, /ho ten/, /ten hoc sinh/, /full name/]),
    dob: pick([/ngay sinh/, /sinh ngay/, /dob/, /birth/]),
    gender: pick([/gioi tinh/, /nam nu/, /gender/]),
    grade: pick([/^khoi/, /khoi lop/, /grade/]),
    className: pick([/ten lop/, /^lop$/, /^lop /, /class/]),
    parentName: pick([/cha me/, /phu huynh/, /giam ho/, /ho ten cha/, /ho ten me/, /parent/]),
    parentPhone: pick([/dien thoai/, /sdt/, /so dt/, /lien he/, /phone/]),
    address: pick([/dia chi/, /cho o/, /thuong tru/, /address/]),
    schoolYear: pick([/nam hoc/, /school year/]),
    note: pick([/ghi chu/, /note/]),
  };
}

export interface StudentImportPreviewRow {
  rowIndex: number;
  studentCode: string;
  fullName: string;
  dob: string;
  gender: 'Nam' | 'Nữ';
  grade: 1 | 2 | 3 | 4 | 5;
  className: string;
  classId?: string;
  parentName: string;
  parentPhone: string;
  address: string;
  schoolYear: string;
  note: string;
  matchedExistingId?: string;
  matchedExistingCode?: string;
  existingClassName?: string;
  classChanged: boolean;
  status: 'new' | 'duplicate_code' | 'duplicate_identity' | 'invalid';
  reason: string;
}

function normalizeDobInput(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return trimmed;
}

export function previewStudentImportRows(params: {
  rows: Record<string, unknown>[];
  mapping: StudentColumnMapping;
  existingStudents: Student[];
  classes: SchoolClass[];
  defaultSchoolYear: string;
  allowClassTransfer?: boolean;
}): {
  items: StudentImportPreviewRow[];
  summary: {
    total: number;
    validNew: number;
    duplicateCode: number;
    duplicateIdentity: number;
    classChangedCount: number;
    invalid: number;
  };
} {
  const { rows, mapping, existingStudents, classes, defaultSchoolYear, allowClassTransfer = false } = params;

  const classByName = new Map<string, SchoolClass>();
  for (const c of classes) {
    classByName.set(c.name.trim().toLowerCase(), c);
  }
  const activeStudents = existingStudents.filter((s) => s.status !== 'deleted');
  const studentByCode = new Map<string, Student>();
  const studentByIdentity = new Map<string, Student>();
  for (const s of activeStudents) {
    if (s.studentCode) studentByCode.set(s.studentCode.trim().toLowerCase(), s);
    if (s.fullName && s.dob) {
      studentByIdentity.set(`${normalizeVnName(s.fullName)}__${normalizeDobInput(s.dob)}`, s);
    }
  }

  const seenCodes = new Set<string>();
  const seenIdentities = new Set<string>();
  const items: StudentImportPreviewRow[] = [];

  rows.forEach((raw, idx) => {
    const get = (col: string) => (col ? String(raw[col] ?? '').trim() : '');
    const studentCode = get(mapping.studentCode);
    const fullName = get(mapping.fullName);
    const dob = normalizeDobInput(get(mapping.dob));
    const rawGender = get(mapping.gender).toLowerCase();
    const gender: 'Nam' | 'Nữ' = rawGender.includes('nữ') || rawGender === 'nu' || rawGender === 'f' ? 'Nữ' : 'Nam';
    const className = get(mapping.className).toUpperCase();
    const rawGrade = get(mapping.grade);
    const inferredGrade = Number((rawGrade || className).match(/[1-5]/)?.[0] || 0);
    const grade = (inferredGrade >= 1 && inferredGrade <= 5 ? inferredGrade : 1) as 1 | 2 | 3 | 4 | 5;
    const parentName = get(mapping.parentName);
    const parentPhone = get(mapping.parentPhone);
    const address = get(mapping.address);
    const schoolYear = get(mapping.schoolYear) || defaultSchoolYear;
    const note = get(mapping.note);

    if (!fullName) {
      items.push({
        rowIndex: idx + 2,
        studentCode,
        fullName: '(Thiếu họ tên)',
        dob,
        gender,
        grade,
        className,
        parentName,
        parentPhone,
        address,
        schoolYear,
        note,
        classChanged: false,
        status: 'invalid',
        reason: 'Thiếu họ và tên học sinh.',
      });
      return;
    }

    if (!className) {
      items.push({
        rowIndex: idx + 2,
        studentCode,
        fullName,
        dob,
        gender,
        grade,
        className: '(Thiếu lớp)',
        parentName,
        parentPhone,
        address,
        schoolYear,
        note,
        classChanged: false,
        status: 'invalid',
        reason: 'Thiếu thông tin lớp học.',
      });
      return;
    }

    const matchedClass = classByName.get(className.toLowerCase());
    if (!matchedClass) {
      items.push({
        rowIndex: idx + 2,
        studentCode,
        fullName,
        dob,
        gender,
        grade,
        className,
        parentName,
        parentPhone,
        address,
        schoolYear,
        note,
        classChanged: false,
        status: 'invalid',
        reason: `Lớp "${className}" chưa tồn tại trong danh sách lớp chính thức của trường.`,
      });
      return;
    }

    if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      items.push({
        rowIndex: idx + 2,
        studentCode,
        fullName,
        dob,
        gender,
        grade: matchedClass.grade,
        className: matchedClass.name,
        classId: matchedClass.id,
        parentName,
        parentPhone,
        address,
        schoolYear,
        note,
        classChanged: false,
        status: 'invalid',
        reason: `Ngày sinh "${dob}" không đúng định dạng (dd/mm/yyyy hoặc yyyy-mm-dd).`,
      });
      return;
    }

    const codeKey = studentCode.toLowerCase();
    const idKey = dob ? `${normalizeVnName(fullName)}__${dob}` : '';

    if ((codeKey && seenCodes.has(codeKey)) || (idKey && seenIdentities.has(idKey))) {
      items.push({
        rowIndex: idx + 2,
        studentCode,
        fullName,
        dob,
        gender,
        grade: matchedClass.grade,
        className: matchedClass.name,
        classId: matchedClass.id,
        parentName,
        parentPhone,
        address,
        schoolYear,
        note,
        classChanged: false,
        status: 'invalid',
        reason: 'Bản ghi bị trùng lặp ngay trong cùng tệp/trang tính nguồn.',
      });
      return;
    }
    if (codeKey) seenCodes.add(codeKey);
    if (idKey) seenIdentities.add(idKey);

    const byCode = codeKey ? studentByCode.get(codeKey) : undefined;
    const byId = !byCode && idKey ? studentByIdentity.get(idKey) : undefined;
    const existing = byCode || byId;

    if (existing) {
      const classChanged = existing.classId !== matchedClass.id;
      const transferNote = classChanged
        ? allowClassTransfer
          ? ` (Đổi lớp ${existing.className} → ${matchedClass.name} theo xác nhận)`
          : ` (Khác lớp hiện tại ${existing.className} — GIỮ NGUYÊN LỚP vì chưa xác nhận chuyển lớp)`
        : '';
      items.push({
        rowIndex: idx + 2,
        studentCode: existing.studentCode,
        fullName,
        dob: dob || existing.dob,
        gender,
        grade: matchedClass.grade,
        className: matchedClass.name,
        classId: matchedClass.id,
        parentName,
        parentPhone,
        address,
        schoolYear,
        note,
        matchedExistingId: existing.id,
        matchedExistingCode: existing.studentCode,
        existingClassName: existing.className,
        classChanged,
        status: byCode ? 'duplicate_code' : 'duplicate_identity',
        reason:
          (byCode
            ? `Trùng mã HS ${existing.studentCode} (${existing.fullName})`
            : `Đối chiếu trùng Họ tên + Ngày sinh với ${existing.studentCode}`) + transferNote,
      });
      return;
    }

    items.push({
      rowIndex: idx + 2,
      studentCode,
      fullName,
      dob: dob || '2019-09-01',
      gender,
      grade: matchedClass.grade,
      className: matchedClass.name,
      classId: matchedClass.id,
      parentName,
      parentPhone,
      address,
      schoolYear,
      note,
      classChanged: false,
      status: 'new',
      reason: `Thêm mới vào lớp ${matchedClass.name}.`,
    });
  });

  return {
    items,
    summary: {
      total: items.length,
      validNew: items.filter((i) => i.status === 'new').length,
      duplicateCode: items.filter((i) => i.status === 'duplicate_code').length,
      duplicateIdentity: items.filter((i) => i.status === 'duplicate_identity').length,
      classChangedCount: items.filter((i) => i.classChanged).length,
      invalid: items.filter((i) => i.status === 'invalid').length,
    },
  };
}

export function canUserAccessLearningMaterial(
  user: UserProfile | null,
  material: LearningMaterialItem,
  perms: ResolvedPermissions
): boolean {
  if (!user) return false;
  if (material.status === 'archived') {
    return perms.isAdmin || perms.isLeadership || material.uploadedByUid === user.uid;
  }
  if (perms.isAdmin || perms.isLeadership) return true;
  if (material.uploadedByUid === user.uid) return true;
  if (material.accessScope === 'leadership_only') return false;
  if (material.accessScope === 'team_only') {
    if (!material.teamName) return true;
    return user.department.trim().toLowerCase() === material.teamName.trim().toLowerCase();
  }
  return true;
}

export function canUserManageLearningMaterial(
  user: UserProfile | null,
  material: LearningMaterialItem,
  perms: ResolvedPermissions
): boolean {
  if (!user) return false;
  if (perms.isAdmin || perms.isLeadership) return true;
  if (material.uploadedByUid === user.uid) return true;
  if (perms.isTeamLeader && material.teamName) {
    return user.department.trim().toLowerCase() === material.teamName.trim().toLowerCase();
  }
  return false;
}

/**
 * Multi-signal Demo vs Official Account Classifier (Section V).
 * NEVER classifies based on name alone; cross-checks official staff registry IDs,
 * emails, demo domains, and linked historical records so zero history is lost.
 */
export function classifyDemoAndOfficialAccounts(params: {
  users: UserProfile[];
  staff: StaffMember[];
  officialStaffIds: Set<string>;
  officialStaffEmails: Set<string>;
  state: SchoolStateData;
}): {
  items: DemoAccountAuditItem[];
  counts: {
    total: number;
    official: number;
    confirmedDemo: number;
    unclassified: number;
    alreadyInactiveDemo: number;
  };
} {
  const { users, staff, officialStaffIds, officialStaffEmails, state } = params;
  const staffById = new Map<string, StaffMember>();
  for (const s of staff) staffById.set(s.id, s);

  const items: DemoAccountAuditItem[] = users.map((u) => {
    const linkedStaff = u.staffId ? staffById.get(u.staffId) : undefined;
    const emailLower = (u.email || '').trim().toLowerCase();
    const isOfficialId = Boolean(u.staffId && officialStaffIds.has(u.staffId));
    const isOfficialEmail = Boolean(emailLower && officialStaffEmails.has(emailLower));
    const hasDemoDomain = /@(hoainhon\.edu\.vn|example\.com|demo\.local|test\.local)$/i.test(emailLower);
    const hasDemoUid = /^u-(demo|test|sample|mock)/i.test(u.uid);
    const hasDemoName = /\b(demo|test|thử nghiệm|tài khoản mẫu)\b/i.test(`${u.fullName} ${u.username || ''}`);

    const reasons: string[] = [];
    let classification: DemoAuditClassification = 'unclassified';

    if (isAdminAccount(u)) {
      classification = 'official';
      reasons.push('Tài khoản quản trị tối cao chính thức của hệ thống (SUPER ADMIN).');
    } else if (isOfficialId && linkedStaff && !hasDemoDomain) {
      classification = 'official';
      reasons.push(`Khớp mã nhân sự chính thức (${linkedStaff.id}) và hồ sơ CBGVNV.`);
      if (isOfficialEmail) reasons.push('Email trùng khớp danh sách chính thức.');
    } else if (!isOfficialId && !isOfficialEmail && (hasDemoDomain || hasDemoUid || hasDemoName)) {
      classification = 'confirmed_demo';
      if (hasDemoDomain) reasons.push(`Sử dụng email miền demo (${emailLower}).`);
      if (hasDemoUid) reasons.push(`Mã tài khoản thử nghiệm (${u.uid}).`);
      if (hasDemoName) reasons.push('Tên/định danh mang dấu hiệu tài khoản thử nghiệm.');
      reasons.push('Không thuộc danh sách 112 nhân sự chính thức.');
    } else {
      classification = 'unclassified';
      if (!isOfficialId) reasons.push('Chưa liên kết mã nhân sự chính thức.');
      if (!isOfficialEmail) reasons.push('Email chưa khớp danh sách nhân sự chính thức.');
      reasons.push('Giữ nguyên và yêu cầu Ban giám hiệu / SUPER ADMIN xác minh thủ công.');
    }

    const nameLower = u.fullName.trim().toLowerCase();
    const linkedRecords = {
      announcements: state.announcements.filter(
        (a) => a.createdBy === u.uid || a.authorName.trim().toLowerCase() === nameLower
      ).length,
      tasks: state.tasks.filter(
        (t) => t.createdBy === u.uid || t.assigneeName.trim().toLowerCase() === nameLower
      ).length,
      documents: state.documents.filter(
        (d) => d.createdBy === u.uid || d.handlerName.trim().toLowerCase() === nameLower
      ).length,
      homeroomClasses: state.classes.filter(
        (c) => c.homeroomTeacherUserId === u.uid || (u.staffId && c.homeroomTeacherId === u.staffId)
      ).length,
      partyMember: state.partyMembers.some((p) => Boolean(u.staffId && p.staffId === u.staffId)),
      auditLogs: state.auditLogs.filter((l) => l.actorUid === u.uid || l.createdBy === u.uid).length,
    };

    return {
      uid: u.uid,
      staffId: u.staffId,
      staffCode: linkedStaff?.staffCode,
      fullName: u.fullName,
      email: u.email,
      username: u.username,
      position: linkedStaff?.position || u.title || 'Chưa rõ',
      teamName: linkedStaff?.teamName || u.department || 'Chưa phân tổ',
      roles: u.roles,
      status: u.status,
      classification,
      reasons,
      linkedRecords,
    };
  });

  return {
    items,
    counts: {
      total: items.length,
      official: items.filter((i) => i.classification === 'official').length,
      confirmedDemo: items.filter((i) => i.classification === 'confirmed_demo').length,
      unclassified: items.filter((i) => i.classification === 'unclassified').length,
      alreadyInactiveDemo: items.filter(
        (i) => i.classification === 'confirmed_demo' && i.status === 'inactive'
      ).length,
    },
  };
}

/**
 * Accent-insensitive Vietnamese search helper (e.g., "nguyen duc du" matches "Nguyễn Đức Dư").
 */
export function matchesVietnameseSearch(haystack: string, query: string): boolean {
  const cleanQ = String(query || '').trim();
  if (!cleanQ) return true;
  const norm = (s: string) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'd')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  return norm(haystack).includes(norm(cleanQ));
}

/**
 * Idempotent safe migration for Nguyễn Đức Dư (st-012):
 * - Professional position: Hiệu trưởng (stored independently in StaffMember.position)
 * - Party position: Bí thư Đảng bộ (stored independently in PartyMember.partyPositions & partyCommittee)
 * - Account roles: ['principal', 'party_secretary'] (NEVER auto-grants system_admin!)
 */
export function ensureNguyenDucDuDualRoles(state: SchoolStateData): {
  state: SchoolStateData;
  changed: boolean;
} {
  const targetStaff = state.staff.find(
    (s) => s.id === 'st-012' || normalizeVnName(s.fullName) === 'nguyen duc du'
  );
  if (!targetStaff) return { state, changed: false };

  let changed = false;
  const nextStaff = state.staff.map((s) => {
    if (s.id !== targetStaff.id) return s;
    if (s.position === 'Hiệu trưởng' && s.isPartyMember === true) return s;
    changed = true;
    return {
      ...s,
      position: 'Hiệu trưởng',
      isPartyMember: true,
    };
  });

  const existingPm = (state.partyMembers || []).find((m) => m.staffId === targetStaff.id);
  let nextPartyMembers = [...(state.partyMembers || [])];
  if (!existingPm) {
    const synced = syncPartyMembersWithStaff({
      staff: nextStaff,
      existingPartyMembers: nextPartyMembers,
      partyBranches: state.partyBranches || [],
      actorUid: 'u-admin',
    });
    nextPartyMembers = synced.partyMembers;
    changed = true;
  }

  nextPartyMembers = nextPartyMembers.map((pm) => {
    if (pm.staffId !== targetStaff.id) return pm;
    const currentPos = normalizePartyPositions(pm);
    if (currentPos.includes('Bí thư Đảng bộ') && pm.isActivePartyMember !== false) return pm;
    changed = true;
    const updatedPos: PartyPositionTitle[] = Array.from(
      new Set<PartyPositionTitle>(['Bí thư Đảng bộ', ...currentPos.filter((p) => p !== 'Đảng viên')])
    );
    return {
      ...pm,
      partyPositions: updatedPos,
      partyPosition: formatPartyPositionsLabel(updatedPos),
      partyStatus: 'Đang sinh hoạt',
      isActivePartyMember: true,
    };
  });

  let nextPartyCommittee = state.partyCommittee;
  if (
    !nextPartyCommittee.secretaryStaffId ||
    nextPartyCommittee.secretaryName === 'Chưa xác nhận theo quyết định'
  ) {
    changed = true;
    nextPartyCommittee = {
      ...nextPartyCommittee,
      secretaryStaffId: targetStaff.id,
      secretaryName: targetStaff.fullName,
    };
  }

  const nextUsers = state.users.map((u) => {
    if (u.staffId !== targetStaff.id) return u;
    const hasPrincipal = u.roles.includes('principal');
    const hasPartySec = u.roles.includes('party_secretary');
    const hasAdmin = u.roles.includes('system_admin');
    if (hasPrincipal && hasPartySec && !hasAdmin && u.isPartyMember) return u;
    changed = true;
    const rolesWithoutAdmin = u.roles.filter((r) => r !== 'system_admin');
    return {
      ...u,
      roles: Array.from(new Set<RoleCode>([...rolesWithoutAdmin, 'principal', 'party_secretary'])),
      isPartyMember: true,
    };
  });

  if (!changed) return { state, changed: false };
  return {
    changed: true,
    state: {
      ...state,
      staff: nextStaff,
      partyMembers: nextPartyMembers,
      partyCommittee: nextPartyCommittee,
      users: nextUsers,
    },
  };
}






