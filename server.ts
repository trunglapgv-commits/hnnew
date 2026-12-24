import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  ensureLocalFileFromCloud,
  isCloudBlobEnabled,
  readCloudText,
  writeCloudBuffer,
  writeCloudText,
} from './src/server/cloudPersistence';
import { createInitialSchoolData } from './src/data/initialData';
import { OFFICIAL_STAFF_2026_2027 } from './src/data/staffData';
import {
  PARTY_SCOPE,
  SCHOOL_ID,
  type ActivityPhoto,
  type ActivityPhotoCategory,
  type ActiveSessionInfo,
  type Announcement,
  type AnnouncementAttachment,
  type AnnouncementCategory,
  type AnnouncementReadReceipt,
  type AuditLog,
  type BackupRestoreScope,
  type BackupSnapshotMeta,
  type EquipmentDefectReport,
  type EquipmentReportStatus,
  type HomeroomAssignmentHistoryRecord,
  type LearningMaterialAccessScope,
  type LearningMaterialItem,
  type LearningMaterialVersionRecord,
  type PartyAttachment,
  type PartyBranch,
  type PartyChangeEventRecord,
  type PartyChangeEventType,
  type PartyCommitteeInfo,
  type PartyMeeting,
  type PartyMember,
  type PartyMemberStatus,
  type PartyPositionHistoryRecord,
  type PartyPositionTitle,
  type PartyTransferHistoryRecord,
  type RoleCode,
  type SchoolClass,
  type SchoolStateData,
  type Student,
  type StudentTransferRecord,
  type TaskDomainScope,
  type TaskItem,
  type UserPermissionMatrix,
  type UserProfile,
} from './src/types/school';
import {
  DEFAULT_ADMIN_PASSWORD as SHARED_DEFAULT_ADMIN_PASSWORD,
  DEFAULT_ADMIN_UID,
  DEFAULT_ADMIN_USERNAME,
  DEFAULT_LEARNING_MATERIAL_CATEGORIES,
  DEFAULT_STAFF_PASSWORD as SHARED_DEFAULT_STAFF_PASSWORD,
  EQUIPMENT_REPORT_STATUSES,
  PARTY_POSITION_CATALOG,
  PARTY_ROLES,
  canUserAccessLearningMaterial,
  canUserManageLearningMaterial,
  classifyDemoAndOfficialAccounts,
  ensureNguyenDucDuDualRoles,
  extractGoogleSheetId,
  findDuplicateStudent,
  findLoginAccount,
  formatPartyPositionsLabel,
  formatStructuredNotification,
  generateStudentCredentials,
  getVisibleStudentsForUser,
  initializeOfficialCampusesAndClasses,
  isAdminAccount,
  mapPartyPositionsToRoleCodes,
  maskCccd,
  normalizePartyPositions,
  parseCsvToRecords,
  resolvePartyPermissions,
  resolvePermissions,
  resolveTaskDomainScope,
  sanitizeAuditText,
  scopePartyDataForUser,
  scopeSchoolStateForAccess,
  syncPartyMembersWithStaff,
  syncUsersWithStaff,
  validateCccd,
  validateSuperAdminProtection,
} from './src/utils/schoolLogic';
import {
  ALLOWED_DOCUMENT_EXTS,
  MAX_DOCUMENT_BYTES,
  analyzeDocumentLocally,
  extractDocumentContent,
} from './src/server/documentExtractor';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB per image
const MAX_IMAGES_PER_BATCH = 20;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// School Admin & Default Staff Credentials
const ADMIN_UID = DEFAULT_ADMIN_UID;
const ADMIN_USERNAME = DEFAULT_ADMIN_USERNAME;
const DEFAULT_ADMIN_PASSWORD = process.env.SCHOOL_ADMIN_PASSCODE?.trim() || SHARED_DEFAULT_ADMIN_PASSWORD;
const DEFAULT_STAFF_PASSWORD = process.env.DEFAULT_STAFF_PASSWORD?.trim() || SHARED_DEFAULT_STAFF_PASSWORD;

const IS_VERCEL = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
const DATA_DIR = IS_VERCEL ? path.join('/tmp', 'edu-hoainhon-data') : path.resolve(__dirname, 'data');
const SCHOOL_DB_FILE = path.join(DATA_DIR, 'school-db.json');
const AUTH_CRED_FILE = path.join(DATA_DIR, 'auth-credentials.json');
const AUTH_SESSIONS_FILE = path.join(DATA_DIR, 'auth-sessions.json');
const AUDIT_LOG_FILE = path.join(DATA_DIR, 'audit-logs.jsonl');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const BACKUPS_INDEX_FILE = path.join(BACKUPS_DIR, 'backups-index.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DOC_UPLOADS_DIR = path.join(UPLOADS_DIR, 'documents');
const GALLERY_UPLOADS_DIR = path.join(UPLOADS_DIR, 'gallery');
const LEARNING_MATERIALS_UPLOADS_DIR = path.join(UPLOADS_DIR, 'learning-materials');
const FILES_INDEX_FILE = path.join(UPLOADS_DIR, 'files-index.json');
const MAX_LEARNING_MATERIAL_BYTES = 50 * 1024 * 1024; // 50MB per learning material
const LEARNING_MATERIALS_QUOTA_BYTES =
  (Number(process.env.LEARNING_MATERIALS_QUOTA_MB) || 2048) * 1024 * 1024; // Default 2GB local disk quota

interface BackupsIndexStore {
  retentionDays: number;
  autoDailyEnabled: boolean;
  lastBackupAt: string | null;
  lastBackupStatus: 'success' | 'failed' | 'none';
  snapshots: BackupSnapshotMeta[];
}

interface PersistedSchoolDb {
  version: number;
  updatedAt: string;
  data: SchoolStateData;
}

interface StoredCredential {
  salt: string;
  hash: string;
  updatedAt: string;
  isDefaultPassword?: boolean;
  mustChangePassword?: boolean;
  twoFactorEnabled?: boolean;
  twoFactorSecret?: string;
  pendingTwoFactorSecret?: string;
  recoveryCodeHashes?: { salt: string; hash: string }[];
  lastKnownIp?: string;
  lastKnownAgent?: string;
}

interface PersistedAuthStore {
  sessionSecret: string;
  credentials: Record<string, StoredCredential>;
}

interface ActiveSessionsStore {
  sessions: Record<string, ActiveSessionInfo & { exp: number }>;
  revokedSessionIds?: Record<string, string>;
}

interface StoredFileMeta {
  id: string;
  kind: 'document' | 'gallery';
  storedName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: AnnouncementCategory | ActivityPhotoCategory | 'pending';
  announcementId?: string;
  uploadedBy: string;
  uploadedAt: string;
  extractedFiles?: string[];
}

interface FilesIndexStore {
  files: Record<string, StoredFileMeta>;
}

function ensureDataDirs() {
  for (const dir of [
    DATA_DIR,
    BACKUPS_DIR,
    UPLOADS_DIR,
    DOC_UPLOADS_DIR,
    GALLERY_UPLOADS_DIR,
    LEARNING_MATERIALS_UPLOADS_DIR,
  ]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function loadBackupsIndex(): BackupsIndexStore {
  ensureDataDirs();
  if (fs.existsSync(BACKUPS_INDEX_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(BACKUPS_INDEX_FILE, 'utf8')) as Partial<BackupsIndexStore>;
      if (parsed && Array.isArray(parsed.snapshots)) {
        return {
          retentionDays: typeof parsed.retentionDays === 'number' && parsed.retentionDays >= 1 ? parsed.retentionDays : 30,
          autoDailyEnabled: parsed.autoDailyEnabled !== false,
          lastBackupAt: parsed.lastBackupAt || null,
          lastBackupStatus: parsed.lastBackupStatus || 'none',
          snapshots: parsed.snapshots,
        };
      }
    } catch (err) {
      console.warn('Could not read backups-index.json, recreating cleanly:', err);
    }
  }
  const initial: BackupsIndexStore = {
    retentionDays: 30,
    autoDailyEnabled: true,
    lastBackupAt: null,
    lastBackupStatus: 'none',
    snapshots: [],
  };
  writeJsonAtomic(BACKUPS_INDEX_FILE, initial);
  return initial;
}

function loadImmutableAuditLogs(): AuditLog[] {
  ensureDataDirs();
  if (!fs.existsSync(AUDIT_LOG_FILE)) return [];
  try {
    const lines = fs.readFileSync(AUDIT_LOG_FILE, 'utf8').split(/\r?\n/).filter(Boolean);
    const items: AuditLog[] = [];
    for (const line of lines) {
      try {
        items.push(JSON.parse(line) as AuditLog);
      } catch {
        // Ignore malformed tail line
      }
    }
    return items.reverse();
  } catch {
    return [];
  }
}

const pendingCloudWrites: Promise<unknown>[] = [];

function queueCloudTask(task: Promise<unknown>) {
  const tracked = task.catch((err) => {
    console.warn('[CloudSync] background write warning:', err instanceof Error ? err.message : err);
  });
  pendingCloudWrites.push(tracked);
  void tracked.finally(() => {
    const idx = pendingCloudWrites.indexOf(tracked);
    if (idx >= 0) pendingCloudWrites.splice(idx, 1);
  });
}

async function flushCloudWrites() {
  if (pendingCloudWrites.length === 0) return;
  await Promise.allSettled([...pendingCloudWrites]);
}

function getRelativeCloudKey(filePath: string): string | null {
  const rel = path.relative(DATA_DIR, filePath).replace(/\\/g, '/');
  if (!rel || rel.startsWith('..')) return null;
  return rel;
}

function writeJsonAtomic(filePath: string, payload: unknown) {
  ensureDataDirs();
  const serialized = JSON.stringify(payload, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, serialized, 'utf8');
  fs.renameSync(tmpPath, filePath);

  if (isCloudBlobEnabled()) {
    const relKey = getRelativeCloudKey(filePath);
    if (relKey) {
      queueCloudTask(writeCloudText(relKey, serialized, 'application/json; charset=utf-8'));
    }
  }
}

function loadFilesIndex(): FilesIndexStore {
  ensureDataDirs();
  if (fs.existsSync(FILES_INDEX_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(FILES_INDEX_FILE, 'utf8')) as Partial<FilesIndexStore>;
      if (parsed?.files && typeof parsed.files === 'object') {
        return { files: parsed.files };
      }
    } catch (err) {
      console.warn('Could not read files-index.json, recreating cleanly:', err);
    }
  }
  const initial: FilesIndexStore = { files: {} };
  writeJsonAtomic(FILES_INDEX_FILE, initial);
  return initial;
}

function loadAuthStore(): PersistedAuthStore {
  ensureDataDirs();
  if (fs.existsSync(AUTH_CRED_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(AUTH_CRED_FILE, 'utf8')) as Partial<PersistedAuthStore>;
      const sessionSecret =
        process.env.SESSION_SECRET?.trim() ||
        parsed.sessionSecret ||
        crypto.randomBytes(32).toString('hex');
      const store: PersistedAuthStore = {
        sessionSecret,
        credentials: parsed.credentials && typeof parsed.credentials === 'object' ? parsed.credentials : {},
      };
      if (!parsed.sessionSecret) {
        writeJsonAtomic(AUTH_CRED_FILE, store);
      }
      return store;
    } catch (err) {
      console.warn('Could not read auth-credentials.json, recreating cleanly:', err);
    }
  }
  const initial: PersistedAuthStore = {
    sessionSecret: process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex'),
    credentials: {},
  };
  writeJsonAtomic(AUTH_CRED_FILE, initial);
  return initial;
}

function loadSchoolDb(): PersistedSchoolDb {
  ensureDataDirs();
  const seed = createInitialSchoolData();
  if (fs.existsSync(SCHOOL_DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(SCHOOL_DB_FILE, 'utf8')) as Partial<PersistedSchoolDb>;
      if (parsed?.data && Array.isArray(parsed.data.staff) && Array.isArray(parsed.data.announcements)) {
        const mergedData: SchoolStateData = {
          ...seed,
          ...parsed.data,
          equipmentReports: Array.isArray(parsed.data.equipmentReports)
            ? parsed.data.equipmentReports
            : [],
          activityPhotos: Array.isArray(parsed.data.activityPhotos)
            ? parsed.data.activityPhotos
            : seed.activityPhotos,
        };
        const currentSy = mergedData.schoolYears.find((y) => y.isCurrent)?.label || '2026-2027';
        mergedData.users = syncUsersWithStaff(mergedData.users, mergedData.staff, currentSy);
        const migrated = ensureNguyenDucDuDualRoles(mergedData);
        const finalData = migrated.state;
        const diskAudit = loadImmutableAuditLogs();
        if (diskAudit.length > 0) {
          const seenIds = new Set(diskAudit.map((l) => l.id));
          const mergedLogs = [
            ...diskAudit,
            ...(Array.isArray(finalData.auditLogs) ? finalData.auditLogs.filter((l) => !seenIds.has(l.id)) : []),
          ].slice(0, 500);
          finalData.auditLogs = mergedLogs;
        }
        const loaded: PersistedSchoolDb = {
          version: typeof parsed.version === 'number' ? parsed.version : 1,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
          data: finalData,
        };
        if (migrated.changed) {
          loaded.version += 1;
          loaded.updatedAt = new Date().toISOString();
          writeJsonAtomic(SCHOOL_DB_FILE, loaded);
        }
        return loaded;
      }
    } catch (err) {
      console.warn('Could not read school-db.json, initializing with default data:', err);
    }
  }

  const currentSy = seed.schoolYears.find((y) => y.isCurrent)?.label || '2026-2027';
  seed.users = syncUsersWithStaff(seed.users, seed.staff, currentSy);
  const initial: PersistedSchoolDb = {
    version: 1,
    updatedAt: new Date().toISOString(),
    data: seed,
  };
  writeJsonAtomic(SCHOOL_DB_FILE, initial);
  return initial;
}

const authStore = loadAuthStore();
const filesIndex = loadFilesIndex();
const backupsIndex = loadBackupsIndex();
let schoolDb = loadSchoolDb();

function loadSessionsStore(): ActiveSessionsStore {
  ensureDataDirs();
  if (fs.existsSync(AUTH_SESSIONS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(AUTH_SESSIONS_FILE, 'utf8')) as Partial<ActiveSessionsStore>;
      if (parsed?.sessions && typeof parsed.sessions === 'object') {
        const now = Date.now();
        const active: ActiveSessionsStore['sessions'] = {};
        for (const [sid, info] of Object.entries(parsed.sessions)) {
          if (info && typeof info.exp === 'number' && info.exp > now) {
            active[sid] = info;
          }
        }
        return {
          sessions: active,
          revokedSessionIds:
            parsed.revokedSessionIds && typeof parsed.revokedSessionIds === 'object'
              ? parsed.revokedSessionIds
              : {},
        };
      }
    } catch {
      // Ignore corrupt session cache
    }
  }
  return { sessions: {}, revokedSessionIds: {} };
}

const sessionsStore = loadSessionsStore();

function saveSessionsStore() {
  writeJsonAtomic(AUTH_SESSIONS_FILE, sessionsStore);
}

function revokeUserSessions(uid: string) {
  let changed = false;
  if (!sessionsStore.revokedSessionIds) sessionsStore.revokedSessionIds = {};
  const nowIso = new Date().toISOString();
  for (const [sid, info] of Object.entries(sessionsStore.sessions)) {
    if (info.uid === uid) {
      delete sessionsStore.sessions[sid];
      sessionsStore.revokedSessionIds[sid] = nowIso;
      changed = true;
    }
  }
  if (changed) saveSessionsStore();
}

let lastCloudHydrateAt = 0;
let cloudHydrateInFlight: Promise<void> | null = null;

async function hydrateCloudStateIfStale(force = false) {
  if (!isCloudBlobEnabled()) return;
  const now = Date.now();
  if (!force && lastCloudHydrateAt > 0 && now - lastCloudHydrateAt < 8000) return;
  if (cloudHydrateInFlight) {
    await cloudHydrateInFlight;
    return;
  }

  cloudHydrateInFlight = (async () => {
    try {
      const [dbTxt, credTxt, sessTxt, auditTxt, filesIdxTxt, bkpIdxTxt] = await Promise.all([
        readCloudText('school-db.json'),
        readCloudText('auth-credentials.json'),
        readCloudText('auth-sessions.json'),
        readCloudText('audit-logs.jsonl'),
        readCloudText('uploads/files-index.json'),
        readCloudText('backups/backups-index.json'),
      ]);

      ensureDataDirs();

      if (credTxt) {
        try {
          const parsed = JSON.parse(credTxt) as Partial<PersistedAuthStore>;
          if (parsed?.credentials && typeof parsed.credentials === 'object') {
            authStore.credentials = { ...parsed.credentials };
            fs.writeFileSync(AUTH_CRED_FILE, JSON.stringify(authStore, null, 2), 'utf8');
          }
        } catch {
          // keep local
        }
      }

      if (sessTxt) {
        try {
          const parsed = JSON.parse(sessTxt) as Partial<ActiveSessionsStore>;
          if (parsed?.sessions && typeof parsed.sessions === 'object') {
            sessionsStore.sessions = { ...parsed.sessions };
          }
          if (parsed?.revokedSessionIds && typeof parsed.revokedSessionIds === 'object') {
            sessionsStore.revokedSessionIds = {
              ...(sessionsStore.revokedSessionIds || {}),
              ...parsed.revokedSessionIds,
            };
          }
          fs.writeFileSync(AUTH_SESSIONS_FILE, JSON.stringify(sessionsStore, null, 2), 'utf8');
        } catch {
          // keep local
        }
      }

      if (auditTxt) {
        fs.writeFileSync(AUDIT_LOG_FILE, auditTxt, 'utf8');
      }

      if (filesIdxTxt) {
        try {
          const parsed = JSON.parse(filesIdxTxt) as Partial<FilesIndexStore>;
          if (parsed?.files && typeof parsed.files === 'object') {
            filesIndex.files = { ...parsed.files };
            fs.writeFileSync(FILES_INDEX_FILE, JSON.stringify(filesIndex, null, 2), 'utf8');
          }
        } catch {
          // keep local
        }
      }

      if (bkpIdxTxt) {
        try {
          const parsed = JSON.parse(bkpIdxTxt) as Partial<BackupsIndexStore>;
          if (Array.isArray(parsed?.snapshots)) {
            backupsIndex.snapshots = parsed.snapshots;
            backupsIndex.lastBackupAt = parsed.lastBackupAt ?? backupsIndex.lastBackupAt;
            backupsIndex.lastBackupStatus = parsed.lastBackupStatus ?? backupsIndex.lastBackupStatus;
            fs.writeFileSync(BACKUPS_INDEX_FILE, JSON.stringify(backupsIndex, null, 2), 'utf8');
          }
        } catch {
          // keep local
        }
      }

      if (dbTxt) {
        try {
          const parsed = JSON.parse(dbTxt) as Partial<PersistedSchoolDb>;
          if (parsed?.data && Array.isArray(parsed.data.staff)) {
            const cloudVer = typeof parsed.version === 'number' ? parsed.version : 1;
            if (lastCloudHydrateAt === 0 || cloudVer >= schoolDb.version) {
              const seed = createInitialSchoolData();
              const mergedData: SchoolStateData = { ...seed, ...parsed.data };
              const currentSy = mergedData.schoolYears.find((y) => y.isCurrent)?.label || '2026-2027';
              mergedData.users = syncUsersWithStaff(mergedData.users, mergedData.staff, currentSy);
              const migrated = ensureNguyenDucDuDualRoles(mergedData);
              schoolDb = {
                version: cloudVer,
                updatedAt: parsed.updatedAt || new Date().toISOString(),
                data: migrated.state,
              };
              fs.writeFileSync(SCHOOL_DB_FILE, JSON.stringify(schoolDb, null, 2), 'utf8');
            }
          }
        } catch {
          // keep local
        }
      } else if (lastCloudHydrateAt === 0) {
        // First cold start with empty private Blob: seed Blob from our authoritative initial DB
        queueCloudTask(
          writeCloudText('school-db.json', JSON.stringify(schoolDb, null, 2), 'application/json; charset=utf-8')
        );
        queueCloudTask(
          writeCloudText('auth-credentials.json', JSON.stringify(authStore, null, 2), 'application/json; charset=utf-8')
        );
      }

      ensureSuperAdminCredentialBootstrapped();
      lastCloudHydrateAt = Date.now();
    } finally {
      cloudHydrateInFlight = null;
    }
  })();

  await cloudHydrateInFlight;
}

function computeAuditEntryHash(entry: Omit<AuditLog, 'entryHash'>, prevHash: string): string {
  const canonical = JSON.stringify({
    id: entry.id,
    createdAt: entry.createdAt,
    actorUid: entry.actorUid || '',
    action: entry.action,
    actionType: entry.actionType || '',
    module: entry.module,
    targetId: entry.targetId || '',
    beforeSummary: entry.beforeSummary || '',
    afterSummary: entry.afterSummary || '',
    detail: entry.detail,
    result: entry.result || 'success',
    prevHash,
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function getLastAuditHash(): string {
  try {
    if (!fs.existsSync(AUDIT_LOG_FILE)) return 'GENESIS';
    const raw = fs.readFileSync(AUDIT_LOG_FILE, 'utf8').trim();
    if (!raw) return 'GENESIS';
    const lines = raw.split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const parsed = JSON.parse(lines[i]) as AuditLog;
        if (parsed.entryHash) return parsed.entryHash;
        return computeAuditEntryHash(parsed, parsed.prevHash || 'GENESIS');
      } catch {
        // skip
      }
    }
    return 'GENESIS';
  } catch {
    return 'GENESIS';
  }
}

function verifyAuditLogChain(): { valid: boolean; checkedCount: number; chainedCount: number; brokenAtId?: string } {
  try {
    if (!fs.existsSync(AUDIT_LOG_FILE)) {
      return { valid: true, checkedCount: 0, chainedCount: 0 };
    }
    const raw = fs.readFileSync(AUDIT_LOG_FILE, 'utf8').trim();
    if (!raw) return { valid: true, checkedCount: 0, chainedCount: 0 };
    const lines = raw.split(/\r?\n/);
    let checkedCount = 0;
    let chainedCount = 0;
    let expectedPrev: string | null = null;
    for (const line of lines) {
      if (!line.trim()) continue;
      checkedCount++;
      try {
        const parsed = JSON.parse(line) as AuditLog;
        if (parsed.entryHash && parsed.prevHash) {
          chainedCount++;
          if (expectedPrev !== null && parsed.prevHash !== expectedPrev) {
            return { valid: false, checkedCount, chainedCount, brokenAtId: parsed.id };
          }
          const { entryHash, ...rest } = parsed;
          const recomputed = computeAuditEntryHash(rest, parsed.prevHash);
          if (recomputed !== entryHash) {
            return { valid: false, checkedCount, chainedCount, brokenAtId: parsed.id };
          }
          expectedPrev = entryHash;
        } else {
          expectedPrev = computeAuditEntryHash(parsed, parsed.prevHash || 'GENESIS');
        }
      } catch {
        return { valid: false, checkedCount, chainedCount, brokenAtId: `line-${checkedCount}` };
      }
    }
    return { valid: true, checkedCount, chainedCount };
  } catch {
    return { valid: false, checkedCount: 0, chainedCount: 0 };
  }
}

// RFC 6238 TOTP 2FA Helpers (Zero External Dependencies)
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function generateBase32Secret(byteLen = 20): string {
  const bytes = crypto.randomBytes(byteLen);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function decodeBase32(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function computeTotpAt(secret: string, counter: number): string {
  const key = decodeBase32(secret);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

function verifyTotpCode(secret: string, candidateCode: string): boolean {
  const clean = candidateCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  const step = Math.floor(Date.now() / 30_000);
  for (let delta = -1; delta <= 1; delta++) {
    const expected = computeTotpAt(secret, step + delta);
    if (crypto.timingSafeEqual(Buffer.from(clean, 'utf8'), Buffer.from(expected, 'utf8'))) {
      return true;
    }
  }
  return false;
}

function appendServerAuditLog(params: {
  actor: UserProfile | null;
  actorFallbackName?: string;
  actorFallbackUsername?: string;
  action: string;
  actionType: string;
  module: string;
  department?: string;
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
}): AuditLog {
  const actor = params.actor;
  const perms = resolvePermissions(actor);
  const prevHash = getLastAuditHash();
  const baseEntry: Omit<AuditLog, 'entryHash'> = {
    id: makeServerId('audit'),
    action: sanitizeAuditText(params.action),
    actionType: sanitizeAuditText(params.actionType),
    module: sanitizeAuditText(params.module),
    department: sanitizeAuditText(params.department || actor?.department || 'Hệ thống'),
    actorUid: actor?.uid || 'anonymous',
    actorName: sanitizeAuditText(actor?.fullName || params.actorFallbackName || 'Khách / Chưa đăng nhập'),
    actorUsername: sanitizeAuditText(
      actor ? (isAdminAccount(actor) ? ADMIN_USERNAME : actor.email) : params.actorFallbackUsername || ''
    ),
    actorEmail: sanitizeAuditText(actor?.email || ''),
    actorRole: sanitizeAuditText(actor ? `${perms.roleGroupLabel} (${actor.title})` : 'Khách'),
    targetType: params.targetType ? sanitizeAuditText(params.targetType) : undefined,
    targetId: params.targetId ? sanitizeAuditText(params.targetId) : undefined,
    targetLabel: params.targetLabel ? sanitizeAuditText(params.targetLabel) : undefined,
    result: params.result || 'success',
    beforeSummary: params.beforeSummary ? sanitizeAuditText(params.beforeSummary) : undefined,
    afterSummary: params.afterSummary ? sanitizeAuditText(params.afterSummary) : undefined,
    detail: sanitizeAuditText(params.detail),
    sessionId: params.sessionId ? sanitizeAuditText(params.sessionId) : undefined,
    ipAddress: params.ipAddress ? sanitizeAuditText(params.ipAddress) : undefined,
    userAgent: params.userAgent ? sanitizeAuditText(params.userAgent).slice(0, 140) : undefined,
    prevHash,
    createdAt: new Date().toISOString(),
    schoolId: SCHOOL_ID,
    status: 'active',
    createdBy: actor?.uid || 'system',
  };
  const entry: AuditLog = {
    ...baseEntry,
    entryHash: computeAuditEntryHash(baseEntry, prevHash),
  };

  ensureDataDirs();
  fs.appendFileSync(AUDIT_LOG_FILE, `${JSON.stringify(entry)}\n`, 'utf8');
  if (isCloudBlobEnabled()) {
    try {
      const fullLog = fs.readFileSync(AUDIT_LOG_FILE, 'utf8');
      queueCloudTask(writeCloudText('audit-logs.jsonl', fullLog, 'application/x-ndjson; charset=utf-8'));
    } catch {
      // ignore read race
    }
  }

  schoolDb.data.auditLogs = [entry, ...(schoolDb.data.auditLogs || [])].slice(0, 500);
  return entry;
}

function copyDirRecursiveSync(src: string, dest: string): number {
  if (!fs.existsSync(src)) return 0;
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  let copied = 0;
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const sPath = path.join(src, ent.name);
    const dPath = path.join(dest, ent.name);
    if (ent.isDirectory()) {
      copied += copyDirRecursiveSync(sPath, dPath);
    } else if (ent.isFile() && !ent.name.endsWith('.tmp')) {
      fs.copyFileSync(sPath, dPath);
      copied++;
    }
  }
  return copied;
}

function pruneExpiredBackups() {
  const cutoffMs = Date.now() - backupsIndex.retentionDays * 24 * 60 * 60 * 1000;
  const kept: BackupSnapshotMeta[] = [];
  backupsIndex.snapshots.forEach((snap, idx) => {
    const ts = new Date(snap.createdAt).getTime();
    // Always preserve at least the 2 most recent snapshots regardless of age
    if (idx < 2 || Number.isNaN(ts) || ts >= cutoffMs) {
      kept.push(snap);
    } else {
      const snapDir = path.join(BACKUPS_DIR, path.basename(snap.id));
      if (fs.existsSync(snapDir)) {
        fs.rmSync(snapDir, { recursive: true, force: true });
      }
    }
  });
  backupsIndex.snapshots = kept;
}

function createBackupSnapshot(params: {
  type: BackupSnapshotMeta['type'];
  actor: UserProfile | null;
  note?: string;
}): BackupSnapshotMeta {
  ensureDataDirs();
  const backupId = makeServerId('bkp');
  const snapDir = path.join(BACKUPS_DIR, backupId);
  fs.mkdirSync(snapDir, { recursive: true });

  const createdAt = new Date().toISOString();
  const dbPayload = JSON.stringify(schoolDb, null, 2);
  const checksumSha256 = crypto.createHash('sha256').update(dbPayload, 'utf8').digest('hex');

  const dbBackupPath = path.join(snapDir, 'school-db.backup.json');
  const filesIdxBackupStr = JSON.stringify(filesIndex, null, 2);
  fs.writeFileSync(dbBackupPath, dbPayload, 'utf8');
  fs.writeFileSync(path.join(snapDir, 'files-index.backup.json'), filesIdxBackupStr, 'utf8');
  if (isCloudBlobEnabled()) {
    queueCloudTask(
      writeCloudText(
        `backups/${backupId}/school-db.backup.json`,
        dbPayload,
        'application/json; charset=utf-8'
      )
    );
    queueCloudTask(
      writeCloudText(
        `backups/${backupId}/files-index.backup.json`,
        filesIdxBackupStr,
        'application/json; charset=utf-8'
      )
    );
  }

  // Copy attachment directories independently for true attachment recovery
  const docCount = copyDirRecursiveSync(DOC_UPLOADS_DIR, path.join(snapDir, 'uploads', 'documents'));
  const galCount = copyDirRecursiveSync(GALLERY_UPLOADS_DIR, path.join(snapDir, 'uploads', 'gallery'));
  const matCount = copyDirRecursiveSync(
    LEARNING_MATERIALS_UPLOADS_DIR,
    path.join(snapDir, 'uploads', 'learning-materials')
  );

  const meta: BackupSnapshotMeta = {
    id: backupId,
    type: params.type,
    createdAt,
    createdByUid: params.actor?.uid || 'system',
    createdByName: params.actor?.fullName || 'Hệ thống tự động',
    status: 'success',
    sizeBytes: Buffer.byteLength(dbPayload, 'utf8'),
    checksumSha256,
    attachmentsCount: docCount + galCount + matCount,
    dbVersion: schoolDb.version,
    counts: {
      campuses: schoolDb.data.campuses.length,
      classes: schoolDb.data.classes.length,
      students: schoolDb.data.students.filter((s) => s.status !== 'deleted').length,
      staff: schoolDb.data.staff.length,
      announcements: schoolDb.data.announcements.length,
      equipmentReports: (schoolDb.data.equipmentReports || []).length,
      auditLogs: schoolDb.data.auditLogs.length,
    },
    note: params.note,
  };

  backupsIndex.snapshots = [meta, ...backupsIndex.snapshots];
  backupsIndex.lastBackupAt = createdAt;
  backupsIndex.lastBackupStatus = 'success';
  pruneExpiredBackups();
  writeJsonAtomic(BACKUPS_INDEX_FILE, backupsIndex);

  appendServerAuditLog({
    actor: params.actor,
    actorFallbackName: 'Hệ thống sao lưu tự động',
    action: params.type === 'auto_daily' ? 'Sao lưu tự động hằng ngày' : params.type === 'pre_restore' ? 'Sao lưu an toàn trước phục hồi' : 'Sao lưu dữ liệu thủ công',
    actionType: 'backup_create',
    module: 'Sao lưu & Phục hồi',
    targetType: 'backup',
    targetId: backupId,
    targetLabel: backupId,
    detail: `Tạo bản sao lưu độc lập ${backupId} (${meta.counts.classes} lớp, ${meta.counts.students} HS, ${meta.counts.staff} nhân sự, ${meta.attachmentsCount} tệp đính kèm, SHA-256: ${checksumSha256.slice(0, 12)}...)`,
  });

  return meta;
}

function ensureDailyAutoBackup() {
  if (!backupsIndex.autoDailyEnabled) return;
  const lastMs = backupsIndex.lastBackupAt ? new Date(backupsIndex.lastBackupAt).getTime() : 0;
  const twentyFourHours = 24 * 60 * 60 * 1000;
  if (!lastMs || Date.now() - lastMs >= twentyFourHours) {
    try {
      createBackupSnapshot({
        type: 'auto_daily',
        actor: null,
        note: 'Bản sao lưu tự động định kỳ hằng ngày',
      });
    } catch (err) {
      backupsIndex.lastBackupStatus = 'failed';
      writeJsonAtomic(BACKUPS_INDEX_FILE, backupsIndex);
      console.error('[Auto Backup Error]:', err);
    }
  }
}

const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || authStore.sessionSecret;
const PARTY_CCCD_AES_KEY = crypto.scryptSync(
  process.env.PARTY_ENCRYPTION_KEY?.trim() || SESSION_SECRET,
  'edu-hoainhon-party-cccd-v1',
  32
);

function encryptCccd(plain: string): string {
  const clean = plain.replace(/\D/g, '');
  if (!clean) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', PARTY_CCCD_AES_KEY, iv);
  const enc = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function decryptCccd(encrypted?: string | null): string {
  if (!encrypted || !encrypted.startsWith('enc:v1:')) return '';
  try {
    const parts = encrypted.split(':');
    if (parts.length !== 5) return '';
    const iv = Buffer.from(parts[2], 'hex');
    const tag = Buffer.from(parts[3], 'hex');
    const data = Buffer.from(parts[4], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', PARTY_CCCD_AES_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

function syncUserPartyRolesFromMember(
  users: UserProfile[],
  staffId: string | undefined,
  positions: PartyPositionTitle[],
  isActiveParty: boolean
): UserProfile[] {
  if (!staffId) return users;
  const partyRoleSet = new Set<RoleCode>(PARTY_ROLES.filter((r) => r !== 'system_admin'));
  const nextPartyRoles = isActiveParty ? mapPartyPositionsToRoleCodes(positions) : [];
  return users.map((u) => {
    if (u.staffId !== staffId) return u;
    const nonPartyRoles = u.roles.filter((r) => !partyRoleSet.has(r));
    const mergedRoles = Array.from(new Set<RoleCode>([...nonPartyRoles, ...nextPartyRoles]));
    return {
      ...u,
      isPartyMember: isActiveParty,
      roles: mergedRoles.length > 0 ? mergedRoles : ['staff_member'],
    };
  });
}

function runSafePartyMigrationOnStartup() {
  const data = schoolDb.data;
  const legacyPlaceholderNames = new Set([
    'Nguyễn Trung Lập',
    'Trần Thị Bích Hạnh',
    'Lê Thị Thu Hà',
    'Phạm Văn Hùng',
    'Ngô Thị Phương',
    'Võ Thị Mỹ Linh',
    'Phan Thanh Sơn',
    'Đặng Thị Ngọc Ánh',
    'Bùi Thanh Tâm',
    'Trần Văn Kiên',
  ]);
  const realStaffNames = new Set(data.staff.map((s) => s.fullName.trim()));

  const syncRes = syncPartyMembersWithStaff({
    staff: data.staff,
    existingPartyMembers: data.partyMembers || [],
    partyBranches: data.partyBranches || [],
    actorUid: ADMIN_UID,
  });

  const committeeHasFakeSeed =
    legacyPlaceholderNames.has(data.partyCommittee?.secretaryName || '') &&
    !realStaffNames.has(data.partyCommittee?.secretaryName || '');

  const branchesNeedNormalize = (data.partyBranches || []).some(
    (b) =>
      !b.branchStatus ||
      (legacyPlaceholderNames.has(b.secretaryName) && !realStaffNames.has(b.secretaryName))
  );

  const missingHistoryArrays =
    !Array.isArray(data.partyPositionHistory) ||
    !Array.isArray(data.partyTransferHistory) ||
    !Array.isArray(data.partyChangeEvents);

  if (
    syncRes.createdCount > 0 ||
    syncRes.migratedLegacyCount > 0 ||
    committeeHasFakeSeed ||
    branchesNeedNormalize ||
    missingHistoryArrays
  ) {
    // Always create a safety backup snapshot BEFORE migrating existing database!
    try {
      createBackupSnapshot({
        type: 'pre_restore',
        actor: null,
        note: 'Sao lưu tự động trước khi đồng bộ chuẩn hóa Phân hệ Đảng bộ với danh sách nhân sự thực tế',
      });
    } catch (err) {
      console.warn('[Pre-migration backup notice]:', err);
    }

    const nextBranches: PartyBranch[] = (data.partyBranches || []).map((b, idx) => {
      const cleanNameOrFallback = (name: string, fallback: string) =>
        legacyPlaceholderNames.has(name) && !realStaffNames.has(name) ? fallback : name;
      return {
        ...b,
        code: b.code || `CB-${String(idx + 1).padStart(2, '0')}`,
        secretaryName: cleanNameOrFallback(b.secretaryName, 'Chưa kiện toàn theo quyết định'),
        viceSecretaryName: cleanNameOrFallback(b.viceSecretaryName, 'Chưa kiện toàn theo quyết định'),
        committeeMemberName: cleanNameOrFallback(b.committeeMemberName, 'Chưa phân công'),
        committeeMemberNames: Array.isArray(b.committeeMemberNames) ? b.committeeMemberNames : [],
        committeeMemberStaffIds: Array.isArray(b.committeeMemberStaffIds) ? b.committeeMemberStaffIds : [],
        branchStatus: b.branchStatus || (b.status === 'ended' ? 'Đã kết thúc' : 'Đang hoạt động'),
      };
    });

    const nextCommittee: PartyCommitteeInfo = committeeHasFakeSeed
      ? {
          ...data.partyCommittee,
          secretaryName: 'Chưa xác nhận theo quyết định',
          secretaryStaffId: undefined,
          viceSecretaryName: 'Chưa xác nhận theo quyết định',
          viceSecretaryStaffId: undefined,
          committeeMembers: [],
          committeeMemberStaffIds: [],
        }
      : {
          ...data.partyCommittee,
          committeeMemberStaffIds: Array.isArray(data.partyCommittee?.committeeMemberStaffIds)
            ? data.partyCommittee.committeeMemberStaffIds
            : [],
        };

    schoolDb.data = {
      ...data,
      partyCommittee: nextCommittee,
      partyBranches: nextBranches,
      partyMembers: syncRes.partyMembers,
      partyPositionHistory: Array.isArray(data.partyPositionHistory) ? data.partyPositionHistory : [],
      partyTransferHistory: Array.isArray(data.partyTransferHistory) ? data.partyTransferHistory : [],
      partyChangeEvents: Array.isArray(data.partyChangeEvents) ? data.partyChangeEvents : [],
    };
    schoolDb.version += 1;
    schoolDb.updatedAt = new Date().toISOString();
    writeJsonAtomic(SCHOOL_DB_FILE, schoolDb);
  }
}

runSafePartyMigrationOnStartup();

const revokedTokens = new Set<string>();
const loginAttemptTracker = new Map<string, { count: number; resetAt: number }>();

interface SseSubscriber {
  id: string;
  res: express.Response;
}
const sseSubscribers = new Set<SseSubscriber>();

function broadcastSyncEvent(payload: {
  version: number;
  updatedAt: string;
  sourceClientId?: string;
  actorName?: string;
}) {
  const message = `event: state_updated\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const sub of sseSubscribers) {
    try {
      sub.res.write(message);
    } catch {
      sseSubscribers.delete(sub);
    }
  }
}

function makeServerId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

function hashSecret(password: string, salt?: string): { salt: string; hash: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { salt: usedSalt, hash: derived };
}

function verifySecret(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function ensureSuperAdminCredentialBootstrapped() {
  const existing = authStore.credentials[ADMIN_UID];
  if (!existing) {
    const hashed = hashSecret(DEFAULT_ADMIN_PASSWORD);
    authStore.credentials[ADMIN_UID] = {
      salt: hashed.salt,
      hash: hashed.hash,
      updatedAt: new Date().toISOString(),
      isDefaultPassword: true,
      mustChangePassword: false,
      twoFactorEnabled: false,
    };
    writeJsonAtomic(AUTH_CRED_FILE, authStore);
  } else if (existing.mustChangePassword) {
    // Clear legacy blocking mustChangePassword flag so SUPER ADMIN can immediately work with default password
    existing.mustChangePassword = false;
    if (verifySecret(DEFAULT_ADMIN_PASSWORD, existing.salt, existing.hash)) {
      existing.isDefaultPassword = true;
    }
    writeJsonAtomic(AUTH_CRED_FILE, authStore);
  }
}

ensureSuperAdminCredentialBootstrapped();

function verifyUserPassword(user: UserProfile, candidatePassword: string): boolean {
  const cleanCandidate = candidatePassword.trim();
  const stored = authStore.credentials[user.uid];
  if (stored?.salt && stored?.hash) {
    return verifySecret(cleanCandidate, stored.salt, stored.hash);
  }
  const defaultPw = isAdminAccount(user) ? DEFAULT_ADMIN_PASSWORD : DEFAULT_STAFF_PASSWORD;
  const candidateBuf = Buffer.from(cleanCandidate, 'utf8');
  const expectedBuf = Buffer.from(defaultPw, 'utf8');
  if (candidateBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(candidateBuf, expectedBuf);
}

function signSessionToken(payload: {
  sid: string;
  uid: string;
  username: string;
  roles: string[];
  exp: number;
}): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(
  token: string
): { sid?: string; uid: string; username: string; roles: string[]; exp: number } | null {
  if (!token || revokedTokens.has(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      sid?: string;
      uid: string;
      username: string;
      roles: string[];
      exp: number;
    };
    if (!decoded.uid || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    if (decoded.sid && sessionsStore.revokedSessionIds?.[decoded.sid]) {
      return null;
    }
    // On single-process localhost, enforce strict active-session membership;
    // on stateless Vercel Serverless containers, rely on HMAC signature + expiry + persisted revocation + live user status.
    if (!IS_VERCEL && decoded.sid && !sessionsStore.sessions[decoded.sid]) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function getBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (header && typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  const queryTok = req.query.token;
  if (typeof queryTok === 'string' && queryTok.trim()) {
    return queryTok.trim();
  }
  return null;
}

function resolveAuthenticatedSession(req: express.Request): {
  user: UserProfile;
  sid?: string;
} | null {
  const token = getBearerToken(req);
  if (!token) return null;
  const verified = verifySessionToken(token);
  if (!verified) return null;
  const user =
    schoolDb.data.users.find((u) => u.uid === verified.uid && u.status !== 'inactive') || null;
  if (!user) return null;
  if (verified.sid && sessionsStore.sessions[verified.sid]) {
    sessionsStore.sessions[verified.sid].lastActiveAt = new Date().toISOString();
  }
  return { user, sid: verified.sid };
}

function resolveAuthenticatedUser(req: express.Request): UserProfile | null {
  return resolveAuthenticatedSession(req)?.user || null;
}

function findAccountByIdentifier(identifier: string): UserProfile | undefined {
  return findLoginAccount(schoolDb.data.users, identifier);
}

function serializeAuthUser(user: UserProfile) {
  const perms = resolvePermissions(user);
  const cred = authStore.credentials[user.uid];
  return {
    uid: user.uid,
    username: isAdminAccount(user) ? ADMIN_USERNAME : user.email.trim().toLowerCase(),
    email: user.email,
    fullName: user.fullName,
    title: user.title,
    department: user.department,
    roleGroup: perms.roleGroupLabel,
    roles: user.roles,
    isPartyMember: user.isPartyMember,
    hasCustomPassword: Boolean(cred && !cred.isDefaultPassword && !cred.mustChangePassword),
    mustChangePassword: false,
    twoFactorEnabled: Boolean(cred?.twoFactorEnabled && cred?.twoFactorSecret),
  };
}

function ensureNewUsersInGeneralAnnouncements(data: SchoolStateData): SchoolStateData {
  const allActiveUsers = data.users.filter((u) => u.status !== 'inactive');
  const allUids = allActiveUsers.map((u) => u.uid);
  const partyUids = allActiveUsers
    .filter((u) => resolvePermissions(u).canAccessParty)
    .map((u) => u.uid);

  const updatedAnnouncements = data.announcements.map((ann) => {
    if (ann.status !== 'published') return ann;
    if (ann.category === 'party') {
      if (ann.targetScope.toLowerCase().includes('toàn thể')) {
        const merged = Array.from(new Set([...ann.recipientUserIds, ...partyUids]));
        return merged.length === ann.recipientUserIds.length ? ann : { ...ann, recipientUserIds: merged };
      }
      return ann;
    }
    if (ann.targetScope.toLowerCase().includes('toàn thể')) {
      const merged = Array.from(new Set([...ann.recipientUserIds, ...allUids]));
      return merged.length === ann.recipientUserIds.length ? ann : { ...ann, recipientUserIds: merged };
    }
    return ann;
  });

  return {
    ...data,
    announcements: updatedAnnouncements,
  };
}

function persistSchoolDb(nextState: SchoolStateData, meta?: { clientId?: string; actorName?: string }) {
  const nextVersion = schoolDb.version + 1;
  const updatedAt = new Date().toISOString();
  schoolDb = {
    version: nextVersion,
    updatedAt,
    data: nextState,
  };
  writeJsonAtomic(SCHOOL_DB_FILE, schoolDb);
  broadcastSyncEvent({
    version: nextVersion,
    updatedAt,
    sourceClientId: meta?.clientId,
    actorName: meta?.actorName,
  });
  return { version: nextVersion, updatedAt };
}

function detectValidImageFormat(
  buf: Buffer,
  fileName: string,
  mimeType: string
): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  // Magic byte verification (never trust extension alone)
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isWebp =
    buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';

  if (isPng) return { ext: '.png', mime: 'image/png' };
  if (isJpeg) return { ext: '.jpg', mime: 'image/jpeg' };
  if (isWebp) return { ext: '.webp', mime: 'image/webp' };

  const ext = path.extname(fileName || '').toLowerCase();
  const safeMime = (mimeType || '').toLowerCase();
  if (
    (ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.webp') &&
    safeMime.startsWith('image/')
  ) {
    return null; // Reject spoofed non-image binary payload
  }
  return null;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function createExpressApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '75mb' }));

  // Prevent stale CDN/browser caching on API endpoints and cleanly handle CORS preflight OPTIONS
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    if (req.method === 'OPTIONS') {
      res.setHeader('Allow', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Client-Id');
      return res.status(204).end();
    }
    return next();
  });

  // Cloud hydration middleware for Vercel Serverless (always sync fresh state from Private Blob)
  if (isCloudBlobEnabled()) {
    app.use('/api', async (req, res, next) => {
      try {
        const mustForceHydrate = req.method !== 'GET' || req.path === '/auth/me';
        await hydrateCloudStateIfStale(mustForceHydrate);
      } catch (err) {
        console.warn('[CloudHydrate] warning:', err instanceof Error ? err.message : err);
      }
      // On mutating requests in serverless mode, wait for pending Blob writes before finishing response
      if (IS_VERCEL && req.method !== 'GET' && req.method !== 'HEAD') {
        const origJson = res.json.bind(res);
        res.json = ((body: unknown) => {
          void flushCloudWrites().finally(() => {
            origJson(body);
          });
          return res;
        }) as typeof res.json;
      }
      next();
    });
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'EDU-HOAI-NHON',
      runtime: IS_VERCEL ? 'vercel-serverless' : 'node-express',
      cloudStorage: isCloudBlobEnabled(),
      dbVersion: schoolDb.version,
      dbUpdatedAt: schoolDb.updatedAt,
      aiReady: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    });
  });

  // =========================================================================
  // Authentication & Password Management
  // =========================================================================

  app.get('/api/auth/status', (_req, res) => {
    res.json({
      envPasscodeConfigured: true,
      adminClaimed: true,
      accounts: schoolDb.data.users
        .filter((u) => u.status !== 'inactive')
        .map((u) => {
          const perms = resolvePermissions(u);
          const cred = authStore.credentials[u.uid];
          return {
            uid: u.uid,
            username: isAdminAccount(u) ? ADMIN_USERNAME : u.email.trim().toLowerCase(),
            email: u.email,
            fullName: u.fullName,
            roleGroup: perms.roleGroupLabel,
            hasCustomPassword: Boolean(cred && !cred.isDefaultPassword && !cred.mustChangePassword),
          };
        }),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = String(req.headers['x-forwarded-for'] || req.ip || 'local').split(',')[0].trim();
    const userAgent = String(req.headers['user-agent'] || 'Unknown').slice(0, 140);
    const now = Date.now();
    const record = loginAttemptTracker.get(ip);
    if (record && record.resetAt > now && record.count >= 25) {
      return res.status(429).json({
        error: 'Quá nhiều lần đăng nhập sai. Vui lòng thử lại sau ít phút.',
      });
    }

    const { username, password, totpCode, recoveryCode } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password.trim()) {
      return res.status(400).json({
        error: 'Vui lòng nhập đầy đủ Tên đăng nhập (admin hoặc email nhân sự) và Mật khẩu.',
      });
    }

    const account = findAccountByIdentifier(username.trim().toLowerCase());
    if (account && account.status === 'inactive') {
      const linkedStaff = account.staffId
        ? schoolDb.data.staff.find((s) => s.id === account.staffId)
        : undefined;
      const reasonMsg =
        account.lockedReason ||
        (linkedStaff && (linkedStaff.workStatus === 'Nghỉ hưu' || linkedStaff.workStatus === 'Chuyển công tác')
          ? `Nhân sự đã ${linkedStaff.workStatus.toLowerCase()}, tài khoản đã bị vô hiệu hóa.`
          : 'Tài khoản này đang bị khóa bởi Quản trị hệ thống. Vui lòng liên hệ SUPER ADMIN.');
      appendServerAuditLog({
        actor: account,
        action: 'Đăng nhập tài khoản bị khóa',
        actionType: 'auth_login_failed',
        module: 'Xác thực & Tài khoản',
        targetType: 'account',
        targetId: account.uid,
        targetLabel: isAdminAccount(account) ? ADMIN_USERNAME : account.email,
        result: 'failed',
        ipAddress: ip,
        userAgent,
        detail: `Từ chối đăng nhập vì tài khoản "${account.fullName}" đang bị khóa (${reasonMsg}).`,
      });
      return res.status(403).json({
        error: reasonMsg,
      });
    }

    const passwordValid = Boolean(account && verifyUserPassword(account, password));
    if (!account || !passwordValid) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      loginAttemptTracker.set(ip, { count: nextCount, resetAt: now + 5 * 60 * 1000 });
      appendServerAuditLog({
        actor: account || null,
        actorFallbackUsername: username.trim(),
        action: 'Đăng nhập thất bại',
        actionType: 'auth_login_failed',
        module: 'Xác thực & Tài khoản',
        targetType: 'account',
        targetLabel: username.trim(),
        result: 'failed',
        ipAddress: ip,
        userAgent,
        detail: `Đăng nhập không thành công cho tài khoản "${username.trim()}" (lần sai thứ ${nextCount}).`,
      });
      return res.status(401).json({
        error: 'Tên đăng nhập hoặc mật khẩu chưa chính xác.',
      });
    }

    // 2FA verification when enabled on account
    const cred = authStore.credentials[account.uid];
    if (cred?.twoFactorEnabled && cred?.twoFactorSecret) {
      const hasTotp = typeof totpCode === 'string' && totpCode.trim().length > 0;
      const hasRecovery = typeof recoveryCode === 'string' && recoveryCode.trim().length > 0;
      if (!hasTotp && !hasRecovery) {
        return res.status(200).json({
          ok: false,
          requires2FA: true,
          message: 'Tài khoản đã bật xác thực hai lớp (2FA). Vui lòng nhập mã 6 số hoặc mã khôi phục.',
        });
      }
      let secondFactorOk = false;
      if (hasTotp && verifyTotpCode(cred.twoFactorSecret, totpCode)) {
        secondFactorOk = true;
      } else if (hasRecovery && Array.isArray(cred.recoveryCodeHashes)) {
        const cleanRec = recoveryCode.trim().toUpperCase();
        const matchedIdx = cred.recoveryCodeHashes.findIndex((rc) =>
          verifySecret(cleanRec, rc.salt, rc.hash)
        );
        if (matchedIdx >= 0) {
          cred.recoveryCodeHashes.splice(matchedIdx, 1);
          writeJsonAtomic(AUTH_CRED_FILE, authStore);
          secondFactorOk = true;
        }
      }
      if (!secondFactorOk) {
        appendServerAuditLog({
          actor: account,
          action: 'Xác thực 2FA thất bại',
          actionType: 'auth_2fa_failed',
          module: 'Xác thực & Tài khoản',
          targetType: 'account',
          targetId: account.uid,
          targetLabel: isAdminAccount(account) ? ADMIN_USERNAME : account.email,
          result: 'failed',
          ipAddress: ip,
          userAgent,
          detail: `Mã 2FA / mã khôi phục không hợp lệ cho tài khoản ${account.fullName}.`,
        });
        return res.status(401).json({
          error: 'Mã xác thực 2FA (6 số) hoặc mã khôi phục không chính xác.',
          requires2FA: true,
        });
      }
    }

    // Suspicious login detection (new IP/device or after >=3 prior failures)
    const priorFailedCount = record && record.resetAt > now ? record.count : 0;
    const isNewLocation = Boolean(
      cred?.lastKnownIp && cred.lastKnownIp !== ip && ip !== '::1' && ip !== '127.0.0.1'
    );
    const suspiciousWarning =
      priorFailedCount >= 3
        ? `Cảnh báo bảo mật: Có ${priorFailedCount} lần thử đăng nhập sai trước khi đăng nhập thành công.`
        : isNewLocation
          ? `Cảnh báo bảo mật: Phát hiện đăng nhập từ địa chỉ mạng mới (${ip}).`
          : undefined;

    loginAttemptTracker.delete(ip);
    const sid = makeServerId('ses');
    const exp = now + SESSION_TTL_MS;
    const nowIso = new Date().toISOString();
    const resolvedUsername = isAdminAccount(account)
      ? ADMIN_USERNAME
      : account.email.trim().toLowerCase();

    sessionsStore.sessions[sid] = {
      sid,
      uid: account.uid,
      username: resolvedUsername,
      fullName: account.fullName,
      ipAddress: ip,
      userAgent,
      createdAt: nowIso,
      lastActiveAt: nowIso,
      exp,
    };
    saveSessionsStore();

    if (cred) {
      cred.lastKnownIp = ip;
      cred.lastKnownAgent = userAgent;
      writeJsonAtomic(AUTH_CRED_FILE, authStore);
    }

    const token = signSessionToken({
      sid,
      uid: account.uid,
      username: resolvedUsername,
      roles: account.roles,
      exp,
    });

    appendServerAuditLog({
      actor: account,
      action: suspiciousWarning ? 'Đăng nhập hệ thống (Cảnh báo bất thường)' : 'Đăng nhập hệ thống',
      actionType: 'auth_login',
      module: 'Xác thực & Tài khoản',
      targetType: 'account',
      targetId: account.uid,
      targetLabel: resolvedUsername,
      sessionId: sid,
      ipAddress: ip,
      userAgent,
      detail: `${account.fullName} đăng nhập thành công (Phiên: ${sid}).${suspiciousWarning ? ` ${suspiciousWarning}` : ''}`,
    });

    return res.json({
      ok: true,
      token,
      sessionId: sid,
      suspiciousWarning,
      user: serializeAuthUser(account),
    });
  });

  app.all('/api/auth/login', (_req, res) => {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({
      error: 'Phương thức HTTP không hợp lệ. Vui lòng gửi yêu cầu POST /api/auth/login.',
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) {
      return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    }
    return res.json({
      ok: true,
      sessionId: sess.sid,
      user: serializeAuthUser(sess.user),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    const token = getBearerToken(req);
    if (token) {
      revokedTokens.add(token);
    }
    if (sess?.sid) {
      delete sessionsStore.sessions[sess.sid];
      if (!sessionsStore.revokedSessionIds) sessionsStore.revokedSessionIds = {};
      sessionsStore.revokedSessionIds[sess.sid] = new Date().toISOString();
      saveSessionsStore();
    }
    if (sess?.user) {
      appendServerAuditLog({
        actor: sess.user,
        action: 'Đăng xuất hệ thống',
        actionType: 'auth_logout',
        module: 'Xác thực & Tài khoản',
        targetType: 'account',
        targetId: sess.user.uid,
        targetLabel: sess.user.fullName,
        sessionId: sess.sid,
        detail: `${sess.user.fullName} đã đăng xuất khỏi phiên làm việc.`,
      });
    }
    return res.json({ ok: true });
  });

  // Seamless session refresh (extends active verified session without forcing re-login)
  app.post('/api/auth/refresh', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) {
      return res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' });
    }
    const sid = sess.sid || makeServerId('ses');
    const exp = Date.now() + SESSION_TTL_MS;
    const resolvedUsername = isAdminAccount(sess.user) ? ADMIN_USERNAME : sess.user.email.trim().toLowerCase();
    const ip = String(req.headers['x-forwarded-for'] || req.ip || 'local').split(',')[0].trim();
    const userAgent = String(req.headers['user-agent'] || 'Unknown').slice(0, 140);
    const nowIso = new Date().toISOString();
    sessionsStore.sessions[sid] = {
      sid,
      uid: sess.user.uid,
      username: resolvedUsername,
      fullName: sess.user.fullName,
      ipAddress: ip,
      userAgent,
      createdAt: sessionsStore.sessions[sid]?.createdAt || nowIso,
      lastActiveAt: nowIso,
      exp,
    };
    saveSessionsStore();
    const token = signSessionToken({
      sid,
      uid: sess.user.uid,
      username: resolvedUsername,
      roles: sess.user.roles,
      exp,
    });
    return res.json({
      ok: true,
      token,
      sessionId: sid,
      user: serializeAuthUser(sess.user),
    });
  });

  // Unified Google Firebase ID Token -> Server Session Exchange (eliminates Google vs Server auth split)
  app.post('/api/auth/google-exchange', async (req, res) => {
    const { idToken } = req.body ?? {};
    if (typeof idToken !== 'string' || !idToken.trim()) {
      return res.status(400).json({ error: 'Thiếu mã xác thực Google (idToken).' });
    }
    try {
      const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
      let apiKey = process.env.FIREBASE_WEB_API_KEY?.trim() || '';
      if (!apiKey && fs.existsSync(firebaseConfigPath)) {
        const cfg = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as { apiKey?: string };
        apiKey = cfg.apiKey || '';
      }
      if (!apiKey) {
        return res.status(503).json({ error: 'Máy chủ chưa cấu hình xác thực Google Firebase.' });
      }
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: idToken.trim() }),
        }
      );
      if (!lookupRes.ok) {
        return res.status(401).json({ error: 'Mã xác thực Google không hợp lệ hoặc đã hết hạn.' });
      }
      const lookupJson = (await lookupRes.json()) as {
        users?: { email?: string; emailVerified?: boolean }[];
      };
      const gUser = lookupJson.users?.[0];
      const verifiedEmail = (gUser?.email || '').trim().toLowerCase();
      if (!verifiedEmail || !gUser?.emailVerified) {
        return res.status(401).json({ error: 'Email Google chưa được xác minh.' });
      }

      const account = findAccountByIdentifier(verifiedEmail);
      if (!account) {
        return res.status(403).json({
          error: `Email Google "${verifiedEmail}" chưa được liên kết với hồ sơ nhân sự chính thức. Vui lòng liên hệ Quản trị hệ thống để liên kết tài khoản.`,
        });
      }
      if (account.status === 'inactive') {
        return res.status(403).json({
          error: account.lockedReason || 'Tài khoản này đang bị khóa bởi Quản trị hệ thống.',
        });
      }

      const ip = String(req.headers['x-forwarded-for'] || req.ip || 'local').split(',')[0].trim();
      const userAgent = String(req.headers['user-agent'] || 'Unknown').slice(0, 140);
      const sid = makeServerId('ses');
      const exp = Date.now() + SESSION_TTL_MS;
      const nowIso = new Date().toISOString();
      const resolvedUsername = isAdminAccount(account) ? ADMIN_USERNAME : account.email.trim().toLowerCase();

      sessionsStore.sessions[sid] = {
        sid,
        uid: account.uid,
        username: resolvedUsername,
        fullName: account.fullName,
        ipAddress: ip,
        userAgent,
        createdAt: nowIso,
        lastActiveAt: nowIso,
        exp,
      };
      saveSessionsStore();

      const token = signSessionToken({
        sid,
        uid: account.uid,
        username: resolvedUsername,
        roles: account.roles,
        exp,
      });

      appendServerAuditLog({
        actor: account,
        action: 'Đăng nhập qua Google (đồng bộ phiên máy chủ)',
        actionType: 'auth_login',
        module: 'Xác thực & Tài khoản',
        targetType: 'account',
        targetId: account.uid,
        targetLabel: verifiedEmail,
        sessionId: sid,
        ipAddress: ip,
        userAgent,
        detail: `${account.fullName} đăng nhập Google (${verifiedEmail}) và đồng bộ phiên máy chủ ${sid}.`,
      });

      return res.json({
        ok: true,
        token,
        sessionId: sid,
        user: serializeAuthUser(account),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi xác thực Google';
      return res.status(502).json({ error: `Không thể xác minh tài khoản Google: ${msg}` });
    }
  });

  // Active Sessions & Revocation API
  app.get('/api/auth/sessions', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const isSuperAdmin = isAdminAccount(sess.user);
    const now = Date.now();
    const list: ActiveSessionInfo[] = [];
    for (const [sid, info] of Object.entries(sessionsStore.sessions)) {
      if (info.exp <= now) {
        delete sessionsStore.sessions[sid];
        continue;
      }
      if (isSuperAdmin || info.uid === sess.user.uid) {
        list.push({
          sid: info.sid,
          uid: info.uid,
          username: info.username,
          fullName: info.fullName,
          ipAddress: info.ipAddress,
          userAgent: info.userAgent,
          createdAt: info.createdAt,
          lastActiveAt: info.lastActiveAt,
          isCurrent: sid === sess.sid,
        });
      }
    }
    list.sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
    return res.json({ ok: true, sessions: list });
  });

  app.post('/api/auth/sessions/:sid/revoke', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const targetSid = String(req.params.sid || '').trim();
    const target = sessionsStore.sessions[targetSid];
    if (!target) return res.status(404).json({ error: 'Phiên đăng nhập không tồn tại hoặc đã kết thúc.' });
    const isSuperAdmin = isAdminAccount(sess.user);
    if (!isSuperAdmin && target.uid !== sess.user.uid) {
      return res.status(403).json({ error: 'Bạn chỉ có quyền thu hồi phiên đăng nhập của chính mình.' });
    }
    delete sessionsStore.sessions[targetSid];
    if (!sessionsStore.revokedSessionIds) sessionsStore.revokedSessionIds = {};
    sessionsStore.revokedSessionIds[targetSid] = new Date().toISOString();
    saveSessionsStore();
    appendServerAuditLog({
      actor: sess.user,
      action: 'Thu hồi phiên đăng nhập',
      actionType: 'auth_session_revoke',
      module: 'Xác thực & Tài khoản',
      targetType: 'session',
      targetId: targetSid,
      targetLabel: target.username,
      sessionId: sess.sid,
      detail: `Thu hồi ngay phiên ${targetSid} của tài khoản ${target.fullName} (${target.ipAddress}).`,
    });
    return res.json({ ok: true, revokedSid: targetSid });
  });

  // 2FA TOTP Setup, Verification & Disable API
  app.post('/api/auth/2fa/setup', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const secret = generateBase32Secret(20);
    const existing = authStore.credentials[sess.user.uid];
    if (existing) {
      existing.pendingTwoFactorSecret = secret;
    } else {
      const hashed = hashSecret(
        isAdminAccount(sess.user) ? DEFAULT_ADMIN_PASSWORD : DEFAULT_STAFF_PASSWORD
      );
      authStore.credentials[sess.user.uid] = {
        salt: hashed.salt,
        hash: hashed.hash,
        updatedAt: new Date().toISOString(),
        pendingTwoFactorSecret: secret,
      };
    }
    writeJsonAtomic(AUTH_CRED_FILE, authStore);
    const accountLabel = encodeURIComponent(
      isAdminAccount(sess.user) ? 'admin@thhoainhon' : sess.user.email
    );
    const otpauthUrl = `otpauth://totp/EDU-HOAI-NHON:${accountLabel}?secret=${secret}&issuer=EDU-HOAI-NHON&digits=6&period=30`;
    return res.json({ ok: true, secret, otpauthUrl });
  });

  app.post('/api/auth/2fa/verify-enable', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const code = String(req.body?.code || '').trim();
    const cred = authStore.credentials[sess.user.uid];
    if (!cred?.pendingTwoFactorSecret) {
      return res.status(400).json({ error: 'Chưa khởi tạo mã bí mật 2FA. Vui lòng nhấn Bắt đầu thiết lập.' });
    }
    if (!verifyTotpCode(cred.pendingTwoFactorSecret, code)) {
      return res.status(400).json({ error: 'Mã xác thực 6 số chưa chính xác hoặc đã hết hạn.' });
    }
    const recoveryCodes = Array.from({ length: 6 }, () =>
      `${crypto.randomBytes(2).toString('hex')}-${crypto.randomBytes(2).toString('hex')}`.toUpperCase()
    );
    cred.twoFactorSecret = cred.pendingTwoFactorSecret;
    cred.pendingTwoFactorSecret = undefined;
    cred.twoFactorEnabled = true;
    cred.recoveryCodeHashes = recoveryCodes.map((c) => hashSecret(c));
    writeJsonAtomic(AUTH_CRED_FILE, authStore);

    appendServerAuditLog({
      actor: sess.user,
      action: 'Kích hoạt xác thực 2 lớp (2FA)',
      actionType: 'auth_2fa_enable',
      module: 'Xác thực & Tài khoản',
      targetType: 'account',
      targetId: sess.user.uid,
      targetLabel: isAdminAccount(sess.user) ? ADMIN_USERNAME : sess.user.email,
      sessionId: sess.sid,
      detail: `${sess.user.fullName} đã bật bảo mật xác thực 2 lớp (TOTP 2FA).`,
    });

    return res.json({ ok: true, recoveryCodes, user: serializeAuthUser(sess.user) });
  });

  app.post('/api/auth/2fa/disable', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const currentPassword = String(req.body?.currentPassword || '').trim();
    if (!verifyUserPassword(sess.user, currentPassword)) {
      return res.status(400).json({ error: 'Mật khẩu hiện tại chưa chính xác.' });
    }
    const cred = authStore.credentials[sess.user.uid];
    if (cred) {
      cred.twoFactorEnabled = false;
      cred.twoFactorSecret = undefined;
      cred.pendingTwoFactorSecret = undefined;
      cred.recoveryCodeHashes = undefined;
      writeJsonAtomic(AUTH_CRED_FILE, authStore);
    }
    appendServerAuditLog({
      actor: sess.user,
      action: 'Tắt xác thực 2 lớp (2FA)',
      actionType: 'auth_2fa_disable',
      module: 'Xác thực & Tài khoản',
      targetType: 'account',
      targetId: sess.user.uid,
      targetLabel: isAdminAccount(sess.user) ? ADMIN_USERNAME : sess.user.email,
      sessionId: sess.sid,
      detail: `${sess.user.fullName} đã tắt xác thực 2 lớp (2FA).`,
    });
    return res.json({ ok: true, user: serializeAuthUser(sess.user) });
  });

  app.post('/api/auth/change-password', (req, res) => {
    const account = resolveAuthenticatedUser(req);
    if (!account) {
      return res.status(401).json({
        error: 'Vui lòng đăng nhập tài khoản trước khi thay đổi mật khẩu.',
      });
    }

    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      return res.status(400).json({
        error: 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.',
      });
    }

    const cleanCurrent = currentPassword.trim();
    const cleanNew = newPassword.trim();

    if (!verifyUserPassword(account, cleanCurrent)) {
      return res.status(400).json({
        error: 'Mật khẩu hiện tại chưa chính xác.',
      });
    }

    if (cleanNew.length < 6 || cleanNew.length > 100) {
      return res.status(400).json({
        error: 'Mật khẩu mới phải có độ dài từ 6 đến 100 ký tự.',
      });
    }

    if (cleanNew === cleanCurrent) {
      return res.status(400).json({
        error: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
      });
    }

    const hashed = hashSecret(cleanNew);
    const existingCred = authStore.credentials[account.uid];
    authStore.credentials[account.uid] = {
      ...existingCred,
      salt: hashed.salt,
      hash: hashed.hash,
      updatedAt: new Date().toISOString(),
      isDefaultPassword: false,
      mustChangePassword: false,
    };
    writeJsonAtomic(AUTH_CRED_FILE, authStore);

    appendServerAuditLog({
      actor: account,
      action: 'Đổi mật khẩu tài khoản',
      actionType: 'auth_change_password',
      module: 'Xác thực & Tài khoản',
      targetType: 'account',
      targetId: account.uid,
      targetLabel: isAdminAccount(account) ? ADMIN_USERNAME : account.email,
      detail: `${account.fullName} tự thay đổi mật khẩu đăng nhập thành công.`,
    });

    return res.json({
      ok: true,
      message: 'Đã thay đổi mật khẩu thành công! Mật khẩu mới đã được lưu trực tuyến.',
    });
  });

  app.post('/api/auth/set-password', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor || !isAdminAccount(actor)) {
      return res.status(403).json({
        error: 'Chỉ tài khoản Quản trị nhà trường (admin) mới có quyền đặt lại mật khẩu.',
      });
    }

    const { targetUid, targetUsername, newPassword, resetToDefault, resetAllToDefault } = req.body ?? {};

    if (resetAllToDefault === true) {
      const nowIso = new Date().toISOString();
      const existingAdminCred = authStore.credentials[ADMIN_UID];
      const adminHashed = hashSecret(DEFAULT_ADMIN_PASSWORD);
      authStore.credentials = {
        [ADMIN_UID]: {
          ...(existingAdminCred || {}),
          salt: adminHashed.salt,
          hash: adminHashed.hash,
          updatedAt: nowIso,
          isDefaultPassword: true,
          mustChangePassword: false,
        },
      };
      writeJsonAtomic(AUTH_CRED_FILE, authStore);
      appendServerAuditLog({
        actor,
        action: 'Đặt lại mật khẩu mặc định toàn hệ thống',
        actionType: 'auth_reset_password',
        module: 'Quản trị hệ thống',
        targetType: 'account',
        targetId: 'ALL',
        targetLabel: 'Toàn bộ tài khoản',
        detail: `SUPER ADMIN khôi phục mật khẩu mặc định (${DEFAULT_STAFF_PASSWORD}) cho tất cả ${schoolDb.data.users.length} tài khoản.`,
      });
      return res.json({
        ok: true,
        message: `Đã đặt lại mật khẩu mặc định (${DEFAULT_STAFF_PASSWORD}) cho tất cả tài khoản.`,
      });
    }

    const target =
      (typeof targetUid === 'string' && schoolDb.data.users.find((u) => u.uid === targetUid)) ||
      (typeof targetUsername === 'string' && findAccountByIdentifier(targetUsername)) ||
      undefined;

    if (!target) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản cần đặt lại mật khẩu.' });
    }

    if (resetToDefault === true) {
      if (isAdminAccount(target) && target.uid === ADMIN_UID) {
        const existingAdminCred = authStore.credentials[ADMIN_UID];
        const hashed = hashSecret(DEFAULT_ADMIN_PASSWORD);
        authStore.credentials[ADMIN_UID] = {
          ...(existingAdminCred || {}),
          salt: hashed.salt,
          hash: hashed.hash,
          updatedAt: new Date().toISOString(),
          isDefaultPassword: true,
          mustChangePassword: false,
        };
      } else {
        delete authStore.credentials[target.uid];
      }
      writeJsonAtomic(AUTH_CRED_FILE, authStore);
      const label = isAdminAccount(target) ? ADMIN_USERNAME : target.email;
      appendServerAuditLog({
        actor,
        action: 'Khôi phục mật khẩu mặc định',
        actionType: 'auth_reset_password',
        module: 'Quản trị hệ thống',
        targetType: 'account',
        targetId: target.uid,
        targetLabel: label,
        detail: `Quản trị viên khôi phục mật khẩu mặc định (${DEFAULT_STAFF_PASSWORD}) cho tài khoản ${target.fullName} (${label}).`,
      });
      return res.json({
        ok: true,
        message: `Đã khôi phục mật khẩu mặc định (${DEFAULT_STAFF_PASSWORD}) cho tài khoản ${label}.`,
      });
    }

    if (typeof newPassword !== 'string' || newPassword.trim().length < 6 || newPassword.length > 100) {
      return res.status(400).json({
        error: 'Mật khẩu mới phải có độ dài từ 6 đến 100 ký tự.',
      });
    }

    const hashed = hashSecret(newPassword.trim());
    const existingTargetCred = authStore.credentials[target.uid];
    authStore.credentials[target.uid] = {
      ...(existingTargetCred || {}),
      salt: hashed.salt,
      hash: hashed.hash,
      updatedAt: new Date().toISOString(),
      isDefaultPassword: false,
      mustChangePassword: false,
    };
    writeJsonAtomic(AUTH_CRED_FILE, authStore);

    const label = isAdminAccount(target) ? ADMIN_USERNAME : target.email;
    return res.json({
      ok: true,
      message: `Đã cập nhật mật khẩu mới cho tài khoản ${label}.`,
    });
  });

  // =========================================================================
  // Secure Document Attachment Upload, Access-Controlled Download & AI Analysis
  // =========================================================================

  app.post('/api/uploads/document', async (req, res) => {
    try {
      const actor = resolveAuthenticatedUser(req);
      if (!actor) {
        return res.status(401).json({ error: 'Vui lòng đăng nhập để tải tệp công văn lên hệ thống.' });
      }
      const perms = resolvePermissions(actor);
      const partyPerms = resolvePartyPermissions(
        actor,
        schoolDb.data.partyMembers || [],
        schoolDb.data.partyBranches || []
      );
      const isPartyAttachment = req.body?.category === 'party';
      const canUploadPartyFile =
        isPartyAttachment && (partyPerms.canManageAllBranches || partyPerms.managedBranchIds.length > 0);
      if (!perms.canPushDispatch && !perms.canPublishAnnouncement && !canUploadPartyFile) {
        return res.status(403).json({
          error: 'Tài khoản của bạn không có quyền tải tệp đính kèm lên hệ thống.',
        });
      }

      const { fileName, mimeType, fileBase64, category } = req.body ?? {};
      if (typeof fileName !== 'string' || !fileName.trim() || typeof fileBase64 !== 'string' || !fileBase64.trim()) {
        return res.status(400).json({ error: 'Vui lòng chọn tệp công văn hợp lệ để tải lên.' });
      }

      const safeOriginalName = path.basename(fileName.trim()).replace(/[\r\n\0]/g, '');
      const ext = path.extname(safeOriginalName).toLowerCase();
      if (ext && !ALLOWED_DOCUMENT_EXTS.has(ext)) {
        return res.status(400).json({
          error: `Định dạng tệp "${ext}" không được hỗ trợ. Hỗ trợ: PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, JPG, PNG, ZIP, RAR và tài liệu văn phòng thông dụng.`,
        });
      }

      const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
      const buf = Buffer.from(cleanBase64, 'base64');
      if (buf.length === 0) {
        return res.status(400).json({ error: 'Tệp tải lên bị trống (0 byte).' });
      }
      if (buf.length > MAX_DOCUMENT_BYTES) {
        return res.status(413).json({
          error: 'Dung lượng tệp vượt quá giới hạn tối đa 20MB cho phép.',
        });
      }

      const fileId = makeServerId('docfile');
      const safeExt = ext && /^[.][a-z0-9]{1,8}$/.test(ext) ? ext : '.bin';
      const storedName = `${fileId}${safeExt}`;
      ensureDataDirs();
      fs.writeFileSync(path.join(DOC_UPLOADS_DIR, storedName), buf);
      if (isCloudBlobEnabled()) {
        queueCloudTask(
          writeCloudBuffer(`uploads/documents/${storedName}`, buf, String(mimeType || 'application/octet-stream'))
        );
      }

      // Inspect archive entries safely if ZIP or RAR
      let extractedFiles: string[] | undefined;
      if (safeExt === '.zip' || safeExt === '.rar') {
        try {
          const inspection = await extractDocumentContent(buf, safeOriginalName, String(mimeType || ''));
          if (inspection.archiveEntries) {
            extractedFiles = inspection.archiveEntries.map((e) => e.name);
          }
        } catch {
          // Non-fatal during upload; full diagnostic returned during AI analysis
        }
      }

      const uploadedAt = new Date().toISOString();
      const resolvedCategory: StoredFileMeta['category'] =
        category === 'school' ||
        category === 'professional' ||
        category === 'party' ||
        category === 'union' ||
        category === 'directive'
          ? category
          : 'pending';

      const meta: StoredFileMeta = {
        id: fileId,
        kind: 'document',
        storedName,
        originalName: safeOriginalName,
        mimeType: String(mimeType || 'application/octet-stream'),
        sizeBytes: buf.length,
        category: resolvedCategory,
        uploadedBy: actor.uid,
        uploadedAt,
        extractedFiles,
      };
      filesIndex.files[fileId] = meta;
      writeJsonAtomic(FILES_INDEX_FILE, filesIndex);

      const attachment: AnnouncementAttachment = {
        id: fileId,
        fileName: safeOriginalName,
        mimeType: meta.mimeType,
        sizeBytes: buf.length,
        url: `/api/files/documents/${fileId}`,
        uploadedAt,
        extractedFiles,
      };

      return res.json({
        ok: true,
        attachment,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi tải tệp công văn.';
      return res.status(500).json({ error: msg });
    }
  });

  app.get('/api/files/documents/:fileId', async (req, res) => {
    try {
      const fileId = String(req.params.fileId || '').trim();
      if (!/^[a-zA-Z0-9_-]{4,80}$/.test(fileId)) {
        return res.status(400).json({ error: 'Mã tệp không hợp lệ.' });
      }

      const meta = filesIndex.files[fileId];
      if (!meta || meta.kind !== 'document') {
        return res.status(404).json({ error: 'Không tìm thấy tệp công văn đính kèm.' });
      }

      const actor = resolveAuthenticatedUser(req);
      const linkedAnn = meta.announcementId
        ? schoolDb.data.announcements.find((a) => a.id === meta.announcementId)
        : schoolDb.data.announcements.find((a) => a.attachment?.id === fileId);

      const effectiveCategory = linkedAnn?.category || meta.category;

      // Strict backend access control: Party files ONLY accessible to verified Party members (or SUPER ADMIN)
      if (effectiveCategory === 'party') {
        if (!actor || !resolvePermissions(actor).canAccessParty) {
          return res.status(403).json({
            error: 'Tệp công văn Đảng bộ được bảo mật riêng. Chỉ Đảng viên được phân quyền mới có quyền xem/tải.',
          });
        }
      } else if (
        meta.category === 'pending' &&
        (!actor || (actor.uid !== meta.uploadedBy && !isAdminAccount(actor)))
      ) {
        return res.status(403).json({ error: 'Tệp chưa được công bố.' });
      } else if (!actor) {
        return res.status(401).json({
          error: 'Vui lòng đăng nhập tài khoản nhà trường để xem hoặc tải tệp công văn đính kèm.',
        });
      }

      const fullPath = path.join(DOC_UPLOADS_DIR, path.basename(meta.storedName));
      await ensureLocalFileFromCloud(fullPath, `uploads/documents/${path.basename(meta.storedName)}`);
      if (!fs.existsSync(fullPath)) {
        return res.status(404).json({ error: 'Tệp công văn không còn tồn tại trên máy chủ lưu trữ.' });
      }

      const isPreview = req.query.preview === '1';
      const dispositionType = isPreview ? 'inline' : 'attachment';
      const encodedName = encodeURIComponent(meta.originalName);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `${dispositionType}; filename="${meta.originalName.replace(/["\\\r\n]/g, '_')}"; filename*=UTF-8''${encodedName}`
      );
      return res.sendFile(fullPath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi tải tệp công văn.';
      return res.status(500).json({ error: msg });
    }
  });

  // AI Document Reading, Extraction (incl. ZIP/RAR/PPTX/Word/Excel/PDF/Images) & Structured Summarization
  app.post('/api/ai/analyze-document', async (req, res) => {
    try {
      const actor = resolveAuthenticatedUser(req);
      if (!actor) {
        return res.status(401).json({ error: 'Vui lòng đăng nhập để sử dụng AI phân tích công văn.' });
      }
      const perms = resolvePermissions(actor);
      if (!perms.canPushDispatch && !perms.canPublishAnnouncement) {
        return res.status(403).json({
          error: 'Chỉ lãnh đạo nhà trường, Tổ trưởng chuyên môn hoặc Cấp ủy mới có quyền dùng chức năng đẩy công văn.',
        });
      }

      const { fileId, fileName, mimeType, fileBase64, rawText, selectedCategory } = req.body ?? {};
      const validSelectedCat: AnnouncementCategory | undefined =
        selectedCategory === 'school' ||
        selectedCategory === 'professional' ||
        selectedCategory === 'party' ||
        selectedCategory === 'union' ||
        selectedCategory === 'directive'
          ? selectedCategory
          : undefined;

      if (validSelectedCat && !perms.canPublishCategory(validSelectedCat)) {
        return res.status(403).json({
          error: 'Tài khoản của bạn không có quyền phân tích/đăng công văn cho lĩnh vực đã chọn.',
        });
      }

      const hasText = typeof rawText === 'string' && rawText.trim().length > 0;
      let fileBuf: Buffer | null = null;
      let resolvedFileName = typeof fileName === 'string' ? fileName : '';
      let resolvedMime = typeof mimeType === 'string' ? mimeType : '';

      if (typeof fileId === 'string' && fileId.trim()) {
        const stored = filesIndex.files[fileId.trim()];
        if (!stored || stored.kind !== 'document') {
          return res.status(404).json({ error: 'Không tìm thấy tệp đã tải lên để phân tích.' });
        }
        if (stored.category === 'pending' && stored.uploadedBy !== actor.uid && !perms.canManageUsers) {
          return res.status(403).json({ error: 'Bạn không có quyền truy cập tệp tạm của người dùng khác.' });
        }
        const fullPath = path.join(DOC_UPLOADS_DIR, path.basename(stored.storedName));
        if (!fs.existsSync(fullPath)) {
          return res.status(404).json({ error: 'Tệp đính kèm không tồn tại trên máy chủ.' });
        }
        fileBuf = fs.readFileSync(fullPath);
        resolvedFileName = stored.originalName;
        resolvedMime = stored.mimeType;
      } else if (typeof fileBase64 === 'string' && fileBase64.trim().length > 0) {
        const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
        fileBuf = Buffer.from(cleanBase64, 'base64');
      }

      if (!hasText && !fileBuf) {
        return res.status(400).json({
          error: 'Vui lòng đính kèm tệp công văn hoặc nhập nội dung văn bản để AI phân tích.',
        });
      }

      let extractedTextFromFile = '';
      let multimodalBlock:
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; data: string }
        | null = null;
      let archiveEntries;

      if (fileBuf) {
        const extraction = await extractDocumentContent(fileBuf, resolvedFileName, resolvedMime);
        if (!extraction.ok) {
          return res.status(400).json({
            error: extraction.error || 'Không thể trích xuất nội dung từ tệp đã tải lên.',
            archiveEntries: extraction.archiveEntries,
          });
        }
        extractedTextFromFile = extraction.extractedText;
        multimodalBlock = extraction.multimodalBlock;
        archiveEntries = extraction.archiveEntries;
      }

      const combinedText = [
        hasText ? rawText.trim() : '',
        extractedTextFromFile
          ? `[NỘI DUNG TRÍCH XUẤT TỪ TỆP ${resolvedFileName || ''}]:\n${extractedTextFromFile}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 18000);

      const ai = getGeminiClient();

      // If Gemini API key is configured, run full Gemini multimodal / text analysis
      if (ai) {
        const categoryContext = validSelectedCat
          ? `Lĩnh vực người dùng đã chọn: "${validSelectedCat}" (school=Nhà trường, professional=Chuyên môn, party=Đảng, directive=Văn bản cấp trên).`
          : '';

        const promptText = `Bạn là trợ lý văn thư và quản trị giáo dục của Trường Tiểu học Hoài Nhơn (Phường Hoài Nhơn, Tỉnh Gia Lai).
${categoryContext}
Hãy đọc kỹ tài liệu công văn được cung cấp.

QUY TẮC BẮT BUỘC (TUYỆT ĐỐI TUÂN THỦ):
- KHÔNG thay đổi nội dung gốc.
- TUYỆT ĐỐI KHÔNG tự suy diễn, bịa đặt nhiệm vụ, thời hạn, số công văn hoặc người thực hiện nếu công văn không nêu rõ.
- Nếu một trường thông tin không có trong công văn, PHẢI để chuỗi rỗng "" (đối với documentNumber, issuedDate, issuingAgency, deadline) hoặc ghi rõ "Chưa có thông tin trong công văn".

Trích xuất chính xác các trường sau bằng tiếng Việt chuẩn hành chính:
1. title: Tên/tiêu đề công văn ngắn gọn, rõ ràng đúng theo tài liệu.
2. documentNumber: Số hiệu công văn (nếu không có trong tài liệu để "").
3. issuedDate: Ngày ban hành định dạng YYYY-MM-DD (nếu không có để "").
4. issuingAgency: Cơ quan / đơn vị ban hành (nếu không có để "").
5. mainContent: Nội dung chính đầy đủ, trung thực với công văn gốc.
6. actionRequirements: Những nhiệm vụ cụ thể cần thực hiện nêu trong công văn (nếu không có ghi "Chưa có thông tin trong công văn").
7. targetAudience: Người hoặc bộ phận chịu trách nhiệm nêu trong công văn (nếu không có ghi "Chưa có thông tin trong công văn").
8. deadline: Thời hạn hoàn thành định dạng YYYY-MM-DD nếu công văn nêu rõ ngày (nếu không có để "").
9. importantNotes: Lưu ý quan trọng nêu trong công văn (nếu không có ghi "Chưa có thông tin trong công văn").
10. suggestedCategory: Phân loại vào đúng 1 trong 5 giá trị: "school", "professional", "party", "directive", hoặc "manual_required".
11. summary: Trích yếu nội dung ngắn gọn 2–4 câu đúng trọng tâm công văn.
12. priority: Mức độ ưu tiên ("Khẩn", "Cao", hoặc "Bình thường").
13. classificationReason: Lý do ngắn gọn đề xuất phân loại để người đăng kiểm duyệt.

${combinedText ? `NỘI DUNG TÀI LIỆU:\n${combinedText}` : 'Hãy đọc trực tiếp tệp đính kèm.'}`;

        const inputPayload = multimodalBlock
          ? [multimodalBlock, { type: 'text' as const, text: promptText }]
          : promptText;

        try {
          const interaction = await ai.interactions.create({
            model: 'gemini-helium',
            input: inputPayload,
            store: false,
            generation_config: { thinking_level: 'low' },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  documentNumber: { type: 'string' },
                  issuedDate: { type: 'string' },
                  issuingAgency: { type: 'string' },
                  mainContent: { type: 'string' },
                  actionRequirements: { type: 'string' },
                  targetAudience: { type: 'string' },
                  deadline: { type: 'string' },
                  importantNotes: { type: 'string' },
                  suggestedCategory: {
                    type: 'string',
                    enum: ['professional', 'party', 'school', 'union', 'directive', 'manual_required'],
                  },
                  summary: { type: 'string' },
                  priority: { type: 'string', enum: ['Khẩn', 'Cao', 'Bình thường'] },
                  classificationReason: { type: 'string' },
                },
                required: [
                  'title',
                  'documentNumber',
                  'issuedDate',
                  'issuingAgency',
                  'mainContent',
                  'actionRequirements',
                  'targetAudience',
                  'deadline',
                  'importantNotes',
                  'suggestedCategory',
                  'summary',
                  'priority',
                  'classificationReason',
                ],
              },
            },
          });

          const rawOutput = interaction.output_text?.trim();
          if (rawOutput) {
            const parsed = JSON.parse(rawOutput);
            const structuredNotification = formatStructuredNotification({
              summary: parsed.summary,
              actionRequirements: parsed.actionRequirements,
              targetAudience: parsed.targetAudience,
              deadline: parsed.deadline ? parsed.deadline.split('-').reverse().join('/') : '',
              importantNotes: parsed.importantNotes,
            });
            return res.json({
              analysis: {
                ...parsed,
                structuredNotification,
                analysisMode: 'gemini',
                archiveEntries,
              },
              extractedOriginalText: combinedText || parsed.mainContent || '',
            });
          }
        } catch (geminiErr) {
          console.warn('[Gemini AI fallback notice]:', geminiErr instanceof Error ? geminiErr.message : geminiErr);
          // Fall through cleanly to local deterministic extractor if text was extracted
        }
      }

      // Deterministic local extractor (strictly non-hallucinating!) when GEMINI_API_KEY is not configured
      if (!combinedText && multimodalBlock) {
        const baseTitle = resolvedFileName
          ? path.basename(resolvedFileName, path.extname(resolvedFileName)).replace(/[_-]+/g, ' ')
          : 'Công văn đính kèm';
        const emptyStructured = formatStructuredNotification({
          summary: '',
          actionRequirements: '',
          targetAudience: '',
          deadline: '',
          importantNotes: '',
        });
        return res.json({
          analysis: {
            title: baseTitle,
            documentNumber: '',
            issuedDate: '',
            issuingAgency: '',
            mainContent: '',
            actionRequirements: '',
            targetAudience: '',
            deadline: '',
            importantNotes: '',
            structuredNotification: emptyStructured,
            suggestedCategory: validSelectedCat || 'manual_required',
            summary: '',
            priority: 'Bình thường',
            classificationReason:
              'Tệp là PDF/Hình ảnh cần GEMINI_API_KEY trên máy chủ để OCR tự động. Tệp đã được đính kèm an toàn — vui lòng nhập/chỉnh sửa nội dung thông báo bên dưới.',
            analysisMode: 'local_extractor',
            archiveEntries,
          },
          extractedOriginalText: '',
          notice:
            'Máy chủ chưa cấu hình GEMINI_API_KEY để đọc trực tiếp PDF/hình ảnh. Tệp gốc đã được lưu an toàn, bạn có thể nhập hoặc chỉnh sửa nội dung thông báo thủ công trước khi đăng.',
        });
      }

      const localAnalysis = analyzeDocumentLocally({
        text: combinedText,
        fileName: resolvedFileName,
        selectedCategory: validSelectedCat,
        archiveEntries,
      });

      return res.json({
        analysis: localAnalysis,
        extractedOriginalText: combinedText,
        notice: ai
          ? 'Đã chuyển sang bộ trích xuất văn bản nội bộ do Gemini AI tạm thời không phản hồi. Vui lòng kiểm tra và chỉnh sửa nội dung trước khi đăng.'
          : 'Đã tự động trích xuất cấu trúc từ nội dung tệp bằng bộ đọc nội bộ (chưa cấu hình GEMINI_API_KEY). Bạn có thể chỉnh sửa trước khi công bố.',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi phân tích công văn.';
      console.error('[AI Analyze Document Error]:', msg);
      return res.status(500).json({ error: `Không thể phân tích công văn: ${msg}` });
    }
  });

  // =========================================================================
  // Backend-Enforced Announcement Publishing & Auto-Distribution + Anti-Duplicate
  // =========================================================================

  app.post('/api/announcements/publish', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập để đăng công văn / thông báo.' });
    }

    const perms = resolvePermissions(actor);
    if (!perms.canPushDispatch && !perms.canPublishAnnouncement) {
      return res.status(403).json({
        error: 'Tài khoản của bạn không có quyền đăng công văn / thông báo.',
      });
    }

    const {
      category,
      title,
      summary,
      content,
      documentNumber,
      issuedDate,
      issuingAgency,
      actionRequirements,
      importantNotes,
      recipientUserIds,
      priority,
      confirmDeadline,
      attachmentId,
      sourceFileName,
      sourceUrl,
      schoolYear,
      createTask,
      idempotencyKey,
      additionalCategories,
      submitForApproval,
      clientId,
    } = req.body ?? {};

    const VALID_CATEGORIES: AnnouncementCategory[] = [
      'school',
      'professional',
      'party',
      'union',
      'directive',
    ];
    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({
        error:
          'Vui lòng chọn đúng 01 lĩnh vực phân loại hợp lệ (Nhà trường, Chuyên môn, Đảng, Công đoàn/Đoàn thể hoặc Văn bản cấp trên).',
      });
    }
    const validCategory: AnnouncementCategory = category;

    // Strict per-domain backend RBAC check
    if (!perms.canPublishCategory(validCategory)) {
      return res.status(403).json({
        error: 'Tài khoản của bạn không có quyền đăng công văn vào lĩnh vực này.',
      });
    }

    const extraCats: AnnouncementCategory[] = Array.isArray(additionalCategories)
      ? Array.from(
          new Set(
            additionalCategories.filter(
              (c): c is AnnouncementCategory =>
                VALID_CATEGORIES.includes(c) && c !== validCategory && perms.canPublishCategory(c)
            )
          )
        )
      : [];
    const needsApproval = Boolean(submitForApproval) || !perms.canApproveAnnouncement;

    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Vui lòng nhập Tên công văn / Tiêu đề thông báo.' });
    }
    if (typeof summary !== 'string' && typeof content !== 'string') {
      return res.status(400).json({ error: 'Vui lòng nhập nội dung thông báo.' });
    }

    // Anti-duplicate idempotency check
    const cleanIdemKey = typeof idempotencyKey === 'string' && idempotencyKey.trim() ? idempotencyKey.trim() : '';
    if (cleanIdemKey) {
      const existingDup = schoolDb.data.announcements.find((a) => a.idempotencyKey === cleanIdemKey);
      if (existingDup) {
        return res.json({
          ok: true,
          duplicate: true,
          announcement: existingDup,
          version: schoolDb.version,
          updatedAt: schoolDb.updatedAt,
          data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
        });
      }
    }

    // Resolve and validate recipients directly from database users (never duplicate users)
    const activeUsers = schoolDb.data.users.filter((u) => u.status !== 'inactive');
    const requestedIds = Array.isArray(recipientUserIds)
      ? Array.from(new Set(recipientUserIds.filter((id): id is string => typeof id === 'string')))
      : [];

    const validRecipients = activeUsers.filter((u) => {
      if (!requestedIds.includes(u.uid)) return false;
      if (category === 'party') {
        return resolvePermissions(u).canAccessParty;
      }
      return true;
    });

    if (validRecipients.length === 0) {
      return res.status(400).json({
        error:
          category === 'party'
            ? 'Vui lòng chọn ít nhất 01 Đảng viên nhận thông báo Đảng.'
            : 'Vui lòng chọn ít nhất 01 nhân sự thực hiện / nhận thông báo.',
      });
    }

    const totalEligible =
      category === 'party'
        ? activeUsers.filter((u) => resolvePermissions(u).canAccessParty).length
        : activeUsers.length;

    const targetScope =
      validRecipients.length >= totalEligible
        ? category === 'party'
          ? `Toàn thể Đảng viên (${validRecipients.length} người)`
          : `Toàn thể CBGVNV (${validRecipients.length} người)`
        : `Phân công cụ thể (${validRecipients.length} người)`;

    // Resolve uploaded attachment securely and lock its category
    let attachment: AnnouncementAttachment | undefined;
    const annId = makeServerId('ann');
    if (typeof attachmentId === 'string' && attachmentId.trim()) {
      const stored = filesIndex.files[attachmentId.trim()];
      if (stored && stored.kind === 'document') {
        if (stored.uploadedBy !== actor.uid && !perms.canManageUsers) {
          return res.status(403).json({ error: 'Bạn không có quyền đính kèm tệp do người khác tải lên.' });
        }
        stored.category = category;
        stored.announcementId = annId;
        writeJsonAtomic(FILES_INDEX_FILE, filesIndex);
        attachment = {
          id: stored.id,
          fileName: stored.originalName,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          url: `/api/files/documents/${stored.id}`,
          uploadedAt: stored.uploadedAt,
          extractedFiles: stored.extractedFiles,
        };
      }
    }

    const prefixMap: Record<AnnouncementCategory, string> = {
      professional: 'TB-CM',
      party: 'TB-DB',
      school: 'TB-NT',
      union: 'TB-CD',
      directive: 'VB-CT',
    };
    const code = `${prefixMap[validCategory]}-${new Date().getFullYear()}-${String(
      schoolDb.data.announcements.length + 1
    ).padStart(2, '0')}`;
    const createdAt = new Date().toISOString();
    const cleanTitle = title.trim();
    const cleanSummary = (typeof summary === 'string' ? summary.trim() : '') || cleanTitle;
    const cleanContent = (typeof content === 'string' && content.trim()) || cleanSummary;
    const cleanPriority =
      priority === 'Khẩn' || priority === 'Cao' || priority === 'Bình thường' ? priority : 'Cao';
    const currentSy =
      (typeof schoolYear === 'string' && schoolYear.trim()) ||
      schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label ||
      '2026-2027';

    const assigneeNames = validRecipients.map((u) => u.fullName);

    const newAnnouncement: Announcement = {
      id: annId,
      code,
      category: validCategory,
      additionalCategories: extraCats.length > 0 ? extraCats : undefined,
      title: cleanTitle,
      summary: cleanSummary,
      content: cleanContent,
      documentNumber: typeof documentNumber === 'string' && documentNumber.trim() ? documentNumber.trim() : undefined,
      issuedDate: typeof issuedDate === 'string' && issuedDate.trim() ? issuedDate.trim() : createdAt.slice(0, 10),
      issuingAgency:
        typeof issuingAgency === 'string' && issuingAgency.trim()
          ? issuingAgency.trim()
          : actor.department || 'Trường Tiểu học Hoài Nhơn',
      actionRequirements:
        typeof actionRequirements === 'string' && actionRequirements.trim() ? actionRequirements.trim() : undefined,
      importantNotes:
        typeof importantNotes === 'string' && importantNotes.trim() ? importantNotes.trim() : undefined,
      targetScope,
      recipientUserIds: validRecipients.map((u) => u.uid),
      assigneeNames,
      priority: cleanPriority,
      confirmDeadline:
        typeof confirmDeadline === 'string' && confirmDeadline.trim() ? confirmDeadline.trim() : undefined,
      version: 1,
      versions: [
        {
          version: 1,
          title: cleanTitle,
          summary: cleanSummary,
          content: cleanContent,
          updatedBy: actor.fullName,
          updatedAt: createdAt,
          changeNote: needsApproval ? 'Gửi trình duyệt phát hành' : 'Phát hành lần đầu',
        },
      ],
      authorName: actor.fullName,
      authorDepartment: actor.department,
      sourceFileName: attachment?.fileName || (typeof sourceFileName === 'string' ? sourceFileName.trim() || undefined : undefined),
      sourceUrl: typeof sourceUrl === 'string' && sourceUrl.trim().startsWith('https://') ? sourceUrl.trim() : undefined,
      attachment,
      distributionHistory: [
        {
          id: makeServerId('dist'),
          action: 'published',
          actorUid: actor.uid,
          actorName: actor.fullName,
          category: validCategory,
          recipientCount: validRecipients.length,
          recipientNames: assigneeNames,
          timestamp: createdAt,
          note: needsApproval
            ? 'Đã gửi chờ người có thẩm quyền phê duyệt'
            : `Phân phối vào ${[validCategory, ...extraCats]
                .map((c) =>
                  c === 'school'
                    ? 'Nhà trường'
                    : c === 'professional'
                      ? 'Chuyên môn'
                      : c === 'party'
                        ? 'Đảng'
                        : c === 'union'
                          ? 'Công đoàn/Đoàn thể'
                          : 'Văn bản cấp trên'
                )
                .join(', ')}`,
        },
      ],
      idempotencyKey: cleanIdemKey || undefined,
      approvalStatus: needsApproval ? 'pending_approval' : 'approved',
      approvedBy: needsApproval ? undefined : actor.fullName,
      approvedByUid: needsApproval ? undefined : actor.uid,
      approvedAt: needsApproval ? undefined : createdAt,
      status: needsApproval ? 'pending_approval' : 'published',
      schoolYear: currentSy,
      schoolId: SCHOOL_ID,
      createdBy: actor.uid,
      createdAt,
    };

    // Auto-create linked task for selected assignees
    let nextTasks = schoolDb.data.tasks;
    if (createTask !== false) {
      const domainScope: TaskDomainScope =
        category === 'party' ? 'party' : category === 'professional' ? 'professional' : 'school';
      const displayAssignee =
        validRecipients.length >= totalEligible
          ? category === 'party'
            ? 'Toàn thể Đảng viên'
            : 'Toàn thể CBGVNV'
          : assigneeNames.length <= 3
            ? assigneeNames.join(', ')
            : `${assigneeNames.slice(0, 3).join(', ')} (+${assigneeNames.length - 3} người)`;

      const autoTask: TaskItem = {
        id: makeServerId('tsk'),
        title: cleanTitle,
        description: cleanSummary,
        assigneeName: displayAssignee,
        assigneeDepartment:
          validRecipients.length === 1 ? validRecipients[0].department : actor.department || 'Ban giám hiệu',
        targetType: validRecipients.length === 1 ? 'Cá nhân' : category === 'professional' ? 'Tổ chuyên môn' : 'Ban giám hiệu',
        domainScope,
        dueDate: newAnnouncement.confirmDeadline || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        progress: 0,
        taskStatus: 'Mới giao',
        linkedAnnouncementId: annId,
        linkedDocumentNumber: newAnnouncement.documentNumber,
        comments: [],
        schoolYear: currentSy,
        schoolId: SCHOOL_ID,
        status: 'active',
        createdBy: actor.uid,
        createdAt,
      };
      nextTasks = [autoTask, ...schoolDb.data.tasks];
    }

    const auditItem = appendServerAuditLog({
      actor,
      action: needsApproval ? 'Trình duyệt công văn / thông báo' : 'Phát hành thông báo & Phân phối',
      actionType: needsApproval ? 'announcement_submit_approval' : 'announcement_publish',
      module: 'Trung tâm thông báo',
      targetType: 'announcement',
      targetId: annId,
      targetLabel: `${code} - ${cleanTitle}`,
      afterSummary: `Trạng thái: ${newAnnouncement.status} · Bộ phận: ${[validCategory, ...extraCats].join(', ')}`,
      detail: `${needsApproval ? 'Trình duyệt' : 'Phát hành'} ${code} (${[validCategory, ...extraCats].join(', ')}) tới ${validRecipients.length} nhân sự${
        attachment ? ` · Tệp: ${attachment.fileName}` : ''
      }`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      announcements: [newAnnouncement, ...schoolDb.data.announcements],
      tasks: nextTasks,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };

    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });

    return res.json({
      ok: true,
      announcement: newAnnouncement,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
    });
  });

  // Approve or Reject pending announcement (Section VIII & IX)
  app.post('/api/announcements/:id/approve', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.canApproveAnnouncement) {
      return res.status(403).json({ error: 'Tài khoản của bạn không có quyền duyệt văn bản / thông báo.' });
    }

    const annId = String(req.params.id || '');
    const idx = schoolDb.data.announcements.findIndex((a) => a.id === annId);
    if (idx < 0) return res.status(404).json({ error: 'Không tìm thấy văn bản / thông báo.' });

    const existing = schoolDb.data.announcements[idx];
    if (existing.category === 'party' && !perms.canManageParty) {
      return res.status(403).json({ error: 'Chỉ Cấp ủy / Ban giám hiệu được phân quyền Đảng mới có quyền duyệt văn bản Đảng.' });
    }

    const { decision, rejectionReason, additionalCategories, clientId } = req.body ?? {};
    const nowIso = new Date().toISOString();
    const VALID_CATS: AnnouncementCategory[] = ['school', 'professional', 'party', 'union', 'directive'];
    const extraCats: AnnouncementCategory[] = Array.isArray(additionalCategories)
      ? Array.from(
          new Set(
            additionalCategories.filter(
              (c): c is AnnouncementCategory =>
                VALID_CATS.includes(c) && c !== existing.category && perms.canPublishCategory(c)
            )
          )
        )
      : existing.additionalCategories || [];

    const isReject = decision === 'reject';
    const updatedAnn: Announcement = isReject
      ? {
          ...existing,
          status: 'rejected',
          approvalStatus: 'rejected',
          rejectionReason: typeof rejectionReason === 'string' && rejectionReason.trim() ? rejectionReason.trim() : 'Cần chỉnh sửa lại nội dung',
          updatedAt: nowIso,
        }
      : {
          ...existing,
          additionalCategories: extraCats.length > 0 ? extraCats : undefined,
          status: 'published',
          approvalStatus: 'approved',
          approvedBy: actor.fullName,
          approvedByUid: actor.uid,
          approvedAt: nowIso,
          updatedAt: nowIso,
        };

    const auditItem = appendServerAuditLog({
      actor,
      action: isReject ? 'Từ chối duyệt văn bản' : 'Duyệt & Phát hành văn bản',
      actionType: isReject ? 'announcement_reject' : 'announcement_approve',
      module: 'Trung tâm thông báo',
      targetType: 'announcement',
      targetId: existing.id,
      targetLabel: `${existing.code} - ${existing.title}`,
      beforeSummary: `Trạng thái: ${existing.status}`,
      afterSummary: `Trạng thái: ${updatedAnn.status}${isReject ? ` · Lý do: ${updatedAnn.rejectionReason}` : ''}`,
      detail: isReject
        ? `Từ chối duyệt ${existing.code}: ${updatedAnn.rejectionReason}`
        : `Phê duyệt và phát hành ${existing.code} vào ${[updatedAnn.category, ...(updatedAnn.additionalCategories || [])].join(', ')}.`,
    });

    const nextAnnouncements = schoolDb.data.announcements.map((a, i) => (i === idx ? updatedAnn : a));
    const nextState: SchoolStateData = {
      ...schoolDb.data,
      announcements: nextAnnouncements,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });
    return res.json({
      ok: true,
      announcement: updatedAnn,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
    });
  });

  // Recall published announcement (Section VII & IX)
  app.post('/api/announcements/:id/recall', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.isLeadership && !perms.canApproveAnnouncement) {
      return res.status(403).json({ error: 'Bạn không có quyền thu hồi thông báo.' });
    }
    const annId = String(req.params.id || '');
    const existing = schoolDb.data.announcements.find((a) => a.id === annId);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy thông báo.' });

    const nowIso = new Date().toISOString();
    const updatedAnn: Announcement = {
      ...existing,
      status: 'recalled',
      approvalStatus: 'recalled',
      recalledBy: actor.fullName,
      recalledAt: nowIso,
      updatedAt: nowIso,
    };

    const auditItem = appendServerAuditLog({
      actor,
      action: 'Thu hồi thông báo',
      actionType: 'announcement_recall',
      module: 'Trung tâm thông báo',
      targetType: 'announcement',
      targetId: existing.id,
      targetLabel: `${existing.code} - ${existing.title}`,
      beforeSummary: `Trạng thái: ${existing.status}`,
      afterSummary: 'Trạng thái: recalled (Đã thu hồi)',
      detail: `${actor.fullName} đã thu hồi thông báo ${existing.code}.`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      announcements: schoolDb.data.announcements.map((a) => (a.id === annId ? updatedAnn : a)),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      announcement: updatedAnn,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
    });
  });

  // Delete (archive) announcement (Leadership / Admin only)
  app.delete('/api/announcements/:id', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.canDeleteRecords) {
      return res.status(403).json({ error: 'Chỉ Ban giám hiệu / Quản trị viên mới có quyền xóa văn bản.' });
    }
    const annId = String(req.params.id || '');
    const existing = schoolDb.data.announcements.find((a) => a.id === annId);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy văn bản cần xóa.' });

    const auditItem = appendServerAuditLog({
      actor,
      action: 'Xóa văn bản / thông báo',
      actionType: 'announcement_delete',
      module: 'Trung tâm thông báo',
      targetType: 'announcement',
      targetId: existing.id,
      targetLabel: `${existing.code} - ${existing.title}`,
      beforeSummary: `Trạng thái: ${existing.status}`,
      afterSummary: 'Trạng thái: archived (Đã xóa lưu trữ)',
      detail: `${actor.fullName} chuyển lưu trữ / xóa văn bản ${existing.code}.`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      announcements: schoolDb.data.announcements.map((a) =>
        a.id === annId ? { ...a, status: 'archived', updatedAt: new Date().toISOString() } : a
      ),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
    });
  });

  // Individual user Read Receipt endpoint (Section IX — separate from publish, per-user & per-version)
  app.post('/api/announcements/:id/read', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập để ghi nhận đã đọc.' });
    const perms = resolvePermissions(actor);
    const annId = String(req.params.id || '');
    const ann = schoolDb.data.announcements.find((a) => a.id === annId && a.status === 'published');
    if (!ann) return res.status(404).json({ error: 'Không tìm thấy thông báo đang phát hành.' });
    if (ann.category === 'party' && !perms.canAccessParty) {
      return res.status(403).json({ error: 'Không có quyền truy cập thông báo Đảng.' });
    }

    const already = schoolDb.data.readReceipts.find(
      (r) => r.announcementId === ann.id && r.announcementVersion === ann.version && r.userId === actor.uid
    );
    if (already) {
      return res.json({
        ok: true,
        alreadyRead: true,
        receipt: already,
        version: schoolDb.version,
        updatedAt: schoolDb.updatedAt,
        data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
      });
    }

    const receipt: AnnouncementReadReceipt = {
      id: `${ann.id}_v${ann.version}_${actor.uid}`.replace(/[^a-zA-Z0-9_-]/g, '_'),
      announcementId: ann.id,
      announcementVersion: ann.version,
      userId: actor.uid,
      fullName: actor.fullName,
      department: actor.department,
      confirmedAt: new Date().toISOString(),
      schoolId: SCHOOL_ID,
    };

    const auditItem = appendServerAuditLog({
      actor,
      action: 'Đánh dấu đã đọc thông báo',
      actionType: 'announcement_read',
      module: 'Trung tâm thông báo',
      targetType: 'announcement',
      targetId: ann.id,
      targetLabel: `${ann.code} (v${ann.version})`,
      detail: `${actor.fullName} đã mở và xác nhận đọc thông báo ${ann.code} (phiên bản v${ann.version}).`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      readReceipts: [receipt, ...schoolDb.data.readReceipts],
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof req.body?.clientId === 'string' ? req.body.clientId : undefined,
      actorName: actor.fullName,
    });
    return res.json({
      ok: true,
      receipt,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
    });
  });

  // =========================================================================
  // Section II: Idempotent 3 Campuses & 54 Classes Structure Initialization
  // =========================================================================

  app.post('/api/campuses/initialize-structure', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.isLeadership && !perms.isAdmin) {
      return res.status(403).json({ error: 'Chỉ Quản trị viên / Ban giám hiệu mới có quyền khởi tạo cấu trúc điểm trường & lớp.' });
    }

    const currentSy = schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label || '2026-2027';
    const result = initializeOfficialCampusesAndClasses({
      existingCampuses: schoolDb.data.campuses,
      existingClasses: schoolDb.data.classes,
      schoolYear: currentSy,
      actorUid: actor.uid,
    });

    const auditItem = appendServerAuditLog({
      actor,
      action: 'Khởi tạo cấu trúc Điểm trường & Lớp học',
      actionType: 'structure_init',
      module: 'Điểm trường & Lớp học',
      targetType: 'classes',
      detail: `Khởi tạo kiểm tra trùng: thêm mới ${result.addedCampuses} điểm trường, ${result.addedClasses} lớp (bỏ qua ${result.skippedClasses} lớp đã tồn tại).`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      campuses: result.campuses,
      classes: result.classes,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      addedCampuses: result.addedCampuses,
      addedClasses: result.addedClasses,
      skippedClasses: result.skippedClasses,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
    });
  });

  // =========================================================================
  // Section III: External Database / API Student Sync
  // =========================================================================

  app.post('/api/students/sync-external', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.isLeadership && !perms.isAdmin) {
      return res.status(403).json({ error: 'Chỉ Ban giám hiệu / Quản trị viên mới có quyền đồng bộ học sinh từ hệ thống ngoài.' });
    }

    const { students: incomingList, sourceName } = req.body ?? {};
    if (!Array.isArray(incomingList) || incomingList.length === 0) {
      return res.status(400).json({ error: 'Danh sách học sinh đồng bộ từ hệ thống ngoài bị trống hoặc không hợp lệ.' });
    }

    const currentSy = schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label || '2026-2027';
    const classByName = new Map(
      schoolDb.data.classes
        .filter((c) => c.status !== 'archived' && c.status !== 'deleted')
        .map((c) => [c.name.trim().toUpperCase(), c])
    );

    const nextStudents = [...schoolDb.data.students];
    let added = 0;
    let skipped = 0;
    const nowIso = new Date().toISOString();

    for (const raw of incomingList) {
      if (!raw || typeof raw !== 'object') {
        skipped++;
        continue;
      }
      const fullName = String(raw.fullName || '').trim();
      const studentCode = String(raw.studentCode || '').trim().toUpperCase();
      const classNameRaw = String(raw.className || '').trim().toUpperCase();
      const targetClass = classByName.get(classNameRaw) || schoolDb.data.classes[0];
      if (!fullName || !studentCode || !targetClass) {
        skipped++;
        continue;
      }
      const dob = String(raw.dob || '2019-01-01').trim();
      const dup = findDuplicateStudent(
        { studentCode, fullName, dob, className: targetClass.name },
        nextStudents.filter((s) => s.status !== 'deleted')
      );
      if (dup) {
        skipped++;
        continue;
      }
      const creds = generateStudentCredentials(studentCode, dob);
      const created: Student = {
        id: makeServerId('hs'),
        studentCode,
        fullName,
        dob,
        gender: raw.gender === 'Nữ' ? 'Nữ' : 'Nam',
        ethnicity: String(raw.ethnicity || 'Kinh').trim(),
        address: String(raw.address || 'Phường Hoài Nhơn, Tỉnh Gia Lai').trim(),
        parentName: String(raw.parentName || '').trim(),
        parentPhone: String(raw.parentPhone || '').trim(),
        classId: targetClass.id,
        className: targetClass.name,
        grade: targetClass.grade,
        campusId: targetClass.campusId,
        campusName: targetClass.campusName,
        schoolYear: currentSy,
        studyStatus: 'Đang học',
        isDisability: Boolean(raw.isDisability),
        isPolicyStudent: Boolean(raw.isPolicyStudent),
        policyNote: raw.policyNote ? String(raw.policyNote).trim() : undefined,
        accountUsername: creds.accountUsername,
        accountPassword: creds.accountPassword,
        transferHistory: [],
        schoolId: SCHOOL_ID,
        status: 'active',
        createdBy: actor.uid,
        createdAt: nowIso,
      };
      nextStudents.unshift(created);
      added++;
    }

    const auditItem = appendServerAuditLog({
      actor,
      action: 'Đồng bộ học sinh từ Database/API ngoài',
      actionType: 'student_external_sync',
      module: 'Học sinh',
      targetType: 'student',
      detail: `Đồng bộ từ ${String(sourceName || 'API ngoài')}: thêm mới ${added} học sinh, bỏ qua ${skipped} trùng/không hợp lệ.`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      students: nextStudents,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      added,
      skipped,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
    });
  });

  // =========================================================================
  // Section IV: Equipment Defect Reporting & 5-Stage Maintenance Workflow
  // =========================================================================

  app.post('/api/equipment-reports', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập để gửi báo cáo thiết bị hư hỏng.' });
    const perms = resolvePermissions(actor);

    const {
      equipmentName,
      campusId,
      roomOrClass,
      description,
      priority,
      reportedDate,
      evidenceFileName,
      evidenceMimeType,
      evidenceBase64,
      clientId,
    } = req.body ?? {};

    if (typeof equipmentName !== 'string' || !equipmentName.trim()) {
      return res.status(400).json({ error: 'Vui lòng nhập Tên thiết bị hư hỏng.' });
    }
    if (typeof description !== 'string' || !description.trim()) {
      return res.status(400).json({ error: 'Vui lòng mô tả tình trạng hư hỏng của thiết bị.' });
    }

    const campus = schoolDb.data.campuses.find((c) => c.id === campusId) || schoolDb.data.campuses[0];
    if (!campus) return res.status(400).json({ error: 'Không tìm thấy điểm trường hợp lệ.' });

    let evidenceImageUrl: string | undefined;
    let cleanEvidenceName: string | undefined;
    if (typeof evidenceBase64 === 'string' && evidenceBase64.trim()) {
      const cleanBase64 = evidenceBase64.includes(',') ? evidenceBase64.split(',')[1] : evidenceBase64;
      const buf = Buffer.from(cleanBase64, 'base64');
      if (buf.length > 0 && buf.length <= MAX_IMAGE_BYTES) {
        const validFmt = detectValidImageFormat(buf, String(evidenceFileName || 'evidence.jpg'), String(evidenceMimeType || ''));
        if (!validFmt) {
          return res.status(400).json({ error: 'Hình ảnh minh chứng chỉ hỗ trợ định dạng JPG, PNG hoặc WEBP.' });
        }
        const imgId = makeServerId('evd');
        const storedName = `${imgId}${validFmt.ext}`;
        ensureDataDirs();
        fs.writeFileSync(path.join(GALLERY_UPLOADS_DIR, storedName), buf);
        filesIndex.files[imgId] = {
          id: imgId,
          kind: 'gallery',
          storedName,
          originalName: path.basename(String(evidenceFileName || storedName)),
          mimeType: validFmt.mime,
          sizeBytes: buf.length,
          category: 'Nhà trường',
          uploadedBy: actor.uid,
          uploadedAt: new Date().toISOString(),
        };
        writeJsonAtomic(FILES_INDEX_FILE, filesIndex);
        evidenceImageUrl = `/api/files/gallery/${imgId}`;
        cleanEvidenceName = filesIndex.files[imgId].originalName;
      }
    }

    const nowIso = new Date().toISOString();
    const currentSy = schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label || '2026-2027';
    const existingReports = schoolDb.data.equipmentReports || [];
    const reportCode = `BH-${new Date().getFullYear()}-${String(existingReports.length + 1).padStart(3, '0')}`;
    const validPriority = priority === 'Khẩn' || priority === 'Cao' || priority === 'Bình thường' ? priority : 'Cao';

    const report: EquipmentDefectReport = {
      id: makeServerId('eqr'),
      reportCode,
      equipmentName: equipmentName.trim(),
      campusId: campus.id,
      campusName: campus.name,
      roomOrClass: String(roomOrClass || 'Chưa ghi phòng').trim(),
      description: description.trim(),
      evidenceImageUrl,
      evidenceFileName: cleanEvidenceName,
      reportedDate:
        typeof reportedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(reportedDate.trim())
          ? reportedDate.trim()
          : nowIso.slice(0, 10),
      priority: validPriority,
      reportStatus: 'Mới báo hỏng',
      reportedByUid: actor.uid,
      reportedByName: actor.fullName,
      assignedDepartment: 'Tổ Văn phòng & Ban giám hiệu',
      notifiedRoles: ['Admin', 'Ban giám hiệu', 'Văn thư / Thiết bị'],
      statusHistory: [
        {
          id: makeServerId('eqh'),
          status: 'Mới báo hỏng',
          updatedByUid: actor.uid,
          updatedByName: actor.fullName,
          updatedAt: nowIso,
          note: 'Gửi báo cáo thiết bị hư hỏng và tự động thông báo bộ phận phụ trách & BGH',
        },
      ],
      schoolYear: currentSy,
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: actor.uid,
      createdAt: nowIso,
    };

    const auditItem = appendServerAuditLog({
      actor,
      action: 'Báo cáo thiết bị hư hỏng',
      actionType: 'equipment_report_create',
      module: 'Cơ sở vật chất',
      targetType: 'equipment_report',
      targetId: report.id,
      targetLabel: `${reportCode} - ${report.equipmentName}`,
      afterSummary: `Mới báo hỏng · ${campus.name} · ${report.roomOrClass} · Ưu tiên: ${validPriority}`,
      detail: `${actor.fullName} báo hỏng "${report.equipmentName}" tại ${campus.name} (${report.roomOrClass}).`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      equipmentReports: [report, ...existingReports],
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });
    return res.json({
      ok: true,
      report,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
    });
  });

  app.patch('/api/equipment-reports/:id/status', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.canManageAssets && !perms.isLeadership) {
      return res.status(403).json({
        error: 'Chỉ Ban giám hiệu, Quản trị viên hoặc bộ phận phụ trách CSVC mới có quyền cập nhật trạng thái sửa chữa.',
      });
    }

    const reportId = String(req.params.id || '');
    const existingReports = schoolDb.data.equipmentReports || [];
    const target = existingReports.find((r) => r.id === reportId);
    if (!target) return res.status(404).json({ error: 'Không tìm thấy phiếu báo hỏng thiết bị.' });

    const { reportStatus, note, clientId } = req.body ?? {};
    if (!EQUIPMENT_REPORT_STATUSES.includes(reportStatus as EquipmentReportStatus)) {
      return res.status(400).json({ error: 'Trạng thái sửa chữa không hợp lệ.' });
    }

    const nowIso = new Date().toISOString();
    const nextStatus = reportStatus as EquipmentReportStatus;
    const updatedReport: EquipmentDefectReport = {
      ...target,
      reportStatus: nextStatus,
      updatedAt: nowIso,
      statusHistory: [
        ...(target.statusHistory || []),
        {
          id: makeServerId('eqh'),
          status: nextStatus,
          updatedByUid: actor.uid,
          updatedByName: actor.fullName,
          updatedAt: nowIso,
          note: typeof note === 'string' && note.trim() ? note.trim() : undefined,
        },
      ],
    };

    const auditItem = appendServerAuditLog({
      actor,
      action: 'Cập nhật tình trạng sửa chữa thiết bị',
      actionType: 'equipment_report_status',
      module: 'Cơ sở vật chất',
      targetType: 'equipment_report',
      targetId: target.id,
      targetLabel: `${target.reportCode} - ${target.equipmentName}`,
      beforeSummary: `Trạng thái cũ: ${target.reportStatus}`,
      afterSummary: `Trạng thái mới: ${nextStatus}`,
      detail: `${actor.fullName} chuyển phiếu ${target.reportCode} (${target.equipmentName}) từ "${target.reportStatus}" sang "${nextStatus}"${note ? ` — ${note}` : ''}.`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      equipmentReports: existingReports.map((r) => (r.id === reportId ? updatedReport : r)),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });
    return res.json({
      ok: true,
      report: updatedReport,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
    });
  });

  // =========================================================================
  // Section VII: Immutable School-Wide Audit Log API (Read-Only, RBAC Gated)
  // =========================================================================

  app.get('/api/audit-logs', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập để xem lịch sử hoạt động.' });
    const perms = resolvePermissions(actor);
    if (!perms.canViewAuditLogs) {
      return res.status(403).json({
        error: 'Tài khoản của bạn không được cấp quyền xem Lịch sử hoạt động toàn trường.',
      });
    }

    const diskLogs = loadImmutableAuditLogs();
    const seen = new Set(diskLogs.map((l) => l.id));
    const allLogs = [
      ...diskLogs,
      ...(schoolDb.data.auditLogs || []).filter((l) => !seen.has(l.id)),
    ];

    const actorFilter = String(req.query.actor || '').trim().toLowerCase();
    const deptFilter = String(req.query.department || '').trim().toLowerCase();
    const typeFilter = String(req.query.actionType || '').trim().toLowerCase();
    const search = String(req.query.search || '').trim().toLowerCase();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();

    const filtered = allLogs.filter((log) => {
      if (!perms.isLeadership && !perms.isAdmin) {
        // Team leaders see logs for their own department + their own actions
        const sameDept = (log.department || '').toLowerCase() === actor.department.toLowerCase();
        if (!sameDept && log.actorUid !== actor.uid) return false;
      }
      if (actorFilter && !`${log.actorName} ${log.actorUsername || ''} ${log.actorEmail}`.toLowerCase().includes(actorFilter)) {
        return false;
      }
      if (deptFilter && deptFilter !== 'all' && (log.department || '').toLowerCase() !== deptFilter) {
        return false;
      }
      if (typeFilter && typeFilter !== 'all' && (log.actionType || log.action).toLowerCase() !== typeFilter) {
        return false;
      }
      if (dateFrom && log.createdAt.slice(0, 10) < dateFrom) return false;
      if (dateTo && log.createdAt.slice(0, 10) > dateTo) return false;
      if (search) {
        const hay = `${log.action} ${log.module} ${log.actorName} ${log.targetLabel || ''} ${log.detail}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const integrity = verifyAuditLogChain();
    return res.json({
      ok: true,
      total: filtered.length,
      integrity,
      logs: filtered.slice(0, 500),
    });
  });

  app.post('/api/audit-logs/export-recorded', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(sess.user);
    if (!perms.canExportAuditLogs) {
      return res.status(403).json({ error: 'Bạn không có quyền xuất báo cáo nhật ký hoạt động.' });
    }
    const rowCount = Number(req.body?.rowCount || 0);
    appendServerAuditLog({
      actor: sess.user,
      action: 'Xuất báo cáo Nhật ký hoạt động toàn trường',
      actionType: 'audit_export',
      module: 'Nhật ký hoạt động',
      targetType: 'audit_logs',
      targetLabel: `Excel (${rowCount} bản ghi)`,
      sessionId: sess.sid,
      detail: `${sess.user.fullName} xuất báo cáo Excel gồm ${rowCount} bản ghi lịch sử hoạt động toàn trường.`,
    });
    return res.json({ ok: true });
  });

  // =========================================================================
  // SUPER ADMIN User Lock/Unlock, Granular Permissions Matrix & System Status
  // =========================================================================

  app.post('/api/admin/users/:uid/status', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    if (!resolvePermissions(sess.user).canManageUsers) {
      return res.status(403).json({ error: 'Chỉ SUPER ADMIN mới có quyền khóa/mở khóa tài khoản.' });
    }
    const targetUid = String(req.params.uid || '').trim();
    const nextStatus = req.body?.status === 'inactive' ? 'inactive' : 'active';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    const guard = validateSuperAdminProtection({
      users: schoolDb.data.users,
      targetUid,
      nextStatus,
    });
    if (!guard.ok) return res.status(400).json({ error: guard.error });

    const target = schoolDb.data.users.find((u) => u.uid === targetUid)!;
    const prevStatus = target.status;
    const nowIso = new Date().toISOString();

    const nextUsers = schoolDb.data.users.map((u) =>
      u.uid === targetUid
        ? {
            ...u,
            status: nextStatus as UserProfile['status'],
            lockedReason: nextStatus === 'inactive' ? reason || 'Khóa bởi SUPER ADMIN' : undefined,
            lockedAt: nextStatus === 'inactive' ? nowIso : undefined,
          }
        : u
    );

    if (nextStatus === 'inactive') {
      revokeUserSessions(targetUid);
    }

    appendServerAuditLog({
      actor: sess.user,
      action: nextStatus === 'inactive' ? 'Khóa tài khoản người dùng' : 'Mở khóa tài khoản người dùng',
      actionType: nextStatus === 'inactive' ? 'account_lock' : 'account_unlock',
      module: 'Quản trị hệ thống',
      targetType: 'account',
      targetId: target.uid,
      targetLabel: isAdminAccount(target) ? ADMIN_USERNAME : target.email,
      beforeSummary: `Trạng thái: ${prevStatus}`,
      afterSummary: `Trạng thái: ${nextStatus}${reason ? ` (${reason})` : ''}`,
      sessionId: sess.sid,
      detail: `${sess.user.fullName} ${nextStatus === 'inactive' ? 'khóa và thu hồi toàn bộ phiên của' : 'mở khóa'} tài khoản ${target.fullName}.`,
    });

    const { version, updatedAt } = persistSchoolDb(
      { ...schoolDb.data, users: nextUsers, auditLogs: schoolDb.data.auditLogs },
      { clientId: typeof req.body?.clientId === 'string' ? req.body.clientId : undefined, actorName: sess.user.fullName }
    );

    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopePartyDataForUser({
        state: schoolDb.data,
        user: sess.user,
        canAccessParty: resolvePermissions(sess.user).canAccessParty,
      }),
    });
  });

  app.put('/api/admin/users/:uid/permissions', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    if (!resolvePermissions(sess.user).canManageUsers) {
      return res.status(403).json({ error: 'Chỉ SUPER ADMIN mới có quyền cấp hoặc thu hồi quyền hạn tài khoản.' });
    }
    const targetUid = String(req.params.uid || '').trim();
    const { roles, customPermissions, isPartyMember, clientId } = req.body ?? {};
    if (!Array.isArray(roles) || roles.length === 0) {
      return res.status(400).json({ error: 'Vui lòng chọn ít nhất 01 vai trò cho tài khoản.' });
    }

    const cleanRoles = Array.from(new Set(roles.filter((r): r is RoleCode => typeof r === 'string')));
    const guard = validateSuperAdminProtection({
      users: schoolDb.data.users,
      targetUid,
      nextRoles: cleanRoles,
    });
    if (!guard.ok) return res.status(400).json({ error: guard.error });

    const target = schoolDb.data.users.find((u) => u.uid === targetUid)!;
    const prevRolesStr = target.roles.join(', ');
    const nextRolesStr = cleanRoles.join(', ');
    const cleanMatrix: UserPermissionMatrix | undefined =
      customPermissions && typeof customPermissions === 'object'
        ? (customPermissions as UserPermissionMatrix)
        : target.customPermissions;

    const nextUsers = schoolDb.data.users.map((u) =>
      u.uid === targetUid
        ? {
            ...u,
            roles: cleanRoles,
            customPermissions: cleanMatrix,
            isPartyMember: typeof isPartyMember === 'boolean' ? isPartyMember : u.isPartyMember,
          }
        : u
    );

    appendServerAuditLog({
      actor: sess.user,
      action: 'Cấp / điều chỉnh quyền chi tiết tài khoản',
      actionType: 'role_permissions_update',
      module: 'Quản trị hệ thống',
      targetType: 'account',
      targetId: target.uid,
      targetLabel: target.fullName,
      beforeSummary: `Vai trò: ${prevRolesStr} | Đảng viên: ${target.isPartyMember ? 'Có' : 'Không'}`,
      afterSummary: `Vai trò: ${nextRolesStr} | Đảng viên: ${(typeof isPartyMember === 'boolean' ? isPartyMember : target.isPartyMember) ? 'Có' : 'Không'}`,
      sessionId: sess.sid,
      detail: `${sess.user.fullName} cập nhật phân quyền chi tiết cho ${target.fullName}.`,
    });

    const { version, updatedAt } = persistSchoolDb(
      { ...schoolDb.data, users: nextUsers, auditLogs: schoolDb.data.auditLogs },
      { clientId: typeof clientId === 'string' ? clientId : undefined, actorName: sess.user.fullName }
    );

    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopePartyDataForUser({
        state: schoolDb.data,
        user: sess.user,
        canAccessParty: resolvePermissions(sess.user).canAccessParty,
      }),
    });
  });

  app.get('/api/admin/system-status', (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    if (!resolvePermissions(sess.user).canManageUsers) {
      return res.status(403).json({ error: 'Chỉ SUPER ADMIN mới có quyền kiểm tra trạng thái hệ thống.' });
    }
    const now = Date.now();
    const activeSessionsCount = Object.values(sessionsStore.sessions).filter((s) => s.exp > now).length;
    const lastBackupMs = backupsIndex.lastBackupAt ? new Date(backupsIndex.lastBackupAt).getTime() : 0;
    const backupOverdue = !lastBackupMs || now - lastBackupMs > 26 * 60 * 60 * 1000;
    const auditChain = verifyAuditLogChain();
    const adminCred = authStore.credentials[ADMIN_UID];

    return res.json({
      ok: true,
      dbVersion: schoolDb.version,
      dbUpdatedAt: schoolDb.updatedAt,
      activeSessionsCount,
      sseClientsCount: sseSubscribers.size,
      totalUsers: schoolDb.data.users.length,
      lockedUsersCount: schoolDb.data.users.filter((u) => u.status === 'inactive').length,
      totalStaff: schoolDb.data.staff.length,
      totalPartyMembers: (schoolDb.data.partyMembers || []).filter((m) => m.isActivePartyMember !== false).length,
      backupSnapshotsCount: backupsIndex.snapshots.length,
      lastBackupAt: backupsIndex.lastBackupAt,
      lastBackupStatus: backupsIndex.lastBackupStatus,
      backupOverdue,
      auditChain,
      superAdminMustChangePassword: Boolean(adminCred?.mustChangePassword),
      superAdminTwoFactorEnabled: Boolean(adminCred?.twoFactorEnabled),
    });
  });

  // =========================================================================
  // Section VI: Independent Backup & Restore API (Admin / Principal Only)
  // =========================================================================

  app.get('/api/backups', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.canManageBackups) {
      return res.status(403).json({
        error: 'Chỉ Quản trị viên / Hiệu trưởng mới có quyền quản lý sao lưu & phục hồi.',
      });
    }
    return res.json({
      ok: true,
      retentionDays: backupsIndex.retentionDays,
      autoDailyEnabled: backupsIndex.autoDailyEnabled,
      lastBackupAt: backupsIndex.lastBackupAt,
      lastBackupStatus: backupsIndex.lastBackupStatus,
      snapshots: backupsIndex.snapshots,
    });
  });

  app.post('/api/backups/create', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.canManageBackups) {
      return res.status(403).json({ error: 'Chỉ Quản trị viên / Hiệu trưởng mới được tạo bản sao lưu.' });
    }
    try {
      const note = typeof req.body?.note === 'string' ? req.body.note.trim() : undefined;
      const snapshot = createBackupSnapshot({ type: 'manual', actor, note });
      return res.json({
        ok: true,
        snapshot,
        retentionDays: backupsIndex.retentionDays,
        autoDailyEnabled: backupsIndex.autoDailyEnabled,
        lastBackupAt: backupsIndex.lastBackupAt,
        lastBackupStatus: backupsIndex.lastBackupStatus,
        snapshots: backupsIndex.snapshots,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi tạo bản sao lưu.';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/backups/settings', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.canManageBackups) {
      return res.status(403).json({ error: 'Chỉ Quản trị viên / Hiệu trưởng mới được cấu hình sao lưu.' });
    }
    const { retentionDays, autoDailyEnabled } = req.body ?? {};
    const prevSummary = `Lưu giữ ${backupsIndex.retentionDays} ngày · Tự động hằng ngày: ${backupsIndex.autoDailyEnabled}`;
    if (typeof retentionDays === 'number' && retentionDays >= 1 && retentionDays <= 365) {
      backupsIndex.retentionDays = Math.round(retentionDays);
    }
    if (typeof autoDailyEnabled === 'boolean') {
      backupsIndex.autoDailyEnabled = autoDailyEnabled;
    }
    pruneExpiredBackups();
    writeJsonAtomic(BACKUPS_INDEX_FILE, backupsIndex);

    appendServerAuditLog({
      actor,
      action: 'Cập nhật chính sách sao lưu',
      actionType: 'backup_settings',
      module: 'Sao lưu & Phục hồi',
      beforeSummary: prevSummary,
      afterSummary: `Lưu giữ ${backupsIndex.retentionDays} ngày · Tự động hằng ngày: ${backupsIndex.autoDailyEnabled}`,
      detail: `Cập nhật chính sách lưu giữ bản sao lưu thành ${backupsIndex.retentionDays} ngày (tự động hằng ngày: ${backupsIndex.autoDailyEnabled ? 'Bật' : 'Tắt'}).`,
    });

    return res.json({
      ok: true,
      retentionDays: backupsIndex.retentionDays,
      autoDailyEnabled: backupsIndex.autoDailyEnabled,
      snapshots: backupsIndex.snapshots,
    });
  });

  // Dry-run Staging Restore Preview (validates checksum & compares scope before touching production)
  app.post('/api/backups/:id/preview', async (req, res) => {
    try {
      const actor = resolveAuthenticatedUser(req);
      if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      const perms = resolvePermissions(actor);
      if (!perms.canManageBackups) {
        return res.status(403).json({ error: 'Chỉ Quản trị viên / Hiệu trưởng mới có quyền kiểm tra bản sao lưu.' });
      }
      const backupId = path.basename(String(req.params.id || ''));
      const snap = backupsIndex.snapshots.find((s) => s.id === backupId);
      if (!snap) return res.status(404).json({ error: 'Không tìm thấy phiên bản sao lưu.' });

      const dbBackupPath = path.join(BACKUPS_DIR, backupId, 'school-db.backup.json');
      await ensureLocalFileFromCloud(dbBackupPath, `backups/${backupId}/school-db.backup.json`);
      if (!fs.existsSync(dbBackupPath)) {
        return res.status(404).json({ error: 'Tệp sao lưu không còn tồn tại trên phân vùng lưu trữ.' });
      }
      const raw = fs.readFileSync(dbBackupPath, 'utf8');
      const actualChecksum = crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
      const integrityValid = actualChecksum === snap.checksumSha256;
      const parsed = JSON.parse(raw) as PersistedSchoolDb;

      return res.json({
        ok: true,
        integrityValid,
        snapshot: snap,
        currentCounts: {
          campuses: schoolDb.data.campuses.length,
          classes: schoolDb.data.classes.length,
          students: schoolDb.data.students.filter((s) => s.status !== 'deleted').length,
          staff: schoolDb.data.staff.length,
          announcements: schoolDb.data.announcements.length,
          equipmentReports: (schoolDb.data.equipmentReports || []).length,
          auditLogs: schoolDb.data.auditLogs.length,
        },
        backupCounts: {
          campuses: parsed.data.campuses.length,
          classes: parsed.data.classes.length,
          students: parsed.data.students.filter((s) => s.status !== 'deleted').length,
          staff: parsed.data.staff.length,
          announcements: parsed.data.announcements.length,
          equipmentReports: (parsed.data.equipmentReports || []).length,
          auditLogs: parsed.data.auditLogs.length,
        },
        attachmentsRecoverable: snap.attachmentsCount,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi kiểm tra bản sao lưu.';
      return res.status(500).json({ error: msg });
    }
  });

  // Confirmed Restore with automatic Pre-Restore Safety Snapshot & Attachment Recovery
  app.post('/api/backups/:id/restore', async (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.canManageBackups) {
      return res.status(403).json({ error: 'Chỉ Quản trị viên / Hiệu trưởng mới có quyền phục hồi dữ liệu.' });
    }
    if (req.body?.confirmed !== true) {
      return res.status(400).json({ error: 'Yêu cầu xác nhận rõ ràng trước khi thực hiện phục hồi dữ liệu Production.' });
    }

    const backupId = path.basename(String(req.params.id || ''));
    const snap = backupsIndex.snapshots.find((s) => s.id === backupId);
    if (!snap) return res.status(404).json({ error: 'Không tìm thấy phiên bản sao lưu để phục hồi.' });

    const snapDir = path.join(BACKUPS_DIR, backupId);
    const dbBackupPath = path.join(snapDir, 'school-db.backup.json');
    try {
      await ensureLocalFileFromCloud(dbBackupPath, `backups/${backupId}/school-db.backup.json`);
      await ensureLocalFileFromCloud(
        path.join(snapDir, 'files-index.backup.json'),
        `backups/${backupId}/files-index.backup.json`
      );
    } catch {
      // handled by existsSync check below
    }
    if (!fs.existsSync(dbBackupPath)) {
      return res.status(404).json({ error: 'Tệp sao lưu bị thiếu trên hệ thống lưu trữ độc lập.' });
    }

    const raw = fs.readFileSync(dbBackupPath, 'utf8');
    const actualChecksum = crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
    if (actualChecksum !== snap.checksumSha256) {
      return res.status(400).json({ error: 'Kiểm tra toàn vẹn SHA-256 thất bại! Bản sao lưu có dấu hiệu bị hỏng.' });
    }

    // 1. Always create a pre-restore safety snapshot first so rollback is guaranteed
    const safetySnap = createBackupSnapshot({
      type: 'pre_restore',
      actor,
      note: `Bản dự phòng an toàn tự động trước khi phục hồi về ${backupId}`,
    });

    try {
      const parsed = JSON.parse(raw) as PersistedSchoolDb;
      const requestedScopes: BackupRestoreScope[] =
        Array.isArray(req.body?.restoreScopes) && req.body.restoreScopes.length > 0
          ? req.body.restoreScopes
          : ['all'];
      const restoreAll = requestedScopes.includes('all');
      const hasScope = (s: BackupRestoreScope) => restoreAll || requestedScopes.includes(s);

      // 2. Restore attachments & files index if restoring all or announcements/party
      let restoredDocs = 0;
      let restoredGallery = 0;
      if (restoreAll || hasScope('announcements_docs') || hasScope('party')) {
        const filesIndexBackup = path.join(snapDir, 'files-index.backup.json');
        if (fs.existsSync(filesIndexBackup)) {
          const parsedIdx = JSON.parse(fs.readFileSync(filesIndexBackup, 'utf8')) as Partial<FilesIndexStore>;
          if (parsedIdx?.files) {
            filesIndex.files = { ...filesIndex.files, ...parsedIdx.files };
            writeJsonAtomic(FILES_INDEX_FILE, filesIndex);
          }
        }
        restoredDocs = copyDirRecursiveSync(path.join(snapDir, 'uploads', 'documents'), DOC_UPLOADS_DIR);
        restoredGallery = copyDirRecursiveSync(path.join(snapDir, 'uploads', 'gallery'), GALLERY_UPLOADS_DIR);
      }

      const scopeSummary = restoreAll ? 'Toàn bộ hệ thống' : requestedScopes.join(', ');

      // 3. Preserve immutable audit logs across restore and append restore record
      const auditItem = appendServerAuditLog({
        actor,
        action: 'Phục hồi dữ liệu từ bản sao lưu',
        actionType: 'backup_restore',
        module: 'Sao lưu & Phục hồi',
        targetType: 'backup',
        targetId: backupId,
        targetLabel: backupId,
        beforeSummary: `Bản dự phòng an toàn đã tạo: ${safetySnap.id}`,
        afterSummary: `Phục hồi (${scopeSummary}) mốc ${snap.createdAt} (${restoredDocs + restoredGallery} tệp đính kèm)`,
        detail: `${actor.fullName} phục hồi dữ liệu [${scopeSummary}] từ bản sao lưu ${backupId}. Bản quay lại an toàn: ${safetySnap.id}.`,
      });

      const preservedLogs = loadImmutableAuditLogs().slice(0, 500);
      const cur = schoolDb.data;
      const bak = parsed.data;
      const restoredState: SchoolStateData = restoreAll
        ? {
            ...bak,
            equipmentReports: Array.isArray(bak.equipmentReports) ? bak.equipmentReports : [],
            auditLogs: preservedLogs.length > 0 ? preservedLogs : [auditItem, ...(bak.auditLogs || [])],
          }
        : {
            ...cur,
            ...(hasScope('staff_users')
              ? { staff: bak.staff, users: bak.users, teams: bak.teams }
              : {}),
            ...(hasScope('party')
              ? {
                  partyCommittee: bak.partyCommittee,
                  partyBranches: bak.partyBranches,
                  partyMembers: bak.partyMembers,
                  partyMeetings: bak.partyMeetings,
                  partyPositionHistory: bak.partyPositionHistory || [],
                  partyTransferHistory: bak.partyTransferHistory || [],
                  partyChangeEvents: bak.partyChangeEvents || [],
                }
              : {}),
            ...(hasScope('students_classes')
              ? {
                  campuses: bak.campuses,
                  classes: bak.classes,
                  students: bak.students,
                  studentWeeklyRecords: bak.studentWeeklyRecords,
                }
              : {}),
            ...(hasScope('announcements_docs')
              ? {
                  announcements: bak.announcements,
                  readReceipts: bak.readReceipts,
                  reminders: bak.reminders,
                  documents: bak.documents,
                  schedules: bak.schedules,
                  tasks: bak.tasks,
                }
              : {}),
            ...(hasScope('assets_equipment')
              ? {
                  assets: bak.assets,
                  equipmentReports: Array.isArray(bak.equipmentReports) ? bak.equipmentReports : [],
                  activityPhotos: bak.activityPhotos,
                }
              : {}),
            auditLogs: preservedLogs.length > 0 ? preservedLogs : [auditItem, ...(cur.auditLogs || [])],
          };

      const { version, updatedAt } = persistSchoolDb(restoredState, { actorName: actor.fullName });
      return res.json({
        ok: true,
        restoredFrom: backupId,
        restoredScopes: requestedScopes,
        safetyBackupId: safetySnap.id,
        restoredAttachments: restoredDocs + restoredGallery,
        version,
        updatedAt,
        data: scopePartyDataForUser({
          state: schoolDb.data,
          user: actor,
          canAccessParty: perms.canAccessParty,
        }),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi phục hồi dữ liệu.';
      return res.status(500).json({
        error: `Phục hồi thất bại (${msg}). Dữ liệu gốc được bảo vệ tại bản dự phòng ${safetySnap.id}.`,
      });
    }
  });

  app.get('/api/backups/:id/download', async (req, res) => {
    try {
      const actor = resolveAuthenticatedUser(req);
      if (!actor || !resolvePermissions(actor).canManageBackups) {
        return res.status(403).json({ error: 'Không có quyền tải bản sao lưu.' });
      }
      const backupId = path.basename(String(req.params.id || ''));
      const dbBackupPath = path.join(BACKUPS_DIR, backupId, 'school-db.backup.json');
      await ensureLocalFileFromCloud(dbBackupPath, `backups/${backupId}/school-db.backup.json`);
      if (!fs.existsSync(dbBackupPath)) return res.status(404).json({ error: 'Không tìm thấy bản sao lưu.' });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="EDU_HOAINHON_${backupId}.json"`);
      return res.sendFile(dbBackupPath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi tải bản sao lưu.';
      return res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/backups/:id', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor || !resolvePermissions(actor).isAdmin) {
      return res.status(403).json({ error: 'Chỉ Quản trị viên hệ thống mới có quyền xóa bản sao lưu cũ.' });
    }
    if (backupsIndex.snapshots.length <= 1) {
      return res.status(400).json({ error: 'Không thể xóa bản sao lưu duy nhất còn lại để đảm bảo an toàn dữ liệu.' });
    }
    const backupId = path.basename(String(req.params.id || ''));
    const exists = backupsIndex.snapshots.some((s) => s.id === backupId);
    if (!exists) return res.status(404).json({ error: 'Không tìm thấy bản sao lưu.' });

    backupsIndex.snapshots = backupsIndex.snapshots.filter((s) => s.id !== backupId);
    const snapDir = path.join(BACKUPS_DIR, backupId);
    if (fs.existsSync(snapDir)) {
      fs.rmSync(snapDir, { recursive: true, force: true });
    }
    writeJsonAtomic(BACKUPS_INDEX_FILE, backupsIndex);

    appendServerAuditLog({
      actor,
      action: 'Xóa bản sao lưu cũ',
      actionType: 'backup_delete',
      module: 'Sao lưu & Phục hồi',
      targetType: 'backup',
      targetId: backupId,
      targetLabel: backupId,
      detail: `${actor.fullName} xóa bản sao lưu ${backupId}.`,
    });

    return res.json({ ok: true, snapshots: backupsIndex.snapshots });
  });

  // =========================================================================
  // Multi-Image Gallery Upload & Access-Controlled Image Serving (Section III)
  // =========================================================================

  app.post('/api/uploads/images', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập để đăng hình ảnh hoạt động.' });
    }
    const perms = resolvePermissions(actor);
    if (!perms.canManageGallery) {
      return res.status(403).json({
        error: 'Tài khoản của bạn không có quyền đăng hình ảnh hoạt động.',
      });
    }

    const { category, eventDate, schoolYear, images, clientId } = req.body ?? {};
    if (category !== 'Nhà trường' && category !== 'Chuyên môn' && category !== 'Đảng bộ') {
      return res.status(400).json({
        error: 'Vui lòng chọn đúng 01 mục phân loại hình ảnh: Nhà trường, Chuyên môn hoặc Đảng bộ.',
      });
    }

    if (!perms.canManageGalleryCategory(category)) {
      return res.status(403).json({
        error: `Tài khoản của bạn không có quyền đăng hình ảnh vào mục "${category}".`,
      });
    }

    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ error: 'Vui lòng chọn ít nhất 01 tệp hình ảnh (JPG, JPEG, PNG, WEBP).' });
    }
    if (images.length > MAX_IMAGES_PER_BATCH) {
      return res.status(400).json({
        error: `Mỗi lần chỉ hỗ trợ tải tối đa ${MAX_IMAGES_PER_BATCH} hình ảnh.`,
      });
    }

    const cleanEventDate =
      typeof eventDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(eventDate.trim())
        ? eventDate.trim()
        : new Date().toISOString().slice(0, 10);
    const currentSy =
      (typeof schoolYear === 'string' && schoolYear.trim()) ||
      schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label ||
      '2026-2027';

    const createdPhotos: ActivityPhoto[] = [];
    const nowIso = new Date().toISOString();
    ensureDataDirs();

    for (let i = 0; i < images.length; i++) {
      const item = images[i] as {
        fileName?: string;
        mimeType?: string;
        fileBase64?: string;
        title?: string;
        description?: string;
      };
      if (!item || typeof item.fileBase64 !== 'string' || !item.fileBase64.trim()) {
        return res.status(400).json({ error: `Hình ảnh thứ ${i + 1} không hợp lệ.` });
      }
      const cleanBase64 = item.fileBase64.includes(',') ? item.fileBase64.split(',')[1] : item.fileBase64;
      const buf = Buffer.from(cleanBase64, 'base64');
      if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) {
        return res.status(413).json({
          error: `Hình ảnh "${item.fileName || `#${i + 1}`}" vượt quá dung lượng tối đa 10MB hoặc bị lỗi.`,
        });
      }
      const validFmt = detectValidImageFormat(buf, String(item.fileName || ''), String(item.mimeType || ''));
      if (!validFmt) {
        return res.status(400).json({
          error: `Tệp "${item.fileName || `#${i + 1}`}" không phải định dạng ảnh hợp lệ (chỉ chấp nhận JPG, JPEG, PNG, WEBP).`,
        });
      }

      const imageId = makeServerId('img');
      const storedName = `${imageId}${validFmt.ext}`;
      fs.writeFileSync(path.join(GALLERY_UPLOADS_DIR, storedName), buf);
      if (isCloudBlobEnabled()) {
        queueCloudTask(writeCloudBuffer(`uploads/gallery/${storedName}`, buf, validFmt.mime));
      }

      filesIndex.files[imageId] = {
        id: imageId,
        kind: 'gallery',
        storedName,
        originalName: path.basename(String(item.fileName || storedName)),
        mimeType: validFmt.mime,
        sizeBytes: buf.length,
        category,
        uploadedBy: actor.uid,
        uploadedAt: nowIso,
      };

      const fallbackTitle = item.fileName
        ? path.basename(item.fileName, path.extname(item.fileName)).replace(/[_-]+/g, ' ')
        : `Hình ảnh ${category} ${cleanEventDate}`;

      createdPhotos.push({
        id: makeServerId('pho'),
        title: (typeof item.title === 'string' && item.title.trim()) || fallbackTitle,
        category,
        imageUrl: `/api/files/gallery/${imageId}`,
        description: typeof item.description === 'string' ? item.description.trim() : '',
        eventDate: cleanEventDate,
        views: 1,
        uploadedByName: actor.fullName,
        schoolYear: currentSy,
        schoolId: SCHOOL_ID,
        status: 'active',
        createdBy: actor.uid,
        createdAt: nowIso,
      });
    }

    writeJsonAtomic(FILES_INDEX_FILE, filesIndex);

    const auditItem: AuditLog = {
      id: makeServerId('log'),
      action: 'Đăng hình ảnh hoạt động',
      module: 'Hình ảnh hoạt động',
      actorName: actor.fullName,
      actorEmail: actor.email,
      detail: `Đăng ${createdPhotos.length} hình ảnh vào riêng mục "${category}"`,
      createdAt: nowIso,
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: actor.uid,
    };

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      activityPhotos: [...createdPhotos, ...schoolDb.data.activityPhotos],
      auditLogs: [auditItem, ...schoolDb.data.auditLogs].slice(0, 200),
    };

    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });

    return res.json({
      ok: true,
      photos: createdPhotos,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
    });
  });

  app.get('/api/files/gallery/:imageId', async (req, res) => {
    try {
      const imageId = String(req.params.imageId || '').trim();
      if (!/^[a-zA-Z0-9_-]{4,80}$/.test(imageId)) {
        return res.status(400).json({ error: 'Mã hình ảnh không hợp lệ.' });
      }

      const meta = filesIndex.files[imageId];
      if (!meta || meta.kind !== 'gallery') {
        return res.status(404).json({ error: 'Không tìm thấy hình ảnh.' });
      }

      if (meta.category === 'Đảng bộ') {
        const actor = resolveAuthenticatedUser(req);
        if (!actor || !resolvePermissions(actor).canAccessParty) {
          return res.status(403).json({
            error: 'Hình ảnh thuộc mục Đảng bộ chỉ hiển thị với tài khoản Đảng viên được phân quyền.',
          });
        }
      }

      const fullPath = path.join(GALLERY_UPLOADS_DIR, path.basename(meta.storedName));
      await ensureLocalFileFromCloud(fullPath, `uploads/gallery/${path.basename(meta.storedName)}`);
      if (!fs.existsSync(fullPath)) {
        return res.status(404).json({ error: 'Hình ảnh không tồn tại trên máy chủ.' });
      }

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('Content-Type', meta.mimeType || 'image/jpeg');
      return res.sendFile(fullPath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi tải hình ảnh.';
      return res.status(500).json({ error: msg });
    }
  });

  // =========================================================================
  // Comprehensive Party Committee (ĐẢNG BỘ) RBAC-Enforced Backend APIs
  // =========================================================================

  const resolvePartyAttachmentFromId = (attachmentId: unknown, note?: string): PartyAttachment | undefined => {
    if (typeof attachmentId !== 'string' || !attachmentId.trim()) return undefined;
    const stored = filesIndex.files[attachmentId.trim()];
    if (!stored || stored.kind !== 'document') return undefined;
    stored.category = 'party';
    writeJsonAtomic(FILES_INDEX_FILE, filesIndex);
    return {
      id: stored.id,
      fileName: stored.originalName,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      url: `/api/files/documents/${stored.id}`,
      uploadedAt: stored.uploadedAt,
      note: note?.trim() || undefined,
    };
  };

  // 1. Link / Unlink Staff Member Party Status (ZERO duplication, preserves all Party history)
  app.post('/api/party/staff-status', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

    const perms = resolvePermissions(actor);
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canChangePartyStatus && !perms.isAdmin) {
      return res.status(403).json({
        error: 'Chỉ Bí thư / Phó Bí thư Đảng bộ hoặc Quản trị hệ thống mới có quyền thay đổi tình trạng Đảng viên.',
      });
    }

    const { staffId, isPartyMember, branchId, reason, clientId } = req.body ?? {};
    if (typeof staffId !== 'string' || !staffId.trim() || typeof isPartyMember !== 'boolean') {
      return res.status(400).json({ error: 'Thiếu mã nhân sự hoặc tình trạng Đảng viên hợp lệ.' });
    }

    const staffItem = schoolDb.data.staff.find((s) => s.id === staffId.trim());
    if (!staffItem) {
      return res.status(404).json({ error: 'Không tìm thấy hồ sơ giáo viên / nhân viên tương ứng.' });
    }

    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    const existingMember = (schoolDb.data.partyMembers || []).find((m) => m.staffId === staffItem.id);

    // Turning OFF Party status when Party profile exists REQUIRES an explicit reason and NEVER deletes history
    if (!isPartyMember && existingMember && !cleanReason) {
      return res.status(400).json({
        error: 'Vui lòng nhập lý do thay đổi tình trạng Đảng viên (hồ sơ và lịch sử Đảng cũ sẽ được bảo toàn).',
      });
    }

    const nowIso = new Date().toISOString();
    const activeBranches = (schoolDb.data.partyBranches || []).filter(
      (b) => b.branchStatus !== 'Đã kết thúc' && b.status !== 'ended'
    );
    const targetBranch =
      (typeof branchId === 'string' && activeBranches.find((b) => b.id === branchId)) ||
      activeBranches[0] ||
      schoolDb.data.partyBranches[0];

    const nextStaff = schoolDb.data.staff.map((s) =>
      s.id === staffItem.id ? { ...s, isPartyMember } : s
    );

    let nextPartyMembers = [...(schoolDb.data.partyMembers || [])];
    let targetMember: PartyMember | undefined;

    if (isPartyMember) {
      if (existingMember) {
        targetMember = {
          ...existingMember,
          fullName: staffItem.fullName,
          dob: staffItem.dob || existingMember.dob,
          isActivePartyMember: true,
          partyStatus: 'Đang sinh hoạt',
          status: 'Đang sinh hoạt',
          statusChangeReason: cleanReason || existingMember.statusChangeReason,
          branchId: targetBranch && !existingMember.branchId ? targetBranch.id : existingMember.branchId,
          branchName: targetBranch && !existingMember.branchName ? targetBranch.name : existingMember.branchName,
          updatedAt: nowIso,
          updatedBy: actor.fullName,
        };
        nextPartyMembers = nextPartyMembers.map((m) => (m.id === existingMember.id ? targetMember! : m));
      } else {
        targetMember = {
          id: `pm-${staffItem.id}`,
          recordCode: `DV-${String(nextPartyMembers.length + 1).padStart(3, '0')}`,
          staffId: staffItem.id,
          fullName: staffItem.fullName,
          dob: staffItem.dob || '',
          joinPartyDate: '',
          officialDate: '',
          branchId: targetBranch?.id || 'pb-1',
          branchName: targetBranch?.name || 'Chi bộ trực thuộc 1',
          partyPosition: 'Đảng viên',
          partyPositions: ['Đảng viên'],
          qualification: staffItem.qualification || '',
          memberType: 'Chính thức',
          transferHistory: 'Đưa vào danh sách Đảng bộ từ hồ sơ nhân sự',
          cccdMasked: 'Chưa cập nhật',
          hasCccd: false,
          attachments: [],
          partyStatus: 'Đang sinh hoạt',
          isActivePartyMember: true,
          partyScope: PARTY_SCOPE,
          schoolId: SCHOOL_ID,
          status: 'Đang sinh hoạt',
          createdBy: actor.uid,
          updatedAt: nowIso,
          updatedBy: actor.fullName,
        };
        nextPartyMembers = [targetMember, ...nextPartyMembers];
      }
    } else if (existingMember) {
      targetMember = {
        ...existingMember,
        isActivePartyMember: false,
        partyStatus: 'Ngừng sinh hoạt Đảng',
        status: 'Ngừng sinh hoạt Đảng',
        statusChangeReason: cleanReason,
        updatedAt: nowIso,
        updatedBy: actor.fullName,
      };
      nextPartyMembers = nextPartyMembers.map((m) => (m.id === existingMember.id ? targetMember! : m));
    }

    const changeEvent: PartyChangeEventRecord = {
      id: makeServerId('pev'),
      eventType: 'Thay đổi tình trạng Đảng',
      partyMemberId: targetMember?.id,
      staffId: staffItem.id,
      memberName: staffItem.fullName,
      branchId: targetMember?.branchId,
      branchName: targetMember?.branchName,
      eventDate: nowIso.slice(0, 10),
      summary: isPartyMember
        ? `Xác nhận là Đảng viên & liên kết hồ sơ nhân sự (${staffItem.staffCode})${cleanReason ? ` — ${cleanReason}` : ''}`
        : `Chuyển sang Không phải đảng viên (bảo toàn lịch sử Đảng). Lý do: ${cleanReason}`,
      beforeData: staffItem.isPartyMember ? 'Đảng viên' : 'Không phải đảng viên',
      afterData: isPartyMember ? 'Đảng viên' : 'Không phải đảng viên',
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
    };

    const currentSy = schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label || '2026-2027';
    let nextUsers = syncUsersWithStaff(schoolDb.data.users, nextStaff, currentSy);
    nextUsers = syncUserPartyRolesFromMember(
      nextUsers,
      staffItem.id,
      targetMember ? normalizePartyPositions(targetMember) : ['Đảng viên'],
      isPartyMember
    );

    appendServerAuditLog({
      actor,
      action: isPartyMember ? 'Liên kết Đảng viên từ hồ sơ nhân sự' : 'Cập nhật ngừng sinh hoạt Đảng',
      actionType: 'party_status_change',
      module: 'Đảng bộ',
      targetType: 'party_member',
      targetId: targetMember?.id || staffItem.id,
      targetLabel: staffItem.fullName,
      beforeSummary: staffItem.isPartyMember ? 'Đảng viên' : 'Không phải đảng viên',
      afterSummary: isPartyMember ? 'Đảng viên' : `Không phải đảng viên (Lý do: ${cleanReason})`,
      detail: changeEvent.summary,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      staff: nextStaff,
      users: nextUsers,
      partyMembers: nextPartyMembers,
      partyChangeEvents: [changeEvent, ...(schoolDb.data.partyChangeEvents || [])],
      auditLogs: schoolDb.data.auditLogs,
    };

    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });

    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: perms.canAccessParty }),
    });
  });

  // 2. Update Party Committee Structure (Đảng bộ nhà trường) with automatic Position History
  app.put('/api/party/committee', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canManagePartyStructure) {
      return res.status(403).json({
        error: 'Chỉ Bí thư / Phó Bí thư Đảng bộ hoặc Quản trị hệ thống mới có quyền kiện toàn cơ cấu Đảng bộ.',
      });
    }

    const {
      name,
      term,
      workProgram,
      secretaryStaffId,
      viceSecretaryStaffId,
      committeeMemberStaffIds,
      decisionNumber,
      decisionDate,
      attachmentId,
      note,
      clientId,
    } = req.body ?? {};

    const activeMembers = (schoolDb.data.partyMembers || []).filter((m) => m.isActivePartyMember !== false);
    const findActiveByStaff = (sid?: string) =>
      typeof sid === 'string' && sid.trim()
        ? activeMembers.find((m) => m.staffId === sid.trim())
        : undefined;

    if (secretaryStaffId && !findActiveByStaff(secretaryStaffId)) {
      return res.status(400).json({
        error: 'Chỉ người đã được xác nhận là Đảng viên đang sinh hoạt mới được phân công làm Bí thư Đảng bộ.',
      });
    }
    if (viceSecretaryStaffId && !findActiveByStaff(viceSecretaryStaffId)) {
      return res.status(400).json({
        error: 'Chỉ người đã được xác nhận là Đảng viên đang sinh hoạt mới được phân công làm Phó Bí thư Đảng bộ.',
      });
    }

    const reqCommitteeIds: string[] = Array.isArray(committeeMemberStaffIds)
      ? Array.from(new Set(committeeMemberStaffIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)))
      : [];
    for (const cid of reqCommitteeIds) {
      if (!findActiveByStaff(cid)) {
        return res.status(400).json({
          error: 'Chỉ người đã được xác nhận là Đảng viên mới được phân công làm Ủy viên Đảng bộ.',
        });
      }
    }

    // Anti-self-elevation guard: non-secretary/non-admin cannot promote themselves to Bí thư Đảng bộ
    if (
      partyPerms.partyRoleLevel !== 'admin_or_secretary' &&
      actor.staffId &&
      secretaryStaffId === actor.staffId
    ) {
      return res.status(403).json({ error: 'Không được phép tự nâng quyền làm Bí thư Đảng bộ.' });
    }

    const prevComm = schoolDb.data.partyCommittee;
    const secMember = findActiveByStaff(secretaryStaffId);
    const viceMember = findActiveByStaff(viceSecretaryStaffId);
    const commMembers = reqCommitteeIds
      .map((sid) => findActiveByStaff(sid))
      .filter((m): m is PartyMember => Boolean(m));

    const nowIso = new Date().toISOString();
    const effDate = typeof decisionDate === 'string' && decisionDate.trim() ? decisionDate.trim() : nowIso.slice(0, 10);
    const attachment = resolvePartyAttachmentFromId(attachmentId, 'Quyết định kiện toàn Đảng bộ');

    const newPosHistory: PartyPositionHistoryRecord[] = [];
    const newEvents: PartyChangeEventRecord[] = [];

    if ((prevComm.secretaryStaffId || '') !== (secMember?.staffId || '')) {
      newPosHistory.push({
        id: makeServerId('pph'),
        scopeLevel: 'Đảng bộ',
        previousStaffId: prevComm.secretaryStaffId,
        previousHolderName: prevComm.secretaryName || 'Chưa phân công',
        previousPosition: 'Bí thư Đảng bộ',
        newStaffId: secMember?.staffId,
        newHolderName: secMember?.fullName || 'Chưa xác nhận theo quyết định',
        newPosition: 'Bí thư Đảng bộ',
        startDate: effDate,
        endDate: prevComm.secretaryStaffId ? effDate : undefined,
        decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || undefined : undefined,
        decisionDate: effDate,
        attachment,
        note: typeof note === 'string' ? note.trim() || undefined : undefined,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID,
      });
    }

    if ((prevComm.viceSecretaryStaffId || '') !== (viceMember?.staffId || '')) {
      newPosHistory.push({
        id: makeServerId('pph'),
        scopeLevel: 'Đảng bộ',
        previousStaffId: prevComm.viceSecretaryStaffId,
        previousHolderName: prevComm.viceSecretaryName || 'Chưa phân công',
        previousPosition: 'Phó Bí thư Đảng bộ',
        newStaffId: viceMember?.staffId,
        newHolderName: viceMember?.fullName || 'Chưa xác nhận theo quyết định',
        newPosition: 'Phó Bí thư Đảng bộ',
        startDate: effDate,
        endDate: prevComm.viceSecretaryStaffId ? effDate : undefined,
        decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || undefined : undefined,
        decisionDate: effDate,
        attachment,
        note: typeof note === 'string' ? note.trim() || undefined : undefined,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID,
      });
    }

    const prevCommSet = new Set(prevComm.committeeMemberStaffIds || []);
    const nextCommSet = new Set(reqCommitteeIds);
    const addedComm = commMembers.filter((m) => m.staffId && !prevCommSet.has(m.staffId));
    for (const added of addedComm) {
      newPosHistory.push({
        id: makeServerId('pph'),
        scopeLevel: 'Đảng bộ',
        previousHolderName: 'Bổ sung mới',
        previousPosition: 'Ủy viên Đảng bộ',
        newStaffId: added.staffId,
        newHolderName: added.fullName,
        newPosition: 'Ủy viên Đảng bộ',
        startDate: effDate,
        decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || undefined : undefined,
        decisionDate: effDate,
        attachment,
        note: typeof note === 'string' ? note.trim() || undefined : undefined,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID,
      });
    }

    // Update committee-level Party positions on affected PartyMembers WITHOUT removing branch-level Party positions or touching StaffMember.position!
    let nextUsers = schoolDb.data.users;
    const nextPartyMembers = (schoolDb.data.partyMembers || []).map((m) => {
      if (!m.staffId || m.isActivePartyMember === false) return m;
      const nonCommittee = normalizePartyPositions(m).filter(
        (p) => p !== 'Bí thư Đảng bộ' && p !== 'Phó Bí thư Đảng bộ' && p !== 'Ủy viên Đảng bộ' && p !== 'Đảng viên'
      );
      const nextPositions: PartyPositionTitle[] = [];
      if (secMember?.staffId === m.staffId) nextPositions.push('Bí thư Đảng bộ');
      if (viceMember?.staffId === m.staffId) nextPositions.push('Phó Bí thư Đảng bộ');
      if (nextCommSet.has(m.staffId)) nextPositions.push('Ủy viên Đảng bộ');
      nextPositions.push(...nonCommittee);
      if (nextPositions.length === 0) nextPositions.push('Đảng viên');

      const deduped = Array.from(new Set(nextPositions));
      const changed =
        formatPartyPositionsLabel(deduped) !== formatPartyPositionsLabel(normalizePartyPositions(m));
      if (changed) {
        nextUsers = syncUserPartyRolesFromMember(nextUsers, m.staffId, deduped, true);
        return {
          ...m,
          partyPositions: deduped,
          partyPosition: formatPartyPositionsLabel(deduped),
          updatedAt: nowIso,
          updatedBy: actor.fullName,
        };
      }
      return m;
    });

    const nextCommittee: PartyCommitteeInfo = {
      ...prevComm,
      name: typeof name === 'string' && name.trim() ? name.trim() : prevComm.name,
      term: typeof term === 'string' && term.trim() ? term.trim() : prevComm.term,
      workProgram: typeof workProgram === 'string' ? workProgram.trim() : prevComm.workProgram,
      secretaryStaffId: secMember?.staffId,
      secretaryName: secMember?.fullName || 'Chưa xác nhận theo quyết định',
      viceSecretaryStaffId: viceMember?.staffId,
      viceSecretaryName: viceMember?.fullName || 'Chưa xác nhận theo quyết định',
      committeeMemberStaffIds: commMembers.map((m) => m.staffId!).filter(Boolean),
      committeeMembers: commMembers.map((m) => m.fullName),
      decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || prevComm.decisionNumber : prevComm.decisionNumber,
      decisionDate: effDate,
      updatedAt: nowIso,
      updatedBy: actor.fullName,
    };

    newEvents.push({
      id: makeServerId('pev'),
      eventType: 'Thay đổi chức vụ',
      memberName: nextCommittee.name,
      eventDate: effDate,
      summary: `Kiện toàn Ban chấp hành Đảng bộ${decisionNumber ? ` (QĐ số ${decisionNumber})` : ''}: Bí thư: ${nextCommittee.secretaryName}; Phó Bí thư: ${nextCommittee.viceSecretaryName}; Ủy viên: ${nextCommittee.committeeMembers.join(', ') || 'Chưa phân công'}`,
      beforeData: `Bí thư: ${prevComm.secretaryName} | Phó BT: ${prevComm.viceSecretaryName}`,
      afterData: `Bí thư: ${nextCommittee.secretaryName} | Phó BT: ${nextCommittee.viceSecretaryName}`,
      decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || undefined : undefined,
      attachment,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
    });

    appendServerAuditLog({
      actor,
      action: 'Kiện toàn cơ cấu Đảng bộ',
      actionType: 'party_committee_update',
      module: 'Đảng bộ',
      targetType: 'party_committee',
      targetId: nextCommittee.id,
      targetLabel: nextCommittee.name,
      beforeSummary: `Bí thư: ${prevComm.secretaryName}, Phó BT: ${prevComm.viceSecretaryName}`,
      afterSummary: `Bí thư: ${nextCommittee.secretaryName}, Phó BT: ${nextCommittee.viceSecretaryName}`,
      detail: newEvents[0].summary,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      users: nextUsers,
      partyCommittee: nextCommittee,
      partyMembers: nextPartyMembers,
      partyPositionHistory: [...newPosHistory, ...(schoolDb.data.partyPositionHistory || [])],
      partyChangeEvents: [...newEvents, ...(schoolDb.data.partyChangeEvents || [])],
      auditLogs: schoolDb.data.auditLogs,
    };

    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });

    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true }),
    });
  });

  // 3. Create New Party Branch (Chi bộ trực thuộc)
  app.post('/api/party/branches', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canManagePartyStructure) {
      return res.status(403).json({ error: 'Chỉ Bí thư / Phó Bí thư Đảng bộ mới có quyền thành lập Chi bộ mới.' });
    }

    const {
      name,
      code,
      meetingSchedule,
      establishedDate,
      secretaryStaffId,
      viceSecretaryStaffId,
      committeeMemberStaffIds,
      decisionNumber,
      clientId,
    } = req.body ?? {};

    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Vui lòng nhập tên Chi bộ trực thuộc.' });
    }

    const activeMembers = (schoolDb.data.partyMembers || []).filter((m) => m.isActivePartyMember !== false);
    const byStaff = (sid?: string) =>
      typeof sid === 'string' && sid.trim() ? activeMembers.find((m) => m.staffId === sid.trim()) : undefined;

    if (secretaryStaffId && !byStaff(secretaryStaffId)) {
      return res.status(400).json({ error: 'Bí thư Chi bộ phải là Đảng viên đã được xác nhận.' });
    }
    if (viceSecretaryStaffId && !byStaff(viceSecretaryStaffId)) {
      return res.status(400).json({ error: 'Phó Bí thư Chi bộ phải là Đảng viên đã được xác nhận.' });
    }

    const sec = byStaff(secretaryStaffId);
    const vice = byStaff(viceSecretaryStaffId);
    const commList = (Array.isArray(committeeMemberStaffIds) ? committeeMemberStaffIds : [])
      .map((sid: unknown) => (typeof sid === 'string' ? byStaff(sid) : undefined))
      .filter((m): m is PartyMember => Boolean(m));

    const nowIso = new Date().toISOString();
    const newBranch: PartyBranch = {
      id: makeServerId('pb'),
      code:
        typeof code === 'string' && code.trim()
          ? code.trim()
          : `CB-${String((schoolDb.data.partyBranches || []).length + 1).padStart(2, '0')}`,
      name: name.trim(),
      secretaryStaffId: sec?.staffId,
      secretaryName: sec?.fullName || 'Chưa kiện toàn theo quyết định',
      viceSecretaryStaffId: vice?.staffId,
      viceSecretaryName: vice?.fullName || 'Chưa kiện toàn theo quyết định',
      committeeMemberName: commList.map((m) => m.fullName).join(', ') || 'Chưa phân công',
      committeeMemberNames: commList.map((m) => m.fullName),
      committeeMemberStaffIds: commList.map((m) => m.staffId!).filter(Boolean),
      meetingSchedule:
        typeof meetingSchedule === 'string' && meetingSchedule.trim()
          ? meetingSchedule.trim()
          : 'Ngày 03 hàng tháng',
      establishedDate:
        typeof establishedDate === 'string' && establishedDate.trim()
          ? establishedDate.trim()
          : nowIso.slice(0, 10),
      branchStatus: 'Đang hoạt động',
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: actor.uid,
      updatedAt: nowIso,
      updatedBy: actor.fullName,
    };

    const event: PartyChangeEventRecord = {
      id: makeServerId('pev'),
      eventType: 'Cơ cấu Chi bộ',
      memberName: newBranch.name,
      branchId: newBranch.id,
      branchName: newBranch.name,
      eventDate: newBranch.establishedDate || nowIso.slice(0, 10),
      summary: `Thành lập Chi bộ mới: ${newBranch.name} (${newBranch.code})${decisionNumber ? ` — QĐ số ${decisionNumber}` : ''}`,
      afterData: `Bí thư: ${newBranch.secretaryName} | Phó BT: ${newBranch.viceSecretaryName}`,
      decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || undefined : undefined,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
    };

    appendServerAuditLog({
      actor,
      action: 'Thành lập Chi bộ mới',
      actionType: 'party_branch_create',
      module: 'Đảng bộ',
      targetType: 'party_branch',
      targetId: newBranch.id,
      targetLabel: newBranch.name,
      detail: event.summary,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      partyBranches: [...(schoolDb.data.partyBranches || []), newBranch],
      partyChangeEvents: [event, ...(schoolDb.data.partyChangeEvents || [])],
      auditLogs: schoolDb.data.auditLogs,
    };

    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });

    return res.json({
      ok: true,
      branch: newBranch,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true }),
    });
  });

  // 4. Edit / Rename / Reorganize Leadership / End Activity of a Chi bộ (never deletes history!)
  app.put('/api/party/branches/:id', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const branchId = String(req.params.id || '').trim();
    const existing = (schoolDb.data.partyBranches || []).find((b) => b.id === branchId);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy Chi bộ.' });

    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canEditBranch(branchId)) {
      return res.status(403).json({
        error: 'Bạn không có quyền chỉnh sửa cơ cấu hoặc nhân sự cấp ủy của Chi bộ này.',
      });
    }

    const {
      name,
      code,
      meetingSchedule,
      secretaryStaffId,
      viceSecretaryStaffId,
      committeeMemberStaffIds,
      branchStatus,
      endedDate,
      endReason,
      decisionNumber,
      decisionDate,
      attachmentId,
      clientId,
    } = req.body ?? {};

    // Ending branch activity or changing Bí thư Chi bộ requires Party Committee level
    if (
      !partyPerms.canManagePartyStructure &&
      (branchStatus === 'Đã kết thúc' ||
        (typeof secretaryStaffId === 'string' && secretaryStaffId !== (existing.secretaryStaffId || '')))
    ) {
      return res.status(403).json({
        error: 'Chỉ Bí thư / Phó Bí thư Đảng bộ mới có quyền kết thúc hoạt động Chi bộ hoặc thay đổi Bí thư Chi bộ.',
      });
    }

    const activeMembers = (schoolDb.data.partyMembers || []).filter((m) => m.isActivePartyMember !== false);
    const byStaff = (sid?: string) =>
      typeof sid === 'string' && sid.trim() ? activeMembers.find((m) => m.staffId === sid.trim()) : undefined;

    if (secretaryStaffId && !byStaff(secretaryStaffId)) {
      return res.status(400).json({ error: 'Bí thư Chi bộ phải là Đảng viên đang sinh hoạt.' });
    }
    if (viceSecretaryStaffId && !byStaff(viceSecretaryStaffId)) {
      return res.status(400).json({ error: 'Phó Bí thư Chi bộ phải là Đảng viên đang sinh hoạt.' });
    }

    const nextSec =
      secretaryStaffId !== undefined ? byStaff(secretaryStaffId) : byStaff(existing.secretaryStaffId);
    const nextVice =
      viceSecretaryStaffId !== undefined ? byStaff(viceSecretaryStaffId) : byStaff(existing.viceSecretaryStaffId);
    const nextCommIds: string[] = Array.isArray(committeeMemberStaffIds)
      ? Array.from(new Set(committeeMemberStaffIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)))
      : existing.committeeMemberStaffIds || [];
    const nextCommMembers = nextCommIds
      .map((sid) => byStaff(sid))
      .filter((m): m is PartyMember => Boolean(m));

    const nowIso = new Date().toISOString();
    const effDate = typeof decisionDate === 'string' && decisionDate.trim() ? decisionDate.trim() : nowIso.slice(0, 10);
    const attachment = resolvePartyAttachmentFromId(attachmentId, `Quyết định Chi bộ ${existing.name}`);

    const updatedBranch: PartyBranch = {
      ...existing,
      code: typeof code === 'string' && code.trim() ? code.trim() : existing.code,
      name: typeof name === 'string' && name.trim() ? name.trim() : existing.name,
      meetingSchedule:
        typeof meetingSchedule === 'string' && meetingSchedule.trim()
          ? meetingSchedule.trim()
          : existing.meetingSchedule,
      secretaryStaffId: nextSec?.staffId,
      secretaryName: nextSec?.fullName || 'Chưa kiện toàn theo quyết định',
      viceSecretaryStaffId: nextVice?.staffId,
      viceSecretaryName: nextVice?.fullName || 'Chưa kiện toàn theo quyết định',
      committeeMemberStaffIds: nextCommMembers.map((m) => m.staffId!).filter(Boolean),
      committeeMemberNames: nextCommMembers.map((m) => m.fullName),
      committeeMemberName: nextCommMembers.map((m) => m.fullName).join(', ') || 'Chưa phân công',
      branchStatus:
        branchStatus === 'Đã kết thúc' || branchStatus === 'Đang hoạt động'
          ? branchStatus
          : existing.branchStatus || 'Đang hoạt động',
      status: branchStatus === 'Đã kết thúc' ? 'ended' : 'active',
      endedDate:
        branchStatus === 'Đã kết thúc'
          ? (typeof endedDate === 'string' && endedDate.trim() ? endedDate.trim() : nowIso.slice(0, 10))
          : undefined,
      endReason: branchStatus === 'Đã kết thúc' ? String(endReason || '').trim() || 'Kết thúc theo quyết định' : undefined,
      updatedAt: nowIso,
      updatedBy: actor.fullName,
    };

    const posHistory: PartyPositionHistoryRecord[] = [];
    if ((existing.secretaryStaffId || '') !== (updatedBranch.secretaryStaffId || '')) {
      posHistory.push({
        id: makeServerId('pph'),
        scopeLevel: 'Chi bộ',
        branchId: updatedBranch.id,
        branchName: updatedBranch.name,
        previousStaffId: existing.secretaryStaffId,
        previousHolderName: existing.secretaryName,
        previousPosition: 'Bí thư Chi bộ',
        newStaffId: updatedBranch.secretaryStaffId,
        newHolderName: updatedBranch.secretaryName,
        newPosition: 'Bí thư Chi bộ',
        startDate: effDate,
        endDate: existing.secretaryStaffId ? effDate : undefined,
        decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || undefined : undefined,
        decisionDate: effDate,
        attachment,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID,
      });
    }
    if ((existing.viceSecretaryStaffId || '') !== (updatedBranch.viceSecretaryStaffId || '')) {
      posHistory.push({
        id: makeServerId('pph'),
        scopeLevel: 'Chi bộ',
        branchId: updatedBranch.id,
        branchName: updatedBranch.name,
        previousStaffId: existing.viceSecretaryStaffId,
        previousHolderName: existing.viceSecretaryName,
        previousPosition: 'Phó Bí thư Chi bộ',
        newStaffId: updatedBranch.viceSecretaryStaffId,
        newHolderName: updatedBranch.viceSecretaryName,
        newPosition: 'Phó Bí thư Chi bộ',
        startDate: effDate,
        endDate: existing.viceSecretaryStaffId ? effDate : undefined,
        decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || undefined : undefined,
        decisionDate: effDate,
        attachment,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID,
      });
    }

    // Sync branch name & branch-level positions on members in this branch (preserving committee-level Party roles!)
    const nextCommStaffSet = new Set(updatedBranch.committeeMemberStaffIds || []);
    let nextUsers = schoolDb.data.users;
    const nextMembers = (schoolDb.data.partyMembers || []).map((m) => {
      let changed = false;
      let nextM = { ...m };
      if (m.branchId === branchId && m.branchName !== updatedBranch.name) {
        nextM.branchName = updatedBranch.name;
        changed = true;
      }
      if (m.staffId && m.isActivePartyMember !== false && m.branchId === branchId) {
        const committeeRoles = normalizePartyPositions(m).filter(
          (p) => p === 'Bí thư Đảng bộ' || p === 'Phó Bí thư Đảng bộ' || p === 'Ủy viên Đảng bộ'
        );
        const branchRoles: PartyPositionTitle[] = [];
        if (updatedBranch.secretaryStaffId === m.staffId) branchRoles.push('Bí thư Chi bộ');
        if (updatedBranch.viceSecretaryStaffId === m.staffId) branchRoles.push('Phó Bí thư Chi bộ');
        if (nextCommStaffSet.has(m.staffId)) branchRoles.push('Ủy viên Chi bộ');
        const combined = Array.from(new Set<PartyPositionTitle>([...committeeRoles, ...branchRoles]));
        if (combined.length === 0) combined.push('Đảng viên');
        if (formatPartyPositionsLabel(combined) !== formatPartyPositionsLabel(normalizePartyPositions(m))) {
          nextM.partyPositions = combined;
          nextM.partyPosition = formatPartyPositionsLabel(combined);
          nextM.updatedAt = nowIso;
          nextM.updatedBy = actor.fullName;
          nextUsers = syncUserPartyRolesFromMember(nextUsers, m.staffId, combined, true);
          changed = true;
        }
      }
      return changed ? nextM : m;
    });

    const event: PartyChangeEventRecord = {
      id: makeServerId('pev'),
      eventType: 'Cơ cấu Chi bộ',
      memberName: updatedBranch.name,
      branchId: updatedBranch.id,
      branchName: updatedBranch.name,
      eventDate: effDate,
      summary:
        updatedBranch.branchStatus === 'Đã kết thúc'
          ? `Kết thúc hoạt động ${updatedBranch.name} (Lý do: ${updatedBranch.endReason})`
          : `Cập nhật ${updatedBranch.name} — Bí thư: ${updatedBranch.secretaryName}, Phó BT: ${updatedBranch.viceSecretaryName}`,
      beforeData: `${existing.name} (${existing.branchStatus || 'Đang hoạt động'}) | BT: ${existing.secretaryName}`,
      afterData: `${updatedBranch.name} (${updatedBranch.branchStatus}) | BT: ${updatedBranch.secretaryName}`,
      decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || undefined : undefined,
      attachment,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
    };

    appendServerAuditLog({
      actor,
      action: updatedBranch.branchStatus === 'Đã kết thúc' ? 'Kết thúc hoạt động Chi bộ' : 'Cập nhật Chi bộ',
      actionType: 'party_branch_update',
      module: 'Đảng bộ',
      targetType: 'party_branch',
      targetId: updatedBranch.id,
      targetLabel: updatedBranch.name,
      beforeSummary: event.beforeData,
      afterSummary: event.afterData,
      detail: event.summary,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      users: nextUsers,
      partyBranches: schoolDb.data.partyBranches.map((b) => (b.id === branchId ? updatedBranch : b)),
      partyMembers: nextMembers,
      partyPositionHistory: [...posHistory, ...(schoolDb.data.partyPositionHistory || [])],
      partyChangeEvents: [event, ...(schoolDb.data.partyChangeEvents || [])],
      auditLogs: schoolDb.data.auditLogs,
    };

    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });

    return res.json({
      ok: true,
      branch: updatedBranch,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true }),
    });
  });

  // 5. Update Party Member Detailed Profile (Encrypted CCCD, Independent Multi-Party Positions, Attachments, Audit Diff)
  app.put('/api/party/members/:id', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

    const memberId = String(req.params.id || '').trim();
    const existing = (schoolDb.data.partyMembers || []).find((m) => m.id === memberId);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy hồ sơ Đảng viên.' });

    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canEditMember(existing)) {
      return res.status(403).json({
        error: 'Bạn không có quyền chỉnh sửa hồ sơ Đảng viên thuộc Chi bộ này.',
      });
    }

    const {
      recordCode,
      branchId,
      partyPositions,
      joinPartyDate,
      officialDate,
      memberType,
      qualification,
      transferActivityDate,
      partyWorkProcess,
      notes,
      partyCardNumber,
      cccdPlain,
      partyStatus,
      decisionNumber,
      decisionDate,
      newAttachmentId,
      newAttachmentNote,
      removeAttachmentId,
      clientId,
    } = req.body ?? {};

    // Validate CCCD if provided
    let nextCccdEncrypted = existing.cccdEncrypted;
    let nextCccdMasked = existing.cccdMasked || 'Chưa cập nhật';
    let nextHasCccd = Boolean(existing.hasCccd || existing.cccdEncrypted);
    if (typeof cccdPlain === 'string') {
      const check = validateCccd(cccdPlain);
      if (!check.ok) return res.status(400).json({ error: check.error });
      if (check.normalized) {
        nextCccdEncrypted = encryptCccd(check.normalized);
        nextCccdMasked = maskCccd(check.normalized);
        nextHasCccd = true;
      }
    }

    // Validate independent multi-Party positions & anti-self-elevation
    const prevPositions = normalizePartyPositions(existing);
    let nextPositions = prevPositions;
    if (Array.isArray(partyPositions)) {
      const validPos = Array.from(
        new Set(
          partyPositions.filter((p: unknown): p is PartyPositionTitle =>
            typeof p === 'string' && PARTY_POSITION_CATALOG.includes(p as PartyPositionTitle)
          )
        )
      );
      nextPositions = validPos.length > 0 ? validPos : ['Đảng viên'];

      const positionsChanged =
        formatPartyPositionsLabel(nextPositions) !== formatPartyPositionsLabel(prevPositions);
      if (positionsChanged) {
        const includesCommitteeRole = nextPositions.some(
          (p) => p === 'Bí thư Đảng bộ' || p === 'Phó Bí thư Đảng bộ' || p === 'Ủy viên Đảng bộ'
        );
        if (includesCommitteeRole && !partyPerms.canAssignCommitteePositions) {
          return res.status(403).json({
            error: 'Chỉ Bí thư / Phó Bí thư Đảng bộ mới được phân công chức vụ cấp Đảng bộ.',
          });
        }
        if (!partyPerms.canAssignBranchPositions(existing.branchId)) {
          return res.status(403).json({
            error: 'Tài khoản của bạn không có quyền thay đổi chức vụ Đảng.',
          });
        }
        // Prevent self-escalation
        if (
          partyPerms.partyRoleLevel !== 'admin_or_secretary' &&
          actor.staffId &&
          existing.staffId === actor.staffId
        ) {
          return res.status(403).json({
            error: 'Không cho phép tự nâng chức vụ hoặc tự nâng quyền Đảng của chính mình.',
          });
        }
      }
    }

    // Validate branch change (only permitted for Party Committee leadership)
    let nextBranchId = existing.branchId;
    let nextBranchName = existing.branchName;
    if (typeof branchId === 'string' && branchId.trim() && branchId !== existing.branchId) {
      if (!partyPerms.canManageAllBranches) {
        return res.status(403).json({
          error: 'Chỉ Đảng ủy mới được chuyển Chi bộ trực tiếp. Vui lòng sử dụng chức năng Chuyển sinh hoạt Đảng.',
        });
      }
      const targetBr = schoolDb.data.partyBranches.find((b) => b.id === branchId.trim());
      if (!targetBr) return res.status(400).json({ error: 'Chi bộ được chọn không tồn tại.' });
      nextBranchId = targetBr.id;
      nextBranchName = targetBr.name;
    }

    let nextAttachments = [...(existing.attachments || [])];
    const addedAtt = resolvePartyAttachmentFromId(
      newAttachmentId,
      typeof newAttachmentNote === 'string' ? newAttachmentNote : undefined
    );
    if (addedAtt) {
      nextAttachments = [addedAtt, ...nextAttachments];
    }
    if (typeof removeAttachmentId === 'string' && removeAttachmentId.trim()) {
      nextAttachments = nextAttachments.filter((a) => a.id !== removeAttachmentId.trim());
    }

    const nowIso = new Date().toISOString();
    const effDate = typeof decisionDate === 'string' && decisionDate.trim() ? decisionDate.trim() : nowIso.slice(0, 10);
    const nextPartyStatus: PartyMemberStatus =
      partyStatus === 'Đang sinh hoạt' ||
      partyStatus === 'Chuyển sinh hoạt đi' ||
      partyStatus === 'Nghỉ hưu' ||
      partyStatus === 'Chuyển công tác' ||
      partyStatus === 'Ngừng sinh hoạt Đảng' ||
      partyStatus === 'Tạm ngưng'
        ? partyStatus
        : existing.partyStatus || 'Đang sinh hoạt';

    const updatedMember: PartyMember = {
      ...existing,
      recordCode: typeof recordCode === 'string' && recordCode.trim() ? recordCode.trim() : existing.recordCode,
      branchId: nextBranchId,
      branchName: nextBranchName,
      partyPositions: nextPositions,
      partyPosition: formatPartyPositionsLabel(nextPositions),
      joinPartyDate: typeof joinPartyDate === 'string' ? joinPartyDate.trim() : existing.joinPartyDate,
      officialDate: typeof officialDate === 'string' ? officialDate.trim() : existing.officialDate,
      memberType: memberType === 'Dự bị' || memberType === 'Chính thức' ? memberType : existing.memberType,
      qualification: typeof qualification === 'string' ? qualification.trim() : existing.qualification,
      transferActivityDate:
        typeof transferActivityDate === 'string' ? transferActivityDate.trim() || undefined : existing.transferActivityDate,
      partyWorkProcess: typeof partyWorkProcess === 'string' ? partyWorkProcess.trim() : existing.partyWorkProcess,
      notes: typeof notes === 'string' ? notes.trim() : existing.notes,
      partyCardNumber: typeof partyCardNumber === 'string' ? partyCardNumber.trim() || undefined : existing.partyCardNumber,
      cccdEncrypted: nextCccdEncrypted,
      cccdMasked: nextCccdMasked,
      hasCccd: nextHasCccd,
      attachments: nextAttachments,
      partyStatus: nextPartyStatus,
      status: nextPartyStatus,
      updatedAt: nowIso,
      updatedBy: actor.fullName,
    };

    const posHistoryAdded: PartyPositionHistoryRecord[] = [];
    const prevPosStr = formatPartyPositionsLabel(prevPositions);
    const nextPosStr = formatPartyPositionsLabel(nextPositions);
    if (prevPosStr !== nextPosStr) {
      posHistoryAdded.push({
        id: makeServerId('pph'),
        scopeLevel: nextPositions.some((p) => p.includes('Đảng bộ')) ? 'Đảng bộ' : 'Chi bộ',
        branchId: updatedMember.branchId,
        branchName: updatedMember.branchName,
        previousStaffId: existing.staffId,
        previousHolderName: existing.fullName,
        previousPosition: prevPosStr,
        newStaffId: updatedMember.staffId,
        newHolderName: updatedMember.fullName,
        newPosition: nextPosStr,
        startDate: effDate,
        decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || undefined : undefined,
        decisionDate: effDate,
        attachment: addedAtt,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID,
      });
    }

    const changeEventType: PartyChangeEventType =
      existing.memberType === 'Dự bị' && updatedMember.memberType === 'Chính thức'
        ? 'Chuyển chính thức'
        : prevPosStr !== nextPosStr
          ? 'Thay đổi chức vụ'
          : updatedMember.partyStatus === 'Nghỉ hưu' || updatedMember.partyStatus === 'Chuyển công tác'
            ? 'Nghỉ hưu / Chuyển công tác'
            : 'Cập nhật hồ sơ';

    const changeEvent: PartyChangeEventRecord = {
      id: makeServerId('pev'),
      eventType: changeEventType,
      partyMemberId: updatedMember.id,
      staffId: updatedMember.staffId,
      memberName: updatedMember.fullName,
      branchId: updatedMember.branchId,
      branchName: updatedMember.branchName,
      eventDate: effDate,
      summary: `${changeEventType} cho đảng viên ${updatedMember.fullName} (${updatedMember.branchName})`,
      beforeData: `CV Đảng: ${prevPosStr} | Loại: ${existing.memberType} | TT: ${existing.partyStatus || existing.status} | Chi bộ: ${existing.branchName}`,
      afterData: `CV Đảng: ${nextPosStr} | Loại: ${updatedMember.memberType} | TT: ${updatedMember.partyStatus} | Chi bộ: ${updatedMember.branchName}`,
      decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || undefined : undefined,
      attachment: addedAtt,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
    };

    const nextUsers = syncUserPartyRolesFromMember(
      schoolDb.data.users,
      updatedMember.staffId,
      nextPositions,
      updatedMember.isActivePartyMember !== false
    );

    appendServerAuditLog({
      actor,
      action: changeEventType,
      actionType: 'party_member_update',
      module: 'Đảng bộ',
      targetType: 'party_member',
      targetId: updatedMember.id,
      targetLabel: updatedMember.fullName,
      beforeSummary: changeEvent.beforeData,
      afterSummary: changeEvent.afterData,
      detail: changeEvent.summary,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      users: nextUsers,
      partyMembers: schoolDb.data.partyMembers.map((m) => (m.id === memberId ? updatedMember : m)),
      partyPositionHistory: [...posHistoryAdded, ...(schoolDb.data.partyPositionHistory || [])],
      partyChangeEvents: [changeEvent, ...(schoolDb.data.partyChangeEvents || [])],
      auditLogs: schoolDb.data.auditLogs,
    };

    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });

    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true }),
    });
  });

  // 6. Record Party Activity Transfer (Chuyển sinh hoạt Đảng giữa các Chi bộ hoặc chuyển đi ngoài Đảng bộ)
  app.post('/api/party/members/:id/transfer', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

    const memberId = String(req.params.id || '').trim();
    const existing = (schoolDb.data.partyMembers || []).find((m) => m.id === memberId);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy hồ sơ Đảng viên.' });

    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canRecordTransfer || !partyPerms.canEditMember(existing)) {
      return res.status(403).json({
        error: 'Bạn không có quyền ghi nhận chuyển sinh hoạt Đảng cho đảng viên này.',
      });
    }

    const {
      transferScope,
      toBranchId,
      externalBranchName,
      transferOutDate,
      transferInDate,
      reason,
      attachmentId,
      clientId,
    } = req.body ?? {};

    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    if (!cleanReason) {
      return res.status(400).json({ error: 'Vui lòng nhập lý do chuyển sinh hoạt Đảng.' });
    }

    const isExternal = transferScope === 'external';
    let targetBranch: PartyBranch | undefined;
    let toBranchName = '';
    if (isExternal) {
      toBranchName =
        typeof externalBranchName === 'string' && externalBranchName.trim()
          ? externalBranchName.trim()
          : 'Tổ chức Đảng ngoài nhà trường';
    } else {
      targetBranch = schoolDb.data.partyBranches.find((b) => b.id === String(toBranchId || ''));
      if (!targetBranch) {
        return res.status(400).json({ error: 'Vui lòng chọn Chi bộ chuyển đến hợp lệ.' });
      }
      if (targetBranch.id === existing.branchId) {
        return res.status(400).json({ error: 'Chi bộ chuyển đến phải khác Chi bộ hiện tại.' });
      }
      toBranchName = targetBranch.name;
    }

    const nowIso = new Date().toISOString();
    const outDate =
      typeof transferOutDate === 'string' && transferOutDate.trim() ? transferOutDate.trim() : nowIso.slice(0, 10);
    const inDate =
      typeof transferInDate === 'string' && transferInDate.trim() ? transferInDate.trim() : undefined;
    const attachment = resolvePartyAttachmentFromId(attachmentId, 'Hồ sơ chuyển sinh hoạt Đảng');

    const transferRecord: PartyTransferHistoryRecord = {
      id: makeServerId('ptr'),
      partyMemberId: existing.id,
      staffId: existing.staffId,
      memberName: existing.fullName,
      fromBranchId: existing.branchId,
      fromBranchName: existing.branchName,
      toBranchId: targetBranch?.id,
      toBranchName,
      transferOutDate: outDate,
      transferInDate: inDate,
      reason: cleanReason,
      attachment,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
    };

    const updatedMember: PartyMember = {
      ...existing,
      branchId: targetBranch ? targetBranch.id : existing.branchId,
      branchName: targetBranch ? targetBranch.name : existing.branchName,
      transferActivityDate: outDate,
      transferHistory: `Chuyển từ ${existing.branchName} → ${toBranchName} (${outDate}): ${cleanReason}`,
      partyStatus: isExternal ? 'Chuyển sinh hoạt đi' : existing.partyStatus || 'Đang sinh hoạt',
      status: isExternal ? 'Chuyển sinh hoạt đi' : existing.status,
      attachments: attachment ? [attachment, ...(existing.attachments || [])] : existing.attachments,
      updatedAt: nowIso,
      updatedBy: actor.fullName,
    };

    const changeEvent: PartyChangeEventRecord = {
      id: makeServerId('pev'),
      eventType: isExternal ? 'Chuyển sinh hoạt' : 'Thay đổi Chi bộ',
      partyMemberId: existing.id,
      staffId: existing.staffId,
      memberName: existing.fullName,
      branchId: updatedMember.branchId,
      branchName: updatedMember.branchName,
      eventDate: outDate,
      summary: `Chuyển sinh hoạt Đảng: ${existing.branchName} → ${toBranchName}. Lý do: ${cleanReason}`,
      beforeData: existing.branchName,
      afterData: toBranchName,
      attachment,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
    };

    appendServerAuditLog({
      actor,
      action: 'Chuyển sinh hoạt Đảng',
      actionType: 'party_transfer',
      module: 'Đảng bộ',
      targetType: 'party_member',
      targetId: existing.id,
      targetLabel: existing.fullName,
      beforeSummary: existing.branchName,
      afterSummary: toBranchName,
      detail: changeEvent.summary,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      partyMembers: schoolDb.data.partyMembers.map((m) => (m.id === memberId ? updatedMember : m)),
      partyTransferHistory: [transferRecord, ...(schoolDb.data.partyTransferHistory || [])],
      partyChangeEvents: [changeEvent, ...(schoolDb.data.partyChangeEvents || [])],
      auditLogs: schoolDb.data.auditLogs,
    };

    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });

    return res.json({
      ok: true,
      transfer: transferRecord,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true }),
    });
  });

  // 7. Record General Party Member Variation Event (Kết nạp, Chuyển chính thức, Nghỉ hưu, Chuyển công tác, ...)
  app.post('/api/party/members/:id/events', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

    const memberId = String(req.params.id || '').trim();
    const existing = (schoolDb.data.partyMembers || []).find((m) => m.id === memberId);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy hồ sơ Đảng viên.' });

    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canEditMember(existing)) {
      return res.status(403).json({ error: 'Bạn không có quyền ghi nhận biến động cho đảng viên này.' });
    }

    const { eventType, eventDate, summary, decisionNumber, attachmentId, clientId } = req.body ?? {};
    const cleanSummary = typeof summary === 'string' ? summary.trim() : '';
    if (!cleanSummary) {
      return res.status(400).json({ error: 'Vui lòng nhập nội dung biến động đảng viên.' });
    }

    const nowIso = new Date().toISOString();
    const evDate = typeof eventDate === 'string' && eventDate.trim() ? eventDate.trim() : nowIso.slice(0, 10);
    const attachment = resolvePartyAttachmentFromId(attachmentId, `Minh chứng ${eventType || 'biến động'}`);

    const event: PartyChangeEventRecord = {
      id: makeServerId('pev'),
      eventType: (eventType as PartyChangeEventType) || 'Khác',
      partyMemberId: existing.id,
      staffId: existing.staffId,
      memberName: existing.fullName,
      branchId: existing.branchId,
      branchName: existing.branchName,
      eventDate: evDate,
      summary: cleanSummary,
      decisionNumber: typeof decisionNumber === 'string' ? decisionNumber.trim() || undefined : undefined,
      attachment,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
    };

    const updatedMember: PartyMember = attachment
      ? { ...existing, attachments: [attachment, ...(existing.attachments || [])], updatedAt: nowIso }
      : existing;

    appendServerAuditLog({
      actor,
      action: `Ghi nhận biến động: ${event.eventType}`,
      actionType: 'party_event_create',
      module: 'Đảng bộ',
      targetType: 'party_member',
      targetId: existing.id,
      targetLabel: existing.fullName,
      detail: cleanSummary,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      partyMembers: schoolDb.data.partyMembers.map((m) => (m.id === memberId ? updatedMember : m)),
      partyChangeEvents: [event, ...(schoolDb.data.partyChangeEvents || [])],
      auditLogs: schoolDb.data.auditLogs,
    };

    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });

    return res.json({
      ok: true,
      event,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true }),
    });
  });

  // 8. Privileged Audited CCCD Decrypt (Single Member View)
  app.post('/api/party/members/:id/reveal-cccd', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const memberId = String(req.params.id || '').trim();
    const member = (schoolDb.data.partyMembers || []).find((m) => m.id === memberId);
    if (!member) return res.status(404).json({ error: 'Không tìm thấy hồ sơ Đảng viên.' });

    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    const isSelf = Boolean(actor.staffId && member.staffId === actor.staffId);
    if (!isSelf && !partyPerms.canViewFullCccd(member.branchId)) {
      return res.status(403).json({
        error: 'Bạn không có quyền xem số định danh (CCCD) đầy đủ của đảng viên này.',
      });
    }

    const plain = decryptCccd(member.cccdEncrypted);
    appendServerAuditLog({
      actor,
      action: 'Tra cứu số định danh (CCCD) nội bộ',
      actionType: 'party_cccd_reveal',
      module: 'Đảng bộ',
      targetType: 'party_member',
      targetId: member.id,
      targetLabel: member.fullName,
      detail: `Xem số định danh đã mã hóa của đảng viên ${member.fullName} (${member.recordCode})`,
    });

    return res.json({
      ok: true,
      cccd: plain || '',
      masked: member.cccdMasked || 'Chưa cập nhật',
    });
  });

  // 9. Privileged Audited CCCD Batch Decrypt for Internal Report Export ONLY
  app.post('/api/party/export-cccd-map', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canExportFullCccd) {
      return res.status(403).json({
        error: 'Chỉ Bí thư / Phó Bí thư Đảng bộ mới có quyền xuất số định danh (CCCD) đầy đủ trong báo cáo nội bộ.',
      });
    }

    const memberIds: string[] = Array.isArray(req.body?.memberIds)
      ? req.body.memberIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const reportName = typeof req.body?.reportName === 'string' ? req.body.reportName.trim() : 'Báo cáo Đảng bộ';
    const map: Record<string, string> = {};
    for (const m of schoolDb.data.partyMembers || []) {
      if (memberIds.length === 0 || memberIds.includes(m.id)) {
        const plain = decryptCccd(m.cccdEncrypted);
        if (plain) map[m.id] = plain;
      }
    }

    appendServerAuditLog({
      actor,
      action: 'Xuất báo cáo Đảng bộ kèm CCCD đầy đủ',
      actionType: 'party_cccd_export',
      module: 'Đảng bộ',
      targetType: 'party_report',
      targetLabel: reportName,
      detail: `Xuất báo cáo nội bộ "${reportName}" gồm ${Object.keys(map).length} mã định danh (CCCD)`,
    });

    return res.json({ ok: true, cccdMap: map });
  });

  // 10. Create Party Meeting / Resolution (Branch-scoped RBAC)
  app.post('/api/party/meetings', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const { branchId, meetingType, title, date, resolutionSummary, evaluationResult, clientId } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Vui lòng nhập tiêu đề kỳ sinh hoạt / nghị quyết.' });
    }
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    const targetBranch =
      schoolDb.data.partyBranches.find((b) => b.id === String(branchId || '')) ||
      schoolDb.data.partyBranches[0];
    if (!targetBranch || !partyPerms.canAddMeeting(targetBranch.id)) {
      return res.status(403).json({
        error: 'Bạn không có quyền thêm biên bản sinh hoạt / nghị quyết cho Chi bộ này.',
      });
    }

    const meeting: PartyMeeting = {
      id: makeServerId('pmt'),
      branchId: targetBranch.id,
      branchName: targetBranch.name,
      meetingType: meetingType || 'Sinh hoạt định kỳ',
      title: title.trim(),
      date: typeof date === 'string' && date.trim() ? date.trim() : new Date().toISOString().slice(0, 10),
      resolutionSummary: typeof resolutionSummary === 'string' ? resolutionSummary.trim() : '',
      evaluationResult:
        typeof evaluationResult === 'string' && evaluationResult.trim()
          ? evaluationResult.trim()
          : 'Đã ban hành và lưu trữ bảo mật',
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      status: 'Hoàn thành',
      createdBy: actor.uid,
    };

    appendServerAuditLog({
      actor,
      action: 'Lưu sinh hoạt & nghị quyết Đảng',
      actionType: 'party_meeting_create',
      module: 'Đảng bộ',
      targetType: 'party_meeting',
      targetId: meeting.id,
      targetLabel: meeting.title,
      detail: `${meeting.meetingType} (${meeting.branchName}): ${meeting.title}`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      partyMeetings: [meeting, ...(schoolDb.data.partyMeetings || [])],
      auditLogs: schoolDb.data.auditLogs,
    };

    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });

    return res.json({
      ok: true,
      meeting,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true }),
    });
  });

  // =========================================================================
  // SECTION II: Google Sheets Controlled Reader & Homeroom Assignment APIs
  // =========================================================================

  app.post('/api/google-sheets/read', async (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập để kết nối Google Sheets.' });
    const perms = resolvePermissions(actor);
    if (!perms.isAdmin && !perms.isLeadership && !perms.isTeamLeader && !actor.roles.includes('teacher')) {
      return res.status(403).json({ error: 'Bạn không có quyền nhập dữ liệu từ Google Sheets.' });
    }

    const { spreadsheetUrlOrId, sheetName, gid, oauthAccessToken } = req.body ?? {};
    const spreadsheetId = extractGoogleSheetId(String(spreadsheetUrlOrId || ''));
    if (!spreadsheetId) {
      return res.status(400).json({
        error: 'Liên kết hoặc ID bảng tính Google Sheets không hợp lệ. Vui lòng dán URL dạng https://docs.google.com/spreadsheets/d/...',
      });
    }

    const cleanSheetName = typeof sheetName === 'string' ? sheetName.trim() : '';
    const cleanGid = typeof gid === 'string' && /^\d+$/.test(gid.trim()) ? gid.trim() : '';
    const apiKey = process.env.GOOGLE_SHEETS_API_KEY?.trim() || '';
    const bearerOAuth = typeof oauthAccessToken === 'string' ? oauthAccessToken.trim() : '';

    try {
      let sheetTabs: string[] = [];
      let selectedTab = cleanSheetName;
      let headers: string[] = [];
      let rows: Record<string, string>[] = [];
      let sourceMode: 'google_sheets_api_v4' | 'shared_csv_export' = 'shared_csv_export';

      // Method 1: Authenticated Google Sheets API v4 (OAuth token or server-side GOOGLE_SHEETS_API_KEY)
      if (bearerOAuth || apiKey) {
        const metaParams = bearerOAuth ? '' : `?key=${encodeURIComponent(apiKey)}`;
        const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}${metaParams}${metaParams ? '&' : '?'}fields=properties.title,sheets.properties`;
        const metaHeaders: Record<string, string> = {};
        if (bearerOAuth) metaHeaders.Authorization = `Bearer ${bearerOAuth}`;

        const metaRes = await fetch(metaUrl, { headers: metaHeaders });
        if (metaRes.ok) {
          const metaJson = (await metaRes.json()) as {
            properties?: { title?: string };
            sheets?: { properties?: { title?: string; sheetId?: number } }[];
          };
          sheetTabs = (metaJson.sheets || [])
            .map((s) => s.properties?.title || '')
            .filter(Boolean);
          if (!selectedTab && sheetTabs.length > 0) {
            selectedTab = sheetTabs[0];
          }
          const range = selectedTab ? `'${selectedTab.replace(/'/g, "''")}'!A1:Z5000` : 'A1:Z5000';
          const valUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}${bearerOAuth ? '' : `?key=${encodeURIComponent(apiKey)}`}`;
          const valRes = await fetch(valUrl, { headers: metaHeaders });
          if (valRes.ok) {
            const valJson = (await valRes.json()) as { values?: string[][] };
            const matrix = Array.isArray(valJson.values) ? valJson.values : [];
            if (matrix.length > 0) {
              headers = matrix[0].map((h, idx) => String(h || '').trim() || `Cột ${idx + 1}`);
              for (let r = 1; r < matrix.length; r++) {
                const line = matrix[r] || [];
                if (!line.some((c) => String(c || '').trim())) continue;
                const obj: Record<string, string> = {};
                headers.forEach((h, idx) => {
                  obj[h] = String(line[idx] ?? '').trim();
                });
                rows.push(obj);
              }
              sourceMode = 'google_sheets_api_v4';
            }
          }
        }
      }

      // Method 2: Controlled read from shared Google Sheets CSV export (no credentials exposed)
      if (headers.length === 0) {
        const csvParams = new URLSearchParams({ tqx: 'out:csv' });
        if (cleanSheetName) csvParams.set('sheet', cleanSheetName);
        else if (cleanGid) csvParams.set('gid', cleanGid);
        const csvUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/gviz/tq?${csvParams.toString()}`;
        const csvRes = await fetch(csvUrl, {
          headers: { 'User-Agent': 'EDU-HoaiNhon-Server/1.0' },
        });
        if (!csvRes.ok) {
          return res.status(400).json({
            error: `Không thể đọc Google Sheets (HTTP ${csvRes.status}). Hãy đảm bảo bảng tính đã bật chia sẻ "Bất kỳ ai có đường liên kết đều có thể xem" hoặc nhập mã OAuth Google hợp lệ.`,
          });
        }
        const contentType = csvRes.headers.get('content-type') || '';
        const csvText = await csvRes.text();
        if (contentType.includes('text/html') || csvText.trim().startsWith('<!DOCTYPE') || csvText.trim().startsWith('<html')) {
          return res.status(403).json({
            error:
              'Google Sheets này đang ở chế độ riêng tư. Vui lòng bật quyền xem "Bất kỳ ai có liên kết" hoặc cung cấp Google OAuth Access Token / cấu hình GOOGLE_SHEETS_API_KEY trên máy chủ.',
          });
        }
        const parsed = parseCsvToRecords(csvText);
        headers = parsed.headers;
        rows = parsed.rows;
        sourceMode = 'shared_csv_export';
      }

      if (headers.length === 0) {
        return res.status(400).json({ error: 'Trang tính Google Sheets trống hoặc không có dòng tiêu đề hợp lệ.' });
      }

      appendServerAuditLog({
        actor,
        action: 'Đọc dữ liệu nguồn Google Sheets (nhập có kiểm soát)',
        actionType: 'google_sheets_read',
        module: 'Nhập dữ liệu Google Sheets',
        targetType: 'google_sheet',
        targetId: spreadsheetId,
        targetLabel: selectedTab || cleanGid || 'Trang tính mặc định',
        detail: `${actor.fullName} đọc trước ${rows.length} dòng từ Google Sheets (${spreadsheetId}, chế độ ${sourceMode}). Chưa ghi vào CSDL.`,
      });

      return res.json({
        ok: true,
        spreadsheetId,
        sheetName: selectedTab || cleanSheetName || 'Mặc định',
        sheetTabs,
        sourceMode,
        headers,
        rows,
        totalRows: rows.length,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối Google Sheets';
      return res.status(502).json({ error: `Không thể kết nối Google Sheets: ${msg}` });
    }
  });

  app.put('/api/homeroom/classes/:id', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.isAdmin && !perms.isLeadership) {
      return res.status(403).json({ error: 'Chỉ Quản trị hệ thống và Ban giám hiệu mới được phân công giáo viên chủ nhiệm.' });
    }

    const classId = String(req.params.id || '');
    const cls = schoolDb.data.classes.find((c) => c.id === classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học.' });

    const { staffId, declaredStudentCount, homeroomNote, schoolYear } = req.body ?? {};
    const targetStaff = typeof staffId === 'string' && staffId.trim()
      ? schoolDb.data.staff.find((s) => s.id === staffId.trim())
      : undefined;
    if (staffId && !targetStaff) {
      return res.status(400).json({ error: 'Giáo viên được chọn không thuộc danh sách nhân sự chính thức.' });
    }
    const targetUser = targetStaff
      ? schoolDb.data.users.find((u) => u.staffId === targetStaff.id)
      : undefined;

    const nowIso = new Date().toISOString();
    const prevTeacherId = cls.homeroomTeacherId;
    const prevTeacherName = cls.homeroomTeacherName || 'Chưa phân công';
    const nextTeacherId = targetStaff ? targetStaff.id : '';
    const nextTeacherUserId = targetUser?.uid;
    const nextTeacherName = targetStaff ? targetStaff.fullName : 'Chưa phân công';
    const nextCount =
      typeof declaredStudentCount === 'number' && Number.isFinite(declaredStudentCount) && declaredStudentCount >= 0
        ? Math.round(declaredStudentCount)
        : cls.declaredStudentCount;
    const nextNote = typeof homeroomNote === 'string' ? homeroomNote.trim() : cls.homeroomNote;

    const updatedClass: SchoolClass = {
      ...cls,
      homeroomTeacherId: nextTeacherId,
      homeroomTeacherUserId: nextTeacherUserId,
      homeroomTeacherName: nextTeacherName,
      declaredStudentCount: nextCount,
      homeroomNote: nextNote,
      homeroomUpdatedAt: nowIso,
      schoolYear: typeof schoolYear === 'string' && schoolYear.trim() ? schoolYear.trim() : cls.schoolYear,
    };

    const historyEntry: HomeroomAssignmentHistoryRecord = {
      id: makeServerId('hrh'),
      schoolYear: updatedClass.schoolYear,
      classId: updatedClass.id,
      className: updatedClass.name,
      grade: updatedClass.grade,
      previousTeacherId: prevTeacherId || undefined,
      previousTeacherName: prevTeacherName,
      newTeacherId: nextTeacherId,
      newTeacherCode: targetStaff?.staffCode,
      newTeacherName: nextTeacherName,
      studentCount: nextCount,
      note: nextNote,
      source: 'manual',
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      schoolId: SCHOOL_ID,
    };

    const updatedStaff = schoolDb.data.staff.map((s) => {
      if (s.id === nextTeacherId) return { ...s, homeroomClass: updatedClass.name, updatedAt: nowIso };
      if (prevTeacherId && s.id === prevTeacherId && s.homeroomClass === cls.name) {
        return { ...s, homeroomClass: undefined, updatedAt: nowIso };
      }
      return s;
    });

    const auditItem = appendServerAuditLog({
      actor,
      action: `Cập nhật phân công GVCN lớp ${updatedClass.name}`,
      actionType: 'homeroom_update',
      module: 'Phân công Chủ nhiệm',
      targetType: 'class',
      targetId: updatedClass.id,
      targetLabel: `${updatedClass.name} (${updatedClass.schoolYear})`,
      beforeSummary: `GVCN: ${prevTeacherName}, Sĩ số: ${cls.declaredStudentCount ?? cls.capacity}`,
      afterSummary: `GVCN: ${nextTeacherName}, Sĩ số: ${nextCount ?? updatedClass.capacity}`,
      detail: `${actor.fullName} phân công ${nextTeacherName} làm GVCN lớp ${updatedClass.name} năm học ${updatedClass.schoolYear}.`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      classes: schoolDb.data.classes.map((c) => (c.id === classId ? updatedClass : c)),
      staff: updatedStaff,
      homeroomHistory: [historyEntry, ...(schoolDb.data.homeroomHistory || [])],
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      updatedClass,
      historyEntry,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: perms.canAccessParty }),
    });
  });

  app.post('/api/homeroom/import', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.isAdmin && !perms.isLeadership) {
      return res.status(403).json({ error: 'Chỉ Quản trị hệ thống và Ban giám hiệu mới được nhập phân công chủ nhiệm.' });
    }

    const { rows, source = 'excel', duplicatePolicy = 'update', defaultSchoolYear = '2026-2027' } = req.body ?? {};
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'Không có dữ liệu phân công hợp lệ để nhập.' });
    }

    const safeSource: 'excel' | 'google_sheets' = source === 'google_sheets' ? 'google_sheets' : 'excel';
    const policy: 'update' | 'skip' = duplicatePolicy === 'skip' ? 'skip' : 'update';

    // Mandatory pre-import safety backup before bulk mutation
    const safetyBackup = createBackupSnapshot({
      type: 'pre_restore',
      actor,
      note: `Sao lưu an toàn tự động trước khi nhập phân công GVCN (${safeSource}, ${rows.length} dòng)`,
    });

    // Transactional clone: rollback automatically if any unexpected error occurs
    const prevSnapshot = structuredClone(schoolDb.data);
    try {
      const nowIso = new Date().toISOString();
      const nextClasses = [...prevSnapshot.classes];
      const nextStaff = [...prevSnapshot.staff];
      const nextHistory: HomeroomAssignmentHistoryRecord[] = [...(prevSnapshot.homeroomHistory || [])];
      const defaultCampus = prevSnapshot.campuses.find((c) => c.isMain) || prevSnapshot.campuses[0];

      const staffById = new Map(nextStaff.map((s) => [s.id, s]));
      const staffByCode = new Map<string, (typeof nextStaff)[number]>();
      const staffByName = new Map<string, (typeof nextStaff)[number]>();
      const norm = (v: string) =>
        String(v || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/g, 'd')
          .replace(/Đ/g, 'd')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .trim();
      for (const s of nextStaff) {
        if (s.staffCode) staffByCode.set(s.staffCode.trim().toLowerCase(), s);
        staffByCode.set(s.id.trim().toLowerCase(), s);
        staffByName.set(norm(s.fullName), s);
      }
      const userByStaffId = new Map(prevSnapshot.users.filter((u) => u.staffId).map((u) => [u.staffId!, u]));

      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let invalidCount = 0;
      const errors: string[] = [];

      for (let idx = 0; idx < rows.length; idx++) {
        const r = rows[idx] as Record<string, unknown>;
        const className = String(r.className || '').trim().toUpperCase();
        const schoolYear = String(r.schoolYear || defaultSchoolYear).trim() || defaultSchoolYear;
        const teacherCode = String(r.teacherCode || '').trim();
        const teacherName = String(r.teacherName || '').trim();
        const matchedStaffId = String(r.matchedStaffId || '').trim();
        const note = String(r.note || '').trim();
        const rawCount = r.studentCount;
        const studentCount =
          typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount >= 0
            ? Math.round(rawCount)
            : undefined;
        const gradeNum = Number(r.grade || className.match(/[1-5]/)?.[0] || 1);
        const grade = (gradeNum >= 1 && gradeNum <= 5 ? gradeNum : 1) as 1 | 2 | 3 | 4 | 5;

        if (!className) {
          invalidCount++;
          errors.push(`Dòng ${idx + 1}: Thiếu tên lớp.`);
          continue;
        }

        const matchedStaff =
          (matchedStaffId ? staffById.get(matchedStaffId) : undefined) ||
          (teacherCode ? staffByCode.get(teacherCode.toLowerCase()) : undefined) ||
          (teacherName ? staffByName.get(norm(teacherName)) : undefined);

        if (!matchedStaff) {
          invalidCount++;
          errors.push(`Dòng ${idx + 1} (${className}): Không tìm thấy giáo viên "${teacherName || teacherCode}" trong danh sách nhân sự chính thức.`);
          continue;
        }
        const matchedUser = userByStaffId.get(matchedStaff.id);

        const existingIdx = nextClasses.findIndex(
          (c) => c.name.trim().toLowerCase() === className.toLowerCase() && c.schoolYear.trim() === schoolYear
        );
        const fallbackIdx =
          existingIdx >= 0
            ? existingIdx
            : nextClasses.findIndex((c) => c.name.trim().toLowerCase() === className.toLowerCase());

        if (fallbackIdx >= 0) {
          const existing = nextClasses[fallbackIdx];
          if (policy === 'skip' && existing.homeroomTeacherId) {
            skippedCount++;
            continue;
          }
          const unchanged =
            existing.homeroomTeacherId === matchedStaff.id &&
            (studentCount === undefined || (existing.declaredStudentCount ?? existing.capacity) === studentCount) &&
            (!note || note === (existing.homeroomNote || ''));
          if (unchanged) {
            skippedCount++;
            continue;
          }

          const prevTeacherId = existing.homeroomTeacherId;
          const prevTeacherName = existing.homeroomTeacherName || 'Chưa phân công';
          nextClasses[fallbackIdx] = {
            ...existing,
            homeroomTeacherId: matchedStaff.id,
            homeroomTeacherUserId: matchedUser?.uid,
            homeroomTeacherName: matchedStaff.fullName,
            declaredStudentCount: studentCount ?? existing.declaredStudentCount,
            homeroomNote: note || existing.homeroomNote,
            homeroomUpdatedAt: nowIso,
          };

          nextHistory.unshift({
            id: makeServerId('hrh'),
            schoolYear,
            classId: existing.id,
            className: existing.name,
            grade: existing.grade,
            previousTeacherId: prevTeacherId || undefined,
            previousTeacherName: prevTeacherName,
            newTeacherId: matchedStaff.id,
            newTeacherCode: matchedStaff.staffCode,
            newTeacherName: matchedStaff.fullName,
            studentCount: studentCount ?? existing.declaredStudentCount,
            note,
            source: safeSource,
            performedByUid: actor.uid,
            performedByName: actor.fullName,
            performedAt: nowIso,
            schoolId: SCHOOL_ID,
          });
          matchedStaff.homeroomClass = existing.name;
          updatedCount++;
        } else {
          const newClassId = makeServerId('cl');
          const newClass: SchoolClass = {
            id: newClassId,
            name: className,
            grade,
            campusId: defaultCampus?.id || 'cp-main',
            campusName: defaultCampus?.name || 'Điểm trường chính',
            homeroomTeacherId: matchedStaff.id,
            homeroomTeacherUserId: matchedUser?.uid,
            homeroomTeacherName: matchedStaff.fullName,
            declaredStudentCount: studentCount,
            homeroomNote: note || undefined,
            homeroomUpdatedAt: nowIso,
            schoolYear,
            capacity: studentCount || 35,
            schoolId: SCHOOL_ID,
            status: 'active',
            createdBy: actor.uid,
          };
          nextClasses.push(newClass);
          nextHistory.unshift({
            id: makeServerId('hrh'),
            schoolYear,
            classId: newClassId,
            className,
            grade,
            newTeacherId: matchedStaff.id,
            newTeacherCode: matchedStaff.staffCode,
            newTeacherName: matchedStaff.fullName,
            studentCount,
            note,
            source: safeSource,
            performedByUid: actor.uid,
            performedByName: actor.fullName,
            performedAt: nowIso,
            schoolId: SCHOOL_ID,
          });
          matchedStaff.homeroomClass = className;
          createdCount++;
        }
      }

      const auditItem = appendServerAuditLog({
        actor,
        action: `Nhập phân công GVCN từ ${safeSource === 'google_sheets' ? 'Google Sheets' : 'Excel'}`,
        actionType: 'homeroom_import',
        module: 'Phân công Chủ nhiệm',
        targetType: 'homeroom_batch',
        targetId: safetyBackup.id,
        targetLabel: `${rows.length} dòng (${defaultSchoolYear})`,
        afterSummary: `Tạo mới: ${createdCount}, Cập nhật: ${updatedCount}, Bỏ qua: ${skippedCount}, Lỗi: ${invalidCount}`,
        detail: `${actor.fullName} xác nhận nhập phân công GVCN (chế độ ${policy}, sao lưu an toàn ${safetyBackup.id}): thêm ${createdCount}, cập nhật ${updatedCount}, bỏ qua ${skippedCount}.`,
      });

      const nextState: SchoolStateData = {
        ...prevSnapshot,
        classes: nextClasses,
        staff: nextStaff,
        homeroomHistory: nextHistory.slice(0, 1000),
        auditLogs: [auditItem, ...prevSnapshot.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
      };
      const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });

      return res.json({
        ok: true,
        summary: { createdCount, updatedCount, skippedCount, invalidCount, errors: errors.slice(0, 20) },
        safetyBackupId: safetyBackup.id,
        version,
        updatedAt,
        data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: perms.canAccessParty }),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi giao dịch nhập phân công GVCN';
      return res.status(500).json({ error: `Đã rollback giao dịch do lỗi: ${msg}` });
    }
  });

  // =========================================================================
  // SECTION III: Controlled Transactional Student Import (Excel & Google Sheets)
  // =========================================================================

  app.post('/api/students/import', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    const isAdminOrLeader = perms.isAdmin || perms.isLeadership;

    const {
      rows,
      source = 'excel',
      duplicatePolicy = 'skip',
      allowClassTransfer = false,
      defaultSchoolYear = '2026-2027',
    } = req.body ?? {};

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'Không có dữ liệu học sinh hợp lệ để nhập.' });
    }

    const safeSource: 'excel' | 'google_sheets' = source === 'google_sheets' ? 'google_sheets' : 'excel';
    const policy: 'skip' | 'update' = duplicatePolicy === 'update' ? 'update' : 'skip';
    const confirmTransfer = allowClassTransfer === true;

    // Pre-import safety backup (mandatory rollback safety)
    const safetyBackup = createBackupSnapshot({
      type: 'pre_restore',
      actor,
      note: `Sao lưu an toàn tự động trước khi nhập danh sách học sinh (${safeSource}, ${rows.length} dòng)`,
    });

    const prevSnapshot = structuredClone(schoolDb.data);
    try {
      const nowIso = new Date().toISOString();
      const nextStudents = [...prevSnapshot.students];
      const classByName = new Map(prevSnapshot.classes.map((c) => [c.name.trim().toLowerCase(), c]));
      const norm = (v: string) =>
        String(v || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/g, 'd')
          .replace(/Đ/g, 'd')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .trim();

      const existingByCode = new Map<string, number>();
      const existingByIdentity = new Map<string, number>();
      nextStudents.forEach((s, idx) => {
        if (s.status === 'deleted') return;
        if (s.studentCode) existingByCode.set(s.studentCode.trim().toLowerCase(), idx);
        if (s.fullName && s.dob) existingByIdentity.set(`${norm(s.fullName)}__${s.dob.trim()}`, idx);
      });

      let addedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let transferredCount = 0;
      let invalidCount = 0;
      const errors: string[] = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i] as Record<string, unknown>;
        const fullName = String(r.fullName || '').trim();
        const className = String(r.className || '').trim().toUpperCase();
        const rawCode = String(r.studentCode || '').trim();
        const dob = String(r.dob || '2019-09-01').trim();
        const gender: 'Nam' | 'Nữ' = String(r.gender || '').toLowerCase().includes('nữ') ? 'Nữ' : 'Nam';
        const parentName = String(r.parentName || '').trim();
        const parentPhone = String(r.parentPhone || '').trim();
        const address = String(r.address || '').trim();
        const schoolYear = String(r.schoolYear || defaultSchoolYear).trim() || defaultSchoolYear;
        const note = String(r.note || '').trim();

        if (!fullName || !className) {
          invalidCount++;
          errors.push(`Dòng ${i + 1}: Thiếu họ tên hoặc tên lớp.`);
          continue;
        }

        const targetClass = classByName.get(className.toLowerCase());
        if (!targetClass) {
          invalidCount++;
          errors.push(`Dòng ${i + 1} (${fullName}): Lớp "${className}" không tồn tại.`);
          continue;
        }

        // RBAC check: non-leadership teacher can only import into their own unlocked homeroom class
        if (!isAdminOrLeader) {
          const isOwnClass =
            targetClass.homeroomTeacherUserId === actor.uid ||
            (actor.staffId && targetClass.homeroomTeacherId === actor.staffId);
          if (!isOwnClass || targetClass.isLocked) {
            invalidCount++;
            errors.push(`Dòng ${i + 1} (${fullName}): Bạn không có quyền nhập học sinh cho lớp ${targetClass.name}.`);
            continue;
          }
        }

        const codeKey = rawCode.toLowerCase();
        const idKey = `${norm(fullName)}__${dob}`;
        const existingIdx =
          (codeKey && existingByCode.has(codeKey) ? existingByCode.get(codeKey)! : -1) >= 0
            ? existingByCode.get(codeKey)!
            : existingByIdentity.has(idKey)
              ? existingByIdentity.get(idKey)!
              : -1;

        if (existingIdx >= 0) {
          if (policy === 'skip') {
            skippedCount++;
            continue;
          }
          const existing = nextStudents[existingIdx];
          const classChanged = existing.classId !== targetClass.id;
          const nextHistory: StudentTransferRecord[] = [...(existing.transferHistory || [])];

          let nextClassId = existing.classId;
          let nextClassName = existing.className;
          let nextGrade = existing.grade;
          let nextCampusId = existing.campusId;
          let nextCampusName = existing.campusName;

          // NEVER auto-transfer without explicit user confirmation
          if (classChanged && confirmTransfer) {
            nextClassId = targetClass.id;
            nextClassName = targetClass.name;
            nextGrade = targetClass.grade;
            nextCampusId = targetClass.campusId;
            nextCampusName = targetClass.campusName;
            transferredCount++;
            nextHistory.unshift({
              id: makeServerId('tr'),
              type: existing.campusId !== targetClass.campusId ? 'transfer_campus' : 'transfer_class',
              fromClassId: existing.classId,
              fromClassName: existing.className,
              toClassId: targetClass.id,
              toClassName: targetClass.name,
              fromCampusId: existing.campusId,
              fromCampusName: existing.campusName,
              toCampusId: targetClass.campusId,
              toCampusName: targetClass.campusName,
              reason: `Chuyển lớp có xác nhận khi nhập ${safeSource === 'google_sheets' ? 'Google Sheets' : 'Excel'}`,
              performedBy: actor.fullName,
              performedByUid: actor.uid,
              performedAt: nowIso,
            });
          }

          // NEVER alter existing studentCode!
          nextStudents[existingIdx] = {
            ...existing,
            fullName: fullName || existing.fullName,
            dob: dob || existing.dob,
            gender,
            parentName: parentName || existing.parentName,
            parentPhone: parentPhone || existing.parentPhone,
            address: address || existing.address,
            note: note || existing.note,
            classId: nextClassId,
            className: nextClassName,
            grade: nextGrade,
            campusId: nextCampusId,
            campusName: nextCampusName,
            schoolYear,
            transferHistory: nextHistory,
            updatedAt: nowIso,
          };
          updatedCount++;
        } else {
          const generatedCode =
            rawCode ||
            `HN${schoolYear.slice(2, 4)}${String(nextStudents.length + 1).padStart(4, '0')}`;
          const creds = generateStudentCredentials(generatedCode, dob);
          const newStudent: Student = {
            id: makeServerId('hs'),
            studentCode: generatedCode,
            fullName,
            dob,
            gender,
            ethnicity: 'Kinh',
            address: address || 'Phường Hoài Nhơn, Tỉnh Gia Lai',
            parentName: parentName || 'Chưa cập nhật',
            parentPhone: parentPhone || '',
            classId: targetClass.id,
            className: targetClass.name,
            grade: targetClass.grade,
            campusId: targetClass.campusId,
            campusName: targetClass.campusName,
            schoolYear,
            studyStatus: 'Đang học',
            isDisability: false,
            isPolicyStudent: false,
            note: note || undefined,
            accountUsername: creds.accountUsername,
            accountPassword: creds.accountPassword,
            transferHistory: [],
            schoolId: SCHOOL_ID,
            status: 'active',
            createdBy: actor.uid,
            createdAt: nowIso,
          };
          const newIdx = nextStudents.length;
          nextStudents.push(newStudent);
          existingByCode.set(generatedCode.toLowerCase(), newIdx);
          existingByIdentity.set(`${norm(fullName)}__${dob}`, newIdx);
          addedCount++;
        }
      }

      const auditItem = appendServerAuditLog({
        actor,
        action: `Nhập danh sách học sinh từ ${safeSource === 'google_sheets' ? 'Google Sheets' : 'Excel'}`,
        actionType: 'students_import',
        module: 'Quản lý Học sinh',
        targetType: 'students_batch',
        targetId: safetyBackup.id,
        targetLabel: `${rows.length} dòng (${defaultSchoolYear})`,
        afterSummary: `Thêm mới: ${addedCount}, Cập nhật: ${updatedCount}, Chuyển lớp: ${transferredCount}, Bỏ qua: ${skippedCount}, Lỗi: ${invalidCount}`,
        detail: `${actor.fullName} nhập danh sách học sinh (chế độ ${policy}, cho phép chuyển lớp=${confirmTransfer}, sao lưu an toàn ${safetyBackup.id}, tuyệt đối không xóa HS vắng mặt).`,
      });

      const nextState: SchoolStateData = {
        ...prevSnapshot,
        students: nextStudents,
        auditLogs: [auditItem, ...prevSnapshot.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
      };
      const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });

      return res.json({
        ok: true,
        summary: {
          addedCount,
          updatedCount,
          transferredCount,
          skippedCount,
          invalidCount,
          errors: errors.slice(0, 20),
        },
        safetyBackupId: safetyBackup.id,
        version,
        updatedAt,
        data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: perms.canAccessParty }),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi giao dịch nhập học sinh';
      return res.status(500).json({ error: `Đã rollback toàn bộ giao dịch do lỗi: ${msg}` });
    }
  });

  // =========================================================================
  // SECTION IV: Internal Learning Materials Repository (Disk Storage, NO Base64 in DB)
  // =========================================================================

  const BLOCKED_EXECUTABLE_EXTS = new Set([
    '.exe', '.msi', '.bat', '.cmd', '.sh', '.ps1', '.vbs', '.js', '.mjs', '.cjs',
    '.html', '.htm', '.svg', '.php', '.jsp', '.asp', '.aspx', '.dll', '.scr', '.com', '.jar',
  ]);

  const ALLOWED_LEARNING_MATERIAL_EXTS = new Set([
    '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.pdf',
    '.jpg', '.jpeg', '.png', '.webp',
    '.mp4', '.mov', '.mp3', '.wav',
    '.zip', '.rar', '.7z', '.txt', '.csv',
  ]);

  function validateLearningMaterialBuffer(
    buf: Buffer,
    fileName: string,
    mimeType: string
  ): { ok: true; ext: string; safeMime: string } | { ok: false; error: string } {
    const ext = path.extname(fileName || '').toLowerCase();
    if (!ext || BLOCKED_EXECUTABLE_EXTS.has(ext)) {
      return {
        ok: false,
        error: `Tệp "${fileName}" thuộc định dạng thực thi/nguy hiểm bị chặn vì lý do bảo mật.`,
      };
    }
    if (!ALLOWED_LEARNING_MATERIAL_EXTS.has(ext)) {
      return {
        ok: false,
        error: `Định dạng "${ext}" chưa nằm trong danh sách học liệu được phép (.doc, .docx, .xls, .xlsx, .ppt, .pptx, .pdf, .jpg, .png, .webp, .mp4, .mov, .mp3, .wav, .zip, .rar, .7z, .txt, .csv).`,
      };
    }
    if (buf.length === 0) return { ok: false, error: 'Tệp tải lên bị rỗng (0 byte).' };
    if (buf.length > MAX_LEARNING_MATERIAL_BYTES) {
      return {
        ok: false,
        error: `Dung lượng tệp vượt giới hạn tối đa ${Math.round(MAX_LEARNING_MATERIAL_BYTES / (1024 * 1024))} MB.`,
      };
    }

    // Block Windows PE / ELF / Mach-O / script shebang payloads disguised with safe extensions
    const head4 = buf.subarray(0, 4);
    const isMZ = buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a;
    const isELF = head4.length === 4 && head4[0] === 0x7f && head4[1] === 0x45 && head4[2] === 0x4c && head4[3] === 0x46;
    const isShebang = buf.length >= 2 && buf[0] === 0x23 && buf[1] === 0x21;
    if (isMZ || isELF || isShebang) {
      return {
        ok: false,
        error: 'Phát hiện tệp thực thi bị giả mạo phần mở rộng. Hệ thống đã chặn tải lên.',
      };
    }

    // Magic-byte verification for key binary formats
    const isPdf = buf.subarray(0, 5).toString('ascii') === '%PDF-';
    const isZip = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
    const isOle2 = buf.length >= 8 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
    const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isPng = buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isWebp = buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
    const isRar = buf.length >= 6 && buf.toString('ascii', 0, 4) === 'Rar!';
    const is7z = buf.length >= 6 && buf[0] === 0x37 && buf[1] === 0x7a && buf[2] === 0xbc && buf[3] === 0xaf;
    const isWav = buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE';
    const isMp3 = buf.length >= 3 && (buf.toString('ascii', 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0));
    const isMp4OrMov = buf.length >= 8 && (buf.toString('ascii', 4, 8) === 'ftyp' || buf.toString('ascii', 4, 8) === 'moov' || buf.toString('ascii', 4, 8) === 'wide');

    if (ext === '.pdf' && !isPdf) return { ok: false, error: 'Nội dung tệp không khớp chữ ký PDF hợp lệ.' };
    if ((ext === '.docx' || ext === '.xlsx' || ext === '.pptx' || ext === '.zip') && !isZip) {
      return { ok: false, error: `Nội dung tệp không khớp chữ ký định dạng ${ext.toUpperCase()} hợp lệ.` };
    }
    if ((ext === '.doc' || ext === '.xls' || ext === '.ppt') && !isOle2 && !isZip) {
      return { ok: false, error: `Nội dung tệp không khớp định dạng Office ${ext.toUpperCase()} hợp lệ.` };
    }
    if ((ext === '.jpg' || ext === '.jpeg') && !isJpeg) return { ok: false, error: 'Tệp ảnh JPEG không hợp lệ.' };
    if (ext === '.png' && !isPng) return { ok: false, error: 'Tệp ảnh PNG không hợp lệ.' };
    if (ext === '.webp' && !isWebp) return { ok: false, error: 'Tệp ảnh WEBP không hợp lệ.' };
    if (ext === '.rar' && !isRar) return { ok: false, error: 'Tệp nén RAR không hợp lệ.' };
    if (ext === '.7z' && !is7z) return { ok: false, error: 'Tệp nén 7Z không hợp lệ.' };
    if (ext === '.wav' && !isWav) return { ok: false, error: 'Tệp âm thanh WAV không hợp lệ.' };
    if (ext === '.mp3' && !isMp3) return { ok: false, error: 'Tệp âm thanh MP3 không hợp lệ.' };
    if ((ext === '.mp4' || ext === '.mov') && !isMp4OrMov) return { ok: false, error: 'Tệp video MP4/MOV không hợp lệ.' };

    const mimeByExt: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xls': 'application/vnd.ms-excel',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.ppt': 'application/vnd.ms-powerpoint',
      '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.mp4': 'video/mp4',
      '.mov': 'video/quicktime',
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.zip': 'application/zip',
      '.rar': 'application/vnd.rar',
      '.7z': 'application/x-7z-compressed',
      '.txt': 'text/plain; charset=utf-8',
      '.csv': 'text/csv; charset=utf-8',
    };

    return {
      ok: true,
      ext,
      safeMime: mimeByExt[ext] || mimeType || 'application/octet-stream',
    };
  }

  function computeLearningStorageStats() {
    const all = schoolDb.data.learningMaterials || [];
    const active = all.filter((m) => m.status === 'active');
    const archived = all.filter((m) => m.status === 'archived');
    const usedBytes = all.reduce((sum, m) => sum + (Number(m.sizeBytes) || 0), 0);
    const usagePercent = Math.min(100, Math.round((usedBytes / LEARNING_MATERIALS_QUOTA_BYTES) * 1000) / 10);
    return {
      storageBackend: 'Local Disk Storage (data/uploads/learning-materials/) – Lưu metadata trong CSDL, KHÔNG lưu Base64',
      usedBytes,
      quotaBytes: LEARNING_MATERIALS_QUOTA_BYTES,
      remainingBytes: Math.max(0, LEARNING_MATERIALS_QUOTA_BYTES - usedBytes),
      maxFileBytes: MAX_LEARNING_MATERIAL_BYTES,
      usagePercent,
      nearLimitWarning: usagePercent >= 80,
      activeCount: active.length,
      archivedCount: archived.length,
    };
  }

  app.get('/api/learning-materials', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập để truy cập Kho học liệu nội bộ.' });
    const perms = resolvePermissions(actor);
    const includeArchived = String(req.query.includeArchived || '') === '1';

    const all = schoolDb.data.learningMaterials || [];
    const visible = all.filter((m) => {
      if (m.status === 'archived' && !includeArchived) return false;
      return canUserAccessLearningMaterial(actor, m, perms);
    });

    const categories =
      Array.isArray(schoolDb.data.learningMaterialCategories) &&
      schoolDb.data.learningMaterialCategories.length > 0
        ? schoolDb.data.learningMaterialCategories
        : DEFAULT_LEARNING_MATERIAL_CATEGORIES;

    return res.json({
      ok: true,
      materials: visible,
      categories,
      storage: computeLearningStorageStats(),
    });
  });

  app.post('/api/learning-materials/categories', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.isAdmin && !perms.isPrincipal) {
      return res.status(403).json({ error: 'Chỉ Quản trị viên và Hiệu trưởng được điều chỉnh danh mục học liệu.' });
    }
    const { categories } = req.body ?? {};
    if (!Array.isArray(categories) || categories.length === 0) {
      return res.status(400).json({ error: 'Danh mục học liệu không được rỗng.' });
    }
    const cleaned = Array.from(
      new Set(categories.map((c: unknown) => String(c || '').trim()).filter(Boolean))
    );
    const auditItem = appendServerAuditLog({
      actor,
      action: 'Cập nhật danh mục Kho học liệu nội bộ',
      actionType: 'learning_categories_update',
      module: 'Kho học liệu nội bộ',
      targetType: 'categories',
      afterSummary: `${cleaned.length} danh mục`,
      detail: `${actor.fullName} cập nhật danh mục học liệu (${cleaned.length} mục).`,
    });
    const nextState: SchoolStateData = {
      ...schoolDb.data,
      learningMaterialCategories: cleaned,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({ ok: true, categories: cleaned, version, updatedAt });
  });

  app.post('/api/learning-materials/upload', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập để đăng tải học liệu.' });
    const perms = resolvePermissions(actor);
    const {
      title,
      description,
      category,
      subject,
      grade,
      schoolYear,
      accessScope,
      teamName,
      fileName,
      mimeType,
      fileBase64,
      allowDuplicate,
    } = req.body ?? {};

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Vui lòng nhập tên tài liệu học liệu.' });
    }
    if (!fileName || typeof fileName !== 'string' || !fileBase64 || typeof fileBase64 !== 'string') {
      return res.status(400).json({ error: 'Vui lòng chọn tệp học liệu hợp lệ để tải lên.' });
    }

    const safeFileName = path.basename(fileName.trim()).replace(/[\r\n\0]/g, '');
    const cleanB64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
    const buf = Buffer.from(cleanB64, 'base64');

    const check = validateLearningMaterialBuffer(buf, safeFileName, String(mimeType || ''));
    if (check.ok === false) {
      return res.status(400).json({ error: check.error });
    }

    const storageStats = computeLearningStorageStats();
    if (storageStats.usedBytes + buf.length > LEARNING_MATERIALS_QUOTA_BYTES) {
      return res.status(413).json({
        error:
          'Kho học liệu sắp vượt hạn mức dung lượng cho phép. Hệ thống không tự động xóa tài liệu cũ — vui lòng liên hệ Quản trị viên để dọn dẹp hoặc mở rộng dung lượng.',
      });
    }

    const checksumSha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const existingDup = (schoolDb.data.learningMaterials || []).find(
      (m) => m.status === 'active' && m.checksumSha256 === checksumSha256
    );
    if (existingDup && allowDuplicate !== true) {
      return res.status(409).json({
        error: `Tệp trùng nội dung với học liệu đã tồn tại: "${existingDup.title}" (${existingDup.fileName}, đăng bởi ${existingDup.uploadedByName}).`,
        duplicateOf: { id: existingDup.id, title: existingDup.title, fileName: existingDup.fileName },
      });
    }

    const matId = makeServerId('mat');
    const storageKey = `${matId}-v1${check.ext}`;
    ensureDataDirs();
    fs.writeFileSync(path.join(LEARNING_MATERIALS_UPLOADS_DIR, storageKey), buf);
    if (isCloudBlobEnabled()) {
      queueCloudTask(writeCloudBuffer(`uploads/learning-materials/${storageKey}`, buf, check.safeMime));
    }

    const nowIso = new Date().toISOString();
    const resolvedScope: LearningMaterialAccessScope =
      accessScope === 'leadership_only' && (perms.isAdmin || perms.isLeadership)
        ? 'leadership_only'
        : accessScope === 'team_only'
          ? 'team_only'
          : accessScope === 'professional_all'
            ? 'professional_all'
            : 'school_all';

    const item: LearningMaterialItem = {
      id: matId,
      title: title.trim(),
      description: String(description || '').trim(),
      category: String(category || DEFAULT_LEARNING_MATERIAL_CATEGORIES[0]).trim(),
      subject: String(subject || 'Tổng hợp').trim(),
      grade: String(grade || 'Toàn trường').trim(),
      schoolYear: String(schoolYear || '2026-2027').trim(),
      teamName: String(teamName || actor.department || '').trim() || undefined,
      accessScope: resolvedScope,
      fileName: safeFileName,
      mimeType: check.safeMime,
      ext: check.ext,
      sizeBytes: buf.length,
      storageKey,
      checksumSha256,
      uploadedByUid: actor.uid,
      uploadedByName: actor.fullName,
      uploadedAt: nowIso,
      version: 1,
      history: [
        {
          version: 1,
          fileName: safeFileName,
          mimeType: check.safeMime,
          ext: check.ext,
          sizeBytes: buf.length,
          storageKey,
          checksumSha256,
          updatedByUid: actor.uid,
          updatedByName: actor.fullName,
          updatedAt: nowIso,
          note: 'Đăng tải phiên bản đầu tiên',
        },
      ],
      downloadCount: 0,
      status: 'active',
      schoolId: SCHOOL_ID,
    };

    const auditItem = appendServerAuditLog({
      actor,
      action: `Đăng tải học liệu "${item.title}"`,
      actionType: 'learning_material_upload',
      module: 'Kho học liệu nội bộ',
      targetType: 'learning_material',
      targetId: item.id,
      targetLabel: `${item.title} (${item.fileName})`,
      afterSummary: `Danh mục: ${item.category}, Khối: ${item.grade}, Dung lượng: ${item.sizeBytes} bytes`,
      detail: `${actor.fullName} đăng tải học liệu "${item.title}" (${item.fileName}, lưu tại ${storageKey}).`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      learningMaterials: [item, ...(schoolDb.data.learningMaterials || [])],
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });

    return res.status(201).json({
      ok: true,
      material: item,
      storage: computeLearningStorageStats(),
      version,
      updatedAt,
    });
  });

  app.put('/api/learning-materials/:id', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    const matId = String(req.params.id || '');
    const existing = (schoolDb.data.learningMaterials || []).find((m) => m.id === matId);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy học liệu.' });

    if (!canUserManageLearningMaterial(actor, existing, perms)) {
      return res.status(403).json({ error: 'Bạn không có quyền chỉnh sửa hoặc thay thế học liệu của người khác.' });
    }

    const {
      title,
      description,
      category,
      subject,
      grade,
      schoolYear,
      accessScope,
      teamName,
      fileName,
      mimeType,
      fileBase64,
      changeNote,
    } = req.body ?? {};

    const nowIso = new Date().toISOString();
    let updated: LearningMaterialItem = {
      ...existing,
      title: typeof title === 'string' && title.trim() ? title.trim() : existing.title,
      description: typeof description === 'string' ? description.trim() : existing.description,
      category: typeof category === 'string' && category.trim() ? category.trim() : existing.category,
      subject: typeof subject === 'string' && subject.trim() ? subject.trim() : existing.subject,
      grade: typeof grade === 'string' && grade.trim() ? grade.trim() : existing.grade,
      schoolYear: typeof schoolYear === 'string' && schoolYear.trim() ? schoolYear.trim() : existing.schoolYear,
      teamName: typeof teamName === 'string' ? teamName.trim() || undefined : existing.teamName,
      accessScope:
        accessScope === 'school_all' ||
        accessScope === 'professional_all' ||
        accessScope === 'team_only' ||
        (accessScope === 'leadership_only' && (perms.isAdmin || perms.isLeadership))
          ? accessScope
          : existing.accessScope,
      updatedAt: nowIso,
    };

    // Optional file replacement with immutable version history
    if (typeof fileName === 'string' && fileName.trim() && typeof fileBase64 === 'string' && fileBase64.trim()) {
      const safeFileName = path.basename(fileName.trim()).replace(/[\r\n\0]/g, '');
      const cleanB64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
      const buf = Buffer.from(cleanB64, 'base64');
      const check = validateLearningMaterialBuffer(buf, safeFileName, String(mimeType || ''));
      if (check.ok === false) return res.status(400).json({ error: check.error });

      const nextVer = (existing.version || 1) + 1;
      const newStorageKey = `${existing.id}-v${nextVer}${check.ext}`;
      ensureDataDirs();
      fs.writeFileSync(path.join(LEARNING_MATERIALS_UPLOADS_DIR, newStorageKey), buf);
      if (isCloudBlobEnabled()) {
        queueCloudTask(
          writeCloudBuffer(`uploads/learning-materials/${newStorageKey}`, buf, check.safeMime)
        );
      }
      const checksumSha256 = crypto.createHash('sha256').update(buf).digest('hex');

      const verRecord: LearningMaterialVersionRecord = {
        version: nextVer,
        fileName: safeFileName,
        mimeType: check.safeMime,
        ext: check.ext,
        sizeBytes: buf.length,
        storageKey: newStorageKey,
        checksumSha256,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        note: String(changeNote || `Cập nhật tệp phiên bản v${nextVer}`).trim(),
      };

      updated = {
        ...updated,
        fileName: safeFileName,
        mimeType: check.safeMime,
        ext: check.ext,
        sizeBytes: buf.length,
        storageKey: newStorageKey,
        checksumSha256,
        version: nextVer,
        history: [verRecord, ...(existing.history || [])],
      };
    }

    const auditItem = appendServerAuditLog({
      actor,
      action: `Cập nhật học liệu "${updated.title}"`,
      actionType: 'learning_material_update',
      module: 'Kho học liệu nội bộ',
      targetType: 'learning_material',
      targetId: updated.id,
      targetLabel: updated.title,
      beforeSummary: `${existing.title} (v${existing.version}, ${existing.fileName})`,
      afterSummary: `${updated.title} (v${updated.version}, ${updated.fileName})`,
      detail: `${actor.fullName} cập nhật học liệu "${updated.title}" (phiên bản v${updated.version}).`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      learningMaterials: (schoolDb.data.learningMaterials || []).map((m) => (m.id === matId ? updated : m)),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });

    return res.json({
      ok: true,
      material: updated,
      storage: computeLearningStorageStats(),
      version,
      updatedAt,
    });
  });

  app.delete('/api/learning-materials/:id', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    const matId = String(req.params.id || '');
    const existing = (schoolDb.data.learningMaterials || []).find((m) => m.id === matId);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy học liệu.' });

    if (!canUserManageLearningMaterial(actor, existing, perms)) {
      return res.status(403).json({ error: 'Bạn không có quyền xóa học liệu của người khác.' });
    }

    const reason = String(req.body?.reason || 'Chuyển vào thùng rác lưu trữ tạm').trim();
    const nowIso = new Date().toISOString();
    const archived: LearningMaterialItem = {
      ...existing,
      status: 'archived',
      deletedAt: nowIso,
      deletedByUid: actor.uid,
      deletedByName: actor.fullName,
      deleteReason: reason,
    };

    const auditItem = appendServerAuditLog({
      actor,
      action: `Xóa tạm (Lưu trữ) học liệu "${existing.title}"`,
      actionType: 'learning_material_delete',
      module: 'Kho học liệu nội bộ',
      targetType: 'learning_material',
      targetId: existing.id,
      targetLabel: existing.title,
      beforeSummary: 'status: active',
      afterSummary: `status: archived (${reason})`,
      detail: `${actor.fullName} chuyển học liệu "${existing.title}" vào thùng rác có thể khôi phục.`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      learningMaterials: (schoolDb.data.learningMaterials || []).map((m) => (m.id === matId ? archived : m)),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({ ok: true, material: archived, storage: computeLearningStorageStats(), version, updatedAt });
  });

  app.post('/api/learning-materials/:id/restore', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    const matId = String(req.params.id || '');
    const existing = (schoolDb.data.learningMaterials || []).find((m) => m.id === matId);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy học liệu.' });

    if (!canUserManageLearningMaterial(actor, existing, perms)) {
      return res.status(403).json({ error: 'Bạn không có quyền phục hồi học liệu này.' });
    }

    const restored: LearningMaterialItem = {
      ...existing,
      status: 'active',
      deletedAt: undefined,
      deletedByUid: undefined,
      deletedByName: undefined,
      deleteReason: undefined,
      updatedAt: new Date().toISOString(),
    };

    const auditItem = appendServerAuditLog({
      actor,
      action: `Phục hồi học liệu "${existing.title}"`,
      actionType: 'learning_material_restore',
      module: 'Kho học liệu nội bộ',
      targetType: 'learning_material',
      targetId: existing.id,
      targetLabel: existing.title,
      beforeSummary: 'status: archived',
      afterSummary: 'status: active',
      detail: `${actor.fullName} đã phục hồi học liệu "${existing.title}" từ thùng rác.`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      learningMaterials: (schoolDb.data.learningMaterials || []).map((m) => (m.id === matId ? restored : m)),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({ ok: true, material: restored, storage: computeLearningStorageStats(), version, updatedAt });
  });

  const handleLearningMaterialStream = async (
    req: express.Request,
    res: express.Response,
    mode: 'download' | 'preview'
  ) => {
    try {
      const actor = resolveAuthenticatedUser(req);
      if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập để truy cập học liệu nội bộ.' });
      const perms = resolvePermissions(actor);
      const matId = String(req.params.id || '');
      const item = (schoolDb.data.learningMaterials || []).find((m) => m.id === matId);
      if (!item) return res.status(404).json({ error: 'Không tìm thấy học liệu.' });
      if (!canUserAccessLearningMaterial(actor, item, perms)) {
        return res.status(403).json({ error: 'Bạn không có quyền truy cập học liệu nội bộ này.' });
      }

      const safeStorageKey = path.basename(item.storageKey);
      const diskPath = path.join(LEARNING_MATERIALS_UPLOADS_DIR, safeStorageKey);
      await ensureLocalFileFromCloud(diskPath, `uploads/learning-materials/${safeStorageKey}`);
      if (!fs.existsSync(diskPath)) {
        return res.status(404).json({ error: 'Tệp vật lý không tồn tại trên kho lưu trữ.' });
      }

      if (mode === 'download') {
        item.downloadCount = (item.downloadCount || 0) + 1;
        writeJsonAtomic(SCHOOL_DB_FILE, schoolDb);
      }

      const inlineSafe =
        mode === 'preview' &&
        ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.mp4', '.mov', '.mp3', '.wav', '.txt'].includes(item.ext);
      const encodedName = encodeURIComponent(item.fileName);

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Type', item.mimeType || 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `${inlineSafe ? 'inline' : 'attachment'}; filename*=UTF-8''${encodedName}`
      );
      return fs.createReadStream(diskPath).pipe(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi truy xuất tệp học liệu.';
      return res.status(500).json({ error: msg });
    }
  };

  app.get('/api/learning-materials/:id/download', (req, res) =>
    handleLearningMaterialStream(req, res, 'download')
  );
  app.get('/api/learning-materials/:id/preview', (req, res) =>
    handleLearningMaterialStream(req, res, 'preview')
  );

  // =========================================================================
  // SECTION V: Demo Staff Classification & Safe Soft-Deactivation
  // =========================================================================

  const OFFICIAL_STAFF_IDS = new Set(OFFICIAL_STAFF_2026_2027.map((s) => s.id));
  const OFFICIAL_STAFF_EMAILS = new Set(
    OFFICIAL_STAFF_2026_2027.map((s) => (s.email || '').trim().toLowerCase()).filter(Boolean)
  );

  app.get('/api/admin/demo-audit', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.canManageUsers) {
      return res.status(403).json({ error: 'Chỉ SUPER ADMIN mới có quyền rà soát và phân loại tài khoản demo.' });
    }

    const report = classifyDemoAndOfficialAccounts({
      users: schoolDb.data.users,
      staff: schoolDb.data.staff,
      officialStaffIds: OFFICIAL_STAFF_IDS,
      officialStaffEmails: OFFICIAL_STAFF_EMAILS,
      state: schoolDb.data,
    });

    return res.json({
      ok: true,
      officialRegistryCount: OFFICIAL_STAFF_2026_2027.length,
      ...report,
    });
  });

  app.post('/api/admin/demo-audit/deactivate', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    const perms = resolvePermissions(actor);
    if (!perms.canManageUsers) {
      return res.status(403).json({ error: 'Chỉ SUPER ADMIN mới có quyền vô hiệu hóa tài khoản demo.' });
    }

    const { uids, reason } = req.body ?? {};
    if (!Array.isArray(uids) || uids.length === 0) {
      return res.status(400).json({ error: 'Vui lòng chọn ít nhất một tài khoản demo cần vô hiệu hóa.' });
    }

    const report = classifyDemoAndOfficialAccounts({
      users: schoolDb.data.users,
      staff: schoolDb.data.staff,
      officialStaffIds: OFFICIAL_STAFF_IDS,
      officialStaffEmails: OFFICIAL_STAFF_EMAILS,
      state: schoolDb.data,
    });
    const byUid = new Map(report.items.map((i) => [i.uid, i]));

    // Strictly prevent deactivating official staff or last SUPER ADMIN
    for (const uid of uids as string[]) {
      const info = byUid.get(uid);
      if (!info) return res.status(404).json({ error: `Không tìm thấy tài khoản "${uid}".` });
      if (info.classification === 'official') {
        return res.status(400).json({
          error: `Từ chối thao tác: "${info.fullName}" là nhân sự chính thức (${info.staffId}), tuyệt đối không được vô hiệu hóa theo diện demo.`,
        });
      }
      const saGuard = validateSuperAdminProtection({
        users: schoolDb.data.users,
        targetUid: uid,
        nextStatus: 'inactive',
      });
      if (!saGuard.ok) return res.status(400).json({ error: saGuard.error });
    }

    const safetyBackup = createBackupSnapshot({
      type: 'pre_restore',
      actor,
      note: `Sao lưu tự động trước khi vô hiệu hóa ${uids.length} tài khoản demo`,
    });

    const nowIso = new Date().toISOString();
    const targetSet = new Set(uids as string[]);
    let revokedSessions = 0;
    const deactivatedNames: string[] = [];

    const nextUsers = schoolDb.data.users.map((u) => {
      if (!targetSet.has(u.uid)) return u;
      deactivatedNames.push(`${u.fullName} (${u.email || u.uid})`);
      const userSessCount = Object.values(sessionsStore.sessions).filter((s) => s.uid === u.uid).length;
      revokeUserSessions(u.uid);
      revokedSessions += userSessCount;
      return {
        ...u,
        status: 'inactive' as const,
        lockedReason: String(reason || 'Vô hiệu hóa tài khoản demo (giữ nguyên toàn bộ lịch sử hoạt động)').trim(),
        lockedAt: nowIso,
      };
    });

    const auditItem = appendServerAuditLog({
      actor,
      action: `Vô hiệu hóa ${deactivatedNames.length} tài khoản demo (bảo toàn lịch sử)`,
      actionType: 'demo_accounts_deactivate',
      module: 'Quản trị Nhân sự & Tài khoản',
      targetType: 'users_batch',
      targetId: safetyBackup.id,
      targetLabel: deactivatedNames.join(', ').slice(0, 180),
      afterSummary: `Vô hiệu hóa mềm: ${deactivatedNames.length}, Thu hồi phiên: ${revokedSessions}, Sao lưu: ${safetyBackup.id}`,
      detail: `${actor.fullName} đã vô hiệu hóa mềm ${deactivatedNames.length} tài khoản demo và thu hồi ${revokedSessions} phiên đăng nhập; toàn bộ lịch sử văn bản & hoạt động được giữ nguyên.`,
    });

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      users: nextUsers,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500),
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });

    return res.json({
      ok: true,
      deactivatedCount: deactivatedNames.length,
      revokedSessions,
      safetyBackupId: safetyBackup.id,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: perms.canAccessParty }),
    });
  });

  // =========================================================================
  // Persistent School State Read & Real-Time Direct Synchronization API
  // =========================================================================

  app.get('/api/state', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    const perms = actor ? resolvePermissions(actor) : null;
    const canAccessParty = perms ? perms.canAccessParty : false;
    let scopedData = scopePartyDataForUser({
      state: schoolDb.data,
      user: actor,
      canAccessParty,
    });

    if (!actor) {
      // Unauthenticated public portal view: strip all personal PII, credentials, student rosters, private learning materials, and audit logs
      scopedData = {
        ...scopedData,
        learningMaterials: [],
        homeroomHistory: [],
        students: scopedData.students
          .filter((s) => s.status !== 'archived' && s.status !== 'deleted')
          .map((s) => ({
            ...s,
            studentCode: '',
            fullName: '',
            dob: '',
            address: '',
            parentName: '',
            parentPhone: '',
            accountUsername: '',
            accountPassword: '',
            transferHistory: [],
          })),
        studentWeeklyRecords: [],
        staff: scopedData.staff.map((st) => ({
          ...st,
          dob: '',
          phone: '',
          email: '',
        })),
        users: scopedData.users.map((u) => ({
          ...u,
          email: '',
          username: '',
        })),
        auditLogs: [],
      };
    } else if (perms) {
      // Authenticated RBAC scoping: teachers only receive their own homeroom students & cannot read auditLogs
      const allowedStudents = getVisibleStudentsForUser(
        scopedData.students,
        scopedData.classes,
        actor,
        perms.canRestoreDeletedStudents
      );
      const allowedClassIds = new Set(allowedStudents.map((s) => s.classId));
      scopedData = {
        ...scopedData,
        students: allowedStudents,
        studentWeeklyRecords:
          perms.isAdmin || perms.isLeadership
            ? scopedData.studentWeeklyRecords
            : scopedData.studentWeeklyRecords.filter((r) => allowedClassIds.has(r.classId)),
        learningMaterials: (scopedData.learningMaterials || []).filter((m) =>
          canUserAccessLearningMaterial(actor, m, perms)
        ),
        learningMaterialCategories:
          Array.isArray(scopedData.learningMaterialCategories) &&
          scopedData.learningMaterialCategories.length > 0
            ? scopedData.learningMaterialCategories
            : DEFAULT_LEARNING_MATERIAL_CATEGORIES,
        auditLogs: perms.canViewAuditLogs ? scopedData.auditLogs : [],
      };
    }

    return res.json({
      ok: true,
      version: schoolDb.version,
      updatedAt: schoolDb.updatedAt,
      data: scopedData,
    });
  });

  app.post('/api/state/sync', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) {
      return res.status(401).json({
        error: 'Vui lòng đăng nhập để lưu và đồng bộ dữ liệu lên máy chủ.',
      });
    }

    const { data: incomingData, clientId, baseVersion } = req.body ?? {};
    if (!incomingData || typeof incomingData !== 'object') {
      return res.status(400).json({ error: 'Dữ liệu đồng bộ không hợp lệ.' });
    }

    const conflictMerged =
      typeof baseVersion === 'number' && baseVersion > 0 && baseVersion < schoolDb.version;

    const perms = resolvePermissions(actor);
    const prev = schoolDb.data;
    const patch = incomingData as Partial<SchoolStateData>;

    // Enforce backend RBAC on protected collections during state sync
    const canModifyAnnouncements =
      perms.canPublishAnnouncement || perms.canPushDispatch || perms.canDeleteRecords;
    const canModifyGallery = perms.canManageGallery || perms.canDeleteRecords;
    const canModifyStaffOrUsers = perms.isLeadership || perms.canManageUsers;
    const canModifyDocuments =
      perms.canPublishAnnouncement || perms.canPushDispatch || perms.isLeadership || perms.canManageUsers;
    const canModifyReminders = perms.canViewAllReadStats || perms.canPublishAnnouncement;

    let mergedAnnouncements =
      canModifyAnnouncements && Array.isArray(patch.announcements)
        ? patch.announcements
        : prev.announcements;

    let mergedPhotos: ActivityPhoto[] = prev.activityPhotos;
    if (Array.isArray(patch.activityPhotos)) {
      if (canModifyGallery) {
        mergedPhotos = patch.activityPhotos;
      } else {
        // Regular users can only increment view counters on existing photos
        const viewMap = new Map(patch.activityPhotos.map((p) => [p.id, p.views]));
        mergedPhotos = prev.activityPhotos.map((p) => {
          const nextViews = viewMap.get(p.id);
          return typeof nextViews === 'number' && nextViews > p.views ? { ...p, views: nextViews } : p;
        });
      }
    }

    let mergedSchedules = Array.isArray(patch.schedules) ? patch.schedules : prev.schedules;
    let mergedTasks = Array.isArray(patch.tasks) ? patch.tasks : prev.tasks;

    if (!perms.canAccessParty) {
      const serverPartyAnns = prev.announcements.filter((a) => a.category === 'party');
      mergedAnnouncements = [
        ...mergedAnnouncements.filter((a) => a.category !== 'party'),
        ...serverPartyAnns,
      ];

      const serverPartyPhotos = prev.activityPhotos.filter((p) => p.category === 'Đảng bộ');
      mergedPhotos = [
        ...mergedPhotos.filter((p) => p.category !== 'Đảng bộ'),
        ...serverPartyPhotos,
      ];

      const serverPartySchedules = prev.schedules.filter(
        (s) => s.isPartyOnly || s.scheduleType === 'Lịch sinh hoạt Đảng'
      );
      mergedSchedules = [
        ...mergedSchedules.filter((s) => !s.isPartyOnly && s.scheduleType !== 'Lịch sinh hoạt Đảng'),
        ...serverPartySchedules,
      ];

      const serverPartyTasks = prev.tasks.filter((t) => resolveTaskDomainScope(t) === 'party');
      mergedTasks = [
        ...mergedTasks.filter((t) => resolveTaskDomainScope(t) !== 'party'),
        ...serverPartyTasks,
      ];
    }

    const mergedStaff =
      canModifyStaffOrUsers && Array.isArray(patch.staff) ? patch.staff : prev.staff;
    const rawUsers =
      canModifyStaffOrUsers && Array.isArray(patch.users) ? patch.users : prev.users;
    const mergedSchoolYears =
      canModifyStaffOrUsers && Array.isArray(patch.schoolYears)
        ? patch.schoolYears
        : prev.schoolYears;
    const mergedDocuments =
      canModifyDocuments && Array.isArray(patch.documents) ? patch.documents : prev.documents;
    const mergedReminders =
      canModifyReminders && Array.isArray(patch.reminders) ? patch.reminders : prev.reminders;
    const currentSy = mergedSchoolYears.find((y) => y.isCurrent)?.label || '2026-2027';

    const syncedUsers = syncUsersWithStaff(rawUsers, mergedStaff, currentSy);

    // Merge readReceipts by union (so concurrent read confirmations from multiple devices NEVER overwrite each other)
    const receiptMap = new Map<string, AnnouncementReadReceipt>();
    for (const r of prev.readReceipts || []) {
      receiptMap.set(`${r.announcementId}_v${r.announcementVersion}_${r.userId}`, r);
    }
    if (Array.isArray(patch.readReceipts)) {
      for (const r of patch.readReceipts) {
        const key = `${r.announcementId}_v${r.announcementVersion}_${r.userId}`;
        if (!receiptMap.has(key)) {
          receiptMap.set(key, r);
        }
      }
    }
    const mergedReadReceipts = Array.from(receiptMap.values());

    // Protect immutable backend audit logs — append any new sanitized client audit entries without EVER deleting/editing existing logs
    const existingAuditIds = new Set((prev.auditLogs || []).map((l) => l.id));
    if (Array.isArray(patch.auditLogs)) {
      const brandNew = patch.auditLogs.filter((l) => l?.id && !existingAuditIds.has(l.id)).slice(0, 10);
      for (const clientLog of brandNew.reverse()) {
        appendServerAuditLog({
          actor,
          action: clientLog.action || 'Cập nhật dữ liệu',
          actionType: clientLog.actionType || 'state_change',
          module: clientLog.module || 'Hệ thống',
          department: clientLog.department || actor.department,
          targetType: clientLog.targetType,
          targetId: clientLog.targetId,
          targetLabel: clientLog.targetLabel,
          beforeSummary: clientLog.beforeSummary,
          afterSummary: clientLog.afterSummary,
          detail: clientLog.detail || clientLog.action || 'Cập nhật dữ liệu hệ thống',
        });
      }
    }

    const mergedEquipmentReports = Array.isArray(patch.equipmentReports)
      ? patch.equipmentReports
      : prev.equipmentReports || [];

    // Preserve server-encrypted CCCD & protect Party history tables from generic client sync tampering
    const partyPerms = resolvePartyPermissions(actor, prev.partyMembers || [], prev.partyBranches || []);
    const canSyncPartyCollections = partyPerms.canManageAllBranches;
    const prevCccdById = new Map((prev.partyMembers || []).map((m) => [m.id, m.cccdEncrypted]));

    let syncedPartyMembers =
      canSyncPartyCollections && Array.isArray(patch.partyMembers)
        ? patch.partyMembers.map((m) => ({
            ...m,
            cccdEncrypted: prevCccdById.get(m.id),
          }))
        : prev.partyMembers;

    // Auto-sync any newly added Party staff from StaffModule (by unique staffId, zero duplication)
    const syncedPartyRes = syncPartyMembersWithStaff({
      staff: mergedStaff,
      existingPartyMembers: syncedPartyMembers,
      partyBranches:
        canSyncPartyCollections && Array.isArray(patch.partyBranches)
          ? patch.partyBranches
          : prev.partyBranches,
      actorUid: actor.uid,
    });
    syncedPartyMembers = syncedPartyRes.partyMembers;

    let nextState: SchoolStateData = {
      ...prev,
      ...patch,
      users: syncedUsers,
      staff: mergedStaff,
      schoolYears: mergedSchoolYears,
      announcements: mergedAnnouncements,
      readReceipts: mergedReadReceipts,
      activityPhotos: mergedPhotos,
      schedules: mergedSchedules,
      tasks: mergedTasks,
      documents: mergedDocuments,
      reminders: mergedReminders,
      equipmentReports: mergedEquipmentReports,
      auditLogs: schoolDb.data.auditLogs,
      partyCommittee:
        canSyncPartyCollections && patch.partyCommittee ? patch.partyCommittee : prev.partyCommittee,
      partyBranches:
        canSyncPartyCollections && Array.isArray(patch.partyBranches)
          ? patch.partyBranches
          : prev.partyBranches,
      partyMembers: syncedPartyMembers,
      partyMeetings:
        perms.canAccessParty && Array.isArray(patch.partyMeetings)
          ? patch.partyMeetings
          : prev.partyMeetings,
      partyPositionHistory: prev.partyPositionHistory || [],
      partyTransferHistory: prev.partyTransferHistory || [],
      partyChangeEvents: prev.partyChangeEvents || [],
      homeroomHistory: prev.homeroomHistory || [],
      learningMaterials: prev.learningMaterials || [],
      learningMaterialCategories:
        prev.learningMaterialCategories || DEFAULT_LEARNING_MATERIAL_CATEGORIES,
    };

    nextState = ensureNewUsersInGeneralAnnouncements(nextState);

    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === 'string' ? clientId : undefined,
      actorName: actor.fullName,
    });

    return res.json({
      ok: true,
      version,
      updatedAt,
      conflictMerged,
      data: scopePartyDataForUser({
        state: schoolDb.data,
        user: actor,
        canAccessParty: perms.canAccessParty,
      }),
    });
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    if (IS_VERCEL) {
      // On stateless Vercel Serverless, emit snapshot metadata and close immediately to prevent 300s Lambda hangs
      res.write(
        `retry: 45000\nevent: connected\ndata: ${JSON.stringify({
          mode: 'serverless',
          version: schoolDb.version,
          updatedAt: schoolDb.updatedAt,
        })}\n\n`
      );
      return res.end();
    }

    const sub: SseSubscriber = {
      id: crypto.randomBytes(8).toString('hex'),
      res,
    };
    sseSubscribers.add(sub);

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        mode: 'realtime',
        version: schoolDb.version,
        updatedAt: schoolDb.updatedAt,
      })}\n\n`
    );

    const keepAlive = setInterval(() => {
      try {
        res.write(': keep-alive\n\n');
      } catch {
        clearInterval(keepAlive);
        sseSubscribers.delete(sub);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseSubscribers.delete(sub);
    });
  });

  // AI Prompt Builder Assistant (Section 11.2)
  app.post('/api/ai/enhance-prompt', async (req, res) => {
    try {
      const { category, topic, objective, audience, grade, subject, duration, style, requirements } = req.body ?? {};
      if (!topic || typeof topic !== 'string' || !topic.trim()) {
        return res.status(400).json({ error: 'Vui lòng nhập chủ đề trước khi tạo lệnh AI.' });
      }

      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Bạn vẫn có thể sử dụng chế độ tạo Prompt theo mẫu chuẩn.',
        });
      }

      const instruction = `Bạn là chuyên gia thiết kế Prompt AI cho giáo dục tiểu học theo Chương trình GDPT 2018 tại Trường Tiểu học Hoài Nhơn.
Hãy viết một câu lệnh (Prompt) tiếng Việt chuyên nghiệp, rõ ràng, có cấu trúc (Vai trò, Bối cảnh, Nhiệm vụ, Yêu cầu chi tiết, Định dạng đầu ra) dựa trên thông tin sau để giáo viên sao chép trực tiếp sang ChatGPT, Gemini, Claude, Canva hoặc Gamma:
- Danh mục: ${String(category || 'Giáo án')}
- Chủ đề: ${String(topic)}
- Mục tiêu: ${String(objective || 'Đạt chuẩn năng lực, phẩm chất Chương trình GDPT 2018')}
- Đối tượng: ${String(audience || 'Học sinh tiểu học')}
- Khối lớp: ${String(grade || 'Toàn trường')}
- Môn học / Lĩnh vực: ${String(subject || 'Tổng hợp')}
- Thời lượng: ${String(duration || '35 phút / 1 tiết')}
- Phong cách: ${String(style || 'Khoa học, sư phạm, dễ hiểu')}
- Yêu cầu bổ sung: ${String(requirements || 'Không có')}

Chỉ trả về nội dung câu lệnh Prompt hoàn chỉnh bằng tiếng Việt, không kèm lời giải thích thừa.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: instruction,
        store: false,
        generation_config: { thinking_level: 'low' },
      });

      const promptResult = interaction.output_text?.trim();
      if (!promptResult) {
        return res.status(502).json({ error: 'Gemini AI không trả về nội dung Prompt.' });
      }
      return res.json({ prompt: promptResult });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi không xác định';
      console.error('[AI Enhance Prompt Error]:', msg);
      return res.status(500).json({ error: `Không thể tối ưu Prompt bằng Gemini AI: ${msg}` });
    }
  });

  // Clean JSON 404 & Error Handling for /api routes (prevent HTML error pages on API calls)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Đường dẫn API không tồn tại.' });
  });

  app.use(
    (
      err: { status?: number; type?: string; message?: string },
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api')) {
        if (err?.type === 'entity.too.large' || err?.status === 413) {
          return res.status(413).json({
            error: 'Dữ liệu tải lên vượt quá dung lượng tối đa cho phép (50MB).',
          });
        }
        if (err?.status === 400) {
          return res.status(400).json({ error: 'Định dạng dữ liệu JSON gửi lên không hợp lệ.' });
        }
        return res.status(err?.status || 500).json({
          error: err?.message || 'Lỗi xử lý máy chủ nội bộ.',
        });
      }
      return next(err);
    }
  );

  return app;
}

let cachedServerlessApp: express.Express | null = null;

export async function getServerlessHandler(): Promise<express.Express> {
  if (!cachedServerlessApp) {
    cachedServerlessApp = createExpressApp();
  }
  await hydrateCloudStateIfStale(false);
  return cachedServerlessApp;
}

async function startServer() {
  const app = createExpressApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  ensureDailyAutoBackup();
  setInterval(() => {
    ensureDailyAutoBackup();
  }, 6 * 60 * 60 * 1000);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EDU – HOÀI NHƠN server running on http://0.0.0.0:${PORT}`);
  });
}

if (!IS_VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
