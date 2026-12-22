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
  type Announcement,
  type AnnouncementCategory,
  type AnnouncementReadReceipt,
  type AnnouncementReminder,
  type AssetItem,
  type AttendanceCode,
  type AuditLog,
  type Campus,
  type ModuleId,
  type PartyBranch,
  type PartyMeeting,
  type PartyMember,
  type ProfessionalPlan,
  type RoleCode,
  type SavedAiPrompt,
  type ScheduleEvent,
  type SchoolClass,
  type SchoolDocument,
  type SchoolStateData,
  type StaffMember,
  type Student,
  type StudentWeeklyRecord,
  type TaskDomainScope,
  type TaskItem,
  type TeamMeeting,
  type UserProfile,
  type WeeklyScheduleStatus,
} from '../types/school';
import { createInitialSchoolData } from '../data/initialData';
import {
  canUserEditClassRoster,
  canUserManageWeeklyTracking,
  canUserUpdateWeeklyScheduleStatus,
  findDuplicateStudent,
  generateStudentCredentials,
  isSafeImageUrl,
  makeStudentWeeklyRecordId,
  removeCampusAndReassign,
  resolvePermissions,
  syncUsersWithStaff,
  validateCampusName,
  validateReadReceiptSubmission,
  type ResolvedPermissions,
} from '../utils/schoolLogic';

export type SyncStatus = 'synced' | 'syncing' | 'preview' | 'offline';
export type AdminTabId = 'rbac' | 'campuses' | 'backup' | 'logs';
export type DocumentsTabId = 'weekly' | 'docs';
export type DocumentsScopeFilter = 'ALL' | 'school' | 'professional' | 'party';
export type UtilitiesTabId = 'directory' | 'timetable' | 'rooms' | 'library' | 'calc';
export type PartyTabId = 'overview' | 'members' | 'meetings';
export type GalleryCategoryFilter = 'ALL' | ActivityPhotoCategory;
export type TasksScopeFilter = 'ALL' | TaskDomainScope;
export type AssetsConditionFilter = 'ALL' | 'NEED_REPAIR';

const AUTH_TOKEN_STORAGE_KEY = 'edu_hoainhon_auth_token';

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
  loginWithGoogle: () => Promise<void>;
  loginWithCredentials: (
    username: string,
    password: string,
    rememberMe?: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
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
  publishAnnouncement: (
    input: Omit<
      Announcement,
      'id' | 'code' | 'version' | 'versions' | 'schoolId' | 'createdBy' | 'createdAt' | 'status'
    >
  ) => Promise<Announcement>;
  publishDispatchAnnouncement: (input: {
    category: AnnouncementCategory;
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
  importStudentsBulk: (
    items: Omit<Student, 'id' | 'schoolId' | 'status' | 'createdBy' | 'createdAt'>[]
  ) => Promise<{ added: number; skipped: number; error?: string }>;

  addClass: (cls: Omit<SchoolClass, 'id' | 'schoolId' | 'status' | 'createdBy'>) => Promise<void>;
  updateClass: (id: string, patch: Partial<SchoolClass>) => Promise<void>;
  deleteClass: (id: string) => Promise<void>;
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

  addTask: (
    task: Omit<TaskItem, 'id' | 'comments' | 'schoolId' | 'status' | 'createdBy' | 'createdAt'>
  ) => Promise<void>;
  updateTask: (id: string, patch: Partial<TaskItem>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  addTaskComment: (taskId: string, text: string) => Promise<void>;

  addAsset: (asset: Omit<AssetItem, 'id' | 'schoolId' | 'status' | 'createdBy'>) => Promise<void>;
  updateAsset: (id: string, patch: Partial<AssetItem>) => Promise<void>;
  deleteAsset: (id: string) => Promise<void>;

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
      if (!res.ok) return null;
      const body = await res.json();
      if (body?.ok && body?.data) {
        const nextData = body.data as SchoolStateData;
        dataRef.current = nextData;
        setData(nextData);
        setSyncStatus('synced');
        setLastSyncedAt(body.updatedAt || new Date().toISOString());
        setSyncLabel(`Đã đồng bộ trực tuyến (${formatClock(body.updatedAt)})`);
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
            }),
          });
          if (!res.ok) {
            setSyncStatus('offline');
            setSyncLabel('Lỗi đồng bộ máy chủ');
            return false;
          }
          const body = await res.json();
          if (body?.ok && body?.data) {
            const syncedData = body.data as SchoolStateData;
            dataRef.current = syncedData;
            setData(syncedData);
            setLastSyncedAt(body.updatedAt || new Date().toISOString());
            setSyncStatus('synced');
            setSyncLabel(`Đã lưu & đồng bộ (${formatClock(body.updatedAt)})`);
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
          setSyncStatus('offline');
          setSyncLabel('Mất kết nối đồng bộ');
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
        void syncStateToServer(next);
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
        try {
          const meRes = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${savedToken}` },
          });
          if (meRes.ok) {
            const meBody = await meRes.json();
            if (meBody?.ok && meBody?.user?.uid) {
              resolvedToken = savedToken;
              resolvedUid = String(meBody.user.uid);
            } else {
              saveStoredAuthToken(null);
            }
          } else {
            saveStoredAuthToken(null);
          }
        } catch {
          // Keep existing token on transient network error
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

      await fetchStateFromServer(resolvedToken);
      if (mounted) {
        setAuthReady(true);
      }
    };

    void bootstrapSession();

    // Real-time Server-Sent Events subscription for direct live sync across devices/tabs
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource('/api/events');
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
      setAuthReady(true);
      if (fbUser) {
        setIsPreviewSession(false);
        await hydrateFromFirestore(fbUser);
      }
    });

    return () => {
      mounted = false;
      unsub();
      eventSource?.close();
      bc?.close();
    };
  }, [fetchStateFromServer]);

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
        fullName: fbUser.displayName || (isBootstrap ? 'Nguyễn Trung Lập' : 'Cán bộ / Giáo viên'),
        title: isBootstrap ? 'Hiệu trưởng – Quản trị hệ thống' : 'Giáo viên',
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
    if (firebaseUser) {
      const found = data.users.find((u) => u.uid === firebaseUser.uid);
      if (found) return found;
      const isBootstrap = firebaseUser.email?.toLowerCase() === 'trunglapgv@gmail.com';
      return {
        id: firebaseUser.uid,
        uid: firebaseUser.uid,
        username: isBootstrap ? 'admin' : (firebaseUser.email || '').toLowerCase(),
        email: firebaseUser.email || '',
        fullName: firebaseUser.displayName || 'Cán bộ trường học',
        title: isBootstrap ? 'Hiệu trưởng – Quản trị hệ thống' : 'Giáo viên',
        department: isBootstrap ? 'Ban giám hiệu' : 'Tổ Chuyên môn 1',
        roles: isBootstrap ? ['system_admin', 'principal', 'party_secretary'] : ['teacher'],
        isPartyMember: isBootstrap,
        status: 'active',
        schoolId: SCHOOL_ID,
        schoolYear: selectedSchoolYear,
        avatarUrl: firebaseUser.photoURL || undefined,
        createdBy: firebaseUser.uid,
        createdAt: new Date().toISOString(),
      };
    }
    if (serverAuthUserId) {
      return data.users.find((u) => u.uid === serverAuthUserId) || null;
    }
    if (isPreviewSession) {
      return data.users.find((u) => u.uid === previewUserId) || data.users[0] || null;
    }
    return null;
  }, [firebaseUser, serverAuthUserId, isPreviewSession, previewUserId, data.users, selectedSchoolYear]);

  const permissions = useMemo(() => resolvePermissions(currentUser), [currentUser]);

  const appendAudit = (action: string, module: string, detail: string) => {
    if (!currentUser) return;
    const logItem: AuditLog = {
      id: makeId('log'),
      action,
      module,
      actorName: currentUser.fullName,
      actorEmail: currentUser.email,
      detail,
      createdAt: new Date().toISOString(),
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
    };
    commitStateUpdate((prev) => ({
      ...prev,
      auditLogs: [logItem, ...prev.auditLogs].slice(0, 200),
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

  const loginWithGoogle = async () => {
    try {
      await signInWithGooglePopup();
      showToast('success', 'Đăng nhập Google thành công! Đang đồng bộ dữ liệu Cloud Firestore.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể đăng nhập Google.';
      showToast('error', `Đăng nhập chưa hoàn tất: ${msg}`);
    }
  };

  const loginWithCredentials: SchoolContextValue['loginWithCredentials'] = async (
    username,
    password,
    rememberMe = true
  ) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const body = await res.json();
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

      const loadedState = await fetchStateFromServer(token);
      const userList = loadedState?.users || dataRef.current.users;
      const targetUser = userList.find((u) => u.uid === matchedUid);
      if (targetUser && !resolvePermissions(targetUser).canAccessParty && activeModule === 'party') {
        setActiveModule('dashboard');
      }

      setSyncStatus('synced');
      setSyncLabel(`Đã đồng bộ trực tuyến (${formatClock()})`);
      showToast(
        'success',
        `Xin chào ${targetUser?.fullName || body.user.fullName} (${body.user.roleGroup})! Dữ liệu đã đồng bộ trực tuyến.`
      );
      return { ok: true };
    } catch {
      return { ok: false, error: 'Không thể kết nối máy chủ xác thực.' };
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
    if (activeTok) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeTok}` },
      }).catch(() => {});
    }
    if (firebaseUser) {
      await signOutFirebase();
    }
    saveStoredAuthToken(null);
    authTokenRef.current = null;
    setAuthToken(null);
    setServerAuthUserId(null);
    setIsPreviewSession(false);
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
    const prefixMap = { professional: 'TB-CM', party: 'TB-DB', school: 'TB-NT', directive: 'VB-CT' };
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
    if (activeTok) {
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
      return {
        ...prev,
        staff: nextStaff,
        users: syncUsersWithStaff(prev.users, nextStaff, selectedSchoolYear),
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
      return {
        ...prev,
        staff: nextStaff,
        users: syncUsersWithStaff(prev.users, nextStaff, selectedSchoolYear),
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

  // Party Committee (Protected)
  const addPartyBranch: SchoolContextValue['addPartyBranch'] = async (branch) => {
    if (!currentUser || !permissions.canManageParty) {
      showToast('error', 'Bạn không có quyền quản trị Đảng bộ.');
      return;
    }
    const item: PartyBranch = {
      ...branch,
      id: makeId('pb'),
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: currentUser.uid,
    };
    commitStateUpdate((prev) => ({ ...prev, partyBranches: [...prev.partyBranches, item] }));
    await persistDoc('party_branches', item.id, { ...item });
    appendAudit('Thêm chi bộ', 'Đảng bộ', `Tạo mới ${item.name}`);
    showToast('success', `Đã thêm ${item.name} vào cơ cấu Đảng bộ.`);
  };

  const addPartyMember: SchoolContextValue['addPartyMember'] = async (member) => {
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

  return (
    <SchoolContext.Provider
      value={{
        authReady,
        firebaseUser,
        currentUser,
        permissions,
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
        loginWithGoogle,
        loginWithCredentials,
        changePassword,
        adminResetUserPassword,
        enterPreviewMode,
        switchPreviewAccount,
        logout,
        confirmReadAnnouncement,
        getProtectedFileUrl,
        publishAnnouncement,
        publishDispatchAnnouncement,
        updateAnnouncementVersion,
        sendAnnouncementReminder,
        addStudent,
        updateStudent,
        deleteStudent,
        importStudentsBulk,
        addClass,
        updateClass,
        deleteClass,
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
        addTask,
        updateTask,
        deleteTask,
        addTaskComment,
        addAsset,
        updateAsset,
        deleteAsset,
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
