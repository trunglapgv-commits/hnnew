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
  | 'party_member'
  | 'clerk';

export type AnnouncementCategory = 'professional' | 'party' | 'school' | 'directive';

export type PriorityLevel = 'Khẩn' | 'Cao' | 'Bình thường';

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
  isPartyMember: boolean;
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
  studyStatus: 'Đang học' | 'Chuyển đến' | 'Chuyển đi' | 'Bảo lưu' | 'Hoàn thành';
  isDisability: boolean;
  isPolicyStudent: boolean;
  policyNote?: string;
  accountUsername?: string;
  accountPassword?: string;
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

export interface StaffMember {
  id: string;
  staffCode: string;
  fullName: string;
  dob: string;
  gender: 'Nam' | 'Nữ';
  position: string;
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
  schoolYear: string;
  schoolId: string;
  status: string;
  createdBy: string;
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

export interface PartyCommitteeInfo {
  id: string;
  name: string;
  term: string;
  secretaryName: string;
  viceSecretaryName: string;
  committeeMembers: string[];
  workProgram: string;
  partyScope: string;
  schoolId: string;
  status: string;
  createdBy: string;
}

export interface PartyBranch {
  id: string;
  name: string;
  secretaryName: string;
  viceSecretaryName: string;
  committeeMemberName: string;
  meetingSchedule: string;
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
  qualification: string;
  memberType: 'Chính thức' | 'Dự bị';
  transferHistory: string;
  partyScope: string;
  schoolId: string;
  status: string;
  createdBy: string;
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
  status: 'draft' | 'published' | 'archived';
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
  module: string;
  actorName: string;
  actorEmail: string;
  detail: string;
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

export interface SchoolStateData {
  users: UserProfile[];
  campuses: Campus[];
  schoolYears: SchoolYear[];
  students: Student[];
  classes: SchoolClass[];
  studentWeeklyRecords: StudentWeeklyRecord[];
  staff: StaffMember[];
  teams: ProfessionalTeam[];
  plans: ProfessionalPlan[];
  teamMeetings: TeamMeeting[];
  partyCommittee: PartyCommitteeInfo;
  partyBranches: PartyBranch[];
  partyMembers: PartyMember[];
  partyMeetings: PartyMeeting[];
  tasks: TaskItem[];
  assets: AssetItem[];
  documents: SchoolDocument[];
  schedules: ScheduleEvent[];
  activityPhotos: ActivityPhoto[];
  announcements: Announcement[];
  readReceipts: AnnouncementReadReceipt[];
  reminders: AnnouncementReminder[];
  savedPrompts: SavedAiPrompt[];
  auditLogs: AuditLog[];
}
