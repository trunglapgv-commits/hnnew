import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { createInitialSchoolData } from './src/data/initialData';
import {
  SCHOOL_ID,
  type ActivityPhoto,
  type ActivityPhotoCategory,
  type Announcement,
  type AnnouncementAttachment,
  type AnnouncementCategory,
  type AuditLog,
  type SchoolStateData,
  type TaskDomainScope,
  type TaskItem,
  type UserProfile,
} from './src/types/school';
import {
  formatStructuredNotification,
  resolvePermissions,
  resolveTaskDomainScope,
  scopeSchoolStateForAccess,
  syncUsersWithStaff,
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
const ADMIN_UID = 'u-admin';
const ADMIN_USERNAME = 'admin';
const DEFAULT_ADMIN_PASSWORD = process.env.SCHOOL_ADMIN_PASSCODE?.trim() || 'Abc123';
const DEFAULT_STAFF_PASSWORD = process.env.DEFAULT_STAFF_PASSWORD?.trim() || 'Hoainhon2026@';

const DATA_DIR = path.resolve(__dirname, 'data');
const SCHOOL_DB_FILE = path.join(DATA_DIR, 'school-db.json');
const AUTH_CRED_FILE = path.join(DATA_DIR, 'auth-credentials.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DOC_UPLOADS_DIR = path.join(UPLOADS_DIR, 'documents');
const GALLERY_UPLOADS_DIR = path.join(UPLOADS_DIR, 'gallery');
const FILES_INDEX_FILE = path.join(UPLOADS_DIR, 'files-index.json');

interface PersistedSchoolDb {
  version: number;
  updatedAt: string;
  data: SchoolStateData;
}

interface StoredCredential {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface PersistedAuthStore {
  sessionSecret: string;
  credentials: Record<string, StoredCredential>;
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
  for (const dir of [DATA_DIR, UPLOADS_DIR, DOC_UPLOADS_DIR, GALLERY_UPLOADS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function writeJsonAtomic(filePath: string, payload: unknown) {
  ensureDataDirs();
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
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
          activityPhotos: Array.isArray(parsed.data.activityPhotos)
            ? parsed.data.activityPhotos
            : seed.activityPhotos,
        };
        const currentSy = mergedData.schoolYears.find((y) => y.isCurrent)?.label || '2026-2027';
        mergedData.users = syncUsersWithStaff(mergedData.users, mergedData.staff, currentSy);
        return {
          version: typeof parsed.version === 'number' ? parsed.version : 1,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
          data: mergedData,
        };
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
let schoolDb = loadSchoolDb();

const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || authStore.sessionSecret;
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

function isAdminAccount(user: UserProfile): boolean {
  return (
    user.uid === ADMIN_UID ||
    user.username?.toLowerCase() === ADMIN_USERNAME ||
    user.roles.includes('system_admin')
  );
}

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

function signSessionToken(payload: { uid: string; username: string; roles: string[]; exp: number }): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(
  token: string
): { uid: string; username: string; roles: string[]; exp: number } | null {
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
      uid: string;
      username: string;
      roles: string[];
      exp: number;
    };
    if (!decoded.uid || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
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

function resolveAuthenticatedUser(req: express.Request): UserProfile | null {
  const token = getBearerToken(req);
  if (!token) return null;
  const verified = verifySessionToken(token);
  if (!verified) return null;
  return schoolDb.data.users.find((u) => u.uid === verified.uid && u.status !== 'inactive') || null;
}

function findAccountByIdentifier(identifier: string): UserProfile | undefined {
  const norm = identifier.trim().toLowerCase();
  if (!norm) return undefined;
  if (norm === ADMIN_USERNAME) {
    return schoolDb.data.users.find(
      (u) => u.uid === ADMIN_UID || u.username?.toLowerCase() === ADMIN_USERNAME
    );
  }
  return schoolDb.data.users.find(
    (u) =>
      u.email.trim().toLowerCase() === norm ||
      (u.username && u.username.trim().toLowerCase() === norm)
  );
}

function serializeAuthUser(user: UserProfile) {
  const perms = resolvePermissions(user);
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
    hasCustomPassword: Boolean(authStore.credentials[user.uid]),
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

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'EDU-HOAI-NHON',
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
          return {
            uid: u.uid,
            username: isAdminAccount(u) ? ADMIN_USERNAME : u.email.trim().toLowerCase(),
            email: u.email,
            fullName: u.fullName,
            roleGroup: perms.roleGroupLabel,
            hasCustomPassword: Boolean(authStore.credentials[u.uid]),
          };
        }),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip || 'local';
    const now = Date.now();
    const record = loginAttemptTracker.get(ip);
    if (record && record.resetAt > now && record.count >= 25) {
      return res.status(429).json({
        error: 'Quá nhiều lần đăng nhập sai. Vui lòng thử lại sau ít phút.',
      });
    }

    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password.trim()) {
      return res.status(400).json({
        error: 'Vui lòng nhập đầy đủ Tên đăng nhập (admin hoặc email nhân sự) và Mật khẩu.',
      });
    }

    const account = findAccountByIdentifier(username);
    const passwordValid = Boolean(account && account.status !== 'inactive' && verifyUserPassword(account, password));

    if (!account || !passwordValid) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      loginAttemptTracker.set(ip, { count: nextCount, resetAt: now + 5 * 60 * 1000 });
      return res.status(401).json({
        error: 'Tên đăng nhập hoặc mật khẩu chưa chính xác.',
      });
    }

    loginAttemptTracker.delete(ip);
    const token = signSessionToken({
      uid: account.uid,
      username: isAdminAccount(account) ? ADMIN_USERNAME : account.email.trim().toLowerCase(),
      roles: account.roles,
      exp: now + SESSION_TTL_MS,
    });

    return res.json({
      ok: true,
      token,
      user: serializeAuthUser(account),
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const account = resolveAuthenticatedUser(req);
    if (!account) {
      return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    }
    return res.json({
      ok: true,
      user: serializeAuthUser(account),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = getBearerToken(req);
    if (token) {
      revokedTokens.add(token);
    }
    return res.json({ ok: true });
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
    authStore.credentials[account.uid] = {
      salt: hashed.salt,
      hash: hashed.hash,
      updatedAt: new Date().toISOString(),
    };
    writeJsonAtomic(AUTH_CRED_FILE, authStore);

    return res.json({
      ok: true,
      message: 'Đã thay đổi mật khẩu thành công! Mật khẩu mới đã được lưu trực tuyến.',
    });
  });

  app.post('/api/auth/set-password', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor || !actor.roles.includes('system_admin')) {
      return res.status(403).json({
        error: 'Chỉ tài khoản Quản trị nhà trường (admin) mới có quyền đặt lại mật khẩu.',
      });
    }

    const { targetUid, targetUsername, newPassword, resetToDefault } = req.body ?? {};
    const target =
      (typeof targetUid === 'string' && schoolDb.data.users.find((u) => u.uid === targetUid)) ||
      (typeof targetUsername === 'string' && findAccountByIdentifier(targetUsername)) ||
      undefined;

    if (!target) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản cần đặt lại mật khẩu.' });
    }

    if (resetToDefault === true) {
      delete authStore.credentials[target.uid];
      writeJsonAtomic(AUTH_CRED_FILE, authStore);
      const label = isAdminAccount(target) ? ADMIN_USERNAME : target.email;
      return res.json({
        ok: true,
        message: `Đã khôi phục mật khẩu mặc định cho tài khoản ${label}.`,
      });
    }

    if (typeof newPassword !== 'string' || newPassword.trim().length < 6 || newPassword.length > 100) {
      return res.status(400).json({
        error: 'Mật khẩu mới phải có độ dài từ 6 đến 100 ký tự.',
      });
    }

    const hashed = hashSecret(newPassword.trim());
    authStore.credentials[target.uid] = {
      salt: hashed.salt,
      hash: hashed.hash,
      updatedAt: new Date().toISOString(),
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
    const actor = resolveAuthenticatedUser(req);
    if (!actor) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập để tải tệp công văn lên hệ thống.' });
    }
    const perms = resolvePermissions(actor);
    if (!perms.canPushDispatch && !perms.canPublishAnnouncement) {
      return res.status(403).json({
        error: 'Tài khoản của bạn không có quyền quản trị đẩy công văn.',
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

    // Inspect archive entries safely if ZIP or RAR
    let extractedFiles: string[] | undefined;
    if (safeExt === '.zip' || safeExt === '.rar') {
      const inspection = await extractDocumentContent(buf, safeOriginalName, String(mimeType || ''));
      if (inspection.archiveEntries) {
        extractedFiles = inspection.archiveEntries.map((e) => e.name);
      }
    }

    const uploadedAt = new Date().toISOString();
    const resolvedCategory: StoredFileMeta['category'] =
      category === 'school' || category === 'professional' || category === 'party' || category === 'directive'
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
  });

  app.get('/api/files/documents/:fileId', (req, res) => {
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

    // Strict backend access control: Party files ONLY accessible to verified Party members
    if (effectiveCategory === 'party') {
      if (!actor || !resolvePermissions(actor).canAccessParty) {
        return res.status(403).json({
          error: 'Tệp công văn Đảng bộ được bảo mật riêng. Chỉ Đảng viên được phân quyền mới có quyền xem/tải.',
        });
      }
    } else if (meta.category === 'pending' && (!actor || actor.uid !== meta.uploadedBy)) {
      return res.status(403).json({ error: 'Tệp chưa được công bố.' });
    } else if (!actor) {
      return res.status(401).json({
        error: 'Vui lòng đăng nhập tài khoản nhà trường để xem hoặc tải tệp công văn đính kèm.',
      });
    }

    const fullPath = path.join(DOC_UPLOADS_DIR, path.basename(meta.storedName));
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
                    enum: ['professional', 'party', 'school', 'directive', 'manual_required'],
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
      clientId,
    } = req.body ?? {};

    if (
      category !== 'school' &&
      category !== 'professional' &&
      category !== 'party' &&
      category !== 'directive'
    ) {
      return res.status(400).json({
        error: 'Vui lòng chọn đúng 01 lĩnh vực phân loại hợp lệ (Nhà trường, Chuyên môn, Đảng hoặc Công văn).',
      });
    }
    const validCategory: AnnouncementCategory = category;

    // Strict per-domain backend RBAC check
    if (!perms.canPublishCategory(validCategory)) {
      return res.status(403).json({
        error: 'Tài khoản của bạn không có quyền đăng công văn vào lĩnh vực này.',
      });
    }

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
      category,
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
          changeNote: 'Phát hành lần đầu',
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
          category,
          recipientCount: validRecipients.length,
          recipientNames: assigneeNames,
          timestamp: createdAt,
          note: `Phân phối tự động vào mục ${
            category === 'school'
              ? 'Thông báo Nhà trường'
              : category === 'professional'
                ? 'Thông báo Chuyên môn'
                : category === 'party'
                  ? 'Thông báo Đảng'
                  : 'Công văn cấp trên'
          }`,
        },
      ],
      idempotencyKey: cleanIdemKey || undefined,
      status: 'published',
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

    const auditItem: AuditLog = {
      id: makeServerId('log'),
      action: 'Đẩy công văn & Phân phối',
      module: 'Quản trị công văn',
      actorName: actor.fullName,
      actorEmail: actor.email,
      detail: `Phát hành ${code} (${category}) tới ${validRecipients.length} nhân sự${
        attachment ? ` · Tệp: ${attachment.fileName}` : ''
      }`,
      createdAt,
      schoolId: SCHOOL_ID,
      status: 'active',
      createdBy: actor.uid,
    };

    const nextState: SchoolStateData = {
      ...schoolDb.data,
      announcements: [newAnnouncement, ...schoolDb.data.announcements],
      tasks: nextTasks,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs].slice(0, 200),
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

  app.get('/api/files/gallery/:imageId', (req, res) => {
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
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Hình ảnh không tồn tại trên máy chủ.' });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Type', meta.mimeType || 'image/jpeg');
    return res.sendFile(fullPath);
  });

  // =========================================================================
  // Persistent School State Read & Real-Time Direct Synchronization API
  // =========================================================================

  app.get('/api/state', (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    const canAccessParty = actor ? resolvePermissions(actor).canAccessParty : false;
    const scopedData = scopeSchoolStateForAccess(schoolDb.data, canAccessParty);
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

    const { data: incomingData, clientId } = req.body ?? {};
    if (!incomingData || typeof incomingData !== 'object') {
      return res.status(400).json({ error: 'Dữ liệu đồng bộ không hợp lệ.' });
    }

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

    let nextState: SchoolStateData = {
      ...prev,
      ...patch,
      users: syncedUsers,
      staff: mergedStaff,
      schoolYears: mergedSchoolYears,
      announcements: mergedAnnouncements,
      activityPhotos: mergedPhotos,
      schedules: mergedSchedules,
      tasks: mergedTasks,
      documents: mergedDocuments,
      reminders: mergedReminders,
      partyCommittee: perms.canAccessParty && patch.partyCommittee ? patch.partyCommittee : prev.partyCommittee,
      partyBranches:
        perms.canAccessParty && Array.isArray(patch.partyBranches) ? patch.partyBranches : prev.partyBranches,
      partyMembers:
        perms.canAccessParty && Array.isArray(patch.partyMembers) ? patch.partyMembers : prev.partyMembers,
      partyMeetings:
        perms.canAccessParty && Array.isArray(patch.partyMeetings) ? patch.partyMeetings : prev.partyMeetings,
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
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty),
    });
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sub: SseSubscriber = {
      id: crypto.randomBytes(8).toString('hex'),
      res,
    };
    sseSubscribers.add(sub);

    res.write(
      `event: connected\ndata: ${JSON.stringify({ version: schoolDb.version, updatedAt: schoolDb.updatedAt })}\n\n`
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

  if (process.env.NODE_ENV !== 'production') {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EDU – HOÀI NHƠN server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
