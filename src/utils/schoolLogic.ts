import {
  SCHOOL_ID,
  type ActivityPhoto,
  type ActivityPhotoCategory,
  type Announcement,
  type AnnouncementCategory,
  type AnnouncementReadReceipt,
  type AssetItem,
  type AttendanceCode,
  type Campus,
  type ModuleId,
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
  party_secretary: 'Bí thư Đảng ủy',
  party_vice_secretary: 'Phó Bí thư Đảng ủy',
  party_committee_member: 'Cấp ủy viên',
  branch_secretary: 'Bí thư chi bộ',
  branch_vice_secretary: 'Phó Bí thư chi bộ',
  party_member: 'Đảng viên',
  clerk: 'Văn thư',
};

export const PARTY_ROLES: RoleCode[] = [
  'system_admin',
  'party_secretary',
  'party_vice_secretary',
  'party_committee_member',
  'branch_secretary',
  'branch_vice_secretary',
  'party_member',
];

export const PARTY_LEADER_ROLES: RoleCode[] = [
  'system_admin',
  'party_secretary',
  'party_vice_secretary',
  'party_committee_member',
  'branch_secretary',
  'branch_vice_secretary',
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
  canPublishCategory: (category: AnnouncementCategory) => boolean;
  canViewAllReadStats: boolean;
  canManageUsers: boolean;
  canDeleteRecords: boolean;
  canManageWeeklySchedule: boolean;
  canManageAssets: boolean;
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
      canPublishCategory: () => false,
      canViewAllReadStats: false,
      canManageUsers: false,
      canDeleteRecords: false,
      canManageWeeklySchedule: false,
      canManageAssets: false,
      canManageGallery: false,
      canManageGalleryCategory: () => false,
      canManageTeam: () => false,
    };
  }

  const roleSet = new Set<RoleCode>(user.roles);
  const isAdmin = roleSet.has('system_admin');
  const isPrincipal = roleSet.has('principal');
  const isLeadership = LEADERSHIP_ROLES.some((r) => roleSet.has(r));
  const isTeamLeader = roleSet.has('team_leader') || roleSet.has('team_vice_leader');
  const isTeacherOnly = !isLeadership && !isTeamLeader && !roleSet.has('clerk') && roleSet.has('teacher');
  const canAccessParty = user.isPartyMember || PARTY_ROLES.some((r) => roleSet.has(r));
  const canManageParty = isPrincipal || PARTY_LEADER_ROLES.some((r) => roleSet.has(r));
  const canPushDispatch = DISPATCH_ADMIN_ROLES.some((r) => roleSet.has(r));
  const canPublishAnnouncement = PUBLISHER_ROLES.some((r) => roleSet.has(r));
  const canViewAllReadStats =
    isLeadership || roleSet.has('team_leader') || canManageParty || roleSet.has('clerk');
  const canManageAssets = isLeadership || roleSet.has('clerk');
  const canManageGallery = isLeadership || isTeamLeader || canManageParty || roleSet.has('clerk');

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
    canPublishCategory: (category: AnnouncementCategory) => {
      if (category === 'party') return canManageParty;
      if (category === 'directive') return isLeadership || roleSet.has('clerk');
      if (category === 'school') return isLeadership || roleSet.has('clerk');
      if (category === 'professional') return isLeadership || roleSet.has('team_leader');
      return false;
    },
    canViewAllReadStats,
    canManageUsers: isAdmin,
    canDeleteRecords: isLeadership,
    canManageWeeklySchedule: isPrincipal || isAdmin,
    canManageAssets,
    canManageGallery,
    canManageGalleryCategory: (category: ActivityPhotoCategory) => {
      if (category === 'Đảng bộ') return canManageParty;
      if (category === 'Chuyên môn') return isLeadership || isTeamLeader;
      return isLeadership || roleSet.has('clerk');
    },
    canManageTeam: (teamDepartmentOrName?: string) => {
      if (isLeadership) return true;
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

/**
 * Filter announcements visible to the current user (strictly hides Party category if no Party access).
 */
export function getVisibleAnnouncements(
  announcements: Announcement[],
  user: UserProfile | null
): Announcement[] {
  const perms = resolvePermissions(user);
  return announcements.filter((a) => {
    if (a.category === 'party' && !perms.canAccessParty) {
      return false;
    }
    return a.status === 'published' || (user && a.createdBy === user.uid) || perms.isLeadership;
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
  user: UserProfile | null
): Student[] {
  if (!user) return [];
  const perms = resolvePermissions(user);
  if (perms.isAdmin || perms.isLeadership) return students;
  const allowedClassIds = new Set(getVisibleClassesForUser(classes, user).map((c) => c.id));
  return students.filter((st) => allowedClassIds.has(st.classId));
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
  data: Pick<SchoolStateData, 'staff' | 'classes' | 'students' | 'assets' | 'tasks'>,
  canAccessParty: boolean
): SystemOverviewStats {
  const activeStaff = data.staff.filter((s) => s.status !== 'archived');
  const activeClasses = data.classes.filter((c) => c.status !== 'archived');
  const activeStudents = data.students.filter(
    (s) => s.status !== 'archived' && s.studyStatus !== 'Chuyển đi'
  );
  const activeAssets = data.assets.filter((a) => a.status !== 'archived');
  const assetsNeedRepair = activeAssets.filter(
    (a) => a.condition === 'Hư hỏng' || a.condition === 'Đang bảo trì'
  ).length;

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
    const items = allVisibleWithStats.filter((item) => item.announcement.category === cat);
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
    directive: buildBucket('directive'),
  };

  return {
    badgeCount: pendingAnnouncements.length,
    allStaffFinishedReading: pendingAnnouncements.length === 0,
    pendingAnnouncements,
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
      pick(['ma ns', 'ma nhan su', 'ma cb', 'ma gv', 'staffcode', 'code']) || ''
    ).trim();
    if (!staffCode) {
      while (seenCodes.has(`ns-${String(seq).padStart(3, '0')}`)) {
        seq++;
      }
      staffCode = `NS-${String(seq).padStart(3, '0')}`;
      seq++;
    }

    const rawEmail = String(pick(['email', 'thu dien tu']) || '').trim();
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
      String(pick(['chuc vu', 'vi tri', 'position', 'title']) || '').trim() || 'Giáo viên';

    const rawStaffType = String(
      pick(['phan loai', 'nhom nhan su', 'loai', 'stafftype']) || ''
    ).trim();
    const staffType = resolveStaffType(rawStaffType, position);

    const rawTeam = String(
      pick(['to chuyen mon', 'to cm', 'bo phan', 'phong ban', 'teamname', 'team', 'to']) || ''
    ).trim();
    const resolvedTeam = resolveStaffTeam(rawTeam, options.teams);

    const subject =
      String(
        pick(['mon giang day', 'mon day', 'chuyen mon', 'nhiem vu', 'subject']) || ''
      ).trim() || (staffType === 'Nhân viên' ? 'Hành chính – Văn phòng' : 'Văn hóa tiểu học');

    const qualification =
      String(pick(['trinh do', 'bang cap', 'qualification']) || '').trim() || 'Đại học GDTH';

    const phone = String(
      pick(['so dien thoai', 'dien thoai', 'sdt', 'phone']) || ''
    ).trim();

    const rawJoinDate = pick(['ngay vao nganh', 'vao nganh', 'joindate']);
    const joinDate =
      parseFlexibleExcelDate(rawJoinDate) || String(rawJoinDate || '').trim() || '2020-09-01';

    const workStatus = resolveWorkStatus(
      String(pick(['trang thai', 'tinh trang', 'workstatus']) || '')
    );

    const rawParty = pick(['dang vien', 'la dang vien', 'ispartymember']);
    const partyNorm = normalizeHeaderKey(String(rawParty ?? ''));
    const isPartyMember =
      rawParty === true ||
      partyNorm === 'co' ||
      partyNorm === 'yes' ||
      partyNorm === 'x' ||
      partyNorm === 'true' ||
      partyNorm === '1';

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
  return sorted.filter((a) => a.category === section);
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
    const isAdminAccount = u.uid === 'u-admin' || u.username?.toLowerCase() === 'admin';
    return {
      ...u,
      username: isAdminAccount ? 'admin' : (u.email || u.username || '').trim().toLowerCase(),
    };
  });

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
  if (canAccessParty) return state;
  return {
    ...state,
    announcements: state.announcements.filter((a) => a.category !== 'party'),
    activityPhotos: state.activityPhotos.filter((p) => p.category !== 'Đảng bộ'),
    schedules: state.schedules.filter((s) => !s.isPartyOnly && s.scheduleType !== 'Lịch sinh hoạt Đảng'),
    tasks: state.tasks.filter((t) => resolveTaskDomainScope(t) !== 'party'),
    partyBranches: [],
    partyMembers: [],
    partyMeetings: [],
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




