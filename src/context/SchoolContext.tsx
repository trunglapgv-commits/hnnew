import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGooglePopup,
  signOutFirebase,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  PARTY_SCOPE,
  SCHOOL_ID,
  type ActivityPhoto,
  type ActivityPhotoCategory,
  type ActiveSessionInfo,
  type Announcement,
  type AnnouncementCategory,
  type AnnouncementReadReceipt,
  type AnnouncementReminder,
  type AssetItem,
  type AttendanceCode,
  type AuditLog,
  type BackupRestoreScope,
  type BackupSnapshotMeta,
  type Campus,
  type DemoAccountAuditItem,
  type EquipmentDefectReport,
  type EquipmentReportStatus,
  type LearningMaterialAccessScope,
  type LearningMaterialItem,
  type ModuleId,
  type PartyAttachment,
  type PartyBranch,
  type PartyChangeEventType,
  type PartyMeeting,
  type PartyMember,
  type PartyMemberStatus,
  type PartyPositionTitle,
  type PriorityLevel,
  type ProfessionalPlan,
  type RoleCode,
  type SavedAiPrompt,
  type ScheduleEvent,
  type SchoolClass,
  type SchoolDocument,
  type SchoolStateData,
  type StaffMember,
  type Student,
  type StudentTransferRecord,
  type StudentWeeklyRecord,
  type TaskDomainScope,
  type TaskItem,
  type TeamMeeting,
  type UserPermissionMatrix,
  type UserProfile,
  type WeeklyScheduleStatus,
} from '../types/school';
import { createInitialSchoolData } from '../data/initialData';
import {
  DEFAULT_ADMIN_PASSWORD,
  DEFAULT_STAFF_PASSWORD,
  canUserEditClassRoster,
  canUserManageWeeklyTracking,
  canUserUpdateWeeklyScheduleStatus,
  findDuplicateStudent,
  findLoginAccount,
  generateStudentCredentials,
  initializeOfficialCampusesAndClasses,
  isAdminAccount,
  isSafeImageUrl,
  makeStudentWeeklyRecordId,
  removeCampusAndReassign,
  resolvePartyPermissions,
  resolvePermissions,
  sanitizeAuditText,
  syncPartyMembersWithStaff,
  syncUsersWithStaff,
  validateCampusName,
  validateReadReceiptSubmission,
  type ResolvedPartyPermissions,
  type ResolvedPermissions,
} from '../utils/schoolLogic';

export type SyncStatus = 'synced' | 'syncing' | 'preview' | 'offline';
export type AdminTabId = 'rbac' | 'campuses' | 'backup' | 'logs';
export type DocumentsTabId = 'weekly' | 'docs';
export type DocumentsScopeFilter = 'ALL' | 'school' | 'professional' | 'party';
export type UtilitiesTabId = 'directory' | 'timetable' | 'rooms' | 'library' | 'calc';
export type PartyTabId = 'overview' | 'members' | 'history' | 'meetings' | 'reports';
export type GalleryCategoryFilter = 'ALL' | ActivityPhotoCategory;
export type TasksScopeFilter = 'ALL' | TaskDomainScope;
export type AssetsConditionFilter = 'ALL' | 'NEED_REPAIR';

const AUTH_TOKEN_STORAGE_KEY = 'edu_hoainhon_auth_token';
const LOCAL_AUTH_TOKEN_PREFIX = 'local:';
const LOCAL_PASSWORDS_STORAGE_KEY = 'edu_hoainhon_local_passwords_v1';
const LOCAL_STATE_STORAGE_KEY = 'edu_hoainhon_local_state_v3_3campuses_54classes';

function isLocalSessionToken(token: string | null | undefined): boolean {
  return Boolean(token && token.startsWith(LOCAL_AUTH_TOKEN_PREFIX));
}

function extractLocalTokenUid(token: string): string {
  return token.slice(LOCAL_AUTH_TOKEN_PREFIX.length);
}

function isJsonResponse(res: Response): boolean {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('application/json');
}

async function hashLocalPassword(uid: string, password: string): Promise<string> {
  const raw = `edu-hoainhon::${uid}::${password.trim()}`;
  try {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const encoded = new TextEncoder().encode(raw);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below when Web Crypto subtle API is unavailable
  }
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv1a_${(h >>> 0).toString(16)}`;
}

function readLocalPasswords(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(LOCAL_PASSWORDS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeLocalPasswords(map: Record<string, string>) {
  try {
    window.localStorage.setItem(LOCAL_PASSWORDS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

async function verifyLocalUserPassword(user: UserProfile, candidatePassword: string): Promise<boolean> {
  const cleanCandidate = candidatePassword.trim();
  if (!cleanCandidate) return false;
  const savedMap = readLocalPasswords();
  const savedHash = savedMap[user.uid];
  if (savedHash) {
    const candidateHash = await hashLocalPassword(user.uid, cleanCandidate);
    return candidateHash === savedHash;
  }
  const defaultPw = isAdminAccount(user) ? DEFAULT_ADMIN_PASSWORD : DEFAULT_STAFF_PASSWORD;
  return cleanCandidate === defaultPw;
}

function readLocalStateSnapshot(): SchoolStateData | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_STATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SchoolStateData>;
    if (parsed && Array.isArray(parsed.staff) && Array.isArray(parsed.users) && Array.isArray(parsed.announcements)) {
      return parsed as SchoolStateData;
    }
    return null;
  } catch {
    return null;
  }
}

function saveLocalStateSnapshot(snapshot: SchoolStateData) {
  try {
    window.localStorage.setItem(LOCAL_STATE_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface SchoolContextValue {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  currentUser: UserProfile | null;
  permissions: ResolvedPermissions;
  partyPermissions: ResolvedPartyPermissions;
  isPreviewSession: boolean;
  syncStatus: SyncStatus;
  syncLabel: string;
  lastSyncedAt: string | null;
  activeModule: ModuleId;
  setActiveModule: (m: ModuleId) => void;
  adminTab: AdminTabId;
  setAdminTab: (tab: AdminTabId) => void;
  openAdminTab: (tab: AdminTabId) => void;
  documentsTab: DocumentsTabId;
  setDocumentsTab: (tab: DocumentsTabId) => void;
  documentsScope: DocumentsScopeFilter;
  setDocumentsScope: (scope: DocumentsScopeFilter) => void;
  openDocumentsTab: (tab: DocumentsTabId, scope?: DocumentsScopeFilter) => void;
  utilitiesTab: UtilitiesTabId;
  setUtilitiesTab: (tab: UtilitiesTabId) => void;
  openUtilitiesTab: (tab: UtilitiesTabId) => void;
  partyTab: PartyTabId;
  setPartyTab: (tab: PartyTabId) => void;
  openPartyTab: (tab: PartyTabId) => void;
  galleryCategory: GalleryCategoryFilter;
  setGalleryCategory: (cat: GalleryCategoryFilter) => void;
  openGalleryCategory: (cat: GalleryCategoryFilter) => void;
  tasksScopeFilter: TasksScopeFilter;
  setTasksScopeFilter: (scope: TasksScopeFilter) => void;
  openTasksWithScope: (scope: TasksScopeFilter) => void;
  assetsConditionFilter: AssetsConditionFilter;
  setAssetsConditionFilter: (cond: AssetsConditionFilter) => void;
  openAssetsWithFilter: (cond: AssetsConditionFilter) => void;
  announcementListCategory: AnnouncementCategory | 'ALL' | null;
  setAnnouncementListCategory: (cat: AnnouncementCategory | 'ALL' | null) => void;
  showChangePasswordModal: boolean;
  setShowChangePasswordModal: (open: boolean) => void;
  selectedSchoolYear: string;
  setSelectedSchoolYear: (sy: string) => void;
  data: SchoolStateData;
  toast: ToastMessage | null;
  showToast: (type: ToastMessage['type'], text: string) => void;
  clearToast: () => void;

  // Auth actions
  authToken: string | null;
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithCredentials: (
    username: string,
    password: string,
    rememberMe?: boolean,
    secondFactor?: { totpCode?: string; recoveryCode?: string }
  ) => Promise<{ ok: boolean; requires2FA?: boolean; suspiciousWarning?: string; error?: string }>;
  setupTwoFactor: () => Promise<{ ok: boolean; secret?: string; otpauthUrl?: string; error?: string }>;
  verifyEnableTwoFactor: (
    code: string
  ) => Promise<{ ok: boolean; recoveryCodes?: string[]; error?: string }>;
  disableTwoFactor: (currentPassword: string) => Promise<{ ok: boolean; error?: string }>;
  fetchActiveSessions: () => Promise<{ ok: boolean; sessions: ActiveSessionInfo[]; error?: string }>;
  revokeSession: (sid: string) => Promise<{ ok: boolean; error?: string }>;
  setUserAccountStatus: (
    targetUid: string,
    status: 'active' | 'inactive',
    reason?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  updateUserPermissionsMatrix: (
    targetUid: string,
    payload: { roles: RoleCode[]; customPermissions?: UserPermissionMatrix; isPartyMember: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  fetchSystemStatus: () => Promise<{
    ok: boolean;
    dbVersion?: number;
    dbUpdatedAt?: string;
    activeSessionsCount?: number;
    sseClientsCount?: number;
    totalUsers?: number;
    lockedUsersCount?: number;
    totalStaff?: number;
    totalPartyMembers?: number;
    backupSnapshotsCount?: number;
    lastBackupAt?: string | null;
    lastBackupStatus?: string;
    backupOverdue?: boolean;
    auditChain?: { valid: boolean; checkedCount: number; chainedCount: number; brokenAtId?: string };
    superAdminMustChangePassword?: boolean;
    superAdminTwoFactorEnabled?: boolean;
    error?: string;
  }>;
  recordAuditExport: (rowCount: number) => Promise<void>;
  readGoogleSheet: (payload: {
    spreadsheetUrlOrId: string;
    sheetName?: string;
    gid?: string;
    oauthAccessToken?: string;
  }) => Promise<{
    ok: boolean;
    spreadsheetId?: string;
    sheetName?: string;
    sheetTabs?: string[];
    sourceMode?: 'google_sheets_api_v4' | 'shared_csv_export';
    headers?: string[];
    rows?: Record<string, string>[];
    totalRows?: number;
    error?: string;
  }>;
  updateHomeroomAssignment: (
    classId: string,
    payload: { staffId: string; declaredStudentCount?: number; homeroomNote?: string; schoolYear?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  importHomeroomAssignments: (payload: {
    rows: Record<string, unknown>[];
    source: 'excel' | 'google_sheets';
    duplicatePolicy: 'update' | 'skip';
    defaultSchoolYear: string;
  }) => Promise<{
    ok: boolean;
    summary?: { createdCount: number; updatedCount: number; skippedCount: number; invalidCount: number; errors: string[] };
    safetyBackupId?: string;
    error?: string;
  }>;
  importStudentsControlled: (payload: {
    rows: Record<string, unknown>[];
    source: 'excel' | 'google_sheets';
    duplicatePolicy: 'skip' | 'update';
    allowClassTransfer: boolean;
    defaultSchoolYear: string;
  }) => Promise<{
    ok: boolean;
    summary?: {
      addedCount: number;
      updatedCount: number;
      transferredCount: number;
      skippedCount: number;
      invalidCount: number;
      errors: string[];
    };
    safetyBackupId?: string;
    error?: string;
  }>;
  fetchLearningMaterials: (includeArchived?: boolean) => Promise<{
    ok: boolean;
    materials: LearningMaterialItem[];
    categories: string[];
    storage?: {
      storageBackend: string;
      usedBytes: number;
      quotaBytes: number;
      remainingBytes: number;
      maxFileBytes: number;
      usagePercent: number;
      nearLimitWarning: boolean;
      activeCount: number;
      archivedCount: number;
    };
    error?: string;
  }>;
  uploadLearningMaterial: (payload: {
    title: string;
    description: string;
    category: string;
    subject: string;
    grade: string;
    schoolYear: string;
    accessScope: LearningMaterialAccessScope;
    teamName?: string;
    fileName: string;
    mimeType: string;
    fileBase64: string;
    allowDuplicate?: boolean;
  }) => Promise<{ ok: boolean; material?: LearningMaterialItem; duplicateOf?: { id: string; title: string; fileName: string }; error?: string }>;
  updateLearningMaterial: (
    id: string,
    payload: {
      title?: string;
      description?: string;
      category?: string;
      subject?: string;
      grade?: string;
      schoolYear?: string;
      accessScope?: LearningMaterialAccessScope;
      teamName?: string;
      fileName?: string;
      mimeType?: string;
      fileBase64?: string;
      changeNote?: string;
    }
  ) => Promise<{ ok: boolean; material?: LearningMaterialItem; error?: string }>;
  archiveLearningMaterial: (id: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  restoreLearningMaterial: (id: string) => Promise<{ ok: boolean; error?: string }>;
  updateLearningCategories: (categories: string[]) => Promise<{ ok: boolean; error?: string }>;
  fetchDemoAuditReport: () => Promise<{
    ok: boolean;
    officialRegistryCount?: number;
    items: DemoAccountAuditItem[];
    counts?: {
      total: number;
      official: number;
      confirmedDemo: number;
      unclassified: number;
      alreadyInactiveDemo: number;
    };
    error?: string;
  }>;
  deactivateDemoAccounts: (
    uids: string[],
    reason?: string
  ) => Promise<{ ok: boolean; deactivatedCount?: number; safetyBackupId?: string; error?: string }>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  adminResetUserPassword: (
    targetUid: string,
    options: { newPassword?: string; resetToDefault?: boolean }
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  enterPreviewMode: (userId?: string) => void;
  switchPreviewAccount: (userId: string) => void;
  logout: () => Promise<void>;

  // Core CRUD & Workflow actions
  getProtectedFileUrl: (url: string) => string;
  confirmReadAnnouncement: (announcementId: string, checkboxChecked: boolean) => Promise<boolean>;
  markAnnouncementReadOnOpen: (announcementId: string) => Promise<void>;
  approveAnnouncement: (
    announcementId: string,
    decision: 'approve' | 'reject',
    options?: { rejectionReason?: string; additionalCategories?: AnnouncementCategory[] }
  ) => Promise<{ ok: boolean; error?: string }>;
  recallAnnouncement: (announcementId: string) => Promise<{ ok: boolean; error?: string }>;
  deleteAnnouncement: (announcementId: string) => Promise<{ ok: boolean; error?: string }>;
  publishAnnouncement: (
    input: Omit<
      Announcement,
      'id' | 'code' | 'version' | 'versions' | 'schoolId' | 'createdBy' | 'createdAt' | 'status'
    >
  ) => Promise<Announcement>;
  publishDispatchAnnouncement: (input: {
    category: AnnouncementCategory;
    additionalCategories?: AnnouncementCategory[];
    submitForApproval?: boolean;
    title: string;
    summary: string;
    content: string;
    documentNumber?: string;
    issuedDate?: string;
    issuingAgency?: string;
    actionRequirements?: string;
    importantNotes?: string;
    recipientUserIds: string[];
    priority: Announcement['priority'];
    confirmDeadline?: string;
    attachmentId?: string;
    sourceFileName?: string;
    sourceUrl?: string;
    createTask?: boolean;
    idempotencyKey: string;
  }) => Promise<{ ok: boolean; announcement?: Announcement; duplicate?: boolean; error?: string }>;
  updateAnnouncementVersion: (
    announcementId: string,
    updates: { title: string; summary: string; content: string; changeNote: string }
  ) => Promise<void>;
  sendAnnouncementReminder: (announcementId: string, unreadCount: number, note: string) => Promise<void>;

  addStudent: (
    student: Omit<Student, 'id' | 'schoolId' | 'status' | 'createdBy' | 'createdAt'>
  ) => Promise<{ ok: boolean; error?: string }>;
  updateStudent: (id: string, patch: Partial<Student>) => Promise<{ ok: boolean; error?: string }>;
  deleteStudent: (id: string) => Promise<{ ok: boolean; error?: string }>;
  transferStudent: (
    id: string,
    options: {
      type: 'transfer_class' | 'transfer_campus' | 'transfer_school';
      targetClassId?: string;
      destinationSchool?: string;
      reason: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  softDeleteStudent: (id: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  restoreStudent: (id: string) => Promise<{ ok: boolean; error?: string }>;
  syncStudentsFromExternal: (
    items: Record<string, unknown>[],
    sourceName: string
  ) => Promise<{ ok: boolean; added: number; skipped: number; error?: string }>;
  importStudentsBulk: (
    items: Omit<Student, 'id' | 'schoolId' | 'status' | 'createdBy' | 'createdAt'>[]
  ) => Promise<{ added: number; skipped: number; error?: string }>;

  addClass: (cls: Omit<SchoolClass, 'id' | 'schoolId' | 'status' | 'createdBy'>) => Promise<void>;
  updateClass: (id: string, patch: Partial<SchoolClass>) => Promise<void>;
  deleteClass: (id: string) => Promise<void>;
  transferClass: (
    id: string,
    target: { campusId?: string; grade?: 1 | 2 | 3 | 4 | 5; name?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  initializeOfficialStructure: () => Promise<{
    ok: boolean;
    addedCampuses: number;
    addedClasses: number;
    skippedClasses: number;
    error?: string;
  }>;
  toggleClassLock: (classId: string, locked: boolean) => Promise<{ ok: boolean; error?: string }>;
  upsertStudentWeeklyRecord: (input: {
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
  }) => Promise<{ ok: boolean; error?: string }>;

  addStaff: (
    staff: Omit<StaffMember, 'id' | 'schoolId' | 'status' | 'createdBy'>
  ) => Promise<{ ok: boolean; error?: string }>;
  updateStaff: (id: string, patch: Partial<StaffMember>) => Promise<void>;
  deleteStaff: (id: string) => Promise<void>;
  importStaffBulk: (
    items: Omit<StaffMember, 'id' | 'schoolId' | 'status' | 'createdBy'>[],
    sourceLabel?: string
  ) => Promise<{ ok: boolean; added: number; skipped: number; error?: string }>;
  loadStaffFromDatabase: () => Promise<{
    ok: boolean;
    total: number;
    added: number;
    updated: number;
    message: string;
  }>;
  pushStaffToDatabase: () => Promise<{ ok: boolean; pushed: number; message: string }>;

  addProfessionalPlan: (plan: Omit<ProfessionalPlan, 'id' | 'schoolId' | 'createdBy'>) => Promise<void>;
  addTeamMeeting: (meeting: Omit<TeamMeeting, 'id' | 'schoolId' | 'createdBy'>) => Promise<void>;

  addPartyBranch: (
    branch: Omit<PartyBranch, 'id' | 'partyScope' | 'schoolId' | 'status' | 'createdBy'>
  ) => Promise<void>;
  addPartyMember: (
    member: Omit<PartyMember, 'id' | 'partyScope' | 'schoolId' | 'createdBy'>
  ) => Promise<void>;
  addPartyMeeting: (
    meeting: Omit<PartyMeeting, 'id' | 'partyScope' | 'schoolId' | 'createdBy'>
  ) => Promise<void>;
  setStaffPartyStatus: (params: {
    staffId: string;
    isPartyMember: boolean;
    branchId?: string;
    reason?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updatePartyCommittee: (payload: {
    name?: string;
    term?: string;
    workProgram?: string;
    secretaryStaffId?: string;
    viceSecretaryStaffId?: string;
    committeeMemberStaffIds?: string[];
    decisionNumber?: string;
    decisionDate?: string;
    attachmentId?: string;
    note?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  createPartyBranch: (payload: {
    name: string;
    code?: string;
    meetingSchedule?: string;
    establishedDate?: string;
    secretaryStaffId?: string;
    viceSecretaryStaffId?: string;
    committeeMemberStaffIds?: string[];
    decisionNumber?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updatePartyBranch: (
    branchId: string,
    payload: {
      name?: string;
      code?: string;
      meetingSchedule?: string;
      secretaryStaffId?: string;
      viceSecretaryStaffId?: string;
      committeeMemberStaffIds?: string[];
      branchStatus?: 'Đang hoạt động' | 'Đã kết thúc';
      endedDate?: string;
      endReason?: string;
      decisionNumber?: string;
      decisionDate?: string;
      attachmentId?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  updatePartyMemberProfile: (
    memberId: string,
    payload: {
      recordCode?: string;
      branchId?: string;
      partyPositions?: PartyPositionTitle[];
      joinPartyDate?: string;
      officialDate?: string;
      memberType?: 'Chính thức' | 'Dự bị';
      qualification?: string;
      transferActivityDate?: string;
      partyWorkProcess?: string;
      notes?: string;
      partyCardNumber?: string;
      cccdPlain?: string;
      partyStatus?: PartyMemberStatus;
      decisionNumber?: string;
      decisionDate?: string;
      newAttachmentId?: string;
      newAttachmentNote?: string;
      removeAttachmentId?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  recordPartyTransfer: (
    memberId: string,
    payload: {
      transferScope: 'internal' | 'external';
      toBranchId?: string;
      externalBranchName?: string;
      transferOutDate: string;
      transferInDate?: string;
      reason: string;
      attachmentId?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  recordPartyEvent: (
    memberId: string,
    payload: {
      eventType: PartyChangeEventType;
      eventDate: string;
      summary: string;
      decisionNumber?: string;
      attachmentId?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  revealPartyMemberCccd: (
    memberId: string
  ) => Promise<{ ok: boolean; cccd?: string; masked?: string; error?: string }>;
  fetchPartyExportCccdMap: (
    memberIds: string[],
    reportName: string
  ) => Promise<{ ok: boolean; cccdMap?: Record<string, string>; error?: string }>;
  uploadPartyAttachment: (
    file: File
  ) => Promise<{ ok: boolean; attachment?: PartyAttachment; error?: string }>;

  addTask: (
    task: Omit<TaskItem, 'id' | 'comments' | 'schoolId' | 'status' | 'createdBy' | 'createdAt'>
  ) => Promise<void>;
  updateTask: (id: string, patch: Partial<TaskItem>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  addTaskComment: (taskId: string, text: string) => Promise<void>;

  addAsset: (asset: Omit<AssetItem, 'id' | 'schoolId' | 'status' | 'createdBy'>) => Promise<void>;
  updateAsset: (id: string, patch: Partial<AssetItem>) => Promise<void>;
  deleteAsset: (id: string) => Promise<void>;
  createEquipmentReport: (input: {
    equipmentName: string;
    campusId: string;
    roomOrClass: string;
    description: string;
    priority: PriorityLevel;
    reportedDate?: string;
    evidenceFileName?: string;
    evidenceMimeType?: string;
    evidenceBase64?: string;
  }) => Promise<{ ok: boolean; report?: EquipmentDefectReport; error?: string }>;
  updateEquipmentReportStatus: (
    reportId: string,
    reportStatus: EquipmentReportStatus,
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  fetchBackupStatus: () => Promise<{
    ok: boolean;
    retentionDays: number;
    autoDailyEnabled: boolean;
    lastBackupAt: string | null;
    lastBackupStatus: string;
    snapshots: BackupSnapshotMeta[];
    error?: string;
  }>;
  createManualBackup: (note?: string) => Promise<{ ok: boolean; snapshot?: BackupSnapshotMeta; error?: string }>;
  updateBackupSettings: (settings: { retentionDays?: number; autoDailyEnabled?: boolean }) => Promise<{ ok: boolean; error?: string }>;
  previewBackupRestore: (backupId: string) => Promise<{
    ok: boolean;
    integrityValid?: boolean;
    snapshot?: BackupSnapshotMeta;
    currentCounts?: BackupSnapshotMeta['counts'];
    backupCounts?: BackupSnapshotMeta['counts'];
    attachmentsRecoverable?: number;
    error?: string;
  }>;
  executeBackupRestore: (
    backupId: string,
    restoreScopes?: BackupRestoreScope[]
  ) => Promise<{ ok: boolean; safetyBackupId?: string; error?: string }>;
  deleteBackupSnapshot: (backupId: string) => Promise<{ ok: boolean; error?: string }>;
  fetchServerAuditLogs: (filters?: {
    actor?: string;
    department?: string;
    actionType?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
  }) => Promise<{
    ok: boolean;
    logs: AuditLog[];
    total: number;
    integrity?: { valid: boolean; checkedCount: number; chainedCount: number; brokenAtId?: string };
    error?: string;
  }>;

  addActivityPhoto: (
    photo: Omit<
      ActivityPhoto,
      'id' | 'views' | 'uploadedByName' | 'schoolId' | 'status' | 'createdBy' | 'createdAt'
    >
  ) => Promise<{ ok: boolean; error?: string }>;
  uploadGalleryImagesBulk: (input: {
    category: ActivityPhotoCategory;
    eventDate: string;
    images: {
      fileName: string;
      mimeType: string;
      fileBase64: string;
      title: string;
      description: string;
    }[];
  }) => Promise<{ ok: boolean; count?: number; error?: string }>;
  incrementPhotoView: (photoId: string) => void;
  deleteActivityPhoto: (photoId: string) => Promise<void>;

  addDocument: (docItem: Omit<SchoolDocument, 'id' | 'schoolId' | 'status' | 'createdBy'>) => Promise<void>;
  updateDocument: (id: string, patch: Partial<SchoolDocument>) => Promise<void>;
  addSchedule: (
    ev: Omit<ScheduleEvent, 'id' | 'schoolId' | 'status' | 'createdBy'>
  ) => Promise<{ ok: boolean; error?: string }>;
  importSchedulesBulk: (
    items: Omit<ScheduleEvent, 'id' | 'schoolId' | 'status' | 'createdBy'>[]
  ) => Promise<{ ok: boolean; added: number; error?: string }>;
  updateSchedule: (id: string, patch: Partial<ScheduleEvent>) => Promise<{ ok: boolean; error?: string }>;
  updateScheduleStatus: (
    id: string,
    workStatus: WeeklyScheduleStatus
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteSchedule: (id: string) => Promise<{ ok: boolean; error?: string }>;

  saveAiPrompt: (prompt: Omit<SavedAiPrompt, 'id' | 'createdBy' | 'createdAt'>) => Promise<void>;
  deleteAiPrompt: (id: string) => Promise<void>;

  updateUserRoles: (userId: string, roles: RoleCode[], isPartyMember: boolean) => Promise<void>;
  updateCampusName: (
    campusId: string,
    name: string,
    address: string
  ) => Promise<{ ok: boolean; error?: string }>;
  addCampus: (
    campus: Omit<Campus, 'id' | 'schoolId' | 'status' | 'createdBy'>
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteCampus: (campusId: string, targetCampusId?: string) => Promise<{ ok: boolean; error?: string }>;
  addSchoolYear: (label: string, startDate: string, endDate: string) => Promise<void>;
  syncSeedToFirestore: () => Promise<void>;
  exportBackupJson: () => string;
  restoreBackupJson: (jsonStr: string) => { ok: boolean; error?: string };
}

const SchoolContext = createContext<SchoolContextValue | null>(null);

function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function readStoredAuthToken(): string | null {
  try {
    return (
      window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) ||
      window.sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY) ||
      null
    );
  } catch {
    return null;
  }
}

function saveStoredAuthToken(token: string | null, rememberMe = true) {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    window.sessionStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    if (!token) return;
    if (rememberMe) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

function formatClock(iso?: string): string {
  const dt = iso ? new Date(iso) : new Date();
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function SchoolProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(() => readStoredAuthToken());
  const [serverAuthUserId, setServerAuthUserId] = useState<string | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [isPreviewSession, setIsPreviewSession] = useState(false);
  const [previewUserId, setPreviewUserId] = useState<string>('u-admin');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('synced');
  const [syncLabel, setSyncLabel] = useState('Đã đồng bộ máy chủ');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [adminTab, setAdminTab] = useState<AdminTabId>('rbac');
  const [documentsTab, setDocumentsTab] = useState<DocumentsTabId>('weekly');
  const [documentsScope, setDocumentsScope] = useState<DocumentsScopeFilter>('ALL');
  const [utilitiesTab, setUtilitiesTab] = useState<UtilitiesTabId>('directory');
  const [partyTab, setPartyTab] = useState<PartyTabId>('overview');
  const [galleryCategory, setGalleryCategory] = useState<GalleryCategoryFilter>('ALL');
  const [tasksScopeFilter, setTasksScopeFilter] = useState<TasksScopeFilter>('ALL');
  const [assetsConditionFilter, setAssetsConditionFilter] = useState<AssetsConditionFilter>('ALL');
  const [announcementListCategory, setAnnouncementListCategory] = useState<AnnouncementCategory | 'ALL' | null>(null);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [selectedSchoolYear, setSelectedSchoolYear] = useState<string>('2026-2027');
  const [data, setData] = useState<SchoolStateData>(() => createInitialSchoolData());
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const clientIdRef = useRef<string>(makeId('tab'));
  const dataRef = useRef<SchoolStateData>(data);
  const authTokenRef = useRef<string | null>(authToken);
  const serverVersionRef = useRef<number>(0);
  const pendingRetrySnapshotRef = useRef<SchoolStateData | null>(null);
  const syncQueueRef = useRef<Promise<boolean>>(Promise.resolve(true));

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  const openAdminTab = (tab: AdminTabId) => {
    setAdminTab(tab);
    setActiveModule('admin');
  };

  const openDocumentsTab = (tab: DocumentsTabId, scope: DocumentsScopeFilter = 'ALL') => {
    setDocumentsTab(tab);
    setDocumentsScope(scope);
    setActiveModule('documents');
  };

  const openUtilitiesTab = (tab: UtilitiesTabId) => {
    setUtilitiesTab(tab);
    setActiveModule('utilities');
  };

  const openPartyTab = (tab: PartyTabId) => {
    setPartyTab(tab);
    setActiveModule('party');
  };

  const openGalleryCategory = (cat: GalleryCategoryFilter) => {
    setGalleryCategory(cat);
    setActiveModule('gallery');
  };

  const openTasksWithScope = (scope: TasksScopeFilter) => {
    setTasksScopeFilter(scope);
    setActiveModule('tasks');
  };

  const openAssetsWithFilter = (cond: AssetsConditionFilter) => {
    setAssetsConditionFilter(cond);
    setActiveModule('assets');
  };

  const showToast = useCallback((type: ToastMessage['type'], text: string) => {
    setToast({ id: makeId('toast'), type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Fetch latest persisted state from server (automatically scoped by token permissions)
  const fetchStateFromServer = useCallback(async (tokenOverride?: string | null): Promise<SchoolStateData | null> => {
    const activeTok = tokenOverride !== undefined ? tokenOverride : authTokenRef.current;
    try {
      const headers: Record<string, string> = {};
      if (activeTok) {
        headers.Authorization = `Bearer ${activeTok}`;
      }
      const res = await fetch('/api/state', { headers });
      if (!res.ok || !isJsonResponse(res)) return null;
      const body = await res.json();
      if (body?.ok && body?.data) {
        const nextData = body.data as SchoolStateData;
        if (typeof body.version === 'number') {
          serverVersionRef.current = body.version;
        }
        dataRef.current = nextData;
        setData(nextData);
        setSyncStatus('synced');
        setLastSyncedAt(body.updatedAt || new Date().toISOString());
        setSyncLabel(`Đã đồng bộ thời gian thực (${formatClock(body.updatedAt)})`);
        return nextData;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  // Push & persist latest state to server immediately (serialized through queue to guarantee order)
  const syncStateToServer = useCallback(
    (snapshot: SchoolStateData, tokenOverride?: string | null): Promise<boolean> => {
      const activeTok = tokenOverride !== undefined ? tokenOverride : authTokenRef.current;
      if (!activeTok) return Promise.resolve(false);
      if (isLocalSessionToken(activeTok)) {
        saveLocalStateSnapshot(snapshot);
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
        setSyncLabel(`Đã lưu cục bộ (${formatClock()})`);
        return Promise.resolve(true);
      }

      const run = async (): Promise<boolean> => {
        setSyncStatus('syncing');
        setSyncLabel('Đang lưu & đồng bộ trực tiếp...');
        try {
          const res = await fetch('/api/state/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeTok}`,
            },
            body: JSON.stringify({
              data: snapshot,
              clientId: clientIdRef.current,
              baseVersion: serverVersionRef.current,
            }),
          });
          if (!res.ok) {
            pendingRetrySnapshotRef.current = snapshot;
            setSyncStatus('offline');
            setSyncLabel('Lỗi đồng bộ – đang chờ thử lại');
            return false;
          }
          const body = await res.json();
          if (body?.ok && body?.data) {
            pendingRetrySnapshotRef.current = null;
            if (typeof body.version === 'number') {
              serverVersionRef.current = body.version;
            }
            const syncedData = body.data as SchoolStateData;
            dataRef.current = syncedData;
            setData(syncedData);
            setLastSyncedAt(body.updatedAt || new Date().toISOString());
            setSyncStatus('synced');
            setSyncLabel(
              body.conflictMerged
                ? `Đã gộp đồng bộ (${formatClock(body.updatedAt)})`
                : `Đã lưu & đồng bộ (${formatClock(body.updatedAt)})`
            );
            try {
              const bc = new BroadcastChannel('edu_hoainhon_sync');
              bc.postMessage({ sourceClientId: clientIdRef.current, version: body.version });
              bc.close();
            } catch {
              // BroadcastChannel not supported
            }
            return true;
          }
          return false;
        } catch {
          pendingRetrySnapshotRef.current = snapshot;
          setSyncStatus('offline');
          setSyncLabel('Mất kết nối – tự động đồng bộ lại khi có mạng');
          return false;
        }
      };

      const nextPromise = syncQueueRef.current.then(run, run);
      syncQueueRef.current = nextPromise;
      return nextPromise;
    },
    []
  );

  // Atomically updates local state + triggers immediate persistent server sync
  const commitStateUpdate = useCallback(
    (updater: (prev: SchoolStateData) => SchoolStateData, syncNow = true): SchoolStateData => {
      const next = updater(dataRef.current);
      dataRef.current = next;
      setData(next);
      if (syncNow && authTokenRef.current) {
        if (isLocalSessionToken(authTokenRef.current)) {
          saveLocalStateSnapshot(next);
          setLastSyncedAt(new Date().toISOString());
          setSyncStatus('synced');
          setSyncLabel(`Đã lưu cục bộ (${formatClock()})`);
        } else {
          void syncStateToServer(next);
        }
      }
      return next;
    },
    [syncStateToServer]
  );

  // Startup: restore session token, hydrate persisted server state, subscribe to real-time SSE + BroadcastChannel
  useEffect(() => {
    let mounted = true;

    const bootstrapSession = async () => {
      const savedToken = readStoredAuthToken();
      let resolvedToken: string | null = null;
      let resolvedUid: string | null = null;

      if (savedToken) {
        if (isLocalSessionToken(savedToken)) {
          // Clear legacy offline/static 'local:' token so user signs in once with a unified server JWT
          saveStoredAuthToken(null);
        } else {
          try {
            const meRes = await fetch('/api/auth/me', {
              headers: { Authorization: `Bearer ${savedToken}` },
            });
            if (meRes.ok && isJsonResponse(meRes)) {
              const meBody = await meRes.json();
              if (meBody?.ok && meBody?.user?.uid) {
                resolvedToken = savedToken;
                resolvedUid = String(meBody.user.uid);
                setMustChangePassword(Boolean(meBody.user.mustChangePassword));
                setTwoFactorEnabled(Boolean(meBody.user.twoFactorEnabled));
              } else {
                saveStoredAuthToken(null);
              }
            } else if (meRes.status === 401 || meRes.status === 403) {
              saveStoredAuthToken(null);
              showToast('info', 'Phiên đăng nhập trước đã hết hạn. Vui lòng đăng nhập lại.');
            } else {
              // Non-auth transient server error: keep token safely and decode uid
              try {
                const payloadPart = savedToken.split('.')[0];
                const decoded = JSON.parse(atob(payloadPart.replace(/-/g, '+').replace(/_/g, '/'))) as {
                  uid?: string;
                  exp?: number;
                };
                if (decoded?.uid && (!decoded.exp || decoded.exp > Date.now())) {
                  resolvedToken = savedToken;
                  resolvedUid = decoded.uid;
                }
              } catch {
                // ignore
              }
            }
          } catch {
            // Keep existing valid token on transient network error
            try {
              const payloadPart = savedToken.split('.')[0];
              const decoded = JSON.parse(atob(payloadPart.replace(/-/g, '+').replace(/_/g, '/'))) as {
                uid?: string;
                exp?: number;
              };
              if (decoded?.uid && (!decoded.exp || decoded.exp > Date.now())) {
                resolvedToken = savedToken;
                resolvedUid = decoded.uid;
              }
            } catch {
              // ignore
            }
          }
        }
      }

      if (!mounted) return;
      if (resolvedToken && resolvedUid) {
        authTokenRef.current = resolvedToken;
        setAuthToken(resolvedToken);
        setServerAuthUserId(resolvedUid);
        setIsPreviewSession(false);
      } else {
        authTokenRef.current = null;
        setAuthToken(null);
        setServerAuthUserId(null);
      }

      const fetched = isLocalSessionToken(resolvedToken) ? null : await fetchStateFromServer(resolvedToken);
      if (!fetched && !isLocalSessionToken(resolvedToken)) {
        const localSnap = readLocalStateSnapshot();
        if (localSnap && mounted) {
          dataRef.current = localSnap;
          setData(localSnap);
        }
      }
      if (mounted) {
        setAuthReady(true);
      }
    };

    void bootstrapSession();

    // Real-time Server-Sent Events subscription (switches to lightweight polling automatically on Vercel Serverless)
    let eventSource: EventSource | null = null;
    let serverlessPollInterval: number | null = null;
    try {
      eventSource = new EventSource('/api/events');
      eventSource.addEventListener('connected', (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data || '{}') as { mode?: string };
          if (payload.mode === 'serverless') {
            eventSource?.close();
            eventSource = null;
            if (!serverlessPollInterval) {
              serverlessPollInterval = window.setInterval(() => {
                if (document.visibilityState === 'visible' && navigator.onLine) {
                  void fetchStateFromServer();
                }
              }, 45000);
            }
          }
        } catch {
          // ignore
        }
      });
      eventSource.addEventListener('state_updated', (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data || '{}') as {
            sourceClientId?: string;
          };
          if (payload.sourceClientId && payload.sourceClientId === clientIdRef.current) {
            return;
          }
          void fetchStateFromServer();
        } catch {
          void fetchStateFromServer();
        }
      });
    } catch {
      // Ignore SSE unavailable
    }

    // Cross-tab BroadcastChannel fallback
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('edu_hoainhon_sync');
      bc.onmessage = (ev) => {
        if (ev.data?.sourceClientId !== clientIdRef.current) {
          void fetchStateFromServer();
        }
      };
    } catch {
      // BroadcastChannel unavailable
    }

    testFirestoreConnection().catch(() => {});

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && !readStoredAuthToken()) {
      setIsPreviewSession(true);
      setSyncStatus('preview');
      setSyncLabel('Chế độ xem trước hệ thống');
    }

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!mounted) return;
      setFirebaseUser(fbUser);
      if (fbUser) {
        setIsPreviewSession(false);
        // Exchange Firebase Google identity for a unified server JWT if not already authenticated
        if (!authTokenRef.current || isLocalSessionToken(authTokenRef.current)) {
          try {
            const idToken = await fbUser.getIdToken();
            const exRes = await fetch('/api/auth/google-exchange', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken }),
            });
            if (exRes.ok && isJsonResponse(exRes)) {
              const exBody = await exRes.json();
              if (exBody?.ok && exBody?.token && exBody?.user?.uid && mounted) {
                saveStoredAuthToken(exBody.token, true);
                authTokenRef.current = exBody.token;
                setAuthToken(exBody.token);
                setServerAuthUserId(String(exBody.user.uid));
                setMustChangePassword(Boolean(exBody.user.mustChangePassword));
                setTwoFactorEnabled(Boolean(exBody.user.twoFactorEnabled));
                await fetchStateFromServer(exBody.token);
              }
            }
          } catch {
            // Ignore transient exchange failure on passive listener
          }
        }
        await hydrateFromFirestore(fbUser);
      }
      if (mounted) setAuthReady(true);
    });

    // Seamless silent session refresh every 30 minutes to keep active sessions alive
    const sessionRefreshInterval = window.setInterval(() => {
      const tok = authTokenRef.current;
      if (!tok || isLocalSessionToken(tok) || !navigator.onLine) return;
      fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}` },
      })
        .then(async (r) => {
          if (r.ok && isJsonResponse(r)) {
            const b = await r.json();
            if (b?.ok && b?.token && mounted) {
              saveStoredAuthToken(b.token, true);
              authTokenRef.current = b.token;
              setAuthToken(b.token);
            }
          } else if (r.status === 401 && mounted) {
            saveStoredAuthToken(null);
            authTokenRef.current = null;
            setAuthToken(null);
            setServerAuthUserId(null);
            showToast('info', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
          }
        })
        .catch(() => {});
    }, 30 * 60 * 1000);

    // Automatic retry when browser regains network connectivity
    const handleOnline = () => {
      if (pendingRetrySnapshotRef.current && authTokenRef.current && !isLocalSessionToken(authTokenRef.current)) {
        const snapToRetry = pendingRetrySnapshotRef.current;
        void syncStateToServer(snapToRetry);
      } else {
        void fetchStateFromServer();
      }
    };
    const handleOffline = () => {
      setSyncStatus('offline');
      setSyncLabel('Mất kết nối mạng – tự động đồng bộ khi có lại');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Periodic retry timer if an earlier sync failed
    const retryInterval = window.setInterval(() => {
      if (
        navigator.onLine &&
        pendingRetrySnapshotRef.current &&
        authTokenRef.current &&
        !isLocalSessionToken(authTokenRef.current)
      ) {
        void syncStateToServer(pendingRetrySnapshotRef.current);
      }
    }, 10000);

    // Warn user before leaving page while unsaved sync is pending or retrying
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingRetrySnapshotRef.current !== null) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      mounted = false;
      window.removeEventListener('beforeunload', handleBeforeUnload);
      unsub();
      eventSource?.close();
      if (serverlessPollInterval) window.clearInterval(serverlessPollInterval);
      bc?.close();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(retryInterval);
      window.clearInterval(sessionRefreshInterval);
    };
  }, [fetchStateFromServer, syncStateToServer]);

  const hydrateFromFirestore = async (fbUser: FirebaseUser) => {
    setSyncStatus('syncing');
    setSyncLabel('Đang đồng bộ Cloud Firestore...');
    try {
      const isBootstrap = fbUser.email?.toLowerCase() === 'trunglapgv@gmail.com';
      const userDocRef = doc(db, 'users', fbUser.uid);

      const myProfile: UserProfile = {
        id: fbUser.uid,
        uid: fbUser.uid,
        username: isBootstrap ? 'admin' : (fbUser.email || '').toLowerCase(),
        email: fbUser.email || '',
        fullName: fbUser.displayName || (isBootstrap ? 'Huỳnh Trung Lập' : 'Cán bộ / Giáo viên'),
        title: isBootstrap ? 'Quản trị hệ thống – Giáo viên Tin học' : 'Giáo viên',
        department: isBootstrap ? 'Ban giám hiệu' : 'Tổ Chuyên môn 1',
        roles: isBootstrap ? ['system_admin', 'principal', 'party_secretary'] : ['teacher'],
        isPartyMember: isBootstrap,
        status: 'active',
        schoolId: SCHOOL_ID,
        schoolYear: selectedSchoolYear,
        avatarUrl: fbUser.photoURL || undefined,
        createdBy: fbUser.uid,
        createdAt: new Date().toISOString(),
      };

      try {
        await setDoc(
          userDocRef,
          {
            uid: myProfile.uid,
            username: myProfile.username,
            email: myProfile.email,
            fullName: myProfile.fullName,
            title: myProfile.title,
            department: myProfile.department,
            roles: myProfile.roles,
            isPartyMember: myProfile.isPartyMember,
            status: 'active',
            schoolId: SCHOOL_ID,
            schoolYear: selectedSchoolYear,
            createdBy: fbUser.uid,
            updatedBy: fbUser.uid,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        if (isBootstrap) {
          await setDoc(
            doc(db, 'admins', fbUser.uid),
            { schoolId: SCHOOL_ID, status: 'active', createdBy: fbUser.uid },
            { merge: true }
          );
          await setDoc(
            doc(db, 'school_members', fbUser.uid),
            { schoolId: SCHOOL_ID, status: 'active', createdBy: fbUser.uid },
            { merge: true }
          );
          await setDoc(
            doc(db, 'party_access', fbUser.uid),
            { partyScope: PARTY_SCOPE, schoolId: SCHOOL_ID, status: 'active', createdBy: fbUser.uid },
            { merge: true }
          );
        }
      } catch (e) {
        console.warn('Initial user profile sync notice:', e);
      }

      const safeFetch = async <T,>(colName: string, scopeField = 'schoolId', scopeVal = SCHOOL_ID): Promise<T[]> => {
        try {
          const q = query(collection(db, colName), where(scopeField, '==', scopeVal), limit(200));
          const snap = await getDocs(q);
          return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
        } catch (err) {
          console.warn(`Skipped or restricted collection ${colName}:`, err);
          return [];
        }
      };

      const [
        campuses,
        students,
        classes,
        studentWeeklyRecords,
        staff,
        announcements,
        receipts,
        tasks,
        assets,
        documents,
        schedules,
        activityPhotos,
      ] = await Promise.all([
        safeFetch<Campus>('campuses'),
        safeFetch<Student>('students'),
        safeFetch<SchoolClass>('classes'),
        safeFetch<StudentWeeklyRecord>('student_weekly_records'),
        safeFetch<StaffMember>('staff'),
        safeFetch<Announcement>('announcements'),
        safeFetch<AnnouncementReadReceipt>('announcement_read_receipts'),
        safeFetch<TaskItem>('tasks'),
        safeFetch<AssetItem>('assets'),
        safeFetch<SchoolDocument>('documents'),
        safeFetch<ScheduleEvent>('schedules'),
        safeFetch<ActivityPhoto>('activity_photos'),
      ]);

      commitStateUpdate(
        (prev) => {
          const mergedUsers = prev.users.some((u) => u.uid === myProfile.uid)
            ? prev.users.map((u) => (u.uid === myProfile.uid ? { ...u, ...myProfile } : u))
            : [myProfile, ...prev.users];

          const hydratedAnnouncements = (announcements.length > 0 ? announcements : prev.announcements).map((a) => {
            const shouldReceive = a.category !== 'party' || myProfile.isPartyMember;
            if (shouldReceive && !a.recipientUserIds.includes(myProfile.uid)) {
              return { ...a, recipientUserIds: [...a.recipientUserIds, myProfile.uid] };
            }
            return a;
          });

          const nextStaff = staff.length > 0 ? staff : prev.staff;
          return {
            ...prev,
            users: syncUsersWithStaff(mergedUsers, nextStaff, selectedSchoolYear),
            campuses: campuses.length > 0 ? campuses : prev.campuses,
            students: students.length > 0 ? students : prev.students,
            classes: classes.length > 0 ? classes : prev.classes,
            studentWeeklyRecords:
              studentWeeklyRecords.length > 0 ? studentWeeklyRecords : prev.studentWeeklyRecords,
            staff: nextStaff,
            announcements: hydratedAnnouncements,
            readReceipts: receipts.length > 0 ? receipts : prev.readReceipts,
            tasks: tasks.length > 0 ? tasks : prev.tasks,
            assets: assets.length > 0 ? assets : prev.assets,
            documents: documents.length > 0 ? documents : prev.documents,
            schedules: schedules.length > 0 ? schedules : prev.schedules,
            activityPhotos: activityPhotos.length > 0 ? activityPhotos : prev.activityPhotos,
          };
        },
        false
      );

      setSyncStatus('synced');
      setSyncLabel('Đã đồng bộ Cloud Firestore');
    } catch (err) {
      setSyncStatus('offline');
      setSyncLabel('Lỗi đồng bộ dữ liệu');
      handleFirestoreError(err, OperationType.LIST, 'school_hydration');
    }
  };

  const currentUser = useMemo<UserProfile | null>(() => {
    // Authoritative server-verified session user ALWAYS takes precedence
    if (serverAuthUserId) {
      return data.users.find((u) => u.uid === serverAuthUserId && u.status !== 'inactive') || null;
    }
    if (firebaseUser) {
      const normEmail = (firebaseUser.email || '').trim().toLowerCase();
      const found = data.users.find(
        (u) =>
          u.status !== 'inactive' &&
          (u.uid === firebaseUser.uid || (normEmail && u.email.trim().toLowerCase() === normEmail))
      );
      if (found) return found;
      return null;
    }
    if (isPreviewSession) {
      return data.users.find((u) => u.uid === previewUserId) || data.users[0] || null;
    }
    return null;
  }, [firebaseUser, serverAuthUserId, isPreviewSession, previewUserId, data.users]);

  const permissions = useMemo(() => resolvePermissions(currentUser), [currentUser]);
  const partyPermissions = useMemo(
    () => resolvePartyPermissions(currentUser, data.partyMembers || [], data.partyBranches || []),
    [currentUser, data.partyMembers, data.partyBranches]
  );

  const appendAudit = (action: string, module: string, detail: string) => {
    if (!currentUser) return;
    const logItem: AuditLog = {
      id: makeId('log'),
      action: sanitizeAuditText(action),
      module: sanitizeAuditText(module),
      department: sanitizeAuditText(currentUser.department),
      actorUid: currentUser.uid,
      actorName: sanitizeAuditText(currentUser.fullName),
      actorUsername: sanitizeAuditText(isAdminAccount(currentUser) ? 'admin' : currentUser.email),
      actorEmail: sanitizeAuditText(currentUser.email),
      actorRole: sanitizeAuditText(`${permissions.roleGroupLabel} (${currentUser.title})`),
      result: 'success',
      detail: sanitizeAuditText(detail),
      createdAt: new Date().toISOString(),
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
    };
    commitStateUpdate((prev) => ({
      ...prev,
      auditLogs: [logItem, ...prev.auditLogs].slice(0, 500),
    }));
    if (firebaseUser) {
      setDoc(doc(db, 'audit_logs', logItem.id), { ...logItem, createdAt: serverTimestamp() }).catch((err) =>
        console.warn('Audit log write skipped:', err)
      );
    }
  };

  const persistDoc = async (colName: string, docId: string, payload: Record<string, unknown>) => {
    if (!firebaseUser) return;
    setSyncStatus('syncing');
    try {
      await setDoc(
        doc(db, colName, docId),
        { ...payload, updatedAt: serverTimestamp() },
        { merge: true }
      );
      setSyncStatus('synced');
      setSyncLabel('Đã đồng bộ Cloud Firestore');
    } catch (error) {
      setSyncStatus('offline');
      handleFirestoreError(error, OperationType.WRITE, `${colName}/${docId}`);
    }
  };

  const handleUnauthorizedResponse = useCallback(() => {
    saveStoredAuthToken(null);
    authTokenRef.current = null;
    setAuthToken(null);
    setServerAuthUserId(null);
    setMustChangePassword(false);
    setTwoFactorEnabled(false);
    showToast('error', 'Phiên đăng nhập đã hết hạn hoặc đã bị thu hồi. Vui lòng đăng nhập lại.');
  }, []);

  const loginWithGoogle = async () => {
    try {
      const cred = await signInWithGooglePopup();
      const idToken = await cred.user.getIdToken();
      const exRes = await fetch('/api/auth/google-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const exBody = isJsonResponse(exRes) ? await exRes.json() : null;
      if (!exRes.ok || !exBody?.ok || !exBody?.token || !exBody?.user?.uid) {
        await signOutFirebase().catch(() => {});
        showToast(
          'error',
          exBody?.error ||
            'Email Google này chưa được liên kết với hồ sơ nhân sự chính thức. Vui lòng đăng nhập bằng tài khoản admin/email được cấp hoặc liên hệ Quản trị hệ thống.'
        );
        return;
      }
      saveStoredAuthToken(exBody.token, true);
      authTokenRef.current = exBody.token;
      setAuthToken(exBody.token);
      setServerAuthUserId(String(exBody.user.uid));
      setIsPreviewSession(false);
      setMustChangePassword(Boolean(exBody.user.mustChangePassword));
      setTwoFactorEnabled(Boolean(exBody.user.twoFactorEnabled));
      await fetchStateFromServer(exBody.token);
      showToast('success', `Xin chào ${exBody.user.fullName}! Đã đăng nhập và đồng bộ phiên máy chủ.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể đăng nhập Google.';
      showToast('error', `Đăng nhập chưa hoàn tất: ${msg}`);
    }
  };

  const loginWithCredentials: SchoolContextValue['loginWithCredentials'] = async (
    username,
    password,
    rememberMe = true,
    secondFactor
  ) => {
    const cleanUsername = username.trim().toLowerCase();
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUsername,
          password,
          totpCode: secondFactor?.totpCode,
          recoveryCode: secondFactor?.recoveryCode,
        }),
      });

      if (!isJsonResponse(res)) {
        return {
          ok: false,
          error: 'Máy chủ xác thực hiện tạm thời không phản hồi (HTTP ' + res.status + '). Vui lòng thử lại sau giây lát.',
        };
      }

      const body = await res.json();
      if (body?.requires2FA) {
        return {
          ok: false,
          requires2FA: true,
          error: body?.error || body?.message || 'Vui lòng nhập mã xác thực 2FA (6 số).',
        };
      }
      if (!res.ok) {
        return {
          ok: false,
          error: body?.error || 'Tên đăng nhập hoặc mật khẩu chưa chính xác.',
        };
      }
      const matchedUid = String(body?.user?.uid || '');
      const token = String(body?.token || '');
      if (!matchedUid || !token) {
        return { ok: false, error: 'Phản hồi xác thực không hợp lệ.' };
      }

      saveStoredAuthToken(token, rememberMe);
      authTokenRef.current = token;
      setAuthToken(token);
      setServerAuthUserId(matchedUid);
      setIsPreviewSession(false);
      setMustChangePassword(Boolean(body?.user?.mustChangePassword));
      setTwoFactorEnabled(Boolean(body?.user?.twoFactorEnabled));

      const loadedState = await fetchStateFromServer(token);
      const userList = loadedState?.users || dataRef.current.users;
      const targetUser = userList.find((u) => u.uid === matchedUid);
      if (targetUser && !resolvePermissions(targetUser).canAccessParty && activeModule === 'party') {
        setActiveModule('dashboard');
      }

      setSyncStatus('synced');
      setSyncLabel(`Đã đồng bộ trực tuyến (${formatClock()})`);
      if (body?.suspiciousWarning) {
        showToast('info', String(body.suspiciousWarning));
      } else {
        showToast(
          'success',
          `Xin chào ${targetUser?.fullName || body.user.fullName} (${body.user.roleGroup})! Dữ liệu đã đồng bộ trực tuyến.`
        );
      }
      return { ok: true, suspiciousWarning: body?.suspiciousWarning };
    } catch {
      return {
        ok: false,
        error: 'Không thể kết nối máy chủ xác thực. Vui lòng kiểm tra kết nối mạng và thử lại.',
      };
    }
  };

  const changePassword: SchoolContextValue['changePassword'] = async (currentPassword, newPassword) => {
    const activeTok = authTokenRef.current;
    if (!activeTok) {
      return {
        ok: false,
        error: 'Vui lòng đăng nhập bằng tài khoản admin hoặc email nhân sự để thay đổi mật khẩu.',
      };
    }

    if (isLocalSessionToken(activeTok)) {
      const uid = extractLocalTokenUid(activeTok);
      const account = dataRef.current.users.find((u) => u.uid === uid && u.status !== 'inactive');
      if (!account) {
        return { ok: false, error: 'Không tìm thấy tài khoản hiện tại.' };
      }
      const cleanCurrent = currentPassword.trim();
      const cleanNew = newPassword.trim();
      if (!(await verifyLocalUserPassword(account, cleanCurrent))) {
        return { ok: false, error: 'Mật khẩu hiện tại chưa chính xác.' };
      }
      if (cleanNew.length < 6 || cleanNew.length > 100) {
        return { ok: false, error: 'Mật khẩu mới phải có độ dài từ 6 đến 100 ký tự.' };
      }
      if (cleanNew === cleanCurrent) {
        return { ok: false, error: 'Mật khẩu mới phải khác mật khẩu hiện tại.' };
      }
      const map = readLocalPasswords();
      map[account.uid] = await hashLocalPassword(account.uid, cleanNew);
      writeLocalPasswords(map);
      const msg = 'Đã thay đổi mật khẩu thành công!';
      appendAudit('Đổi mật khẩu', 'Tài khoản', `${account.fullName} đã thay đổi mật khẩu đăng nhập.`);
      showToast('success', msg);
      return { ok: true, message: msg };
    }

    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeTok}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = await res.json();
      if (!res.ok) {
        return { ok: false, error: body?.error || 'Không thể thay đổi mật khẩu.' };
      }
      setMustChangePassword(false);
      appendAudit('Đổi mật khẩu', 'Tài khoản', `${currentUser?.fullName || 'Người dùng'} đã thay đổi mật khẩu đăng nhập.`);
      showToast('success', body.message || 'Đã thay đổi mật khẩu thành công!');
      return { ok: true, message: body.message };
    } catch {
      return { ok: false, error: 'Không thể kết nối máy chủ để đổi mật khẩu.' };
    }
  };

  const adminResetUserPassword: SchoolContextValue['adminResetUserPassword'] = async (
    targetUid,
    options
  ) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || !permissions.isAdmin) {
      const err = 'Chỉ Quản trị nhà trường (admin) mới có quyền đặt lại mật khẩu tài khoản.';
      showToast('error', err);
      return { ok: false, error: err };
    }

    if (isLocalSessionToken(activeTok)) {
      const target = dataRef.current.users.find((u) => u.uid === targetUid);
      if (!target) {
        const err = 'Không tìm thấy tài khoản cần đặt lại mật khẩu.';
        showToast('error', err);
        return { ok: false, error: err };
      }
      const label = isAdminAccount(target) ? 'admin' : target.email;
      const map = readLocalPasswords();
      if (options.resetToDefault) {
        delete map[target.uid];
        writeLocalPasswords(map);
        const msg = `Đã khôi phục mật khẩu mặc định (Hoainhon2026@) cho tài khoản ${label}.`;
        appendAudit('Đặt lại mật khẩu', 'Quản trị hệ thống', msg);
        showToast('success', msg);
        return { ok: true, message: msg };
      }
      const cleanNew = (options.newPassword || '').trim();
      if (cleanNew.length < 6 || cleanNew.length > 100) {
        const err = 'Mật khẩu mới phải có độ dài từ 6 đến 100 ký tự.';
        showToast('error', err);
        return { ok: false, error: err };
      }
      map[target.uid] = await hashLocalPassword(target.uid, cleanNew);
      writeLocalPasswords(map);
      const msg = `Đã cập nhật mật khẩu mới cho tài khoản ${label}.`;
      appendAudit('Đặt lại mật khẩu', 'Quản trị hệ thống', msg);
      showToast('success', msg);
      return { ok: true, message: msg };
    }

    try {
      const res = await fetch('/api/auth/set-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeTok}`,
        },
        body: JSON.stringify({
          targetUid,
          newPassword: options.newPassword,
          resetToDefault: options.resetToDefault,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể đặt lại mật khẩu.');
        return { ok: false, error: body?.error };
      }
      appendAudit(
        'Đặt lại mật khẩu',
        'Quản trị hệ thống',
        body.message || `Đặt lại mật khẩu tài khoản ${targetUid}`
      );
      showToast('success', body.message || 'Đã đặt lại mật khẩu thành công.');
      return { ok: true, message: body.message };
    } catch {
      const err = 'Không thể kết nối máy chủ để đặt lại mật khẩu.';
      showToast('error', err);
      return { ok: false, error: err };
    }
  };

  const enterPreviewMode = (userId = 'u-admin') => {
    saveStoredAuthToken(null);
    authTokenRef.current = null;
    setServerAuthUserId(null);
    setAuthToken(null);
    setPreviewUserId(userId);
    setIsPreviewSession(true);
    setSyncStatus('preview');
    setSyncLabel('Chế độ xem nhanh cục bộ');
    showToast('info', 'Đang mở chế độ xem nhanh. Đăng nhập bằng tài khoản admin hoặc email nhân sự để lưu & đồng bộ trực tuyến.');
  };

  const switchPreviewAccount = (userId: string) => {
    if (!isPreviewSession) return;
    setPreviewUserId(userId);
    const target = data.users.find((u) => u.uid === userId);
    if (target) {
      if (!resolvePermissions(target).canAccessParty && activeModule === 'party') {
        setActiveModule('dashboard');
      }
      showToast('info', `Đã chuyển phiên kiểm thử sang: ${target.fullName} (${target.title})`);
    }
  };

  const logout = async () => {
    const activeTok = authTokenRef.current;
    if (activeTok && !isLocalSessionToken(activeTok)) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeTok}` },
      }).catch(() => {});
    }
    if (firebaseUser) {
      await signOutFirebase().catch(() => {});
    }
    saveStoredAuthToken(null);
    authTokenRef.current = null;
    setAuthToken(null);
    setServerAuthUserId(null);
    setIsPreviewSession(false);
    setMustChangePassword(false);
    setTwoFactorEnabled(false);
    setShowChangePasswordModal(false);
    setActiveModule('dashboard');
    setAnnouncementListCategory(null);
    await fetchStateFromServer(null);
    showToast('info', 'Đã đăng xuất khỏi hệ thống EDU – HOÀI NHƠN.');
  };

  const getProtectedFileUrl = useCallback(
    (url: string): string => {
      if (!url) return '';
      if (url.startsWith('/api/files/') && authToken) {
        const sep = url.includes('?') ? '&' : '?';
        return `${url}${sep}token=${encodeURIComponent(authToken)}`;
      }
      return url;
    },
    [authToken]
  );

  // Mandatory Read Receipt Confirmation (Section 2.7)
  const confirmReadAnnouncement = async (announcementId: string, checkboxChecked: boolean) => {
    if (!currentUser) return false;
    const ann = dataRef.current.announcements.find((a) => a.id === announcementId);
    if (!ann) return false;

    const validation = validateReadReceiptSubmission({
      actingUserId: currentUser.uid,
      targetUserId: currentUser.uid,
      announcement: ann,
      existingReceipts: dataRef.current.readReceipts,
      checkboxChecked,
    });

    if (!validation.ok) {
      showToast('error', validation.reason || 'Không thể xác nhận đã đọc.');
      return false;
    }

    const receiptId = `${ann.id}_v${ann.version}_${currentUser.uid}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    const newReceipt: AnnouncementReadReceipt = {
      id: receiptId,
      announcementId: ann.id,
      announcementVersion: ann.version,
      userId: currentUser.uid,
      fullName: currentUser.fullName,
      department: currentUser.department,
      confirmedAt: new Date().toISOString(),
      schoolId: SCHOOL_ID,
    };

    commitStateUpdate((prev) => ({
      ...prev,
      readReceipts: [newReceipt, ...prev.readReceipts],
    }));

    if (firebaseUser) {
      try {
        await setDoc(doc(db, 'announcement_read_receipts', receiptId), {
          announcementId: newReceipt.announcementId,
          announcementVersion: newReceipt.announcementVersion,
          userId: currentUser.uid,
          fullName: newReceipt.fullName,
          department: newReceipt.department,
          schoolId: SCHOOL_ID,
          confirmedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `announcement_read_receipts/${receiptId}`);
      }
    }

    appendAudit('Xác nhận đã đọc', 'Trung tâm thông báo', `Xác nhận đọc thông báo ${ann.code} (phiên bản ${ann.version})`);
    showToast('success', 'Đã ghi nhận xác nhận đã đọc và đồng bộ trực tiếp!');
    return true;
  };

  const publishAnnouncement: SchoolContextValue['publishAnnouncement'] = async (input) => {
    const actor = currentUser!;
    const id = makeId('ann');
    const prefixMap: Record<AnnouncementCategory, string> = {
      professional: 'TB-CM',
      party: 'TB-DB',
      school: 'TB-NT',
      union: 'TB-CD',
      directive: 'VB-CT',
    };
    const code = `${prefixMap[input.category]}-${new Date().getFullYear()}-${String(dataRef.current.announcements.length + 1).padStart(2, '0')}`;
    const createdAt = new Date().toISOString();

    const newAnn: Announcement = {
      ...input,
      id,
      code,
      version: 1,
      versions: [
        {
          version: 1,
          title: input.title,
          summary: input.summary,
          content: input.content,
          updatedBy: actor.fullName,
          updatedAt: createdAt,
          changeNote: 'Phát hành lần đầu',
        },
      ],
      status: 'published',
      schoolId: SCHOOL_ID,
      createdBy: actor.uid,
      createdAt,
    };

    commitStateUpdate((prev) => ({
      ...prev,
      announcements: [newAnn, ...prev.announcements],
    }));

    await persistDoc('announcements', id, {
      code: newAnn.code,
      category: newAnn.category,
      title: newAnn.title,
      summary: newAnn.summary,
      content: newAnn.content,
      documentNumber: newAnn.documentNumber || '',
      issuedDate: newAnn.issuedDate || '',
      issuingAgency: newAnn.issuingAgency || '',
      actionRequirements: newAnn.actionRequirements || '',
      targetScope: newAnn.targetScope,
      recipientUserIds: newAnn.recipientUserIds,
      priority: newAnn.priority,
      confirmDeadline: newAnn.confirmDeadline || '',
      version: newAnn.version,
      authorName: newAnn.authorName,
      authorDepartment: newAnn.authorDepartment,
      sourceFileName: newAnn.sourceFileName || '',
      sourceUrl: newAnn.sourceUrl || '',
      status: newAnn.status,
      schoolYear: newAnn.schoolYear,
      schoolId: SCHOOL_ID,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });

    appendAudit('Phát hành thông báo', 'Trung tâm thông báo', `Phát hành ${newAnn.code}: ${newAnn.title}`);
    showToast('success', `Đã phát hành thông báo ${newAnn.code} và đồng bộ trực tiếp toàn hệ thống.`);
    return newAnn;
  };

  const publishDispatchAnnouncement: SchoolContextValue['publishDispatchAnnouncement'] = async (
    input
  ) => {
    if (!currentUser) {
      return { ok: false, error: 'Vui lòng đăng nhập để đăng công văn.' };
    }
    if (!permissions.canPublishCategory(input.category)) {
      const error = 'Tài khoản của bạn không có quyền đăng công văn vào lĩnh vực đã chọn.';
      showToast('error', error);
      return { ok: false, error };
    }

    const activeTok = authTokenRef.current;
    if (activeTok && !isLocalSessionToken(activeTok)) {
      try {
        setSyncStatus('syncing');
        setSyncLabel('Đang đăng & phân phối công văn...');
        const res = await fetch('/api/announcements/publish', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeTok}`,
          },
          body: JSON.stringify({
            ...input,
            schoolYear: selectedSchoolYear,
            clientId: clientIdRef.current,
          }),
        });
        const body = await res.json();
        if (!res.ok) {
          setSyncStatus('synced');
          const err = body?.error || 'Không thể đăng công văn lên máy chủ.';
          showToast('error', err);
          return { ok: false, error: err };
        }
        if (body?.data) {
          const syncedData = body.data as SchoolStateData;
          dataRef.current = syncedData;
          setData(syncedData);
        }
        setLastSyncedAt(body.updatedAt || new Date().toISOString());
        setSyncStatus('synced');
        setSyncLabel(`Đã lưu & đồng bộ (${formatClock(body.updatedAt)})`);

        const created = body.announcement as Announcement;
        if (firebaseUser && created) {
          await persistDoc('announcements', created.id, {
            code: created.code,
            category: created.category,
            title: created.title,
            summary: created.summary,
            content: created.content,
            documentNumber: created.documentNumber || '',
            issuedDate: created.issuedDate || '',
            issuingAgency: created.issuingAgency || '',
            actionRequirements: created.actionRequirements || '',
            targetScope: created.targetScope,
            recipientUserIds: created.recipientUserIds,
            priority: created.priority,
            confirmDeadline: created.confirmDeadline || '',
            version: created.version,
            authorName: created.authorName,
            authorDepartment: created.authorDepartment,
            sourceFileName: created.sourceFileName || '',
            sourceUrl: created.sourceUrl || '',
            status: created.status,
            schoolYear: created.schoolYear,
            schoolId: SCHOOL_ID,
            createdBy: currentUser.uid,
            createdAt: serverTimestamp(),
          });
        }

        const deptLabel =
          input.category === 'school'
            ? 'Thông báo Nhà trường'
            : input.category === 'professional'
              ? 'Thông báo Chuyên môn'
              : input.category === 'party'
                ? 'Thông báo Đảng'
                : 'Công văn cấp trên';
        showToast(
          'success',
          body.duplicate
            ? `Công văn ${created.code} đã được đăng trước đó (chống trùng lặp).`
            : `Đã đăng & phân phối ${created.code} vào mục "${deptLabel}" (${created.recipientUserIds.length} người nhận).`
        );
        return { ok: true, announcement: created, duplicate: Boolean(body.duplicate) };
      } catch {
        setSyncStatus('offline');
        const err = 'Mất kết nối máy chủ khi đăng công văn. Vui lòng thử lại.';
        showToast('error', err);
        return { ok: false, error: err };
      }
    }

    // Fallback for preview mode without server token
    const dup = dataRef.current.announcements.find((a) => a.idempotencyKey === input.idempotencyKey);
    if (dup) {
      return { ok: true, announcement: dup, duplicate: true };
    }
    const recipients = dataRef.current.users.filter((u) => input.recipientUserIds.includes(u.uid));
    const ann = await publishAnnouncement({
      category: input.category,
      title: input.title.trim(),
      summary: input.summary.trim() || input.content.trim().slice(0, 260),
      content: input.content.trim() || input.summary.trim(),
      documentNumber: input.documentNumber?.trim() || undefined,
      issuedDate: input.issuedDate || new Date().toISOString().slice(0, 10),
      issuingAgency: input.issuingAgency?.trim() || currentUser.department,
      actionRequirements: input.actionRequirements?.trim() || undefined,
      importantNotes: input.importantNotes?.trim() || undefined,
      targetScope: `Phân công (${recipients.length} người)`,
      recipientUserIds: recipients.map((u) => u.uid),
      assigneeNames: recipients.map((u) => u.fullName),
      priority: input.priority,
      confirmDeadline: input.confirmDeadline || undefined,
      authorName: currentUser.fullName,
      authorDepartment: currentUser.department,
      sourceFileName: input.sourceFileName,
      sourceUrl: input.sourceUrl,
      idempotencyKey: input.idempotencyKey,
      schoolYear: selectedSchoolYear,
    });
    return { ok: true, announcement: ann };
  };

  const updateAnnouncementVersion: SchoolContextValue['updateAnnouncementVersion'] = async (
    announcementId,
    updates
  ) => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();
    let updatedItem: Announcement | null = null;

    commitStateUpdate((prev) => ({
      ...prev,
      announcements: prev.announcements.map((a) => {
        if (a.id !== announcementId) return a;
        const nextVersion = a.version + 1;
        updatedItem = {
          ...a,
          title: updates.title,
          summary: updates.summary,
          content: updates.content,
          version: nextVersion,
          updatedAt: nowIso,
          versions: [
            ...a.versions,
            {
              version: nextVersion,
              title: updates.title,
              summary: updates.summary,
              content: updates.content,
              updatedBy: currentUser.fullName,
              updatedAt: nowIso,
              changeNote: updates.changeNote || 'Cập nhật nội dung quan trọng – yêu cầu xác nhận lại',
            },
          ],
        };
        return updatedItem;
      }),
    }));

    if (updatedItem) {
      const u = updatedItem as Announcement;
      await persistDoc('announcements', u.id, {
        code: u.code,
        category: u.category,
        title: u.title,
        summary: u.summary,
        content: u.content,
        priority: u.priority,
        version: u.version,
        authorName: u.authorName,
        status: u.status,
        schoolId: SCHOOL_ID,
        createdBy: u.createdBy,
        updatedBy: currentUser.uid,
      });
      appendAudit(
        'Cập nhật phiên bản thông báo',
        'Trung tâm thông báo',
        `Tạo phiên bản v${u.version} cho ${u.code} (giữ nguyên lịch sử đọc v${u.version - 1})`
      );
      showToast('success', `Đã phát hành phiên bản v${u.version}. Lịch sử đọc cũ được bảo toàn, yêu cầu xác nhận lại phiên bản mới.`);
    }
  };

  const sendAnnouncementReminder: SchoolContextValue['sendAnnouncementReminder'] = async (
    announcementId,
    unreadCount,
    note
  ) => {
    if (!currentUser) return;
    const ann = dataRef.current.announcements.find((a) => a.id === announcementId);
    if (!ann) return;
    const rem: AnnouncementReminder = {
      id: makeId('rem'),
      announcementId,
      announcementVersion: ann.version,
      sentBy: currentUser.fullName,
      sentAt: new Date().toISOString(),
      targetCount: unreadCount,
      note: note || `Nhắc nhở ${unreadCount} người chưa xác nhận đọc thông báo ${ann.code}.`,
    };
    commitStateUpdate((prev) => ({ ...prev, reminders: [rem, ...prev.reminders] }));
    await persistDoc('announcement_reminders', rem.id, {
      ...rem,
      schoolId: SCHOOL_ID,
      status: 'sent',
      createdBy: currentUser.uid,
    });
    appendAudit('Gửi nhắc nhở đọc', 'Trung tâm thông báo', `Nhắc ${unreadCount} người chưa đọc ${ann.code}`);
    showToast('success', `Đã ghi nhận nhắc nhở tới ${unreadCount} tài khoản chưa xác nhận đọc.`);
  };

  // Student CRUD with duplicate detection, individual login credentials & class lock RBAC
  const addStudent: SchoolContextValue['addStudent'] = async (studentInput) => {
    if (!currentUser) return { ok: false, error: 'Chưa đăng nhập.' };
    const targetClass = dataRef.current.classes.find((c) => c.id === studentInput.classId);
    if (targetClass && !canUserEditClassRoster(currentUser, targetClass)) {
      const msg = targetClass.isLocked
        ? `Lớp ${targetClass.name} đã được Quản trị nhà trường chốt. Giáo viên không thể thêm học sinh.`
        : 'Bạn chỉ được phép quản lý học sinh thuộc lớp mình chủ nhiệm.';
      showToast('error', msg);
      return { ok: false, error: msg };
    }
    const dup = findDuplicateStudent(studentInput, dataRef.current.students);
    if (dup) {
      const msg = `Phát hiện trùng lặp hồ sơ học sinh: ${dup.studentCode} – ${dup.fullName} (${dup.className}).`;
      showToast('error', msg);
      return { ok: false, error: msg };
    }
    const generated = generateStudentCredentials(studentInput.studentCode, studentInput.dob);
    const newStudent: Student = {
      ...studentInput,
      accountUsername: studentInput.accountUsername?.trim() || generated.accountUsername,
      accountPassword: studentInput.accountPassword?.trim() || generated.accountPassword,
      id: makeId('hs'),
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
      createdAt: new Date().toISOString(),
    };
    commitStateUpdate((prev) => ({ ...prev, students: [newStudent, ...prev.students] }));
    await persistDoc('students', newStudent.id, { ...newStudent });
    appendAudit('Thêm học sinh', 'Lớp học & Học sinh', `Thêm hồ sơ ${newStudent.studentCode} – ${newStudent.fullName} (TK: ${newStudent.accountUsername})`);
    showToast('success', `Đã thêm học sinh ${newStudent.fullName} vào lớp ${newStudent.className} và đồng bộ trực tiếp.`);
    return { ok: true };
  };

  const updateStudent: SchoolContextValue['updateStudent'] = async (id, patch) => {
    const existing = dataRef.current.students.find((s) => s.id === id);
    if (!existing) return { ok: false, error: 'Không tìm thấy học sinh.' };
    const existingClass = dataRef.current.classes.find((c) => c.id === existing.classId);
    const nextClass = patch.classId ? dataRef.current.classes.find((c) => c.id === patch.classId) : existingClass;
    if (
      (existingClass && !canUserEditClassRoster(currentUser, existingClass)) ||
      (nextClass && !canUserEditClassRoster(currentUser, nextClass))
    ) {
      const msg = 'Lớp học đã được Quản trị nhà trường chốt. Giáo viên không thể chỉnh sửa hồ sơ học sinh.';
      showToast('error', msg);
      return { ok: false, error: msg };
    }
    const merged = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    const dup = findDuplicateStudent(merged, dataRef.current.students, id);
    if (dup) {
      const msg = `Trùng mã hoặc thông tin với học sinh ${dup.studentCode} – ${dup.fullName}.`;
      showToast('error', msg);
      return { ok: false, error: msg };
    }
    commitStateUpdate((prev) => ({
      ...prev,
      students: prev.students.map((s) => (s.id === id ? merged : s)),
    }));
    await persistDoc('students', id, { ...merged });
    appendAudit('Cập nhật học sinh', 'Lớp học & Học sinh', `Cập nhật ${merged.studentCode} – ${merged.fullName}`);
    showToast('success', 'Đã cập nhật hồ sơ học sinh và đồng bộ trực tiếp.');
    return { ok: true };
  };

  const deleteStudent: SchoolContextValue['deleteStudent'] = async (id) => {
    const target = dataRef.current.students.find((s) => s.id === id);
    if (!target) return { ok: false, error: 'Không tìm thấy học sinh.' };
    const targetClass = dataRef.current.classes.find((c) => c.id === target.classId);
    if (targetClass && !canUserEditClassRoster(currentUser, targetClass)) {
      const msg = 'Lớp học đã được Quản trị nhà trường chốt. Giáo viên không thể xóa học sinh.';
      showToast('error', msg);
      return { ok: false, error: msg };
    }
    commitStateUpdate((prev) => ({ ...prev, students: prev.students.filter((s) => s.id !== id) }));
    if (firebaseUser) {
      try {
        await deleteDoc(doc(db, 'students', id));
      } catch (err) {
        console.warn('Firestore student delete notice:', err);
      }
    }
    appendAudit('Xóa học sinh', 'Lớp học & Học sinh', `Xóa hồ sơ ${target.studentCode} – ${target.fullName}`);
    showToast('info', `Đã xóa hồ sơ học sinh ${target.fullName}.`);
    return { ok: true };
  };

  const importStudentsBulk: SchoolContextValue['importStudentsBulk'] = async (items) => {
    if (!currentUser) return { added: 0, skipped: items.length, error: 'Chưa đăng nhập.' };
    let added = 0;
    let skipped = 0;
    const nextList = [...dataRef.current.students];
    const newlyCreated: Student[] = [];
    for (const item of items) {
      const targetClass = dataRef.current.classes.find((c) => c.id === item.classId);
      if (targetClass && !canUserEditClassRoster(currentUser, targetClass)) {
        skipped++;
        continue;
      }
      if (!item.studentCode || !item.fullName || findDuplicateStudent(item, nextList)) {
        skipped++;
        continue;
      }
      const generated = generateStudentCredentials(item.studentCode, item.dob);
      const created: Student = {
        ...item,
        accountUsername: item.accountUsername?.trim() || generated.accountUsername,
        accountPassword: item.accountPassword?.trim() || generated.accountPassword,
        id: makeId('hs'),
        schoolId: SCHOOL_ID,
        status: 'active',
        createdBy: currentUser.uid,
        createdAt: new Date().toISOString(),
      };
      nextList.unshift(created);
      newlyCreated.push(created);
      added++;
    }
    if (added === 0 && items.length > 0) {
      const err = 'Không thể nhập học sinh (lớp đã chốt danh sách hoặc dữ liệu trùng lặp).';
      showToast('error', err);
      return { added: 0, skipped, error: err };
    }
    commitStateUpdate((prev) => ({ ...prev, students: nextList }));
    if (firebaseUser && newlyCreated.length > 0) {
      try {
        const batch = writeBatch(db);
        newlyCreated.forEach((st) => {
          batch.set(doc(db, 'students', st.id), { ...st, updatedAt: serverTimestamp() });
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'students_bulk_import');
      }
    }
    appendAudit('Import Excel học sinh', 'Lớp học & Học sinh', `Nhập mới ${added} hồ sơ (cấp tài khoản riêng), bỏ qua ${skipped} dòng.`);
    showToast('success', `Đẩy & đồng bộ trực tiếp thành công: thêm mới ${added} học sinh và cấp tài khoản riêng (bỏ qua ${skipped} dòng trùng/lỗi).`);
    return { added, skipped };
  };

  // Classes CRUD & Lock Control (School Administration)
  const addClass: SchoolContextValue['addClass'] = async (cls) => {
    if (!currentUser || !permissions.isLeadership) {
      showToast('error', 'Chỉ Quản trị nhà trường / Ban giám hiệu mới được tạo lớp học mới.');
      return;
    }
    const matchedUser = dataRef.current.users.find(
      (u) =>
        (cls.homeroomTeacherUserId && u.uid === cls.homeroomTeacherUserId) ||
        (cls.homeroomTeacherId && u.staffId === cls.homeroomTeacherId) ||
        u.fullName.trim().toLowerCase() === cls.homeroomTeacherName.trim().toLowerCase()
    );
    const item: SchoolClass = {
      ...cls,
      homeroomTeacherUserId: cls.homeroomTeacherUserId || matchedUser?.uid,
      isLocked: cls.isLocked ?? false,
      id: makeId('cl'),
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
    };
    commitStateUpdate((prev) => ({ ...prev, classes: [...prev.classes, item] }));
    await persistDoc('classes', item.id, { ...item });
    appendAudit('Tạo lớp học', 'Lớp học & Học sinh', `Tạo lớp ${item.name} (${item.campusName}) – GVCN: ${item.homeroomTeacherName}`);
    showToast('success', `Đã tạo lớp ${item.name} và đồng bộ trực tiếp.`);
  };

  const updateClass: SchoolContextValue['updateClass'] = async (id, patch) => {
    if (!currentUser || !permissions.isLeadership) {
      showToast('error', 'Chỉ Quản trị nhà trường mới được thay đổi thông tin lớp học.');
      return;
    }
    const existing = dataRef.current.classes.find((c) => c.id === id);
    if (!existing) return;
    let resolvedUserId = patch.homeroomTeacherUserId ?? existing.homeroomTeacherUserId;
    if (patch.homeroomTeacherName || patch.homeroomTeacherId) {
      const matchedUser = dataRef.current.users.find(
        (u) =>
          (patch.homeroomTeacherId && u.staffId === patch.homeroomTeacherId) ||
          (patch.homeroomTeacherName &&
            u.fullName.trim().toLowerCase() === patch.homeroomTeacherName.trim().toLowerCase())
      );
      if (matchedUser) resolvedUserId = matchedUser.uid;
    }
    const updated: SchoolClass = { ...existing, ...patch, homeroomTeacherUserId: resolvedUserId };
    commitStateUpdate((prev) => ({
      ...prev,
      classes: prev.classes.map((c) => (c.id === id ? updated : c)),
    }));
    await persistDoc('classes', id, { ...updated });
    appendAudit('Cập nhật lớp học', 'Lớp học & Học sinh', `Cập nhật lớp ${updated.name} (GVCN: ${updated.homeroomTeacherName})`);
    showToast('success', `Đã cập nhật thông tin lớp ${updated.name}.`);
  };

  const deleteClass = async (id: string) => {
    if (!currentUser || !permissions.isLeadership) {
      showToast('error', 'Chỉ Quản trị nhà trường mới được xóa lớp học.');
      return;
    }
    const existing = dataRef.current.classes.find((c) => c.id === id);
    commitStateUpdate((prev) => ({ ...prev, classes: prev.classes.filter((c) => c.id !== id) }));
    if (firebaseUser) {
      try {
        await deleteDoc(doc(db, 'classes', id));
      } catch (err) {
        console.warn('Firestore class delete notice:', err);
      }
    }
    if (existing) {
      appendAudit('Xóa lớp học', 'Lớp học & Học sinh', `Xóa lớp ${existing.name}`);
    }
    showToast('info', 'Đã xóa lớp học.');
  };

  const toggleClassLock: SchoolContextValue['toggleClassLock'] = async (classId, locked) => {
    if (!currentUser || (!permissions.isAdmin && !permissions.isLeadership)) {
      const err = 'Chỉ Quản trị nhà trường mới được quyền chốt hoặc mở khóa danh sách lớp.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    const existing = dataRef.current.classes.find((c) => c.id === classId);
    if (!existing) return { ok: false, error: 'Không tìm thấy lớp học.' };
    const updated: SchoolClass = {
      ...existing,
      isLocked: locked,
      lockedAt: locked ? new Date().toISOString() : undefined,
      lockedBy: locked ? currentUser.fullName : undefined,
    };
    commitStateUpdate((prev) => ({
      ...prev,
      classes: prev.classes.map((c) => (c.id === classId ? updated : c)),
    }));
    await persistDoc('classes', classId, {
      ...updated,
      lockedAt: updated.lockedAt || '',
      lockedBy: updated.lockedBy || '',
    });
    appendAudit(
      locked ? 'Chốt danh sách lớp' : 'Mở khóa danh sách lớp',
      'Lớp học & Học sinh',
      `${locked ? 'Đã chốt' : 'Đã mở khóa'} lớp ${existing.name} – GVCN ${existing.homeroomTeacherName}`
    );
    showToast(
      'success',
      locked
        ? `Đã chốt lớp ${existing.name}. Giáo viên chủ nhiệm không thể sửa danh sách lớp/học sinh và chỉ nhập chuyên cần, nhận xét.`
        : `Đã mở khóa lớp ${existing.name} để cập nhật danh sách học sinh.`
    );
    return { ok: true };
  };

  const upsertStudentWeeklyRecord: SchoolContextValue['upsertStudentWeeklyRecord'] = async (input) => {
    if (!currentUser) return { ok: false, error: 'Chưa đăng nhập.' };
    const targetClass = dataRef.current.classes.find((c) => c.id === input.classId);
    if (!targetClass || !canUserManageWeeklyTracking(currentUser, targetClass)) {
      const err = 'Bạn chỉ được phép nhập chuyên cần và nhận xét cho học sinh lớp mình chủ nhiệm.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    const recordId = makeStudentWeeklyRecordId(input.classId, input.studentId, input.weekNumber);
    const existing = dataRef.current.studentWeeklyRecords.find((r) => r.id === recordId);
    const record: StudentWeeklyRecord = {
      id: recordId,
      classId: input.classId,
      studentId: input.studentId,
      weekNumber: input.weekNumber,
      weekLabel: input.weekLabel,
      mon: input.mon,
      tue: input.tue,
      wed: input.wed,
      thu: input.thu,
      fri: input.fri,
      comment: input.comment.trim(),
      updatedByName: currentUser.fullName,
      updatedAt: new Date().toISOString(),
      schoolYear: selectedSchoolYear,
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: existing?.createdBy || currentUser.uid,
    };
    commitStateUpdate((prev) => {
      const hasIt = prev.studentWeeklyRecords.some((r) => r.id === recordId);
      return {
        ...prev,
        studentWeeklyRecords: hasIt
          ? prev.studentWeeklyRecords.map((r) => (r.id === recordId ? record : r))
          : [record, ...prev.studentWeeklyRecords],
      };
    });
    await persistDoc('student_weekly_records', recordId, { ...record });
    return { ok: true };
  };

  // Helper matching firestore.rules isValidStaff whitelist
  const toFirestoreStaffDoc = (item: StaffMember, actorUid: string): Record<string, unknown> => {
    const payload: Record<string, unknown> = {
      staffCode: item.staffCode,
      fullName: item.fullName,
      dob: item.dob,
      gender: item.gender,
      position: item.position,
      staffType: item.staffType,
      teamId: item.teamId,
      teamName: item.teamName,
      subject: item.subject,
      qualification: item.qualification,
      phone: item.phone,
      email: item.email,
      joinDate: item.joinDate,
      workStatus: item.workStatus,
      isPartyMember: Boolean(item.isPartyMember),
      schoolYear: item.schoolYear,
      schoolId: SCHOOL_ID,
      status: item.status || 'active',
      createdBy: item.createdBy || actorUid,
      updatedBy: actorUid,
    };
    if (item.homeroomClass) {
      payload.homeroomClass = item.homeroomClass;
    }
    return payload;
  };

  // Staff CRUD (Single Source of Truth -> auto-provisions email login account with default Hoainhon2026@ & syncs directly)
  const addStaff: SchoolContextValue['addStaff'] = async (staffInput) => {
    if (!currentUser || !permissions.isLeadership) {
      const msg = 'Chỉ Admin / Ban giám hiệu mới có quyền thêm hồ sơ nhân sự.';
      showToast('error', msg);
      return { ok: false, error: msg };
    }
    const dup = dataRef.current.staff.find(
      (s) =>
        s.staffCode.toLowerCase() === staffInput.staffCode.trim().toLowerCase() ||
        (staffInput.email && s.email.toLowerCase() === staffInput.email.trim().toLowerCase())
    );
    if (dup) {
      const msg = `Hồ sơ nhân sự đã tồn tại (${dup.staffCode} – ${dup.fullName}). Mỗi người chỉ dùng 01 hồ sơ chung.`;
      showToast('error', msg);
      return { ok: false, error: msg };
    }
    const item: StaffMember = {
      ...staffInput,
      id: makeId('st'),
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
    };
    commitStateUpdate((prev) => {
      const nextStaff = [item, ...prev.staff];
      const syncedParty = syncPartyMembersWithStaff({
        staff: nextStaff,
        existingPartyMembers: prev.partyMembers || [],
        partyBranches: prev.partyBranches || [],
        actorUid: currentUser.uid,
      });
      return {
        ...prev,
        staff: nextStaff,
        users: syncUsersWithStaff(prev.users, nextStaff, selectedSchoolYear),
        partyMembers: syncedParty.partyMembers,
      };
    });
    await persistDoc('staff', item.id, toFirestoreStaffDoc(item, currentUser.uid));
    appendAudit(
      'Thêm nhân sự',
      'Giáo viên & Nhân viên',
      `Thêm ${item.staffCode} – ${item.fullName} (TK đăng nhập: ${item.email})`
    );
    showToast(
      'success',
      `Đã lưu & đồng bộ nhân sự ${item.fullName}. Tài khoản đăng nhập: ${item.email} (mật khẩu mặc định: Hoainhon2026@).`
    );
    return { ok: true };
  };

  const updateStaff: SchoolContextValue['updateStaff'] = async (id, patch) => {
    if (!currentUser || !permissions.isLeadership) {
      showToast('error', 'Chỉ Admin / Ban giám hiệu mới có quyền cập nhật hồ sơ nhân sự.');
      return;
    }
    const existing = dataRef.current.staff.find((s) => s.id === id);
    if (!existing) return;
    const updated: StaffMember = { ...existing, ...patch };
    commitStateUpdate((prev) => {
      const nextStaff = prev.staff.map((s) => (s.id === id ? updated : s));
      const syncedParty = syncPartyMembersWithStaff({
        staff: nextStaff,
        existingPartyMembers: prev.partyMembers || [],
        partyBranches: prev.partyBranches || [],
        actorUid: currentUser.uid,
      });
      return {
        ...prev,
        staff: nextStaff,
        users: syncUsersWithStaff(prev.users, nextStaff, selectedSchoolYear),
        partyMembers: syncedParty.partyMembers,
      };
    });
    await persistDoc('staff', id, toFirestoreStaffDoc(updated, currentUser.uid));
    showToast('success', 'Đã cập nhật hồ sơ nhân sự và đồng bộ trực tiếp.');
  };

  const deleteStaff = async (id: string) => {
    if (!currentUser || !permissions.isAdmin) {
      showToast('error', 'Chỉ tài khoản Admin mới có quyền xóa hồ sơ nhân sự.');
      return;
    }
    const existing = dataRef.current.staff.find((s) => s.id === id);
    commitStateUpdate((prev) => ({
      ...prev,
      staff: prev.staff.filter((s) => s.id !== id),
    }));
    if (firebaseUser) {
      try {
        await deleteDoc(doc(db, 'staff', id));
      } catch (err) {
        console.warn('Firestore staff delete notice:', err);
      }
    }
    if (existing) {
      appendAudit('Xóa nhân sự', 'Giáo viên & Nhân viên', `Xóa ${existing.staffCode} – ${existing.fullName}`);
    }
    showToast('info', 'Đã xóa hồ sơ nhân sự và đồng bộ trực tiếp.');
  };

  const importStaffBulk: SchoolContextValue['importStaffBulk'] = async (items, sourceLabel = 'tệp dữ liệu') => {
    if (!currentUser || !permissions.isLeadership) {
      const error = 'Chỉ Admin / Ban giám hiệu mới được đẩy danh sách nhân sự hàng loạt.';
      showToast('error', error);
      return { ok: false, added: 0, skipped: items.length, error };
    }
    if (items.length === 0) {
      const error = 'Không có hồ sơ nhân sự mới hợp lệ để đẩy vào hệ thống.';
      showToast('info', error);
      return { ok: false, added: 0, skipped: 0, error };
    }

    const nextList = [...dataRef.current.staff];
    const existingCodes = new Set(nextList.map((s) => s.staffCode.trim().toLowerCase()));
    const existingEmails = new Set(nextList.map((s) => s.email.trim().toLowerCase()).filter(Boolean));
    const createdItems: StaffMember[] = [];
    let skipped = 0;

    for (const raw of items) {
      const codeKey = raw.staffCode.trim().toLowerCase();
      const emailKey = raw.email.trim().toLowerCase();
      if (!raw.fullName.trim() || !codeKey || existingCodes.has(codeKey) || (emailKey && existingEmails.has(emailKey))) {
        skipped++;
        continue;
      }
      existingCodes.add(codeKey);
      if (emailKey) existingEmails.add(emailKey);
      const created: StaffMember = {
        ...raw,
        id: makeId('st'),
        schoolId: SCHOOL_ID,
        status: 'active',
        createdBy: currentUser.uid,
      };
      nextList.unshift(created);
      createdItems.push(created);
    }

    if (createdItems.length === 0) {
      const error = 'Tất cả dòng trong tệp đều đã tồn tại hoặc chưa hợp lệ.';
      showToast('error', error);
      return { ok: false, added: 0, skipped, error };
    }

    const nextSnapshot = commitStateUpdate(
      (prev) => ({
        ...prev,
        staff: nextList,
        users: syncUsersWithStaff(prev.users, nextList, selectedSchoolYear),
      }),
      false
    );

    // Wait for direct server sync so uploaded staff + accounts are persisted immediately
    if (authTokenRef.current) {
      await syncStateToServer(nextSnapshot);
    }

    if (firebaseUser) {
      setSyncStatus('syncing');
      try {
        for (let i = 0; i < createdItems.length; i += 400) {
          const chunk = createdItems.slice(i, i + 400);
          const batch = writeBatch(db);
          chunk.forEach((st) => {
            batch.set(doc(db, 'staff', st.id), {
              ...toFirestoreStaffDoc(st, firebaseUser.uid),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        }
        setSyncStatus('synced');
        setSyncLabel('Đã đồng bộ Cloud Firestore');
      } catch (err) {
        setSyncStatus('offline');
        handleFirestoreError(err, OperationType.WRITE, 'staff_bulk_import');
      }
    }

    appendAudit(
      'Đẩy nhân sự từ file',
      'Giáo viên & Nhân viên',
      `Nhập & đồng bộ ${createdItems.length} hồ sơ từ ${sourceLabel} (tự động cấp tài khoản theo email, bỏ qua ${skipped} dòng trùng/lỗi).`
    );
    showToast(
      'success',
      `Đã đẩy & đồng bộ trực tiếp ${createdItems.length} nhân sự từ ${sourceLabel}. Mỗi nhân sự đăng nhập bằng Email (MK mặc định: Hoainhon2026@).`
    );
    return { ok: true, added: createdItems.length, skipped };
  };

  const loadStaffFromDatabase: SchoolContextValue['loadStaffFromDatabase'] = async () => {
    if (!currentUser) {
      const message = 'Vui lòng đăng nhập để nạp danh sách nhân sự từ cơ sở dữ liệu.';
      showToast('error', message);
      return { ok: false, total: 0, added: 0, updated: 0, message };
    }

    // If connected to Firebase Google Cloud Firestore, pull from Firestore as well
    if (firebaseUser) {
      setSyncStatus('syncing');
      setSyncLabel('Đang nạp nhân sự từ Cloud Firestore...');
      try {
        const q = query(collection(db, 'staff'), where('schoolId', '==', SCHOOL_ID), limit(300));
        const snap = await getDocs(q);
        const dbStaff = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as StaffMember);

        if (dbStaff.length > 0) {
          let added = 0;
          let updated = 0;
          commitStateUpdate((prev) => {
            const merged = [...prev.staff];
            dbStaff.forEach((remote) => {
              const idx = merged.findIndex(
                (local) =>
                  local.id === remote.id ||
                  local.staffCode.trim().toLowerCase() === (remote.staffCode || '').trim().toLowerCase()
              );
              if (idx >= 0) {
                merged[idx] = { ...merged[idx], ...remote };
                updated++;
              } else {
                merged.unshift(remote);
                added++;
              }
            });
            return {
              ...prev,
              staff: merged,
              users: syncUsersWithStaff(prev.users, merged, selectedSchoolYear),
            };
          });
          setSyncStatus('synced');
          setSyncLabel('Đã đồng bộ Cloud Firestore');
          const message = `Đã nạp ${dbStaff.length} hồ sơ nhân sự từ Cloud Firestore (thêm mới ${added}, cập nhật ${updated}).`;
          appendAudit('Nạp nhân sự từ Database', 'Giáo viên & Nhân viên', message);
          showToast('success', message);
          return { ok: true, total: dbStaff.length, added, updated, message };
        }
      } catch (err) {
        console.warn('Firestore staff read fallback to server DB:', err);
      }
    }

    // Direct load from persistent server database
    const prevCount = dataRef.current.staff.length;
    const prevIds = new Set(dataRef.current.staff.map((s) => s.id));
    const fresh = await fetchStateFromServer();
    if (!fresh) {
      const message = 'Không thể kết nối cơ sở dữ liệu máy chủ để nạp danh sách nhân sự.';
      showToast('error', message);
      return { ok: false, total: prevCount, added: 0, updated: 0, message };
    }

    const added = fresh.staff.filter((s) => !prevIds.has(s.id)).length;
    const updated = Math.max(0, fresh.staff.length - added);
    const message = `Đã nạp đồng bộ ${fresh.staff.length} hồ sơ nhân sự và tài khoản từ cơ sở dữ liệu máy chủ.`;
    showToast('success', message);
    return { ok: true, total: fresh.staff.length, added, updated, message };
  };

  const pushStaffToDatabase: SchoolContextValue['pushStaffToDatabase'] = async () => {
    if (!currentUser || !permissions.isLeadership) {
      const message = 'Chỉ Admin / Ban giám hiệu mới được đẩy dữ liệu nhân sự lên cơ sở dữ liệu.';
      showToast('error', message);
      return { ok: false, pushed: 0, message };
    }

    let serverOk = false;
    if (authTokenRef.current) {
      const syncedSnapshot: SchoolStateData = {
        ...dataRef.current,
        users: syncUsersWithStaff(dataRef.current.users, dataRef.current.staff, selectedSchoolYear),
      };
      serverOk = await syncStateToServer(syncedSnapshot);
    }

    if (firebaseUser) {
      setSyncStatus('syncing');
      setSyncLabel('Đang đẩy danh sách nhân sự lên Cloud Firestore...');
      try {
        for (let i = 0; i < dataRef.current.staff.length; i += 400) {
          const chunk = dataRef.current.staff.slice(i, i + 400);
          const batch = writeBatch(db);
          chunk.forEach((st) => {
            batch.set(
              doc(db, 'staff', st.id),
              {
                ...toFirestoreStaffDoc(st, firebaseUser.uid),
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          });
          await batch.commit();
        }
        setSyncStatus('synced');
        setSyncLabel('Đã đồng bộ Cloud Firestore');
        const message = `Đã đẩy đồng bộ ${dataRef.current.staff.length} hồ sơ nhân sự lên cơ sở dữ liệu & Cloud Firestore.`;
        appendAudit('Đẩy nhân sự lên Database', 'Giáo viên & Nhân viên', message);
        showToast('success', message);
        return { ok: true, pushed: dataRef.current.staff.length, message };
      } catch (err) {
        setSyncStatus('offline');
        handleFirestoreError(err, OperationType.WRITE, 'staff_push_database');
      }
    }

    if (serverOk) {
      const message = `Đã lưu và đồng bộ trực tiếp ${dataRef.current.staff.length} hồ sơ nhân sự (cùng tài khoản email đăng nhập) lên cơ sở dữ liệu máy chủ.`;
      appendAudit('Đẩy nhân sự lên Database', 'Giáo viên & Nhân viên', message);
      showToast('success', message);
      return { ok: true, pushed: dataRef.current.staff.length, message };
    }

    const message = 'Vui lòng đăng nhập tài khoản Quản trị (admin) hoặc Google để đồng bộ lên cơ sở dữ liệu.';
    showToast('info', message);
    return { ok: false, pushed: 0, message };
  };

  // Professional Teams
  const addProfessionalPlan: SchoolContextValue['addProfessionalPlan'] = async (plan) => {
    if (!currentUser) return;
    const item: ProfessionalPlan = { ...plan, id: makeId('pl'), schoolId: SCHOOL_ID, createdBy: currentUser.uid };
    commitStateUpdate((prev) => ({ ...prev, plans: [item, ...prev.plans] }));
    await persistDoc('professional_plans', item.id, { ...item });
    showToast('success', `Đã lưu kế hoạch chuyên môn "${item.title}" và đồng bộ trực tiếp.`);
  };

  const addTeamMeeting: SchoolContextValue['addTeamMeeting'] = async (meeting) => {
    if (!currentUser) return;
    const item: TeamMeeting = { ...meeting, id: makeId('tm'), schoolId: SCHOOL_ID, createdBy: currentUser.uid };
    commitStateUpdate((prev) => ({ ...prev, teamMeetings: [item, ...prev.teamMeetings] }));
    await persistDoc('team_meetings', item.id, { ...item });
    showToast('success', `Đã lưu biên bản sinh hoạt tổ "${item.title}" và đồng bộ trực tiếp.`);
  };

  // Party Committee (Protected — Unified Authenticated Backend API)
  const callPartyApi = async (
    url: string,
    method: 'POST' | 'PUT',
    payload: Record<string, unknown>,
    successMsg: string
  ): Promise<{ ok: boolean; error?: string; body?: Record<string, unknown> }> => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      const err = 'Phiên đăng nhập chưa được kích hoạt hoặc đã hết hạn. Vui lòng đăng nhập lại để thao tác dữ liệu Đảng bộ.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    try {
      setSyncStatus('syncing');
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeTok}`,
        },
        body: JSON.stringify({ ...payload, clientId: clientIdRef.current }),
      });
      if (res.status === 401) {
        handleUnauthorizedResponse();
        return { ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
      }
      const body = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        setSyncStatus('synced');
        const err = String(body?.error || 'Không thể lưu dữ liệu Đảng bộ.');
        showToast('error', err);
        return { ok: false, error: err };
      }
      if (body?.data) {
        const nextData = body.data as SchoolStateData;
        dataRef.current = nextData;
        setData(nextData);
      }
      if (typeof body?.version === 'number') {
        serverVersionRef.current = body.version;
      }
      setLastSyncedAt(String(body?.updatedAt || new Date().toISOString()));
      setSyncStatus('synced');
      setSyncLabel(`Đã lưu & đồng bộ (${formatClock(String(body?.updatedAt || ''))})`);
      if (successMsg) showToast('success', successMsg);
      return { ok: true, body };
    } catch {
      setSyncStatus('offline');
      const err = 'Lỗi kết nối máy chủ khi cập nhật dữ liệu Đảng bộ.';
      showToast('error', err);
      return { ok: false, error: err };
    }
  };

  const setStaffPartyStatus: SchoolContextValue['setStaffPartyStatus'] = async (params) => {
    const res = await callPartyApi(
      '/api/party/staff-status',
      'POST',
      params,
      params.isPartyMember
        ? 'Đã xác nhận Đảng viên và tự động đồng bộ từ hồ sơ nhân sự (không trùng lặp).'
        : 'Đã cập nhật tình trạng không phải đảng viên và bảo toàn đầy đủ lịch sử Đảng.'
    );
    return { ok: res.ok, error: res.error };
  };

  const updatePartyCommittee: SchoolContextValue['updatePartyCommittee'] = async (payload) => {
    const res = await callPartyApi(
      '/api/party/committee',
      'PUT',
      payload,
      'Đã cập nhật cơ cấu Đảng bộ & lưu lịch sử chức vụ Đảng.'
    );
    return { ok: res.ok, error: res.error };
  };

  const createPartyBranch: SchoolContextValue['createPartyBranch'] = async (payload) => {
    const res = await callPartyApi(
      '/api/party/branches',
      'POST',
      payload,
      `Đã thành lập Chi bộ "${payload.name}" và đồng bộ trực tiếp.`
    );
    return { ok: res.ok, error: res.error };
  };

  const updatePartyBranch: SchoolContextValue['updatePartyBranch'] = async (branchId, payload) => {
    const res = await callPartyApi(
      `/api/party/branches/${encodeURIComponent(branchId)}`,
      'PUT',
      payload,
      payload.branchStatus === 'Đã kết thúc'
        ? 'Đã ghi nhận kết thúc hoạt động Chi bộ (bảo toàn toàn bộ lịch sử).'
        : 'Đã cập nhật cơ cấu Chi bộ & lưu lịch sử thay đổi.'
    );
    return { ok: res.ok, error: res.error };
  };

  const updatePartyMemberProfile: SchoolContextValue['updatePartyMemberProfile'] = async (
    memberId,
    payload
  ) => {
    const res = await callPartyApi(
      `/api/party/members/${encodeURIComponent(memberId)}`,
      'PUT',
      payload,
      'Đã cập nhật hồ sơ Đảng viên, mã hóa định danh & lưu nhật ký thay đổi.'
    );
    return { ok: res.ok, error: res.error };
  };

  const recordPartyTransfer: SchoolContextValue['recordPartyTransfer'] = async (memberId, payload) => {
    const res = await callPartyApi(
      `/api/party/members/${encodeURIComponent(memberId)}/transfer`,
      'POST',
      payload,
      'Đã ghi nhận chuyển sinh hoạt Đảng & lưu lịch sử độc lập.'
    );
    return { ok: res.ok, error: res.error };
  };

  const recordPartyEvent: SchoolContextValue['recordPartyEvent'] = async (memberId, payload) => {
    const res = await callPartyApi(
      `/api/party/members/${encodeURIComponent(memberId)}/events`,
      'POST',
      payload,
      `Đã lưu sự kiện biến động "${payload.eventType}".`
    );
    return { ok: res.ok, error: res.error };
  };

  const revealPartyMemberCccd: SchoolContextValue['revealPartyMemberCccd'] = async (memberId) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      return { ok: false, error: 'Cần đăng nhập tài khoản máy chủ để xem CCCD đã mã hóa.' };
    }
    try {
      const res = await fetch(`/api/party/members/${encodeURIComponent(memberId)}/reveal-cccd`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeTok}`,
        },
      });
      const body = await res.json();
      if (!res.ok) {
        const err = body?.error || 'Không có quyền xem số định danh đầy đủ.';
        showToast('error', err);
        return { ok: false, error: err };
      }
      return { ok: true, cccd: String(body.cccd || ''), masked: String(body.masked || '') };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ khi giải mã CCCD.' };
    }
  };

  const fetchPartyExportCccdMap: SchoolContextValue['fetchPartyExportCccdMap'] = async (
    memberIds,
    reportName
  ) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      return { ok: false, error: 'Cần đăng nhập tài khoản máy chủ để xuất CCCD đầy đủ.' };
    }
    try {
      const res = await fetch('/api/party/export-cccd-map', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeTok}`,
        },
        body: JSON.stringify({ memberIds, reportName }),
      });
      const body = await res.json();
      if (!res.ok) {
        const err = body?.error || 'Bạn không có quyền xuất CCCD đầy đủ.';
        showToast('error', err);
        return { ok: false, error: err };
      }
      return { ok: true, cccdMap: (body.cccdMap || {}) as Record<string, string> };
    } catch {
      return { ok: false, error: 'Lỗi kết nối khi lấy dữ liệu định danh.' };
    }
  };

  const uploadPartyAttachment: SchoolContextValue['uploadPartyAttachment'] = async (file) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      const err = 'Vui lòng đăng nhập tài khoản máy chủ để đính kèm tệp quyết định/hồ sơ Đảng.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    if (file.size === 0 || file.size > 20 * 1024 * 1024) {
      const err = 'Tệp đính kèm trống hoặc vượt quá giới hạn 20MB.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(new Error('Không thể đọc tệp.'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/uploads/document', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeTok}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileBase64: base64Data,
          category: 'party',
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        const err = body?.error || 'Không thể tải tệp đính kèm Đảng bộ.';
        showToast('error', err);
        return { ok: false, error: err };
      }
      showToast('success', `Đã tải tệp bảo mật "${file.name}".`);
      return { ok: true, attachment: body.attachment as PartyAttachment };
    } catch {
      const err = 'Lỗi kết nối khi tải tệp đính kèm.';
      showToast('error', err);
      return { ok: false, error: err };
    }
  };

  const addPartyBranch: SchoolContextValue['addPartyBranch'] = async (branch) => {
    await createPartyBranch({
      name: branch.name,
      meetingSchedule: branch.meetingSchedule,
      secretaryStaffId: branch.secretaryStaffId,
      viceSecretaryStaffId: branch.viceSecretaryStaffId,
    });
  };

  const addPartyMember: SchoolContextValue['addPartyMember'] = async (member) => {
    if (member.staffId) {
      await setStaffPartyStatus({
        staffId: member.staffId,
        isPartyMember: true,
        branchId: member.branchId,
      });
      return;
    }
    if (!currentUser || !permissions.canManageParty) {
      showToast('error', 'Bạn không có quyền thêm hồ sơ đảng viên.');
      return;
    }
    const item: PartyMember = {
      ...member,
      id: makeId('pm'),
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      createdBy: currentUser.uid,
    };
    commitStateUpdate((prev) => ({ ...prev, partyMembers: [item, ...prev.partyMembers] }));
    await persistDoc('party_members', item.id, { ...item });
    appendAudit('Thêm đảng viên', 'Đảng bộ', `Thêm hồ sơ đảng viên ${item.recordCode} – ${item.fullName}`);
    showToast('success', `Đã thêm hồ sơ đảng viên ${item.fullName}.`);
  };

  const addPartyMeeting: SchoolContextValue['addPartyMeeting'] = async (meeting) => {
    const activeTok = authTokenRef.current;
    if (activeTok && !isLocalSessionToken(activeTok)) {
      await callPartyApi(
        '/api/party/meetings',
        'POST',
        {
          branchId: meeting.branchId,
          meetingType: meeting.meetingType,
          title: meeting.title,
          date: meeting.date,
          resolutionSummary: meeting.resolutionSummary,
          evaluationResult: meeting.evaluationResult,
        },
        'Đã lưu nghị quyết / sinh hoạt Đảng và đồng bộ trực tiếp.'
      );
      return;
    }
    if (!currentUser || !permissions.canManageParty) return;
    const item: PartyMeeting = {
      ...meeting,
      id: makeId('pmt'),
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      createdBy: currentUser.uid,
    };
    commitStateUpdate((prev) => ({ ...prev, partyMeetings: [item, ...prev.partyMeetings] }));
    await persistDoc('party_meetings', item.id, { ...item });
    showToast('success', 'Đã lưu nghị quyết / sinh hoạt Đảng và đồng bộ trực tiếp.');
  };

  // Tasks
  const addTask: SchoolContextValue['addTask'] = async (task) => {
    if (!currentUser) return;
    if (!permissions.isLeadership && !permissions.isTeamLeader && !permissions.canManageParty) {
      showToast('error', 'Chỉ Ban giám hiệu, Admin hoặc Tổ trưởng mới có quyền giao nhiệm vụ mới.');
      return;
    }
    const item: TaskItem = {
      ...task,
      id: makeId('tsk'),
      comments: [],
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
      createdAt: new Date().toISOString(),
    };
    commitStateUpdate((prev) => ({ ...prev, tasks: [item, ...prev.tasks] }));
    await persistDoc('tasks', item.id, { ...item });
    appendAudit('Giao công việc', 'Công việc', `Giao nhiệm vụ: ${item.title}`);
    showToast('success', `Đã giao nhiệm vụ "${item.title}" và đồng bộ trực tiếp.`);
  };

  const updateTask: SchoolContextValue['updateTask'] = async (id, patch) => {
    if (!currentUser) return;
    const existing = dataRef.current.tasks.find((t) => t.id === id);
    if (!existing) return;
    const updated = { ...existing, ...patch };
    commitStateUpdate((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? updated : t)),
    }));
    await persistDoc('tasks', id, { ...updated });
    showToast('success', 'Đã cập nhật tiến độ công việc và đồng bộ trực tiếp.');
  };

  const deleteTask = async (id: string) => {
    if (!currentUser || !permissions.canDeleteRecords) {
      showToast('error', 'Chỉ Admin hoặc Ban giám hiệu mới có quyền xóa nhiệm vụ.');
      return;
    }
    commitStateUpdate((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
    if (firebaseUser) {
      deleteDoc(doc(db, 'tasks', id)).catch((err) => console.warn('Firestore task delete notice:', err));
    }
    appendAudit('Xóa công việc', 'Công việc', `Xóa nhiệm vụ mã ${id}`);
    showToast('info', 'Đã xóa nhiệm vụ.');
  };

  const addTaskComment = async (taskId: string, text: string) => {
    if (!currentUser || !text.trim()) return;
    commitStateUpdate((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              comments: [
                ...t.comments,
                { id: makeId('cm'), author: currentUser.fullName, text: text.trim(), createdAt: new Date().toISOString() },
              ],
            }
          : t
      ),
    }));
  };

  // Assets
  const addAsset: SchoolContextValue['addAsset'] = async (asset) => {
    if (!currentUser || !permissions.canManageAssets) {
      showToast('error', 'Bạn không có quyền thêm tài sản cơ sở vật chất.');
      return;
    }
    const item: AssetItem = { ...asset, id: makeId('as'), schoolId: SCHOOL_ID, status: 'active', createdBy: currentUser.uid };
    commitStateUpdate((prev) => ({ ...prev, assets: [item, ...prev.assets] }));
    await persistDoc('assets', item.id, { ...item });
    appendAudit('Thêm tài sản', 'Cơ sở vật chất', `Thêm tài sản ${item.assetCode} – ${item.name}`);
    showToast('success', `Đã thêm tài sản "${item.name}" và đồng bộ trực tiếp.`);
  };

  const updateAsset: SchoolContextValue['updateAsset'] = async (id, patch) => {
    if (!currentUser || !permissions.canManageAssets) {
      showToast('error', 'Chỉ Admin, Ban giám hiệu hoặc Văn thư/Thiết bị mới được cập nhật CSVC.');
      return;
    }
    const existing = dataRef.current.assets.find((a) => a.id === id);
    if (!existing) return;
    const updated = { ...existing, ...patch };
    commitStateUpdate((prev) => ({
      ...prev,
      assets: prev.assets.map((a) => (a.id === id ? updated : a)),
    }));
    await persistDoc('assets', id, { ...updated });
    showToast('success', 'Đã cập nhật tình trạng cơ sở vật chất và đồng bộ trực tiếp.');
  };

  const deleteAsset = async (id: string) => {
    if (!currentUser || !permissions.canDeleteRecords) {
      showToast('error', 'Chỉ Admin hoặc Ban giám hiệu mới có quyền xóa tài sản CSVC.');
      return;
    }
    commitStateUpdate((prev) => ({ ...prev, assets: prev.assets.filter((a) => a.id !== id) }));
    if (firebaseUser) {
      deleteDoc(doc(db, 'assets', id)).catch((err) => console.warn('Firestore asset delete notice:', err));
    }
    appendAudit('Xóa tài sản', 'Cơ sở vật chất', `Xóa tài sản mã ${id}`);
    showToast('info', 'Đã xóa tài sản khỏi danh mục.');
  };

  // Activity Photos (Hình ảnh hoạt động)
  const addActivityPhoto: SchoolContextValue['addActivityPhoto'] = async (photoInput) => {
    if (!currentUser || !permissions.canManageGallery) {
      const msg = 'Chỉ Admin, Ban giám hiệu, Tổ trưởng hoặc Văn thư mới có quyền đăng hình ảnh hoạt động.';
      showToast('error', msg);
      return { ok: false, error: msg };
    }
    if (!photoInput.title.trim()) {
      return { ok: false, error: 'Vui lòng nhập tiêu đề hình ảnh.' };
    }
    if (!isSafeImageUrl(photoInput.imageUrl)) {
      return { ok: false, error: 'Đường dẫn ảnh không hợp lệ (chỉ chấp nhận ảnh nội bộ /assets/... hoặc https://).' };
    }
    if (photoInput.category === 'Đảng bộ' && !permissions.canManageParty) {
      return { ok: false, error: 'Chỉ cấp ủy Đảng bộ mới được đăng ảnh chuyên mục Đảng bộ.' };
    }
    const item: ActivityPhoto = {
      ...photoInput,
      id: makeId('pho'),
      title: photoInput.title.trim(),
      description: photoInput.description.trim(),
      imageUrl: photoInput.imageUrl.trim(),
      views: 1,
      uploadedByName: currentUser.fullName,
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
      createdAt: new Date().toISOString(),
    };
    commitStateUpdate((prev) => ({ ...prev, activityPhotos: [item, ...prev.activityPhotos] }));
    await persistDoc('activity_photos', item.id, { ...item });
    appendAudit('Đăng hình ảnh', 'Hình ảnh hoạt động', `Đăng ảnh "${item.title}" (${item.category})`);
    showToast('success', `Đã đăng hình ảnh "${item.title}" và đồng bộ trực tiếp.`);
    return { ok: true };
  };

  const uploadGalleryImagesBulk: SchoolContextValue['uploadGalleryImagesBulk'] = async (input) => {
    if (!currentUser || !permissions.canManageGallery) {
      const error = 'Tài khoản của bạn không có quyền đăng hình ảnh hoạt động.';
      showToast('error', error);
      return { ok: false, error };
    }
    if (!permissions.canManageGalleryCategory(input.category)) {
      const error = `Tài khoản của bạn không có quyền đăng hình ảnh vào mục "${input.category}".`;
      showToast('error', error);
      return { ok: false, error };
    }
    if (input.images.length === 0) {
      return { ok: false, error: 'Vui lòng chọn ít nhất 01 tệp hình ảnh.' };
    }

    const activeTok = authTokenRef.current;
    if (!activeTok) {
      const error = 'Vui lòng đăng nhập bằng tài khoản nhà trường (admin hoặc email nhân sự) để tải tệp hình ảnh lên máy chủ.';
      showToast('error', error);
      return { ok: false, error };
    }

    try {
      setSyncStatus('syncing');
      setSyncLabel(`Đang tải ${input.images.length} hình ảnh...`);
      const res = await fetch('/api/uploads/images', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeTok}`,
        },
        body: JSON.stringify({
          category: input.category,
          eventDate: input.eventDate,
          schoolYear: selectedSchoolYear,
          images: input.images,
          clientId: clientIdRef.current,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setSyncStatus('synced');
        const error = body?.error || 'Không thể tải hình ảnh lên máy chủ.';
        showToast('error', error);
        return { ok: false, error };
      }
      if (body?.data) {
        const syncedData = body.data as SchoolStateData;
        dataRef.current = syncedData;
        setData(syncedData);
      }
      setLastSyncedAt(body.updatedAt || new Date().toISOString());
      setSyncStatus('synced');
      setSyncLabel(`Đã lưu & đồng bộ (${formatClock(body.updatedAt)})`);
      const count = Array.isArray(body.photos) ? body.photos.length : input.images.length;
      showToast('success', `Đã đăng thành công ${count} hình ảnh vào đúng mục "${input.category}"!`);
      return { ok: true, count };
    } catch {
      setSyncStatus('offline');
      const error = 'Lỗi kết nối máy chủ khi tải hình ảnh. Vui lòng thử lại.';
      showToast('error', error);
      return { ok: false, error };
    }
  };

  const incrementPhotoView = (photoId: string) => {
    let nextViews = 1;
    commitStateUpdate(
      (prev) => ({
        ...prev,
        activityPhotos: prev.activityPhotos.map((p) => {
          if (p.id === photoId) {
            nextViews = (p.views || 0) + 1;
            return { ...p, views: nextViews };
          }
          return p;
        }),
      }),
      Boolean(authTokenRef.current)
    );
    if (firebaseUser) {
      setDoc(doc(db, 'activity_photos', photoId), { views: nextViews }, { merge: true }).catch(() => {});
    }
  };

  const deleteActivityPhoto = async (photoId: string) => {
    if (!currentUser || !permissions.canDeleteRecords) {
      showToast('error', 'Chỉ Admin hoặc Ban giám hiệu mới có quyền xóa hình ảnh.');
      return;
    }
    commitStateUpdate((prev) => ({
      ...prev,
      activityPhotos: prev.activityPhotos.filter((p) => p.id !== photoId),
    }));
    if (firebaseUser) {
      deleteDoc(doc(db, 'activity_photos', photoId)).catch((err) =>
        console.warn('Firestore photo delete notice:', err)
      );
    }
    appendAudit('Xóa hình ảnh', 'Hình ảnh hoạt động', `Xóa ảnh mã ${photoId}`);
    showToast('info', 'Đã xóa hình ảnh khỏi thư viện.');
  };

  // Documents & Schedules
  const addDocument: SchoolContextValue['addDocument'] = async (docInput) => {
    if (!currentUser) return;
    const item: SchoolDocument = { ...docInput, id: makeId('doc'), schoolId: SCHOOL_ID, status: 'active', createdBy: currentUser.uid };
    commitStateUpdate((prev) => ({ ...prev, documents: [item, ...prev.documents] }));
    await persistDoc('documents', item.id, { ...item });
    appendAudit('Lưu văn bản', 'Văn bản & Lịch', `Lưu ${item.direction}: ${item.documentNumber}`);
    showToast('success', `Đã lưu văn bản số ${item.documentNumber} và đồng bộ trực tiếp.`);
  };

  const updateDocument: SchoolContextValue['updateDocument'] = async (id, patch) => {
    commitStateUpdate((prev) => ({
      ...prev,
      documents: prev.documents.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
    const updated = dataRef.current.documents.find((d) => d.id === id);
    if (updated) {
      await persistDoc('documents', id, { ...updated });
    }
    showToast('success', 'Đã cập nhật trạng thái văn bản và đồng bộ trực tiếp.');
  };

  const addSchedule: SchoolContextValue['addSchedule'] = async (ev) => {
    if (!currentUser || !permissions.canManageWeeklySchedule) {
      const err = 'Chỉ tài khoản Hiệu trưởng / Quản trị nhà trường mới có quyền phân lịch công tác tuần.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    const item: ScheduleEvent = {
      ...ev,
      session: ev.session || 'Sáng',
      workStatus: ev.workStatus || 'Chưa xử lý',
      id: makeId('sch'),
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
    };
    commitStateUpdate((prev) => ({ ...prev, schedules: [item, ...prev.schedules] }));
    await persistDoc('schedules', item.id, { ...item });
    appendAudit('Phân lịch công tác tuần', 'Văn bản & Lịch', `Thêm lịch "${item.title}" (${item.date} - ${item.session})`);
    showToast('success', `Đã thêm lịch công tác "${item.title}" và đồng bộ trực tiếp.`);
    return { ok: true };
  };

  const importSchedulesBulk: SchoolContextValue['importSchedulesBulk'] = async (items) => {
    if (!currentUser || !permissions.canManageWeeklySchedule) {
      const err = 'Chỉ tài khoản Hiệu trưởng / Quản trị nhà trường mới có quyền nhập lịch công tác tuần từ Excel.';
      showToast('error', err);
      return { ok: false, added: 0, error: err };
    }
    if (items.length === 0) {
      const err = 'Không có dòng lịch công tác hợp lệ nào trong tệp Excel.';
      showToast('error', err);
      return { ok: false, added: 0, error: err };
    }
    const created: ScheduleEvent[] = items.map((ev, idx) => ({
      ...ev,
      session: ev.session || 'Sáng',
      workStatus: ev.workStatus || 'Chưa xử lý',
      id: `${makeId('sch')}-${idx}`,
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
    }));
    commitStateUpdate((prev) => ({ ...prev, schedules: [...created, ...prev.schedules] }));
    if (firebaseUser) {
      try {
        const batch = writeBatch(db);
        created.forEach((sc) => {
          batch.set(doc(db, 'schedules', sc.id), { ...sc, updatedAt: serverTimestamp() });
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'schedules_bulk_import');
      }
    }
    appendAudit('Nhập lịch tuần từ Excel', 'Văn bản & Lịch', `Nhập thành công ${created.length} mục lịch công tác tuần từ tệp Excel.`);
    showToast('success', `Đã nhập & đồng bộ trực tiếp ${created.length} nội dung lịch công tác tuần từ Excel.`);
    return { ok: true, added: created.length };
  };

  const updateSchedule: SchoolContextValue['updateSchedule'] = async (id, patch) => {
    if (!currentUser || !permissions.canManageWeeklySchedule) {
      const err = 'Chỉ tài khoản Hiệu trưởng / Quản trị nhà trường mới có quyền chỉnh sửa lịch công tác tuần.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    const existing = dataRef.current.schedules.find((s) => s.id === id);
    const updated = existing ? { ...existing, ...patch } : null;
    commitStateUpdate((prev) => ({
      ...prev,
      schedules: prev.schedules.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
    if (updated) {
      await persistDoc('schedules', id, { ...updated });
      appendAudit(
        'Sửa lịch công tác tuần',
        'Văn bản & Lịch',
        `Cập nhật "${updated.title}" (${updated.date} - ${updated.session || 'Sáng'})`
      );
    }
    showToast('success', 'Đã lưu thay đổi lịch công tác tuần và đồng bộ trực tiếp.');
    return { ok: true };
  };

  const updateScheduleStatus: SchoolContextValue['updateScheduleStatus'] = async (id, workStatus) => {
    const existing = dataRef.current.schedules.find((s) => s.id === id);
    if (!currentUser || !existing) {
      return { ok: false, error: 'Không tìm thấy mục lịch công tác.' };
    }
    if (!canUserUpdateWeeklyScheduleStatus(currentUser, existing)) {
      const err = 'Chỉ người được phân công nhiệm vụ này hoặc Hiệu trưởng mới được điều chỉnh trạng thái.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    commitStateUpdate((prev) => ({
      ...prev,
      schedules: prev.schedules.map((s) => (s.id === id ? { ...s, workStatus } : s)),
    }));
    await persistDoc('schedules', id, { workStatus });
    appendAudit(
      'Cập nhật trạng thái lịch tuần',
      'Văn bản & Lịch',
      `${currentUser.fullName} chuyển "${existing.title}" → ${workStatus}`
    );
    showToast('success', `Đã cập nhật trạng thái thành "${workStatus}" và đồng bộ trực tiếp.`);
    return { ok: true };
  };

  const deleteSchedule: SchoolContextValue['deleteSchedule'] = async (id) => {
    if (!currentUser || !permissions.canManageWeeklySchedule) {
      const err = 'Chỉ tài khoản Hiệu trưởng / Quản trị nhà trường mới có quyền xóa lịch công tác tuần.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    const existing = dataRef.current.schedules.find((s) => s.id === id);
    commitStateUpdate((prev) => ({
      ...prev,
      schedules: prev.schedules.filter((s) => s.id !== id),
    }));
    if (firebaseUser) {
      try {
        await deleteDoc(doc(db, 'schedules', id));
      } catch (err) {
        console.warn('Firestore schedule delete notice:', err);
      }
    }
    if (existing) {
      appendAudit('Xóa lịch công tác tuần', 'Văn bản & Lịch', `Xóa lịch "${existing.title}"`);
    }
    showToast('info', 'Đã xóa mục lịch công tác tuần.');
    return { ok: true };
  };

  // Saved Prompts
  const saveAiPrompt: SchoolContextValue['saveAiPrompt'] = async (prompt) => {
    if (!currentUser) return;
    const item: SavedAiPrompt = {
      ...prompt,
      id: makeId('pr'),
      createdBy: currentUser.uid,
      createdAt: new Date().toISOString(),
    };
    commitStateUpdate((prev) => ({ ...prev, savedPrompts: [item, ...prev.savedPrompts] }));
    await persistDoc('ai_prompts', item.id, { ...item, schoolId: SCHOOL_ID, status: 'active' });
    showToast('success', 'Đã lưu lệnh AI vào thư viện yêu thích.');
  };

  const deleteAiPrompt = async (id: string) => {
    commitStateUpdate((prev) => ({ ...prev, savedPrompts: prev.savedPrompts.filter((p) => p.id !== id) }));
    showToast('info', 'Đã xóa Prompt khỏi danh sách lưu.');
  };

  // Admin: Multi-Role RBAC, Campuses, School Years, Sync & Backup/Restore
  const updateUserRoles = async (userId: string, roles: RoleCode[], isPartyMember: boolean) => {
    if (!permissions.canManageUsers) {
      showToast('error', 'Chỉ Quản trị hệ thống mới được thay đổi phân quyền.');
      return;
    }
    commitStateUpdate((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.uid === userId ? { ...u, roles, isPartyMember } : u)),
    }));
    const target = dataRef.current.users.find((u) => u.uid === userId);
    if (firebaseUser && target) {
      await persistDoc('users', userId, {
        uid: target.uid,
        email: target.email,
        fullName: target.fullName,
        roles,
        isPartyMember,
        status: target.status,
        schoolId: SCHOOL_ID,
        createdBy: target.createdBy,
      });
    }
    appendAudit('Cập nhật phân quyền', 'Quản trị hệ thống', `Cập nhật ${roles.length} vai trò cho ${target?.fullName || userId}`);
    showToast('success', 'Đã cập nhật đa vai trò, quyền Đảng bộ và đồng bộ trực tiếp.');
  };

  const updateCampusName: SchoolContextValue['updateCampusName'] = async (campusId, name, address) => {
    if (!permissions.isLeadership) {
      const err = 'Chỉ Ban giám hiệu hoặc Quản trị hệ thống mới được chỉnh sửa điểm trường.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    const validation = validateCampusName(name, dataRef.current.campuses, campusId);
    if (!validation.ok) {
      showToast('error', validation.error || 'Tên điểm trường không hợp lệ.');
      return validation;
    }
    const cleanName = name.trim();
    const cleanAddress = address.trim();
    const existingCampus = dataRef.current.campuses.find((c) => c.id === campusId);

    commitStateUpdate((prev) => ({
      ...prev,
      campuses: prev.campuses.map((c) => (c.id === campusId ? { ...c, name: cleanName, address: cleanAddress } : c)),
      classes: prev.classes.map((cl) => (cl.campusId === campusId ? { ...cl, campusName: cleanName } : cl)),
      students: prev.students.map((st) => (st.campusId === campusId ? { ...st, campusName: cleanName } : st)),
      assets: prev.assets.map((as) => (as.campusId === campusId ? { ...as, campusName: cleanName } : as)),
    }));
    if (existingCampus) {
      await persistDoc('campuses', campusId, {
        ...existingCampus,
        name: cleanName,
        address: cleanAddress,
      });
    }
    appendAudit('Đổi tên điểm trường', 'Quản trị hệ thống', `Cập nhật điểm trường thành "${cleanName}"`);
    showToast('success', `Đã cập nhật tên điểm trường thành "${cleanName}" và đồng bộ toàn hệ thống.`);
    return { ok: true };
  };

  const addCampus: SchoolContextValue['addCampus'] = async (campus) => {
    if (!currentUser || !permissions.isLeadership) {
      const err = 'Chỉ Ban giám hiệu hoặc Quản trị hệ thống mới được thêm điểm trường.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    const validation = validateCampusName(campus.name, dataRef.current.campuses);
    if (!validation.ok) {
      showToast('error', validation.error || 'Tên điểm trường không hợp lệ.');
      return validation;
    }
    const item: Campus = {
      ...campus,
      name: campus.name.trim(),
      address: campus.address.trim() || 'Phường Hoài Nhơn, Tỉnh Gia Lai',
      id: makeId('cp'),
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
    };
    commitStateUpdate((prev) => ({ ...prev, campuses: [...prev.campuses, item] }));
    await persistDoc('campuses', item.id, { ...item });
    appendAudit('Thêm điểm trường', 'Quản trị hệ thống', `Thêm điểm trường mới "${item.name}"`);
    showToast('success', `Đã thêm điểm trường "${item.name}" và đồng bộ toàn hệ thống.`);
    return { ok: true };
  };

  const deleteCampus: SchoolContextValue['deleteCampus'] = async (campusId, targetCampusId) => {
    if (!currentUser || (!permissions.isAdmin && !permissions.isLeadership)) {
      const err = 'Chỉ Quản trị hệ thống hoặc Ban giám hiệu mới được xóa điểm trường.';
      showToast('error', err);
      return { ok: false, error: err };
    }
    const result = removeCampusAndReassign({
      campusId,
      targetCampusId,
      campuses: dataRef.current.campuses,
      classes: dataRef.current.classes,
      students: dataRef.current.students,
      assets: dataRef.current.assets,
    });
    if (
      !result.ok ||
      !result.campuses ||
      !result.classes ||
      !result.students ||
      !result.assets ||
      !result.deletedCampus ||
      !result.fallbackCampus
    ) {
      showToast('error', result.error || 'Không thể xóa điểm trường.');
      return { ok: false, error: result.error };
    }

    commitStateUpdate((prev) => ({
      ...prev,
      campuses: result.campuses!,
      classes: result.classes!,
      students: result.students!,
      assets: result.assets!,
    }));

    if (firebaseUser) {
      try {
        await deleteDoc(doc(db, 'campuses', campusId));
      } catch (err) {
        console.warn('Firestore campus delete notice:', err);
      }
    }

    const counts = result.reassignedCounts!;
    const movedParts: string[] = [];
    if (counts.classes > 0) movedParts.push(`${counts.classes} lớp`);
    if (counts.students > 0) movedParts.push(`${counts.students} học sinh`);
    if (counts.assets > 0) movedParts.push(`${counts.assets} tài sản`);

    const transferMsg =
      movedParts.length > 0
        ? ` Đã chuyển ${movedParts.join(', ')} sang "${result.fallbackCampus.name}".`
        : '';

    appendAudit(
      'Xóa điểm trường',
      'Quản trị hệ thống',
      `Xóa điểm trường "${result.deletedCampus.name}".${transferMsg}`
    );
    showToast('success', `Đã xóa điểm trường "${result.deletedCampus.name}".${transferMsg}`);
    return { ok: true };
  };

  const addSchoolYear = async (label: string, startDate: string, endDate: string) => {
    if (!currentUser) return;
    const item = {
      id: `sy-${label.replace(/[^a-zA-Z0-9]/g, '-')}`,
      label,
      isCurrent: false,
      startDate,
      endDate,
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
    };
    commitStateUpdate((prev) => ({ ...prev, schoolYears: [item, ...prev.schoolYears] }));
    showToast('success', `Đã thêm năm học ${label} và đồng bộ trực tiếp (bảo toàn dữ liệu các năm trước).`);
  };

  const syncSeedToFirestore = async () => {
    let syncedServer = false;
    if (authTokenRef.current) {
      syncedServer = await syncStateToServer(dataRef.current);
    }

    if (!firebaseUser) {
      if (syncedServer) {
        showToast('success', 'Đã lưu và đồng bộ toàn bộ dữ liệu trực tiếp lên cơ sở dữ liệu máy chủ!');
      } else {
        showToast('error', 'Vui lòng đăng nhập tài khoản Quản trị (admin) hoặc Google để đồng bộ dữ liệu.');
      }
      return;
    }

    setSyncStatus('syncing');
    try {
      const batch = writeBatch(db);
      dataRef.current.campuses.forEach((cp) => {
        batch.set(doc(db, 'campuses', cp.id), { ...cp, createdBy: firebaseUser.uid, updatedAt: serverTimestamp() });
      });
      dataRef.current.staff.forEach((st) => {
        batch.set(doc(db, 'staff', st.id), {
          ...toFirestoreStaffDoc(st, firebaseUser.uid),
          updatedAt: serverTimestamp(),
        });
      });
      dataRef.current.students.slice(0, 50).forEach((s) => {
        batch.set(doc(db, 'students', s.id), { ...s, createdBy: firebaseUser.uid, updatedAt: serverTimestamp() });
      });
      dataRef.current.classes.slice(0, 30).forEach((c) => {
        batch.set(doc(db, 'classes', c.id), { ...c, createdBy: firebaseUser.uid, updatedAt: serverTimestamp() });
      });
      dataRef.current.studentWeeklyRecords.slice(0, 50).forEach((r) => {
        batch.set(doc(db, 'student_weekly_records', r.id), { ...r, createdBy: firebaseUser.uid, updatedAt: serverTimestamp() });
      });
      dataRef.current.announcements.forEach((a) => {
        batch.set(doc(db, 'announcements', a.id), {
          code: a.code,
          category: a.category,
          title: a.title,
          summary: a.summary,
          content: a.content,
          priority: a.priority,
          version: a.version,
          authorName: a.authorName,
          status: a.status,
          recipientUserIds: a.recipientUserIds,
          targetScope: a.targetScope,
          schoolYear: a.schoolYear,
          schoolId: SCHOOL_ID,
          createdBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      });
      dataRef.current.schedules.forEach((sc) => {
        batch.set(doc(db, 'schedules', sc.id), { ...sc, createdBy: firebaseUser.uid, updatedAt: serverTimestamp() });
      });
      dataRef.current.activityPhotos.forEach((ph) => {
        batch.set(doc(db, 'activity_photos', ph.id), { ...ph, createdBy: firebaseUser.uid, updatedAt: serverTimestamp() });
      });
      await batch.commit();
      setSyncStatus('synced');
      setSyncLabel('Đã đồng bộ Cloud Firestore');
      showToast('success', 'Đã đồng bộ dữ liệu lên máy chủ & Cloud Firestore thành công!');
    } catch (err) {
      setSyncStatus('offline');
      handleFirestoreError(err, OperationType.WRITE, 'batch_sync');
    }
  };

  const exportBackupJson = () => {
    return JSON.stringify(
      {
        system: 'EDU – HOÀI NHƠN',
        schoolId: SCHOOL_ID,
        exportedAt: new Date().toISOString(),
        data: dataRef.current,
      },
      null,
      2
    );
  };

  const restoreBackupJson = (jsonStr: string) => {
    try {
      const parsed = JSON.parse(jsonStr);
      if (!parsed?.data?.students || !parsed?.data?.announcements || !parsed?.data?.teams) {
        return { ok: false, error: 'Tệp sao lưu không đúng cấu trúc hệ thống EDU – HOÀI NHƠN.' };
      }
      const restored: SchoolStateData = {
        ...createInitialSchoolData(),
        ...parsed.data,
        activityPhotos: Array.isArray(parsed.data.activityPhotos)
          ? parsed.data.activityPhotos
          : createInitialSchoolData().activityPhotos,
      };
      restored.users = syncUsersWithStaff(restored.users, restored.staff, selectedSchoolYear);
      commitStateUpdate(() => restored);
      appendAudit('Phục hồi dữ liệu', 'Quản trị hệ thống', 'Khôi phục và đồng bộ dữ liệu từ bản sao lưu JSON');
      showToast('success', 'Đã phục hồi và đồng bộ toàn bộ dữ liệu từ bản sao lưu thành công!');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Định dạng JSON sao lưu không hợp lệ.' };
    }
  };

  // --- Upgraded Section II, III, IV, VI, VII, VIII, IX Methods ---

  const markAnnouncementReadOnOpen: SchoolContextValue['markAnnouncementReadOnOpen'] = useCallback(
    async (announcementId: string) => {
      if (!currentUser) return;
      const ann = dataRef.current.announcements.find((a) => a.id === announcementId && a.status === 'published');
      if (!ann || !ann.recipientUserIds.includes(currentUser.uid)) return;
      const already = dataRef.current.readReceipts.some(
        (r) =>
          r.announcementId === ann.id &&
          r.announcementVersion === ann.version &&
          r.userId === currentUser.uid
      );
      if (already) return;

      const activeTok = authTokenRef.current;
      if (activeTok && !isLocalSessionToken(activeTok)) {
        try {
          const res = await fetch(`/api/announcements/${encodeURIComponent(announcementId)}/read`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeTok}`,
            },
            body: JSON.stringify({ clientId: clientIdRef.current }),
          });
          if (res.ok && isJsonResponse(res)) {
            const body = await res.json();
            if (body?.ok && body?.data) {
              if (typeof body.version === 'number') serverVersionRef.current = body.version;
              dataRef.current = body.data as SchoolStateData;
              setData(body.data as SchoolStateData);
              return;
            }
          }
        } catch {
          // Fall back to local state update below
        }
      }

      const receipt: AnnouncementReadReceipt = {
        id: `${ann.id}_v${ann.version}_${currentUser.uid}`.replace(/[^a-zA-Z0-9_-]/g, '_'),
        announcementId: ann.id,
        announcementVersion: ann.version,
        userId: currentUser.uid,
        fullName: currentUser.fullName,
        department: currentUser.department,
        confirmedAt: new Date().toISOString(),
        schoolId: SCHOOL_ID,
      };
      commitStateUpdate((prev) => ({
        ...prev,
        readReceipts: [receipt, ...prev.readReceipts],
      }));
    },
    [currentUser, commitStateUpdate]
  );

  const approveAnnouncement: SchoolContextValue['approveAnnouncement'] = async (
    announcementId,
    decision,
    options = {}
  ) => {
    if (!currentUser || !permissions.canApproveAnnouncement) {
      const error = 'Tài khoản của bạn không có quyền duyệt văn bản / thông báo.';
      showToast('error', error);
      return { ok: false, error };
    }
    const activeTok = authTokenRef.current;
    if (activeTok && !isLocalSessionToken(activeTok)) {
      try {
        const res = await fetch(`/api/announcements/${encodeURIComponent(announcementId)}/approve`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeTok}`,
          },
          body: JSON.stringify({
            decision,
            rejectionReason: options.rejectionReason,
            additionalCategories: options.additionalCategories,
            clientId: clientIdRef.current,
          }),
        });
        if (isJsonResponse(res)) {
          const body = await res.json();
          if (!res.ok) {
            showToast('error', body?.error || 'Không thể xử lý duyệt văn bản.');
            return { ok: false, error: body?.error };
          }
          if (body?.data) {
            if (typeof body.version === 'number') serverVersionRef.current = body.version;
            dataRef.current = body.data as SchoolStateData;
            setData(body.data as SchoolStateData);
          }
          showToast(
            'success',
            decision === 'approve' ? 'Đã phê duyệt và phát hành thông báo!' : 'Đã từ chối duyệt thông báo.'
          );
          return { ok: true };
        }
      } catch {
        // Fallback below
      }
    }

    const nowIso = new Date().toISOString();
    commitStateUpdate((prev) => ({
      ...prev,
      announcements: prev.announcements.map((a) =>
        a.id === announcementId
          ? {
              ...a,
              additionalCategories: options.additionalCategories?.length ? options.additionalCategories : a.additionalCategories,
              status: decision === 'approve' ? 'published' : 'rejected',
              approvalStatus: decision === 'approve' ? 'approved' : 'rejected',
              approvedBy: decision === 'approve' ? currentUser.fullName : a.approvedBy,
              approvedAt: decision === 'approve' ? nowIso : a.approvedAt,
              rejectionReason: decision === 'reject' ? options.rejectionReason || 'Cần chỉnh sửa lại' : undefined,
              updatedAt: nowIso,
            }
          : a
      ),
    }));
    appendAudit(
      decision === 'approve' ? 'Duyệt & Phát hành văn bản' : 'Từ chối duyệt văn bản',
      'Trung tâm thông báo',
      `${decision === 'approve' ? 'Phê duyệt' : 'Từ chối duyệt'} thông báo ${announcementId}`
    );
    showToast('success', decision === 'approve' ? 'Đã phê duyệt và phát hành thông báo!' : 'Đã từ chối duyệt thông báo.');
    return { ok: true };
  };

  const recallAnnouncement: SchoolContextValue['recallAnnouncement'] = async (announcementId) => {
    if (!currentUser || (!permissions.isLeadership && !permissions.canApproveAnnouncement)) {
      const error = 'Bạn không có quyền thu hồi thông báo.';
      showToast('error', error);
      return { ok: false, error };
    }
    const activeTok = authTokenRef.current;
    if (activeTok && !isLocalSessionToken(activeTok)) {
      try {
        const res = await fetch(`/api/announcements/${encodeURIComponent(announcementId)}/recall`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${activeTok}` },
        });
        if (isJsonResponse(res)) {
          const body = await res.json();
          if (!res.ok) {
            showToast('error', body?.error || 'Không thể thu hồi thông báo.');
            return { ok: false, error: body?.error };
          }
          if (body?.data) {
            if (typeof body.version === 'number') serverVersionRef.current = body.version;
            dataRef.current = body.data as SchoolStateData;
            setData(body.data as SchoolStateData);
          }
          showToast('info', 'Đã thu hồi thông báo thành công.');
          return { ok: true };
        }
      } catch {}
    }

    const nowIso = new Date().toISOString();
    commitStateUpdate((prev) => ({
      ...prev,
      announcements: prev.announcements.map((a) =>
        a.id === announcementId
          ? { ...a, status: 'recalled', approvalStatus: 'recalled', recalledBy: currentUser.fullName, recalledAt: nowIso, updatedAt: nowIso }
          : a
      ),
    }));
    appendAudit('Thu hồi thông báo', 'Trung tâm thông báo', `Thu hồi thông báo ${announcementId}`);
    showToast('info', 'Đã thu hồi thông báo.');
    return { ok: true };
  };

  const deleteAnnouncement: SchoolContextValue['deleteAnnouncement'] = async (announcementId) => {
    if (!currentUser || !permissions.canDeleteRecords) {
      const error = 'Chỉ Ban giám hiệu / Quản trị viên mới có quyền xóa văn bản.';
      showToast('error', error);
      return { ok: false, error };
    }
    const activeTok = authTokenRef.current;
    if (activeTok && !isLocalSessionToken(activeTok)) {
      try {
        const res = await fetch(`/api/announcements/${encodeURIComponent(announcementId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${activeTok}` },
        });
        if (isJsonResponse(res)) {
          const body = await res.json();
          if (!res.ok) {
            showToast('error', body?.error || 'Không thể xóa văn bản.');
            return { ok: false, error: body?.error };
          }
          if (body?.data) {
            if (typeof body.version === 'number') serverVersionRef.current = body.version;
            dataRef.current = body.data as SchoolStateData;
            setData(body.data as SchoolStateData);
          }
          showToast('info', 'Đã chuyển lưu trữ / xóa văn bản.');
          return { ok: true };
        }
      } catch {}
    }
    commitStateUpdate((prev) => ({
      ...prev,
      announcements: prev.announcements.map((a) =>
        a.id === announcementId ? { ...a, status: 'archived', updatedAt: new Date().toISOString() } : a
      ),
    }));
    appendAudit('Xóa văn bản / thông báo', 'Trung tâm thông báo', `Xóa lưu trữ văn bản ${announcementId}`);
    showToast('info', 'Đã xóa văn bản.');
    return { ok: true };
  };

  const initializeOfficialStructure: SchoolContextValue['initializeOfficialStructure'] = async () => {
    if (!currentUser || (!permissions.isLeadership && !permissions.isAdmin)) {
      const error = 'Chỉ Ban giám hiệu / Quản trị viên mới được khởi tạo cấu trúc điểm trường & lớp học.';
      showToast('error', error);
      return { ok: false, addedCampuses: 0, addedClasses: 0, skippedClasses: 0, error };
    }
    const activeTok = authTokenRef.current;
    if (activeTok && !isLocalSessionToken(activeTok)) {
      try {
        const res = await fetch('/api/campuses/initialize-structure', {
          method: 'POST',
          headers: { Authorization: `Bearer ${activeTok}` },
        });
        if (isJsonResponse(res)) {
          const body = await res.json();
          if (!res.ok) {
            showToast('error', body?.error || 'Không thể khởi tạo cấu trúc.');
            return { ok: false, addedCampuses: 0, addedClasses: 0, skippedClasses: 0, error: body?.error };
          }
          if (body?.data) {
            if (typeof body.version === 'number') serverVersionRef.current = body.version;
            dataRef.current = body.data as SchoolStateData;
            setData(body.data as SchoolStateData);
          }
          showToast(
            'success',
            `Đã kiểm tra & khởi tạo cấu trúc: +${body.addedCampuses} điểm trường, +${body.addedClasses} lớp mới (bỏ qua ${body.skippedClasses} lớp đã có).`
          );
          return {
            ok: true,
            addedCampuses: body.addedCampuses || 0,
            addedClasses: body.addedClasses || 0,
            skippedClasses: body.skippedClasses || 0,
          };
        }
      } catch {}
    }

    const res = initializeOfficialCampusesAndClasses({
      existingCampuses: dataRef.current.campuses,
      existingClasses: dataRef.current.classes,
      schoolYear: selectedSchoolYear,
      actorUid: currentUser.uid,
    });
    commitStateUpdate((prev) => ({
      ...prev,
      campuses: res.campuses,
      classes: res.classes,
    }));
    appendAudit(
      'Khởi tạo cấu trúc Điểm trường & Lớp học',
      'Điểm trường & Lớp học',
      `Thêm mới ${res.addedCampuses} điểm trường, ${res.addedClasses} lớp (bỏ qua ${res.skippedClasses} lớp trùng).`
    );
    showToast(
      'success',
      `Đã kiểm tra & khởi tạo cấu trúc: +${res.addedCampuses} điểm trường, +${res.addedClasses} lớp mới (bỏ qua ${res.skippedClasses} lớp đã có).`
    );
    return {
      ok: true,
      addedCampuses: res.addedCampuses,
      addedClasses: res.addedClasses,
      skippedClasses: res.skippedClasses,
    };
  };

  const transferClass: SchoolContextValue['transferClass'] = async (classId, target) => {
    if (!currentUser || (!permissions.isLeadership && !permissions.isAdmin)) {
      const error = 'Chỉ Ban giám hiệu / Quản trị viên mới có quyền chuyển lớp giữa các khối hoặc điểm trường.';
      showToast('error', error);
      return { ok: false, error };
    }
    const cls = dataRef.current.classes.find((c) => c.id === classId);
    if (!cls) return { ok: false, error: 'Không tìm thấy lớp cần chuyển.' };
    const nextCampus = target.campusId
      ? dataRef.current.campuses.find((c) => c.id === target.campusId) || { id: cls.campusId, name: cls.campusName }
      : { id: cls.campusId, name: cls.campusName };
    const nextGrade = target.grade ?? cls.grade;
    const nextName = (target.name || cls.name).trim().toUpperCase();
    const dup = dataRef.current.classes.find(
      (c) => c.id !== classId && c.status !== 'archived' && c.name.trim().toUpperCase() === nextName
    );
    if (dup) {
      const error = `Tên lớp "${nextName}" đã tồn tại trong hệ thống.`;
      showToast('error', error);
      return { ok: false, error };
    }

    const nowIso = new Date().toISOString();
    commitStateUpdate((prev) => ({
      ...prev,
      classes: prev.classes.map((c) =>
        c.id === classId
          ? { ...c, name: nextName, grade: nextGrade, campusId: nextCampus.id, campusName: nextCampus.name }
          : c
      ),
      // Preserve ALL students and update their class/campus metadata cleanly without deleting any record!
      students: prev.students.map((st) =>
        st.classId === classId
          ? {
              ...st,
              className: nextName,
              grade: nextGrade,
              campusId: nextCampus.id,
              campusName: nextCampus.name,
              updatedAt: nowIso,
            }
          : st
      ),
    }));
    appendAudit(
      'Chuyển khối / điểm trường lớp học',
      'Lớp học & Học sinh',
      `Chuyển lớp ${cls.name} (${cls.campusName}, Khối ${cls.grade}) → ${nextName} (${nextCampus.name}, Khối ${nextGrade}). Toàn bộ hồ sơ học sinh được giữ nguyên.`
    );
    showToast('success', `Đã chuyển lớp ${cls.name} → ${nextName} (${nextCampus.name}) mà không mất dữ liệu học sinh.`);
    return { ok: true };
  };

  const transferStudent: SchoolContextValue['transferStudent'] = async (studentId, options) => {
    if (!currentUser) return { ok: false, error: 'Vui lòng đăng nhập.' };
    const st = dataRef.current.students.find((s) => s.id === studentId);
    if (!st) return { ok: false, error: 'Không tìm thấy hồ sơ học sinh.' };
    const currentCls = dataRef.current.classes.find((c) => c.id === st.classId);
    if (currentCls && !canUserEditClassRoster(currentUser, currentCls) && !permissions.isLeadership) {
      const error = 'Bạn không có quyền chuyển lớp/chuyển trường cho học sinh này.';
      showToast('error', error);
      return { ok: false, error };
    }

    const nowIso = new Date().toISOString();
    const reason = options.reason.trim() || 'Điều chỉnh theo yêu cầu phụ huynh / nhà trường';

    if (options.type === 'transfer_school') {
      const dest = (options.destinationSchool || '').trim() || 'Trường tiểu học khác';
      const rec: StudentTransferRecord = {
        id: makeId('trf'),
        type: 'transfer_school',
        fromClassId: st.classId,
        fromClassName: st.className,
        fromCampusId: st.campusId,
        fromCampusName: st.campusName,
        destinationSchool: dest,
        reason,
        performedBy: currentUser.fullName,
        performedByUid: currentUser.uid,
        performedAt: nowIso,
      };
      commitStateUpdate((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === studentId
            ? {
                ...s,
                studyStatus: 'Chuyển đi',
                transferHistory: [rec, ...(s.transferHistory || [])],
                updatedAt: nowIso,
              }
            : s
        ),
      }));
      appendAudit(
        'Chuyển trường học sinh',
        'Học sinh',
        `Học sinh ${st.studentCode} – ${st.fullName} (Lớp ${st.className}) chuyển đến ${dest}. Lý do: ${reason}`
      );
      showToast('success', `Đã ghi nhận chuyển trường cho học sinh ${st.fullName} và lưu lịch sử.`);
      return { ok: true };
    }

    const targetCls = dataRef.current.classes.find((c) => c.id === options.targetClassId);
    if (!targetCls) {
      const error = 'Vui lòng chọn lớp đích hợp lệ.';
      showToast('error', error);
      return { ok: false, error };
    }

    const rec: StudentTransferRecord = {
      id: makeId('trf'),
      type: targetCls.campusId !== st.campusId ? 'transfer_campus' : 'transfer_class',
      fromClassId: st.classId,
      fromClassName: st.className,
      toClassId: targetCls.id,
      toClassName: targetCls.name,
      fromCampusId: st.campusId,
      fromCampusName: st.campusName,
      toCampusId: targetCls.campusId,
      toCampusName: targetCls.campusName,
      reason,
      performedBy: currentUser.fullName,
      performedByUid: currentUser.uid,
      performedAt: nowIso,
    };

    commitStateUpdate((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === studentId
          ? {
              ...s,
              classId: targetCls.id,
              className: targetCls.name,
              grade: targetCls.grade,
              campusId: targetCls.campusId,
              campusName: targetCls.campusName,
              transferHistory: [rec, ...(s.transferHistory || [])],
              updatedAt: nowIso,
            }
          : s
      ),
    }));
    appendAudit(
      rec.type === 'transfer_campus' ? 'Chuyển điểm trường học sinh' : 'Chuyển lớp học sinh',
      'Học sinh',
      `${st.studentCode} – ${st.fullName}: Lớp ${st.className} (${st.campusName}) → Lớp ${targetCls.name} (${targetCls.campusName}). Lý do: ${reason}`
    );
    showToast('success', `Đã chuyển ${st.fullName} sang lớp ${targetCls.name} (${targetCls.campusName}) và lưu lịch sử.`);
    return { ok: true };
  };

  const softDeleteStudent: SchoolContextValue['softDeleteStudent'] = async (studentId, reason = '') => {
    if (!currentUser) return { ok: false, error: 'Vui lòng đăng nhập.' };
    const st = dataRef.current.students.find((s) => s.id === studentId);
    if (!st) return { ok: false, error: 'Không tìm thấy hồ sơ học sinh.' };
    const cls = dataRef.current.classes.find((c) => c.id === st.classId);
    if (cls && !canUserEditClassRoster(currentUser, cls) && !permissions.canDeleteRecords) {
      const error = 'Bạn không có quyền ngừng theo dõi / xóa hồ sơ học sinh này.';
      showToast('error', error);
      return { ok: false, error };
    }
    const nowIso = new Date().toISOString();
    const cleanReason = reason.trim() || 'Ngừng theo dõi theo yêu cầu quản lý';
    const rec: StudentTransferRecord = {
      id: makeId('trf'),
      type: 'soft_delete',
      fromClassId: st.classId,
      fromClassName: st.className,
      fromCampusId: st.campusId,
      fromCampusName: st.campusName,
      reason: cleanReason,
      performedBy: currentUser.fullName,
      performedByUid: currentUser.uid,
      performedAt: nowIso,
    };
    commitStateUpdate((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === studentId
          ? {
              ...s,
              status: 'deleted',
              studyStatus: 'Ngừng theo dõi',
              deletedAt: nowIso,
              deletedBy: currentUser.fullName,
              deleteReason: cleanReason,
              transferHistory: [rec, ...(s.transferHistory || [])],
              updatedAt: nowIso,
            }
          : s
      ),
    }));
    appendAudit(
      'Ngừng theo dõi / Xóa mềm học sinh',
      'Học sinh',
      `Chuyển hồ sơ ${st.studentCode} – ${st.fullName} (Lớp ${st.className}) vào mục lưu trữ đã xóa (có thể khôi phục). Lý do: ${cleanReason}`
    );
    showToast('info', `Đã chuyển ${st.fullName} vào mục Hồ sơ đã xóa (có thể khôi phục).`);
    return { ok: true };
  };

  const restoreStudent: SchoolContextValue['restoreStudent'] = async (studentId) => {
    if (!currentUser || !permissions.canRestoreDeletedStudents) {
      const error = 'Chỉ Ban giám hiệu / Quản trị viên mới có quyền khôi phục hồ sơ học sinh đã xóa.';
      showToast('error', error);
      return { ok: false, error };
    }
    const st = dataRef.current.students.find((s) => s.id === studentId);
    if (!st) return { ok: false, error: 'Không tìm thấy hồ sơ học sinh.' };
    const nowIso = new Date().toISOString();
    const rec: StudentTransferRecord = {
      id: makeId('trf'),
      type: 'restore',
      toClassId: st.classId,
      toClassName: st.className,
      toCampusId: st.campusId,
      toCampusName: st.campusName,
      reason: 'Khôi phục hồ sơ học sinh theo quy trình quản trị',
      performedBy: currentUser.fullName,
      performedByUid: currentUser.uid,
      performedAt: nowIso,
    };
    commitStateUpdate((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === studentId
          ? {
              ...s,
              status: 'active',
              studyStatus: 'Đang học',
              deletedAt: undefined,
              deletedBy: undefined,
              deleteReason: undefined,
              transferHistory: [rec, ...(s.transferHistory || [])],
              updatedAt: nowIso,
            }
          : s
      ),
    }));
    appendAudit('Khôi phục hồ sơ học sinh', 'Học sinh', `Khôi phục hồ sơ ${st.studentCode} – ${st.fullName} về lớp ${st.className}.`);
    showToast('success', `Đã khôi phục hồ sơ học sinh ${st.fullName} về lớp ${st.className}!`);
    return { ok: true };
  };

  const syncStudentsFromExternal: SchoolContextValue['syncStudentsFromExternal'] = async (
    items,
    sourceName
  ) => {
    if (!currentUser || (!permissions.isLeadership && !permissions.isAdmin)) {
      const error = 'Chỉ Ban giám hiệu / Quản trị viên mới có quyền đồng bộ học sinh từ Database/API ngoài.';
      showToast('error', error);
      return { ok: false, added: 0, skipped: 0, error };
    }
    const activeTok = authTokenRef.current;
    if (activeTok && !isLocalSessionToken(activeTok)) {
      try {
        const res = await fetch('/api/students/sync-external', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeTok}`,
          },
          body: JSON.stringify({ students: items, sourceName }),
        });
        if (isJsonResponse(res)) {
          const body = await res.json();
          if (!res.ok) {
            showToast('error', body?.error || 'Không thể đồng bộ từ hệ thống ngoài.');
            return { ok: false, added: 0, skipped: 0, error: body?.error };
          }
          if (body?.data) {
            if (typeof body.version === 'number') serverVersionRef.current = body.version;
            dataRef.current = body.data as SchoolStateData;
            setData(body.data as SchoolStateData);
          }
          showToast('success', `Đồng bộ ${sourceName}: thêm mới ${body.added} học sinh (bỏ qua ${body.skipped} trùng).`);
          return { ok: true, added: body.added || 0, skipped: body.skipped || 0 };
        }
      } catch {}
    }

    const mapped = items
      .map((raw) => {
        const clsName = String(raw.className || '').trim().toUpperCase();
        const targetClass =
          dataRef.current.classes.find((c) => c.name.trim().toUpperCase() === clsName) || dataRef.current.classes[0];
        if (!targetClass || !String(raw.fullName || '').trim()) return null;
        const code = String(raw.studentCode || makeId('HS')).trim().toUpperCase();
        const dob = String(raw.dob || '2019-01-01');
        const creds = generateStudentCredentials(code, dob);
        return {
          studentCode: code,
          fullName: String(raw.fullName).trim(),
          dob,
          gender: (raw.gender === 'Nữ' ? 'Nữ' : 'Nam') as 'Nam' | 'Nữ',
          ethnicity: String(raw.ethnicity || 'Kinh'),
          address: String(raw.address || 'Phường Hoài Nhơn, Tỉnh Gia Lai'),
          parentName: String(raw.parentName || ''),
          parentPhone: String(raw.parentPhone || ''),
          classId: targetClass.id,
          className: targetClass.name,
          grade: targetClass.grade,
          campusId: targetClass.campusId,
          campusName: targetClass.campusName,
          schoolYear: selectedSchoolYear,
          studyStatus: 'Đang học' as Student['studyStatus'],
          isDisability: Boolean(raw.isDisability),
          isPolicyStudent: Boolean(raw.isPolicyStudent),
          accountUsername: creds.accountUsername,
          accountPassword: creds.accountPassword,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const imported = await importStudentsBulk(mapped);
    return { ok: !imported.error, added: imported.added, skipped: imported.skipped, error: imported.error };
  };

  const createEquipmentReport: SchoolContextValue['createEquipmentReport'] = async (input) => {
    if (!currentUser) {
      const error = 'Vui lòng đăng nhập để gửi báo cáo thiết bị hư hỏng.';
      showToast('error', error);
      return { ok: false, error };
    }
    const activeTok = authTokenRef.current;
    if (activeTok && !isLocalSessionToken(activeTok)) {
      try {
        const res = await fetch('/api/equipment-reports', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeTok}`,
          },
          body: JSON.stringify({ ...input, clientId: clientIdRef.current }),
        });
        if (isJsonResponse(res)) {
          const body = await res.json();
          if (!res.ok) {
            showToast('error', body?.error || 'Không thể gửi báo cáo hư hỏng.');
            return { ok: false, error: body?.error };
          }
          if (body?.data) {
            if (typeof body.version === 'number') serverVersionRef.current = body.version;
            dataRef.current = body.data as SchoolStateData;
            setData(body.data as SchoolStateData);
          }
          showToast('success', `Đã gửi phiếu báo hỏng ${body.report?.reportCode} và thông báo tới BGH & Tổ Văn phòng.`);
          return { ok: true, report: body.report };
        }
      } catch {}
    }

    const campus = dataRef.current.campuses.find((c) => c.id === input.campusId) || dataRef.current.campuses[0];
    const nowIso = new Date().toISOString();
    const reportCode = `BH-${new Date().getFullYear()}-${String((dataRef.current.equipmentReports || []).length + 1).padStart(3, '0')}`;
    const report: EquipmentDefectReport = {
      id: makeId('eqr'),
      reportCode,
      equipmentName: input.equipmentName.trim(),
      campusId: campus.id,
      campusName: campus.name,
      roomOrClass: input.roomOrClass.trim() || 'Chưa ghi phòng',
      description: input.description.trim(),
      evidenceImageUrl: input.evidenceBase64 || undefined,
      evidenceFileName: input.evidenceFileName,
      reportedDate: input.reportedDate || nowIso.slice(0, 10),
      priority: input.priority,
      reportStatus: 'Mới báo hỏng',
      reportedByUid: currentUser.uid,
      reportedByName: currentUser.fullName,
      assignedDepartment: 'Tổ Văn phòng & Ban giám hiệu',
      notifiedRoles: ['Admin', 'Ban giám hiệu', 'Văn thư / Thiết bị'],
      statusHistory: [
        {
          id: makeId('eqh'),
          status: 'Mới báo hỏng',
          updatedByUid: currentUser.uid,
          updatedByName: currentUser.fullName,
          updatedAt: nowIso,
          note: 'Gửi báo cáo thiết bị hư hỏng',
        },
      ],
      schoolYear: selectedSchoolYear,
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
      createdAt: nowIso,
    };
    commitStateUpdate((prev) => ({
      ...prev,
      equipmentReports: [report, ...(prev.equipmentReports || [])],
    }));
    appendAudit('Báo cáo thiết bị hư hỏng', 'Cơ sở vật chất', `Báo hỏng ${reportCode}: ${report.equipmentName} tại ${campus.name} (${report.roomOrClass})`);
    showToast('success', `Đã gửi phiếu báo hỏng ${reportCode} và thông báo tới BGH & Tổ Văn phòng.`);
    return { ok: true, report };
  };

  const updateEquipmentReportStatus: SchoolContextValue['updateEquipmentReportStatus'] = async (
    reportId,
    reportStatus,
    note
  ) => {
    if (!currentUser || (!permissions.canManageAssets && !permissions.isLeadership)) {
      const error = 'Chỉ bộ phận phụ trách CSVC hoặc Ban giám hiệu mới được cập nhật trạng thái sửa chữa.';
      showToast('error', error);
      return { ok: false, error };
    }
    const activeTok = authTokenRef.current;
    if (activeTok && !isLocalSessionToken(activeTok)) {
      try {
        const res = await fetch(`/api/equipment-reports/${encodeURIComponent(reportId)}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeTok}`,
          },
          body: JSON.stringify({ reportStatus, note, clientId: clientIdRef.current }),
        });
        if (isJsonResponse(res)) {
          const body = await res.json();
          if (!res.ok) {
            showToast('error', body?.error || 'Không thể cập nhật trạng thái sửa chữa.');
            return { ok: false, error: body?.error };
          }
          if (body?.data) {
            if (typeof body.version === 'number') serverVersionRef.current = body.version;
            dataRef.current = body.data as SchoolStateData;
            setData(body.data as SchoolStateData);
          }
          showToast('success', `Đã cập nhật trạng thái phiếu thành "${reportStatus}".`);
          return { ok: true };
        }
      } catch {}
    }

    const nowIso = new Date().toISOString();
    commitStateUpdate((prev) => ({
      ...prev,
      equipmentReports: (prev.equipmentReports || []).map((r) =>
        r.id === reportId
          ? {
              ...r,
              reportStatus,
              updatedAt: nowIso,
              statusHistory: [
                ...(r.statusHistory || []),
                {
                  id: makeId('eqh'),
                  status: reportStatus,
                  updatedByUid: currentUser.uid,
                  updatedByName: currentUser.fullName,
                  updatedAt: nowIso,
                  note,
                },
              ],
            }
          : r
      ),
    }));
    appendAudit('Cập nhật tình trạng sửa chữa thiết bị', 'Cơ sở vật chất', `Chuyển phiếu ${reportId} sang trạng thái "${reportStatus}"`);
    showToast('success', `Đã cập nhật trạng thái thành "${reportStatus}".`);
    return { ok: true };
  };

  const fetchBackupStatus: SchoolContextValue['fetchBackupStatus'] = useCallback(async () => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      return {
        ok: false,
        retentionDays: 30,
        autoDailyEnabled: true,
        lastBackupAt: null,
        lastBackupStatus: 'none',
        snapshots: [],
        error: 'Chức năng sao lưu độc lập trên máy chủ yêu cầu kết nối Backend API (server.ts). Bạn vẫn có thể dùng Xuất/Phục hồi JSON thủ công bên dưới.',
      };
    }
    try {
      const res = await fetch('/api/backups', {
        headers: { Authorization: `Bearer ${activeTok}` },
      });
      if (!isJsonResponse(res)) {
        return { ok: false, retentionDays: 30, autoDailyEnabled: true, lastBackupAt: null, lastBackupStatus: 'none', snapshots: [], error: 'Không kết nối được API sao lưu.' };
      }
      const body = await res.json();
      if (!res.ok) {
        return { ok: false, retentionDays: 30, autoDailyEnabled: true, lastBackupAt: null, lastBackupStatus: 'none', snapshots: [], error: body?.error };
      }
      return {
        ok: true,
        retentionDays: body.retentionDays ?? 30,
        autoDailyEnabled: body.autoDailyEnabled !== false,
        lastBackupAt: body.lastBackupAt || null,
        lastBackupStatus: body.lastBackupStatus || 'none',
        snapshots: Array.isArray(body.snapshots) ? body.snapshots : [],
      };
    } catch {
      return { ok: false, retentionDays: 30, autoDailyEnabled: true, lastBackupAt: null, lastBackupStatus: 'none', snapshots: [], error: 'Lỗi kết nối máy chủ sao lưu.' };
    }
  }, []);

  const createManualBackup: SchoolContextValue['createManualBackup'] = async (note) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      const error = 'Vui lòng kết nối máy chủ Backend để tạo bản sao lưu độc lập.';
      showToast('error', error);
      return { ok: false, error };
    }
    try {
      const res = await fetch('/api/backups/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeTok}`,
        },
        body: JSON.stringify({ note }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Tạo bản sao lưu thất bại.');
        return { ok: false, error: body?.error };
      }
      showToast('success', `Đã tạo bản sao lưu độc lập ${body.snapshot?.id} thành công!`);
      return { ok: true, snapshot: body.snapshot };
    } catch {
      const error = 'Không thể kết nối máy chủ sao lưu.';
      showToast('error', error);
      return { ok: false, error };
    }
  };

  const updateBackupSettings: SchoolContextValue['updateBackupSettings'] = async (settings) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Chưa kết nối máy chủ Backend.' };
    try {
      const res = await fetch('/api/backups/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify(settings),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể cập nhật chính sách sao lưu.');
        return { ok: false, error: body?.error };
      }
      showToast('success', 'Đã cập nhật chính sách sao lưu tự động.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const previewBackupRestore: SchoolContextValue['previewBackupRestore'] = async (backupId) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Chưa kết nối máy chủ Backend.' };
    try {
      const res = await fetch(`/api/backups/${encodeURIComponent(backupId)}/preview`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeTok}` },
      });
      const body = await res.json();
      if (!res.ok) return { ok: false, error: body?.error || 'Không thể kiểm tra bản sao lưu.' };
      return body;
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const executeBackupRestore: SchoolContextValue['executeBackupRestore'] = async (
    backupId,
    restoreScopes
  ) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Chưa kết nối máy chủ Backend.' };
    try {
      const res = await fetch(`/api/backups/${encodeURIComponent(backupId)}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify({
          confirmed: true,
          restoreScopes: restoreScopes && restoreScopes.length > 0 ? restoreScopes : ['all'],
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Phục hồi thất bại.');
        return { ok: false, error: body?.error };
      }
      if (body?.data) {
        if (typeof body.version === 'number') serverVersionRef.current = body.version;
        dataRef.current = body.data as SchoolStateData;
        setData(body.data as SchoolStateData);
      }
      showToast(
        'success',
        `Đã phục hồi thành công từ ${backupId}! Bản dự phòng an toàn: ${body.safetyBackupId}.`
      );
      return { ok: true, safetyBackupId: body.safetyBackupId };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ khi phục hồi.' };
    }
  };

  const deleteBackupSnapshot: SchoolContextValue['deleteBackupSnapshot'] = async (backupId) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Chưa kết nối máy chủ Backend.' };
    try {
      const res = await fetch(`/api/backups/${encodeURIComponent(backupId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${activeTok}` },
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể xóa bản sao lưu.');
        return { ok: false, error: body?.error };
      }
      showToast('info', `Đã xóa bản sao lưu cũ ${backupId}.`);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const fetchServerAuditLogs: SchoolContextValue['fetchServerAuditLogs'] = useCallback(async (filters = {}) => {
    const activeTok = authTokenRef.current;
    if (activeTok && !isLocalSessionToken(activeTok)) {
      try {
        const qs = new URLSearchParams();
        if (filters.actor) qs.set('actor', filters.actor);
        if (filters.department && filters.department !== 'ALL') qs.set('department', filters.department);
        if (filters.actionType && filters.actionType !== 'ALL') qs.set('actionType', filters.actionType);
        if (filters.dateFrom) qs.set('dateFrom', filters.dateFrom);
        if (filters.dateTo) qs.set('dateTo', filters.dateTo);
        if (filters.search) qs.set('search', filters.search);
        const res = await fetch(`/api/audit-logs?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${activeTok}` },
        });
        if (isJsonResponse(res)) {
          const body = await res.json();
          if (res.ok && Array.isArray(body.logs)) {
            return {
              ok: true,
              logs: body.logs as AuditLog[],
              total: body.total ?? body.logs.length,
              integrity: body.integrity,
            };
          }
          return { ok: false, logs: [], total: 0, error: body?.error };
        }
      } catch {}
    }

    const fallback = dataRef.current.auditLogs || [];
    return { ok: true, logs: fallback, total: fallback.length };
  }, []);

  const setupTwoFactor: SchoolContextValue['setupTwoFactor'] = async () => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Cần kết nối máy chủ.' };
    try {
      const res = await fetch('/api/auth/2fa/setup', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeTok}` },
      });
      const body = await res.json();
      if (!res.ok) return { ok: false, error: body?.error || 'Không thể khởi tạo 2FA.' };
      return { ok: true, secret: body.secret, otpauthUrl: body.otpauthUrl };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const verifyEnableTwoFactor: SchoolContextValue['verifyEnableTwoFactor'] = async (code) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Cần kết nối máy chủ.' };
    try {
      const res = await fetch('/api/auth/2fa/verify-enable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify({ code }),
      });
      const body = await res.json();
      if (!res.ok) return { ok: false, error: body?.error || 'Mã xác thực không hợp lệ.' };
      setTwoFactorEnabled(true);
      showToast('success', 'Đã kích hoạt bảo mật xác thực hai lớp (2FA) thành công!');
      return { ok: true, recoveryCodes: body.recoveryCodes };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const disableTwoFactor: SchoolContextValue['disableTwoFactor'] = async (currentPassword) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Cần kết nối máy chủ.' };
    try {
      const res = await fetch('/api/auth/2fa/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify({ currentPassword }),
      });
      const body = await res.json();
      if (!res.ok) return { ok: false, error: body?.error || 'Không thể tắt 2FA.' };
      setTwoFactorEnabled(false);
      showToast('info', 'Đã tắt xác thực hai lớp (2FA).');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const fetchActiveSessions: SchoolContextValue['fetchActiveSessions'] = useCallback(async () => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, sessions: [] };
    try {
      const res = await fetch('/api/auth/sessions', {
        headers: { Authorization: `Bearer ${activeTok}` },
      });
      const body = await res.json();
      if (!res.ok) return { ok: false, sessions: [], error: body?.error };
      return { ok: true, sessions: (body.sessions || []) as ActiveSessionInfo[] };
    } catch {
      return { ok: false, sessions: [], error: 'Lỗi kết nối máy chủ.' };
    }
  }, []);

  const revokeSession: SchoolContextValue['revokeSession'] = async (sid) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Cần kết nối máy chủ.' };
    try {
      const res = await fetch(`/api/auth/sessions/${encodeURIComponent(sid)}/revoke`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeTok}` },
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể thu hồi phiên đăng nhập.');
        return { ok: false, error: body?.error };
      }
      showToast('success', 'Đã thu hồi phiên đăng nhập ngay lập tức.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const setUserAccountStatus: SchoolContextValue['setUserAccountStatus'] = async (
    targetUid,
    status,
    reason
  ) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      return { ok: false, error: 'Cần đăng nhập máy chủ để khóa/mở khóa tài khoản.' };
    }
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(targetUid)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify({ status, reason, clientId: clientIdRef.current }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể thay đổi trạng thái tài khoản.');
        return { ok: false, error: body?.error };
      }
      if (body?.data) {
        if (typeof body.version === 'number') serverVersionRef.current = body.version;
        dataRef.current = body.data as SchoolStateData;
        setData(body.data as SchoolStateData);
      }
      showToast(
        'success',
        status === 'inactive'
          ? 'Đã khóa tài khoản và thu hồi toàn bộ phiên đăng nhập cũ.'
          : 'Đã mở khóa tài khoản thành công.'
      );
      return { ok: true };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const updateUserPermissionsMatrix: SchoolContextValue['updateUserPermissionsMatrix'] = async (
    targetUid,
    payload
  ) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      await updateUserRoles(targetUid, payload.roles, payload.isPartyMember);
      return { ok: true };
    }
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(targetUid)}/permissions`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify({ ...payload, clientId: clientIdRef.current }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể cập nhật phân quyền chi tiết.');
        return { ok: false, error: body?.error };
      }
      if (body?.data) {
        if (typeof body.version === 'number') serverVersionRef.current = body.version;
        dataRef.current = body.data as SchoolStateData;
        setData(body.data as SchoolStateData);
      }
      showToast('success', 'Đã lưu phân quyền chi tiết & ghi nhật ký kiểm toán.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const fetchSystemStatus: SchoolContextValue['fetchSystemStatus'] = useCallback(async () => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false };
    try {
      const res = await fetch('/api/admin/system-status', {
        headers: { Authorization: `Bearer ${activeTok}` },
      });
      const body = await res.json();
      if (!res.ok) return { ok: false, error: body?.error };
      return body;
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  }, []);

  const recordAuditExport: SchoolContextValue['recordAuditExport'] = async (rowCount) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return;
    fetch('/api/audit-logs/export-recorded', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
      body: JSON.stringify({ rowCount }),
    }).catch(() => {});
  };

  const readGoogleSheet: SchoolContextValue['readGoogleSheet'] = async (payload) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      return { ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để kết nối Google Sheets.' };
    }
    try {
      const res = await fetch('/api/google-sheets/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleUnauthorizedResponse();
        return { ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
      }
      const body = await res.json();
      if (!res.ok) return { ok: false, error: body?.error || 'Không thể đọc dữ liệu từ Google Sheets.' };
      return body;
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ khi đọc Google Sheets.' };
    }
  };

  const updateHomeroomAssignment: SchoolContextValue['updateHomeroomAssignment'] = async (classId, payload) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      return { ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để cập nhật phân công chủ nhiệm.' };
    }
    try {
      const res = await fetch(`/api/homeroom/classes/${encodeURIComponent(classId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleUnauthorizedResponse();
        return { ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
      }
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể cập nhật phân công chủ nhiệm.');
        return { ok: false, error: body?.error };
      }
      if (body?.data) {
        dataRef.current = body.data;
        setData(body.data);
      }
      if (typeof body?.version === 'number') serverVersionRef.current = body.version;
      showToast('success', 'Đã cập nhật phân công giáo viên chủ nhiệm & lưu lịch sử năm học.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const importHomeroomAssignments: SchoolContextValue['importHomeroomAssignments'] = async (payload) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      return { ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để nhập phân công chủ nhiệm.' };
    }
    try {
      const res = await fetch('/api/homeroom/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleUnauthorizedResponse();
        return { ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
      }
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể nhập phân công chủ nhiệm.');
        return { ok: false, error: body?.error };
      }
      if (body?.data) {
        dataRef.current = body.data;
        setData(body.data);
      }
      if (typeof body?.version === 'number') serverVersionRef.current = body.version;
      showToast(
        'success',
        `Đã nhập phân công GVCN: tạo mới ${body.summary?.createdCount || 0}, cập nhật ${body.summary?.updatedCount || 0}, bỏ qua ${body.summary?.skippedCount || 0}.`
      );
      return body;
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ khi nhập phân công GVCN.' };
    }
  };

  const importStudentsControlled: SchoolContextValue['importStudentsControlled'] = async (payload) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      return { ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để nhập danh sách học sinh.' };
    }
    try {
      const res = await fetch('/api/students/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleUnauthorizedResponse();
        return { ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
      }
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể nhập danh sách học sinh.');
        return { ok: false, error: body?.error };
      }
      if (body?.data) {
        dataRef.current = body.data;
        setData(body.data);
      }
      if (typeof body?.version === 'number') serverVersionRef.current = body.version;
      showToast(
        'success',
        `Nhập học sinh thành công: thêm ${body.summary?.addedCount || 0}, cập nhật ${body.summary?.updatedCount || 0}, bỏ qua ${body.summary?.skippedCount || 0}.`
      );
      return body;
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ khi nhập danh sách học sinh.' };
    }
  };

  const fetchLearningMaterials: SchoolContextValue['fetchLearningMaterials'] = useCallback(
    async (includeArchived = false) => {
      const activeTok = authTokenRef.current;
      if (!activeTok || isLocalSessionToken(activeTok)) {
        return { ok: false, materials: [], categories: [], error: 'Vui lòng đăng nhập để truy cập Kho học liệu.' };
      }
      try {
        const res = await fetch(`/api/learning-materials?includeArchived=${includeArchived ? '1' : '0'}`, {
          headers: { Authorization: `Bearer ${activeTok}` },
        });
        const body = await res.json();
        if (!res.ok) return { ok: false, materials: [], categories: [], error: body?.error };
        return body;
      } catch {
        return { ok: false, materials: [], categories: [], error: 'Lỗi kết nối máy chủ.' };
      }
    },
    []
  );

  const uploadLearningMaterial: SchoolContextValue['uploadLearningMaterial'] = async (payload) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      return { ok: false, error: 'Vui lòng đăng nhập để đăng tải học liệu.' };
    }
    try {
      const res = await fetch('/api/learning-materials/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) {
        if (res.status !== 409) showToast('error', body?.error || 'Không thể đăng tải học liệu.');
        return { ok: false, duplicateOf: body?.duplicateOf, error: body?.error };
      }
      showToast('success', `Đã đăng tải học liệu "${body.material?.title}" thành công.`);
      return body;
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ khi tải lên học liệu.' };
    }
  };

  const updateLearningMaterial: SchoolContextValue['updateLearningMaterial'] = async (id, payload) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      return { ok: false, error: 'Vui lòng đăng nhập.' };
    }
    try {
      const res = await fetch(`/api/learning-materials/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể cập nhật học liệu.');
        return { ok: false, error: body?.error };
      }
      showToast('success', 'Đã cập nhật học liệu & lưu lịch sử phiên bản.');
      return body;
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const archiveLearningMaterial: SchoolContextValue['archiveLearningMaterial'] = async (id, reason) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Vui lòng đăng nhập.' };
    try {
      const res = await fetch(`/api/learning-materials/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify({ reason }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể xóa học liệu.');
        return { ok: false, error: body?.error };
      }
      showToast('info', 'Đã chuyển học liệu vào Thùng rác (có thể phục hồi).');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const restoreLearningMaterial: SchoolContextValue['restoreLearningMaterial'] = async (id) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Vui lòng đăng nhập.' };
    try {
      const res = await fetch(`/api/learning-materials/${encodeURIComponent(id)}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể phục hồi học liệu.');
        return { ok: false, error: body?.error };
      }
      showToast('success', 'Đã phục hồi học liệu thành công.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const updateLearningCategories: SchoolContextValue['updateLearningCategories'] = async (categories) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Vui lòng đăng nhập.' };
    try {
      const res = await fetch('/api/learning-materials/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify({ categories }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể cập nhật danh mục.');
        return { ok: false, error: body?.error };
      }
      showToast('success', 'Đã cập nhật danh mục Kho học liệu nội bộ.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  const fetchDemoAuditReport: SchoolContextValue['fetchDemoAuditReport'] = useCallback(async () => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) {
      return { ok: false, items: [], error: 'Vui lòng đăng nhập SUPER ADMIN.' };
    }
    try {
      const res = await fetch('/api/admin/demo-audit', {
        headers: { Authorization: `Bearer ${activeTok}` },
      });
      const body = await res.json();
      if (!res.ok) return { ok: false, items: [], error: body?.error };
      return body;
    } catch {
      return { ok: false, items: [], error: 'Lỗi kết nối máy chủ.' };
    }
  }, []);

  const deactivateDemoAccounts: SchoolContextValue['deactivateDemoAccounts'] = async (uids, reason) => {
    const activeTok = authTokenRef.current;
    if (!activeTok || isLocalSessionToken(activeTok)) return { ok: false, error: 'Vui lòng đăng nhập SUPER ADMIN.' };
    try {
      const res = await fetch('/api/admin/demo-audit/deactivate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeTok}` },
        body: JSON.stringify({ uids, reason }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast('error', body?.error || 'Không thể vô hiệu hóa tài khoản demo.');
        return { ok: false, error: body?.error };
      }
      if (body?.data) {
        dataRef.current = body.data;
        setData(body.data);
      }
      if (typeof body?.version === 'number') serverVersionRef.current = body.version;
      showToast(
        'success',
        `Đã vô hiệu hóa mềm ${body.deactivatedCount} tài khoản demo (sao lưu an toàn ${body.safetyBackupId}, giữ nguyên lịch sử).`
      );
      return body;
    } catch {
      return { ok: false, error: 'Lỗi kết nối máy chủ.' };
    }
  };

  return (
    <SchoolContext.Provider
      value={{
        authReady,
        firebaseUser,
        currentUser,
        permissions,
        partyPermissions,
        isPreviewSession,
        syncStatus,
        syncLabel,
        lastSyncedAt,
        activeModule,
        setActiveModule,
        adminTab,
        setAdminTab,
        openAdminTab,
        documentsTab,
        setDocumentsTab,
        documentsScope,
        setDocumentsScope,
        openDocumentsTab,
        utilitiesTab,
        setUtilitiesTab,
        openUtilitiesTab,
        partyTab,
        setPartyTab,
        openPartyTab,
        galleryCategory,
        setGalleryCategory,
        openGalleryCategory,
        tasksScopeFilter,
        setTasksScopeFilter,
        openTasksWithScope,
        assetsConditionFilter,
        setAssetsConditionFilter,
        openAssetsWithFilter,
        announcementListCategory,
        setAnnouncementListCategory,
        showChangePasswordModal,
        setShowChangePasswordModal,
        selectedSchoolYear,
        setSelectedSchoolYear,
        data,
        toast,
        showToast,
        clearToast: () => setToast(null),
        authToken,
        mustChangePassword,
        twoFactorEnabled,
        loginWithGoogle,
        loginWithCredentials,
        setupTwoFactor,
        verifyEnableTwoFactor,
        disableTwoFactor,
        fetchActiveSessions,
        revokeSession,
        setUserAccountStatus,
        updateUserPermissionsMatrix,
        fetchSystemStatus,
        recordAuditExport,
        readGoogleSheet,
        updateHomeroomAssignment,
        importHomeroomAssignments,
        importStudentsControlled,
        fetchLearningMaterials,
        uploadLearningMaterial,
        updateLearningMaterial,
        archiveLearningMaterial,
        restoreLearningMaterial,
        updateLearningCategories,
        fetchDemoAuditReport,
        deactivateDemoAccounts,
        changePassword,
        adminResetUserPassword,
        enterPreviewMode,
        switchPreviewAccount,
        logout,
        confirmReadAnnouncement,
        markAnnouncementReadOnOpen,
        approveAnnouncement,
        recallAnnouncement,
        deleteAnnouncement,
        getProtectedFileUrl,
        publishAnnouncement,
        publishDispatchAnnouncement,
        updateAnnouncementVersion,
        sendAnnouncementReminder,
        addStudent,
        updateStudent,
        deleteStudent,
        transferStudent,
        softDeleteStudent,
        restoreStudent,
        syncStudentsFromExternal,
        importStudentsBulk,
        addClass,
        updateClass,
        deleteClass,
        transferClass,
        initializeOfficialStructure,
        toggleClassLock,
        upsertStudentWeeklyRecord,
        addStaff,
        updateStaff,
        deleteStaff,
        importStaffBulk,
        loadStaffFromDatabase,
        pushStaffToDatabase,
        addProfessionalPlan,
        addTeamMeeting,
        addPartyBranch,
        addPartyMember,
        addPartyMeeting,
        setStaffPartyStatus,
        updatePartyCommittee,
        createPartyBranch,
        updatePartyBranch,
        updatePartyMemberProfile,
        recordPartyTransfer,
        recordPartyEvent,
        revealPartyMemberCccd,
        fetchPartyExportCccdMap,
        uploadPartyAttachment,
        addTask,
        updateTask,
        deleteTask,
        addTaskComment,
        addAsset,
        updateAsset,
        deleteAsset,
        createEquipmentReport,
        updateEquipmentReportStatus,
        fetchBackupStatus,
        createManualBackup,
        updateBackupSettings,
        previewBackupRestore,
        executeBackupRestore,
        deleteBackupSnapshot,
        fetchServerAuditLogs,
        addActivityPhoto,
        uploadGalleryImagesBulk,
        incrementPhotoView,
        deleteActivityPhoto,
        addDocument,
        updateDocument,
        addSchedule,
        importSchedulesBulk,
        updateSchedule,
        updateScheduleStatus,
        deleteSchedule,
        saveAiPrompt,
        deleteAiPrompt,
        updateUserRoles,
        updateCampusName,
        addCampus,
        deleteCampus,
        addSchoolYear,
        syncSeedToFirestore,
        exportBackupJson,
        restoreBackupJson,
      }}
    >
      {children}
    </SchoolContext.Provider>
  );
}

export function useSchool() {
  const ctx = useContext(SchoolContext);
  if (!ctx) throw new Error('useSchool must be used inside SchoolProvider');
  return ctx;
}
