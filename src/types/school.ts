export const SCHOOL_ID = 'TH_HOAINHON';
export const PARTY_SCOPE = 'DANG_BO_TH_HOAINHON';
export const SCHOOL_NAME = 'TRƯỜNG TIỂU HỌC HOÀI NHƠN';
export const SCHOOL_SUBTITLE = 'PHƯỜNG HOÀI NHƠN – TỈNH GIA LAI';
export const SYSTEM_NAME = 'EDU – HOÀI NHƠN';
export const SYSTEM_SLOGAN = 'HỆ THỐNG QUẢN LÝ TRƯỜNG HỌC THÔNG MINH';
export const SCHOOL_LOGO_URL =
  '/assets/aistudio/861944647_1454322656797178_7316035965426799223_n_e49c1882.jpg';
export const CAMPUS_AERIAL_URL = '/assets/school/campus-aerial.jpg';

export type ModuleId =
  | 'dashboard'
  | 'students'
  | 'classes'
  | 'staff'
  | 'teams'
  | 'party'
  | 'tasks'
  | 'assets'
  | 'documents'
  | 'gallery'
  | 'ai_tools'
  | 'utilities'
  | 'reports'
  | 'admin'
  | 'portal';

export type RoleCode =
  | 'system_admin'
  | 'principal'
  | 'vice_principal'
  | 'team_leader'
  | 'team_vice_leader'
  | 'teacher'
  | 'staff_member'
  | 'party_secretary'
  | 'party_vice_secretary'
  | 'party_committee_member'
  | 'branch_secretary'
  | 'branch_vice_secretary'
  | 'branch_committee_member'
  | 'party_member'
  | 'union_leader'
  | 'clerk';

export type AnnouncementCategory = 'professional' | 'party' | 'school' | 'union' | 'directive';

export type PriorityLevel = 'Khẩn' | 'Cao' | 'Bình thường';

export type PermissionModuleKey =
  | 'school'
  | 'professional'
  | 'party'
  | 'directives'
  | 'staff'
  | 'statistics'
  | 'audit_logs'
  | 'system_admin'
  | 'backups';

export type PermissionActionKey =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'publish'
  | 'manage'
  | 'export'
  | 'restore';

export type UserPermissionMatrix = Partial<Record<PermissionModuleKey, PermissionActionKey[]>>;

export interface ActiveSessionInfo {
  sid: string;
  uid: string;
  username: string;
  fullName: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  lastActiveAt: string;
  isCurrent?: boolean;
}

export type BackupRestoreScope =
  | 'all'
  | 'staff_users'
  | 'party'
  | 'students_classes'
  | 'announcements_docs'
  | 'assets_equipment';

export interface UserProfile {
  id: string;
  uid: string;
  username?: string;
  email: string;
  fullName: string;
  title: string;
  department: string;
  staffId?: string;
  roles: RoleCode[];
  customPermissions?: UserPermissionMatrix;
  isPartyMember: boolean;
  mustChangePassword?: boolean;
  twoFactorEnabled?: boolean;
  lockedReason?: string;
  lockedAt?: string;
  lastLoginAt?: string;
  lastLoginIp?: string;
  status: 'active' | 'inactive' | 'pending';
  schoolId: string;
  schoolYear: string;
  avatarUrl?: string;
  createdBy: string;
  createdAt: string;
}

export interface Campus {
  id: string;
  code: string;
  name: string;
  address: string;
  isMain: boolean;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface SchoolYear {
  id: string;
  label: string;
  isCurrent: boolean;
  startDate: string;
  endDate: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface StudentTransferRecord {
  id: string;
  type: 'transfer_class' | 'transfer_campus' | 'transfer_school' | 'soft_delete' | 'restore';
  fromClassId?: string;
  fromClassName?: string;
  toClassId?: string;
  toClassName?: string;
  fromCampusId?: string;
  fromCampusName?: string;
  toCampusId?: string;
  toCampusName?: string;
  destinationSchool?: string;
  reason: string;
  performedBy: string;
  performedByUid?: string;
  performedAt: string;
}

export interface Student {
  id: string;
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
  studyStatus: 'Đang học' | 'Chuyển đến' | 'Chuyển đi' | 'Bảo lưu' | 'Hoàn thành' | 'Ngừng theo dõi';
  isDisability: boolean;
  isPolicyStudent: boolean;
  policyNote?: string;
  note?: string;
  accountUsername?: string;
  accountPassword?: string;
  transferHistory?: StudentTransferRecord[];
  deletedAt?: string;
  deletedBy?: string;
  deleteReason?: string;
  schoolId: string;
  status: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SchoolClass {
  id: string;
  name: string;
  grade: 1 | 2 | 3 | 4 | 5;
  campusId: string;
  campusName: string;
  homeroomTeacherId: string;
  homeroomTeacherUserId?: string;
  homeroomTeacherName: string;
  declaredStudentCount?: number;
  homeroomNote?: string;
  homeroomUpdatedAt?: string;
  schoolYear: string;
  capacity: number;
  isLocked?: boolean;
  lockedAt?: string;
  lockedBy?: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export type AttendanceCode = 'C' | 'P' | 'K' | 'M';

export interface StudentWeeklyRecord {
  id: string;
  classId: string;
  studentId: string;
  weekNumber: number;
  weekLabel: string;
  mon: AttendanceCode;
  tue: AttendanceCode;
  wed: AttendanceCode;
  thu: AttendanceCode;
  fri: AttendanceCode;
  comment: string;
  updatedByName: string;
  updatedAt: string;
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface StaffWorkHistoryRecord {
  id: string;
  eventDate: string;
  changeType: 'Thay đổi chức vụ' | 'Chuyển tổ / bộ phận' | 'Thay đổi trạng thái' | 'Cập nhật hồ sơ';
  previousPosition?: string;
  newPosition?: string;
  previousTeam?: string;
  newTeam?: string;
  decisionBasis?: string;
  note?: string;
  performedBy: string;
  performedAt: string;
}

export interface StaffMember {
  id: string;
  staffCode: string;
  fullName: string;
  dob: string;
  gender: 'Nam' | 'Nữ';
  position: string;
  professionalTitle?: string;
  departmentUnit?: string;
  staffType: 'Cán bộ quản lý' | 'Giáo viên' | 'Nhân viên';
  teamId: string;
  teamName: string;
  subject: string;
  qualification: string;
  phone: string;
  email: string;
  joinDate: string;
  workStatus: 'Đang công tác' | 'Nghỉ phép' | 'Chuyển công tác' | 'Nghỉ hưu';
  isPartyMember: boolean;
  homeroomClass?: string;
  workHistory?: StaffWorkHistoryRecord[];
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
  updatedAt?: string;
}

export interface ProfessionalTeam {
  id: string;
  code: string;
  name: string;
  leaderId: string;
  leaderName: string;
  viceLeaderId?: string;
  viceLeaderName?: string;
  description: string;
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface ProfessionalPlan {
  id: string;
  teamId: string;
  teamName: string;
  periodType: 'Năm' | 'Tháng' | 'Tuần' | 'Chuyên đề' | 'Dự giờ' | 'Thao giảng';
  title: string;
  date: string;
  ownerName: string;
  progress: number;
  notes: string;
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface TeamMeeting {
  id: string;
  teamId: string;
  teamName: string;
  title: string;
  meetingDate: string;
  attendeesCount: number;
  agenda: string;
  conclusion: string;
  assignedTaskTitle?: string;
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export type PartyPositionTitle =
  | 'Bí thư Đảng bộ'
  | 'Phó Bí thư Đảng bộ'
  | 'Ủy viên Đảng bộ'
  | 'Bí thư Chi bộ'
  | 'Phó Bí thư Chi bộ'
  | 'Ủy viên Chi bộ'
  | 'Đảng viên';

export type PartyMemberStatus =
  | 'Đang sinh hoạt'
  | 'Chuyển sinh hoạt đi'
  | 'Nghỉ hưu'
  | 'Chuyển công tác'
  | 'Ngừng sinh hoạt Đảng'
  | 'Tạm ngưng';

export interface PartyAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  uploadedAt: string;
  note?: string;
}

export interface PartyCommitteeInfo {
  id: string;
  name: string;
  term: string;
  secretaryName: string;
  secretaryStaffId?: string;
  viceSecretaryName: string;
  viceSecretaryStaffId?: string;
  committeeMembers: string[];
  committeeMemberStaffIds?: string[];
  workProgram: string;
  decisionNumber?: string;
  decisionDate?: string;
  updatedAt?: string;
  updatedBy?: string;
  partyScope: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface PartyBranch {
  id: string;
  code?: string;
  name: string;
  secretaryName: string;
  secretaryStaffId?: string;
  viceSecretaryName: string;
  viceSecretaryStaffId?: string;
  committeeMemberName: string;
  committeeMemberNames?: string[];
  committeeMemberStaffIds?: string[];
  meetingSchedule: string;
  establishedDate?: string;
  endedDate?: string;
  endReason?: string;
  branchStatus?: 'Đang hoạt động' | 'Đã kết thúc';
  updatedAt?: string;
  updatedBy?: string;
  partyScope: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface PartyMember {
  id: string;
  recordCode: string;
  staffId?: string;
  fullName: string;
  dob: string;
  joinPartyDate: string;
  officialDate: string;
  branchId: string;
  branchName: string;
  partyPosition: string;
  partyPositions?: PartyPositionTitle[];
  qualification: string;
  memberType: 'Chính thức' | 'Dự bị';
  transferHistory: string;
  transferActivityDate?: string;
  partyWorkProcess?: string;
  notes?: string;
  partyCardNumber?: string;
  cccdEncrypted?: string;
  cccdMasked?: string;
  hasCccd?: boolean;
  attachments?: PartyAttachment[];
  partyStatus?: PartyMemberStatus;
  isActivePartyMember?: boolean;
  statusChangeReason?: string;
  updatedAt?: string;
  updatedBy?: string;
  partyScope: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface PartyPositionHistoryRecord {
  id: string;
  scopeLevel: 'Đảng bộ' | 'Chi bộ';
  branchId?: string;
  branchName?: string;
  previousStaffId?: string;
  previousHolderName: string;
  previousPosition: string;
  newStaffId?: string;
  newHolderName: string;
  newPosition: string;
  startDate: string;
  endDate?: string;
  decisionNumber?: string;
  decisionDate?: string;
  attachment?: PartyAttachment;
  note?: string;
  updatedByUid: string;
  updatedByName: string;
  updatedAt: string;
  partyScope: string;
  schoolId: string;
}

export interface PartyTransferHistoryRecord {
  id: string;
  partyMemberId: string;
  staffId?: string;
  memberName: string;
  fromBranchId?: string;
  fromBranchName: string;
  toBranchId?: string;
  toBranchName: string;
  transferOutDate: string;
  transferInDate?: string;
  reason: string;
  attachment?: PartyAttachment;
  performedByUid: string;
  performedByName: string;
  performedAt: string;
  partyScope: string;
  schoolId: string;
}

export type PartyChangeEventType =
  | 'Kết nạp Đảng'
  | 'Chuyển chính thức'
  | 'Chuyển sinh hoạt'
  | 'Thay đổi chức vụ'
  | 'Thay đổi Chi bộ'
  | 'Nghỉ hưu / Chuyển công tác'
  | 'Thay đổi tình trạng Đảng'
  | 'Cập nhật hồ sơ'
  | 'Cơ cấu Chi bộ'
  | 'Khác';

export interface PartyChangeEventRecord {
  id: string;
  eventType: PartyChangeEventType;
  partyMemberId?: string;
  staffId?: string;
  memberName: string;
  branchId?: string;
  branchName?: string;
  eventDate: string;
  summary: string;
  beforeData?: string;
  afterData?: string;
  decisionNumber?: string;
  attachment?: PartyAttachment;
  performedByUid: string;
  performedByName: string;
  performedAt: string;
  partyScope: string;
  schoolId: string;
}

export interface PartyMeeting {
  id: string;
  branchId: string;
  branchName: string;
  meetingType: 'Sinh hoạt định kỳ' | 'Sinh hoạt chuyên đề' | 'Họp cấp ủy' | 'Phát triển Đảng' | 'Kiểm tra giám sát';
  title: string;
  date: string;
  resolutionSummary: string;
  evaluationResult: string;
  partyScope: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export type TaskDomainScope = 'school' | 'professional' | 'party';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  assigneeName: string;
  assigneeDepartment: string;
  targetType: 'Ban giám hiệu' | 'Tổ chuyên môn' | 'Tổ Văn phòng' | 'Giáo viên' | 'Nhân viên' | 'Cá nhân';
  domainScope?: TaskDomainScope;
  dueDate: string;
  progress: number;
  taskStatus: 'Mới giao' | 'Đang thực hiện' | 'Chờ duyệt' | 'Hoàn thành' | 'Quá hạn';
  linkedAnnouncementId?: string;
  linkedDocumentNumber?: string;
  comments: { id: string; author: string; text: string; createdAt: string }[];
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
  createdAt: string;
}

export type ActivityPhotoCategory = 'Nhà trường' | 'Chuyên môn' | 'Đảng bộ';

export interface ActivityPhoto {
  id: string;
  title: string;
  category: ActivityPhotoCategory;
  imageUrl: string;
  description: string;
  eventDate: string;
  views: number;
  uploadedByName: string;
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
  createdAt: string;
}

export type EquipmentReportStatus =
  | 'Mới báo hỏng'
  | 'Đã tiếp nhận'
  | 'Đang sửa chữa'
  | 'Đã sửa xong'
  | 'Đề xuất thay thế';

export interface EquipmentReportHistoryItem {
  id: string;
  status: EquipmentReportStatus;
  updatedByUid: string;
  updatedByName: string;
  updatedAt: string;
  note?: string;
}

export interface EquipmentDefectReport {
  id: string;
  reportCode: string;
  equipmentName: string;
  campusId: string;
  campusName: string;
  roomOrClass: string;
  description: string;
  evidenceImageUrl?: string;
  evidenceFileName?: string;
  reportedDate: string;
  priority: PriorityLevel;
  reportStatus: EquipmentReportStatus;
  reportedByUid: string;
  reportedByName: string;
  assignedDepartment: string;
  notifiedRoles?: string[];
  statusHistory: EquipmentReportHistoryItem[];
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface BackupSnapshotMeta {
  id: string;
  type: 'auto_daily' | 'manual' | 'pre_restore';
  createdAt: string;
  createdByUid: string;
  createdByName: string;
  status: 'success' | 'failed';
  sizeBytes: number;
  checksumSha256: string;
  attachmentsCount: number;
  dbVersion: number;
  counts: {
    campuses: number;
    classes: number;
    students: number;
    staff: number;
    announcements: number;
    equipmentReports: number;
    auditLogs: number;
  };
  note?: string;
}

export interface AssetItem {
  id: string;
  assetCode: string;
  name: string;
  category:
    | 'Phòng học'
    | 'Phòng chức năng'
    | 'Máy tính'
    | 'Máy chiếu'
    | 'Tivi'
    | 'Bàn ghế'
    | 'Thiết bị dạy học'
    | 'Thiết bị văn phòng'
    | 'Công trình'
    | 'Tài sản khác';
  campusId: string;
  campusName: string;
  location: string;
  quantity: number;
  condition: 'Tốt' | 'Đang bảo trì' | 'Hư hỏng' | 'Thanh lý';
  maintenanceNote: string;
  lastCheckedDate: string;
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface SchoolDocument {
  id: string;
  direction: 'Văn bản đến' | 'Văn bản đi';
  documentNumber: string;
  issuedDate: string;
  issuingAgency: string;
  summary: string;
  docType: 'Công văn' | 'Thông tư' | 'Quyết định' | 'Kế hoạch' | 'Hướng dẫn' | 'Thông báo' | 'Báo cáo' | 'Biên bản';
  handlerName: string;
  dueDate: string;
  processingStatus: 'Chờ xử lý' | 'Đang xử lý' | 'Đã xử lý';
  attachmentName?: string;
  sourceAgencyKey?: 'moet' | 'gialai_doet' | 'ubnd_hoainhon' | 'school';
  sourceUrl?: string;
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export type WeeklyScheduleStatus = 'Đã xử lý' | 'Chưa xử lý' | 'Chờ xử lý';
export type WeeklyScheduleSession = 'Sáng' | 'Chiều';

export interface ScheduleEvent {
  id: string;
  title: string;
  scheduleType:
    | 'Lịch công tác tuần'
    | 'Lịch tháng'
    | 'Lịch họp'
    | 'Lịch chuyên môn'
    | 'Lịch sinh hoạt tổ'
    | 'Lịch sinh hoạt Đảng'
    | 'Lịch hội thi'
    | 'Lịch ngoại khóa';
  weekNumber?: number;
  weekLabel?: string;
  weekStartDate?: string;
  weekEndDate?: string;
  date: string;
  session?: WeeklyScheduleSession;
  timeRange: string;
  location: string;
  participants: string;
  hostName: string;
  assigneeName?: string;
  assigneeUserId?: string;
  assigneeUserIds?: string[];
  workStatus?: WeeklyScheduleStatus;
  note?: string;
  isPartyOnly?: boolean;
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface AnnouncementVersion {
  version: number;
  title: string;
  summary: string;
  content: string;
  updatedBy: string;
  updatedAt: string;
  changeNote: string;
}

export interface AnnouncementReminder {
  id: string;
  announcementId: string;
  announcementVersion: number;
  sentBy: string;
  sentAt: string;
  targetCount: number;
  note: string;
}

export interface AnnouncementAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  uploadedAt: string;
  extractedFiles?: string[];
}

export interface AnnouncementDistributionRecord {
  id: string;
  action: 'published' | 'updated' | 'reminded';
  actorUid: string;
  actorName: string;
  category: AnnouncementCategory;
  recipientCount: number;
  recipientNames: string[];
  timestamp: string;
  note?: string;
}

export interface Announcement {
  id: string;
  code: string;
  category: AnnouncementCategory;
  additionalCategories?: AnnouncementCategory[];
  title: string;
  summary: string;
  content: string;
  documentNumber?: string;
  issuedDate?: string;
  issuingAgency?: string;
  actionRequirements?: string;
  importantNotes?: string;
  targetScope: string;
  recipientUserIds: string[];
  assigneeNames?: string[];
  priority: PriorityLevel;
  confirmDeadline?: string;
  version: number;
  versions: AnnouncementVersion[];
  authorName: string;
  authorDepartment: string;
  sourceFileName?: string;
  sourceUrl?: string;
  attachment?: AnnouncementAttachment;
  distributionHistory?: AnnouncementDistributionRecord[];
  idempotencyKey?: string;
  approvalStatus?: 'pending_approval' | 'approved' | 'rejected' | 'recalled';
  approvedBy?: string;
  approvedByUid?: string;
  approvedAt?: string;
  rejectionReason?: string;
  recalledBy?: string;
  recalledAt?: string;
  status: 'draft' | 'pending_approval' | 'published' | 'rejected' | 'recalled' | 'archived';
  schoolYear: string;
  schoolId: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AnnouncementReadReceipt {
  id: string;
  announcementId: string;
  announcementVersion: number;
  userId: string;
  fullName: string;
  department: string;
  confirmedAt: string;
  schoolId: string;
}

export interface SavedAiPrompt {
  id: string;
  category: string;
  topic: string;
  promptText: string;
  isFavorite: boolean;
  createdBy: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  action: string;
  actionType?: string;
  module: string;
  department?: string;
  actorUid?: string;
  actorName: string;
  actorUsername?: string;
  actorEmail: string;
  actorRole?: string;
  targetType?: string;
  targetId?: string;
  targetLabel?: string;
  result?: 'success' | 'failed';
  beforeSummary?: string;
  afterSummary?: string;
  detail: string;
  sessionId?: string;
  ipAddress?: string;
  userAgent?: string;
  prevHash?: string;
  entryHash?: string;
  createdAt: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface ArchiveEntrySummary {
  name: string;
  sizeBytes: number;
  supported: boolean;
  extracted: boolean;
}

export interface AiDocumentAnalysisResult {
  title: string;
  documentNumber: string;
  issuedDate: string;
  issuingAgency: string;
  mainContent: string;
  actionRequirements: string;
  targetAudience: string;
  deadline: string;
  importantNotes?: string;
  structuredNotification?: string;
  suggestedCategory: AnnouncementCategory | 'manual_required';
  summary: string;
  priority: PriorityLevel;
  classificationReason: string;
  analysisMode?: 'gemini' | 'local_extractor';
  archiveEntries?: ArchiveEntrySummary[];
}

export interface HomeroomAssignmentHistoryRecord {
  id: string;
  schoolYear: string;
  classId: string;
  className: string;
  grade: 1 | 2 | 3 | 4 | 5;
  previousTeacherId?: string;
  previousTeacherName?: string;
  newTeacherId: string;
  newTeacherCode?: string;
  newTeacherName: string;
  studentCount?: number;
  note?: string;
  source: 'manual' | 'excel' | 'google_sheets';
  performedByUid: string;
  performedByName: string;
  performedAt: string;
  schoolId: string;
}

export type LearningMaterialAccessScope =
  | 'school_all'
  | 'professional_all'
  | 'team_only'
  | 'leadership_only';

export interface LearningMaterialVersionRecord {
  version: number;
  fileName: string;
  mimeType: string;
  ext: string;
  sizeBytes: number;
  storageKey: string;
  checksumSha256: string;
  updatedByUid: string;
  updatedByName: string;
  updatedAt: string;
  note?: string;
}

export interface LearningMaterialItem {
  id: string;
  title: string;
  description: string;
  category: string;
  subject: string;
  grade: string; // 'Toàn trường' | 'Khối 1'..'Khối 5' | 'Khác'
  schoolYear: string;
  teamName?: string;
  accessScope: LearningMaterialAccessScope;
  fileName: string;
  mimeType: string;
  ext: string;
  sizeBytes: number;
  storageKey: string;
  checksumSha256: string;
  uploadedByUid: string;
  uploadedByName: string;
  uploadedAt: string;
  updatedAt?: string;
  version: number;
  history?: LearningMaterialVersionRecord[];
  downloadCount: number;
  status: 'active' | 'archived';
  deletedAt?: string;
  deletedByUid?: string;
  deletedByName?: string;
  deleteReason?: string;
  schoolId: string;
}

export type DemoAuditClassification = 'official' | 'confirmed_demo' | 'unclassified';

export interface DemoAccountAuditItem {
  uid: string;
  staffId?: string;
  staffCode?: string;
  fullName: string;
  email: string;
  username?: string;
  position: string;
  teamName: string;
  roles: RoleCode[];
  status: UserProfile['status'];
  classification: DemoAuditClassification;
  reasons: string[];
  linkedRecords: {
    announcements: number;
    tasks: number;
    documents: number;
    homeroomClasses: number;
    partyMember: boolean;
    auditLogs: number;
  };
}

export interface SchoolStateData {
  users: UserProfile[];
  campuses: Campus[];
  schoolYears: SchoolYear[];
  students: Student[];
  classes: SchoolClass[];
  homeroomHistory?: HomeroomAssignmentHistoryRecord[];
  studentWeeklyRecords: StudentWeeklyRecord[];
  staff: StaffMember[];
  teams: ProfessionalTeam[];
  plans: ProfessionalPlan[];
  teamMeetings: TeamMeeting[];
  partyCommittee: PartyCommitteeInfo;
  partyBranches: PartyBranch[];
  partyMembers: PartyMember[];
  partyMeetings: PartyMeeting[];
  partyPositionHistory?: PartyPositionHistoryRecord[];
  partyTransferHistory?: PartyTransferHistoryRecord[];
  partyChangeEvents?: PartyChangeEventRecord[];
  learningMaterials?: LearningMaterialItem[];
  learningMaterialCategories?: string[];
  tasks: TaskItem[];
  assets: AssetItem[];
  equipmentReports: EquipmentDefectReport[];
  documents: SchoolDocument[];
  schedules: ScheduleEvent[];
  activityPhotos: ActivityPhoto[];
  announcements: Announcement[];
  readReceipts: AnnouncementReadReceipt[];
  reminders: AnnouncementReminder[];
  savedPrompts: SavedAiPrompt[];
  auditLogs: AuditLog[];
}
