// server.ts
import "dotenv/config";
import crypto from "crypto";
import fs2 from "fs";
import express from "express";
import path3 from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

// src/server/cloudPersistence.ts
import fs from "fs";
import path from "path";
import { get as blobGet, put as blobPut } from "@vercel/blob";
var BLOB_PREFIX = "edu-hoainhon-v1";
function isCloudBlobEnabled() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}
async function readCloudText(relativeKey) {
  if (!isCloudBlobEnabled()) return null;
  try {
    const pathname = `${BLOB_PREFIX}/${relativeKey.replace(/^\/+/, "")}`;
    const res = await blobGet(pathname, { access: "private" });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const text = await new Response(res.stream).text();
    return text;
  } catch {
    return null;
  }
}
async function readCloudBuffer(relativeKey) {
  if (!isCloudBlobEnabled()) return null;
  try {
    const pathname = `${BLOB_PREFIX}/${relativeKey.replace(/^\/+/, "")}`;
    const res = await blobGet(pathname, { access: "private" });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const arr = await new Response(res.stream).arrayBuffer();
    return Buffer.from(arr);
  } catch {
    return null;
  }
}
async function writeCloudText(relativeKey, content, contentType = "application/json; charset=utf-8") {
  if (!isCloudBlobEnabled()) return false;
  try {
    const pathname = `${BLOB_PREFIX}/${relativeKey.replace(/^\/+/, "")}`;
    await blobPut(pathname, content, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType
    });
    return true;
  } catch (err) {
    console.warn(`[CloudBlob] writeCloudText(${relativeKey}) failed:`, err instanceof Error ? err.message : err);
    return false;
  }
}
async function writeCloudBuffer(relativeKey, buf, contentType = "application/octet-stream") {
  if (!isCloudBlobEnabled()) return false;
  try {
    const pathname = `${BLOB_PREFIX}/${relativeKey.replace(/^\/+/, "")}`;
    await blobPut(pathname, buf, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType
    });
    return true;
  } catch (err) {
    console.warn(`[CloudBlob] writeCloudBuffer(${relativeKey}) failed:`, err instanceof Error ? err.message : err);
    return false;
  }
}
async function ensureLocalFileFromCloud(localPath, relativeKey) {
  if (fs.existsSync(localPath)) return true;
  if (!isCloudBlobEnabled()) return false;
  const buf = await readCloudBuffer(relativeKey);
  if (!buf) return false;
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, buf);
  return true;
}

// src/types/school.ts
var SCHOOL_ID = "TH_HOAINHON";
var PARTY_SCOPE = "DANG_BO_TH_HOAINHON";

// src/utils/schoolLogic.ts
var PARTY_ROLES = [
  "system_admin",
  "party_secretary",
  "party_vice_secretary",
  "party_committee_member",
  "branch_secretary",
  "branch_vice_secretary",
  "branch_committee_member",
  "party_member"
];
var PARTY_LEADER_ROLES = [
  "system_admin",
  "party_secretary",
  "party_vice_secretary",
  "party_committee_member",
  "branch_secretary",
  "branch_vice_secretary",
  "branch_committee_member"
];
var LEADERSHIP_ROLES = [
  "system_admin",
  "principal",
  "vice_principal"
];
var DISPATCH_ADMIN_ROLES = [
  "system_admin",
  "principal",
  "vice_principal",
  "team_leader",
  "party_secretary",
  "party_vice_secretary",
  "branch_secretary"
];
var PUBLISHER_ROLES = [
  ...DISPATCH_ADMIN_ROLES,
  "union_leader",
  "clerk"
];
function resolvePermissions(user) {
  if (!user) {
    return {
      isAdmin: false,
      isPrincipal: false,
      isLeadership: false,
      isTeamLeader: false,
      isTeacherOnly: false,
      roleGroupLabel: "Kh\xE1ch",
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
      canManageTeam: () => false
    };
  }
  const roleSet = new Set(user.roles || []);
  const custom = user.customPermissions || {};
  const hasCustom = (mod, actions) => {
    const list = custom[mod];
    return Array.isArray(list) && actions.some((a) => list.includes(a));
  };
  const isAdmin = isAdminAccount(user);
  const isPrincipal = isAdmin || roleSet.has("principal");
  const isLeadership = isAdmin || LEADERSHIP_ROLES.some((r) => roleSet.has(r));
  const isTeamLeader = roleSet.has("team_leader") || roleSet.has("team_vice_leader");
  const isTeacherOnly = !isAdmin && !isLeadership && !isTeamLeader && !roleSet.has("clerk") && roleSet.has("teacher");
  const canAccessParty = isAdmin || user.isPartyMember || PARTY_ROLES.some((r) => roleSet.has(r)) || hasCustom("party", ["view", "manage"]);
  const canManageParty = isAdmin || PARTY_LEADER_ROLES.some((r) => roleSet.has(r)) || hasCustom("party", ["manage", "publish"]);
  const canPushDispatch = isAdmin || DISPATCH_ADMIN_ROLES.some((r) => roleSet.has(r)) || hasCustom("school", ["publish"]) || hasCustom("professional", ["publish"]) || hasCustom("party", ["publish"]) || hasCustom("directives", ["publish"]);
  const canPublishAnnouncement = isAdmin || PUBLISHER_ROLES.some((r) => roleSet.has(r)) || canPushDispatch;
  const canViewAllReadStats = isAdmin || isLeadership || roleSet.has("team_leader") || canManageParty || roleSet.has("clerk") || hasCustom("statistics", ["view", "export"]);
  const canManageAssets = isAdmin || isLeadership || roleSet.has("clerk") || hasCustom("school", ["manage", "edit"]);
  const canManageGallery = isAdmin || isLeadership || isTeamLeader || canManageParty || roleSet.has("clerk") || hasCustom("school", ["create", "publish"]);
  const roleGroupLabel = isAdmin ? "Admin" : isLeadership ? "Ban gi\xE1m hi\u1EC7u" : isTeamLeader ? "T\u1ED5 tr\u01B0\u1EDFng" : roleSet.has("teacher") ? "Gi\xE1o vi\xEAn" : "Nh\xE2n vi\xEAn";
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
    canApproveAnnouncement: isAdmin || isLeadership || canManageParty || roleSet.has("team_leader") || hasCustom("school", ["approve"]) || hasCustom("professional", ["approve"]) || hasCustom("party", ["approve"]),
    canPublishCategory: (category) => {
      if (isAdmin) return true;
      if (category === "party") return canManageParty || hasCustom("party", ["publish", "manage"]);
      if (category === "directive") return isLeadership || roleSet.has("clerk") || hasCustom("directives", ["publish", "manage"]);
      if (category === "school") return isLeadership || roleSet.has("clerk") || hasCustom("school", ["publish", "manage"]);
      if (category === "union") return isLeadership || roleSet.has("union_leader") || roleSet.has("clerk") || hasCustom("school", ["publish"]);
      if (category === "professional") return isLeadership || roleSet.has("team_leader") || hasCustom("professional", ["publish", "manage"]);
      return false;
    },
    canViewAllReadStats,
    canViewAuditLogs: isAdmin || isLeadership || isTeamLeader || canManageParty || hasCustom("audit_logs", ["view", "manage"]),
    canExportAuditLogs: isAdmin || isLeadership || hasCustom("audit_logs", ["export", "manage"]),
    canManageBackups: isAdmin || isPrincipal || roleSet.has("party_secretary") || hasCustom("backups", ["manage", "restore"]),
    canManageUsers: isAdmin || hasCustom("system_admin", ["manage"]),
    canDeleteRecords: isAdmin || isLeadership || hasCustom("school", ["delete"]) || hasCustom("staff", ["delete"]),
    canRestoreDeletedStudents: isAdmin || isLeadership || hasCustom("backups", ["restore"]),
    canManageWeeklySchedule: isAdmin || isPrincipal || hasCustom("school", ["manage"]),
    canManageAssets,
    canReportEquipmentDefect: true,
    canManageGallery,
    canManageGalleryCategory: (category) => {
      if (isAdmin) return true;
      if (category === "\u0110\u1EA3ng b\u1ED9") return canManageParty || hasCustom("party", ["publish", "manage"]);
      if (category === "Chuy\xEAn m\xF4n") return isLeadership || isTeamLeader || hasCustom("professional", ["publish", "manage"]);
      return isLeadership || roleSet.has("clerk") || hasCustom("school", ["publish", "manage"]);
    },
    canManageTeam: (teamDepartmentOrName) => {
      if (isAdmin || isLeadership || hasCustom("professional", ["manage"])) return true;
      if (!isTeamLeader) return false;
      if (!teamDepartmentOrName) return true;
      return user.department.trim().toLowerCase() === teamDepartmentOrName.trim().toLowerCase();
    }
  };
}
function findDuplicateStudent(candidate, existingStudents, ignoreId) {
  const normCode = candidate.studentCode.trim().toUpperCase();
  const normName = candidate.fullName.trim().toLowerCase();
  return existingStudents.find((s) => {
    if (ignoreId && s.id === ignoreId) return false;
    if (s.studentCode.trim().toUpperCase() === normCode) return true;
    if (s.fullName.trim().toLowerCase() === normName && s.dob === candidate.dob && s.className.trim().toLowerCase() === candidate.className.trim().toLowerCase()) {
      return true;
    }
    return false;
  });
}
function normalizeHeaderKey(key) {
  return key.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function generateStudentCredentials(studentCode, dob) {
  const cleanCode = (studentCode || "HS0001").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const accountUsername = `hs.${cleanCode || "hoainhon"}`;
  const digits = cleanCode.replace(/[^0-9]/g, "");
  const dobMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dob || "").trim());
  const suffix = dobMatch ? `${dobMatch[3]}${dobMatch[2]}` : digits.slice(-4).padStart(4, "0");
  const codeTail = digits.slice(-3).padStart(3, "0");
  const accountPassword = `HN@${codeTail}${suffix.slice(0, 2)}`;
  return { accountUsername, accountPassword };
}
function isUserHomeroomOfClass(user, cls) {
  if (!user) return false;
  if (cls.homeroomTeacherUserId && cls.homeroomTeacherUserId === user.uid) {
    return true;
  }
  if (user.staffId && cls.homeroomTeacherId && user.staffId === cls.homeroomTeacherId) {
    return true;
  }
  const userName = user.fullName.trim().toLowerCase();
  const teacherName = (cls.homeroomTeacherName || "").trim().toLowerCase();
  return Boolean(userName && teacherName && userName === teacherName);
}
function getVisibleClassesForUser(classes, user) {
  if (!user) return [];
  const perms = resolvePermissions(user);
  if (perms.isAdmin || perms.isLeadership) return classes;
  return classes.filter((cls) => isUserHomeroomOfClass(user, cls));
}
function getVisibleStudentsForUser(students, classes, user, includeDeleted = false) {
  if (!user) return [];
  const base = includeDeleted ? students : students.filter((st) => st.status !== "deleted");
  const perms = resolvePermissions(user);
  if (perms.isAdmin || perms.isLeadership) return base;
  const allowedClassIds = new Set(getVisibleClassesForUser(classes, user).map((c) => c.id));
  return base.filter((st) => allowedClassIds.has(st.classId));
}
function resolveTaskDomainScope(task) {
  if (task.domainScope === "school" || task.domainScope === "professional" || task.domainScope === "party") {
    return task.domainScope;
  }
  const haystack = `${task.title} ${task.assigneeDepartment} ${task.description}`.toLowerCase();
  if (haystack.includes("\u0111\u1EA3ng") || haystack.includes("chi b\u1ED9") || haystack.includes("\u0111\u1EA3ng \u1EE7y") || haystack.includes("ngh\u1ECB quy\u1EBFt")) {
    return "party";
  }
  if (task.targetType === "T\u1ED5 chuy\xEAn m\xF4n" || haystack.includes("t\u1ED5 chuy\xEAn m\xF4n") || haystack.includes("chuy\xEAn \u0111\u1EC1") || haystack.includes("thao gi\u1EA3ng") || haystack.includes("stem") || haystack.includes("d\u1EF1 gi\u1EDD")) {
    return "professional";
  }
  return "school";
}
var DEFAULT_ADMIN_UID = "u-admin";
var DEFAULT_ADMIN_USERNAME = "admin";
var DEFAULT_ADMIN_PASSWORD = "Hoainhon2026@";
var DEFAULT_STAFF_PASSWORD = "Hoainhon2026@";
function isAdminAccount(user) {
  return user.uid === DEFAULT_ADMIN_UID || user.username?.toLowerCase() === DEFAULT_ADMIN_USERNAME || user.roles.includes("system_admin");
}
function findLoginAccount(users, identifier) {
  const norm = identifier.trim().toLowerCase();
  if (!norm) return void 0;
  if (norm === DEFAULT_ADMIN_USERNAME) {
    return users.find(
      (u) => u.uid === DEFAULT_ADMIN_UID || u.username?.toLowerCase() === DEFAULT_ADMIN_USERNAME
    );
  }
  return users.find(
    (u) => u.email.trim().toLowerCase() === norm || u.username && u.username.trim().toLowerCase() === norm
  );
}
function inferRolesFromStaff(staff) {
  const roles = /* @__PURE__ */ new Set();
  const pos = normalizeHeaderKey(staff.position || "");
  if (pos.includes("quan tri he thong") || pos.includes("admin")) {
    roles.add("system_admin");
  }
  if (pos.includes("pho hieu truong")) {
    roles.add("vice_principal");
  } else if (pos.includes("hieu truong") || staff.staffType === "C\xE1n b\u1ED9 qu\u1EA3n l\xFD") {
    roles.add("principal");
  }
  if (pos.includes("van thu")) {
    roles.add("clerk");
  }
  if (pos.includes("to truong")) {
    roles.add("team_leader");
  } else if (pos.includes("to pho")) {
    roles.add("team_vice_leader");
  }
  if (staff.staffType === "Nh\xE2n vi\xEAn") {
    roles.add("staff_member");
  } else if (staff.staffType === "Gi\xE1o vi\xEAn" || roles.size === 0) {
    roles.add("teacher");
  }
  if (staff.isPartyMember) {
    if (pos.includes("bi thu dang uy")) {
      roles.add("party_secretary");
    } else if (pos.includes("pho bi thu")) {
      roles.add("party_vice_secretary");
    } else if (pos.includes("bi thu chi bo")) {
      roles.add("branch_secretary");
    } else {
      roles.add("party_member");
    }
  }
  return Array.from(roles);
}
function syncUsersWithStaff(existingUsers, staffList, schoolYear) {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const nextUsers = existingUsers.map((u) => {
    const isRootAdmin = u.uid === DEFAULT_ADMIN_UID || u.username?.toLowerCase() === DEFAULT_ADMIN_USERNAME;
    if (isRootAdmin) {
      const guaranteedRoles = Array.from(
        /* @__PURE__ */ new Set([
          ...u.roles || [],
          "system_admin",
          "principal",
          "party_secretary",
          "teacher"
        ])
      );
      return {
        ...u,
        username: DEFAULT_ADMIN_USERNAME,
        roles: guaranteedRoles,
        isPartyMember: true,
        status: "active"
      };
    }
    return {
      ...u,
      username: (u.email || u.username || "").trim().toLowerCase()
    };
  });
  if (!nextUsers.some((u) => u.uid === DEFAULT_ADMIN_UID || u.username?.toLowerCase() === DEFAULT_ADMIN_USERNAME)) {
    nextUsers.unshift({
      id: DEFAULT_ADMIN_UID,
      uid: DEFAULT_ADMIN_UID,
      username: DEFAULT_ADMIN_USERNAME,
      email: "trunglapgv@gmail.com",
      fullName: "Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng (ADMIN)",
      title: "Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng \u2013 To\xE0n quy\u1EC1n cao nh\u1EA5t",
      department: "Ban qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng",
      roles: ["system_admin", "principal", "party_secretary", "teacher"],
      isPartyMember: true,
      status: "active",
      schoolId: SCHOOL_ID,
      schoolYear,
      createdBy: DEFAULT_ADMIN_UID,
      createdAt: nowIso
    });
  }
  const findUserIndex = (staff) => {
    const normEmail = (staff.email || "").trim().toLowerCase();
    return nextUsers.findIndex(
      (u) => staff.id && u.staffId === staff.id || normEmail && u.email.trim().toLowerCase() === normEmail
    );
  };
  for (const st of staffList) {
    const cleanEmail = (st.email || "").trim();
    if (!cleanEmail) continue;
    const normEmail = cleanEmail.toLowerCase();
    const idx = findUserIndex(st);
    if (idx >= 0) {
      const existing = nextUsers[idx];
      const isAdminAccount2 = existing.uid === "u-admin" || existing.username === "admin";
      nextUsers[idx] = {
        ...existing,
        username: isAdminAccount2 ? "admin" : normEmail,
        email: cleanEmail,
        fullName: st.fullName.trim() || existing.fullName,
        title: existing.title || st.position,
        department: st.teamName || existing.department,
        staffId: st.id,
        isPartyMember: existing.isPartyMember || Boolean(st.isPartyMember)
      };
    } else {
      const slug = (st.staffCode || st.id).toLowerCase().replace(/[^a-z0-9]/g, "");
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
        department: st.teamName || "Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n",
        staffId: st.id,
        roles: inferRolesFromStaff(st),
        isPartyMember: Boolean(st.isPartyMember),
        status: st.workStatus === "Ngh\u1EC9 h\u01B0u" || st.workStatus === "Chuy\u1EC3n c\xF4ng t\xE1c" ? "inactive" : "active",
        schoolId: SCHOOL_ID,
        schoolYear: st.schoolYear || schoolYear,
        createdBy: st.createdBy || "u-admin",
        createdAt: nowIso
      });
    }
  }
  return nextUsers;
}
function scopeSchoolStateForAccess(state, canAccessParty) {
  if (canAccessParty) {
    return {
      ...state,
      partyMembers: (state.partyMembers || []).map((m) => {
        const { cccdEncrypted: _ignored, ...safe } = m;
        return safe;
      })
    };
  }
  return {
    ...state,
    announcements: state.announcements.filter((a) => a.category !== "party"),
    activityPhotos: state.activityPhotos.filter((p) => p.category !== "\u0110\u1EA3ng b\u1ED9"),
    schedules: state.schedules.filter((s) => !s.isPartyOnly && s.scheduleType !== "L\u1ECBch sinh ho\u1EA1t \u0110\u1EA3ng"),
    tasks: state.tasks.filter((t) => resolveTaskDomainScope(t) !== "party"),
    partyBranches: [],
    partyMembers: [],
    partyMeetings: [],
    partyPositionHistory: [],
    partyTransferHistory: [],
    partyChangeEvents: []
  };
}
function formatStructuredNotification(fields) {
  const fallback = "Ch\u01B0a c\xF3 th\xF4ng tin trong c\xF4ng v\u0103n";
  const clean = (v) => v && v.trim() ? v.trim() : fallback;
  return [
    "N\u1ED8I DUNG TH\xD4NG B\xC1O",
    `- Tr\xEDch y\u1EBFu n\u1ED9i dung: ${clean(fields.summary)}`,
    `- Nh\u1EEFng nhi\u1EC7m v\u1EE5 c\u1EA7n th\u1EF1c hi\u1EC7n: ${clean(fields.actionRequirements)}`,
    `- Ng\u01B0\u1EDDi ho\u1EB7c b\u1ED9 ph\u1EADn ch\u1ECBu tr\xE1ch nhi\u1EC7m: ${clean(fields.targetAudience)}`,
    `- Th\u1EDDi h\u1EA1n ho\xE0n th\xE0nh: ${clean(fields.deadline)}`,
    `- L\u01B0u \xFD quan tr\u1ECDng: ${clean(fields.importantNotes)}`
  ].join("\n");
}
var OFFICIAL_CAMPUSES_3 = [
  {
    id: "cp-main",
    code: "DTC",
    name: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh",
    address: "Trung t\xE2m Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n, T\u1EC9nh Gia Lai",
    isMain: true
  },
  {
    id: "cp-ph1",
    code: "PH1",
    name: "Ph\xE2n hi\u1EC7u 1",
    address: "Ph\xE2n hi\u1EC7u 1 \u2013 Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n, T\u1EC9nh Gia Lai",
    isMain: false
  },
  {
    id: "cp-ph2",
    code: "PH2",
    name: "Ph\xE2n hi\u1EC7u 2",
    address: "Ph\xE2n hi\u1EC7u 2 \u2013 Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n, T\u1EC9nh Gia Lai",
    isMain: false
  }
];
var OFFICIAL_CLASS_BLUEPRINTS = [
  // Điểm trường chính (Khối 1: 1A1..1A4; Khối 2-5: xA1..xA5)
  ...["1A1", "1A2", "1A3", "1A4"].map((name) => ({ name, grade: 1, campusId: "cp-main" })),
  ...["2A1", "2A2", "2A3", "2A4", "2A5"].map((name) => ({ name, grade: 2, campusId: "cp-main" })),
  ...["3A1", "3A2", "3A3", "3A4", "3A5"].map((name) => ({ name, grade: 3, campusId: "cp-main" })),
  ...["4A1", "4A2", "4A3", "4A4", "4A5"].map((name) => ({ name, grade: 4, campusId: "cp-main" })),
  ...["5A1", "5A2", "5A3", "5A4", "5A5"].map((name) => ({ name, grade: 5, campusId: "cp-main" })),
  // Phân hiệu 1 (12 lớp)
  ...["1B1", "1B2"].map((name) => ({ name, grade: 1, campusId: "cp-ph1" })),
  ...["2B1", "2B2"].map((name) => ({ name, grade: 2, campusId: "cp-ph1" })),
  ...["3B1", "3B2", "3B3"].map((name) => ({ name, grade: 3, campusId: "cp-ph1" })),
  ...["4B1", "4B2", "4B3"].map((name) => ({ name, grade: 4, campusId: "cp-ph1" })),
  ...["5B1", "5B2"].map((name) => ({ name, grade: 5, campusId: "cp-ph1" })),
  // Phân hiệu 2 (18 lớp)
  ...["1C1", "1C2", "1C3"].map((name) => ({ name, grade: 1, campusId: "cp-ph2" })),
  ...["2C1", "2C2", "2C3"].map((name) => ({ name, grade: 2, campusId: "cp-ph2" })),
  ...["3C1", "3C2", "3C3", "3C4"].map((name) => ({ name, grade: 3, campusId: "cp-ph2" })),
  ...["4C1", "4C2", "4C3", "4C4"].map((name) => ({ name, grade: 4, campusId: "cp-ph2" })),
  ...["5C1", "5C2", "5C3", "5C4"].map((name) => ({ name, grade: 5, campusId: "cp-ph2" }))
];
function initializeOfficialCampusesAndClasses(params) {
  const { existingCampuses, existingClasses, schoolYear, actorUid = "u-admin" } = params;
  const nextCampuses = [...existingCampuses];
  let addedCampuses = 0;
  for (const bp of OFFICIAL_CAMPUSES_3) {
    const exists = nextCampuses.some(
      (c) => c.id === bp.id || c.name.trim().toLowerCase() === bp.name.toLowerCase()
    );
    if (!exists) {
      nextCampuses.push({
        ...bp,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: actorUid
      });
      addedCampuses++;
    }
  }
  const campusById = /* @__PURE__ */ new Map();
  for (const c of nextCampuses) {
    campusById.set(c.id, c);
  }
  const resolveCampus = (campusId) => {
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
    existingClasses.filter((c) => c.status !== "archived" && c.status !== "deleted").map((c) => c.name.trim().toUpperCase())
  );
  const nextClasses = [...existingClasses];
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
      homeroomTeacherId: "",
      homeroomTeacherName: "Ch\u01B0a ph\xE2n c\xF4ng",
      schoolYear,
      capacity: 35,
      isLocked: false,
      schoolId: SCHOOL_ID,
      status: "active",
      createdBy: actorUid
    });
    existingClassNameSet.add(normName);
    addedClasses++;
  }
  return {
    campuses: nextCampuses,
    classes: nextClasses,
    addedCampuses,
    addedClasses,
    skippedClasses
  };
}
var EQUIPMENT_REPORT_STATUSES = [
  "M\u1EDBi b\xE1o h\u1ECFng",
  "\u0110\xE3 ti\u1EBFp nh\u1EADn",
  "\u0110ang s\u1EEDa ch\u1EEFa",
  "\u0110\xE3 s\u1EEDa xong",
  "\u0110\u1EC1 xu\u1EA5t thay th\u1EBF"
];
function sanitizeAuditText(input) {
  if (!input) return "";
  return input.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]").replace(/(password|mat khau|mật khẩu|api[_-]?key|token|secret)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]").replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]").slice(0, 600);
}
var PARTY_POSITION_CATALOG = [
  "B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9",
  "Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9",
  "\u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9",
  "B\xED th\u01B0 Chi b\u1ED9",
  "Ph\xF3 B\xED th\u01B0 Chi b\u1ED9",
  "\u1EE6y vi\xEAn Chi b\u1ED9",
  "\u0110\u1EA3ng vi\xEAn"
];
function maskCccd(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "Ch\u01B0a c\u1EADp nh\u1EADt";
  if (digits.length <= 4) return "*".repeat(digits.length);
  return `${"*".repeat(digits.length - 4)}${digits.slice(-4)}`;
}
function validateCccd(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return { ok: true, normalized: "" };
  const digits = trimmed.replace(/\s+/g, "");
  if (!/^\d{9,12}$/.test(digits)) {
    return {
      ok: false,
      normalized: "",
      error: "S\u1ED1 \u0111\u1ECBnh danh (CCCD/CMND) ph\u1EA3i g\u1ED3m 9 \u0111\u1EBFn 12 ch\u1EEF s\u1ED1."
    };
  }
  return { ok: true, normalized: digits };
}
function normalizePartyPositions(member) {
  if (Array.isArray(member.partyPositions) && member.partyPositions.length > 0) {
    const valid = member.partyPositions.filter(
      (p) => PARTY_POSITION_CATALOG.includes(p)
    );
    if (valid.length > 0) return Array.from(new Set(valid));
  }
  const raw = (member.partyPosition || "").toLowerCase();
  const inferred = [];
  if (raw.includes("ph\xF3 b\xED th\u01B0 \u0111\u1EA3ng")) inferred.push("Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9");
  else if (raw.includes("b\xED th\u01B0 \u0111\u1EA3ng")) inferred.push("B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9");
  if (raw.includes("\u1EE7y vi\xEAn \u0111\u1EA3ng") || raw.includes("c\u1EA5p \u1EE7y vi\xEAn") || raw.includes("\u0111\u1EA3ng \u1EE7y vi\xEAn")) {
    inferred.push("\u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9");
  }
  if (raw.includes("ph\xF3 b\xED th\u01B0 chi")) inferred.push("Ph\xF3 B\xED th\u01B0 Chi b\u1ED9");
  else if (raw.includes("b\xED th\u01B0 chi")) inferred.push("B\xED th\u01B0 Chi b\u1ED9");
  if (raw.includes("\u1EE7y vi\xEAn chi") || raw.includes("chi \u1EE7y vi\xEAn")) inferred.push("\u1EE6y vi\xEAn Chi b\u1ED9");
  return inferred.length > 0 ? inferred : ["\u0110\u1EA3ng vi\xEAn"];
}
function formatPartyPositionsLabel(positions) {
  return positions.length > 0 ? positions.join(", ") : "\u0110\u1EA3ng vi\xEAn";
}
function mapPartyPositionsToRoleCodes(positions) {
  const roles = /* @__PURE__ */ new Set(["party_member"]);
  for (const p of positions) {
    if (p === "B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9") roles.add("party_secretary");
    else if (p === "Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9") roles.add("party_vice_secretary");
    else if (p === "\u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9") roles.add("party_committee_member");
    else if (p === "B\xED th\u01B0 Chi b\u1ED9") roles.add("branch_secretary");
    else if (p === "Ph\xF3 B\xED th\u01B0 Chi b\u1ED9") roles.add("branch_vice_secretary");
    else if (p === "\u1EE6y vi\xEAn Chi b\u1ED9") roles.add("branch_committee_member");
  }
  return Array.from(roles);
}
function resolvePartyPermissions(user, partyMembers = [], partyBranches = []) {
  const denied = {
    canAccessParty: false,
    partyRoleLevel: "none",
    partyRoleBadge: "Kh\xF4ng c\xF3 quy\u1EC1n \u0110\u1EA3ng b\u1ED9",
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
    canManagePartyBackups: false
  };
  if (!user) return denied;
  const linkedMember = partyMembers.find(
    (m) => m.isActivePartyMember !== false && (user.staffId && m.staffId === user.staffId || m.fullName.trim().toLowerCase() === user.fullName.trim().toLowerCase())
  );
  const memberPositions = linkedMember ? normalizePartyPositions(linkedMember) : [];
  const roleSet = new Set(user.roles || []);
  const isAdmin = isAdminAccount(user);
  const isPartySecretary = isAdmin || roleSet.has("party_secretary") || memberPositions.includes("B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9");
  const isPartyViceSecretary = roleSet.has("party_vice_secretary") || memberPositions.includes("Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9");
  const isPartyCommitteeMember = roleSet.has("party_committee_member") || memberPositions.includes("\u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9");
  const isBranchSecretary = roleSet.has("branch_secretary") || memberPositions.includes("B\xED th\u01B0 Chi b\u1ED9");
  const isBranchViceSecretary = roleSet.has("branch_vice_secretary") || memberPositions.includes("Ph\xF3 B\xED th\u01B0 Chi b\u1ED9");
  const isBranchCommitteeMember = roleSet.has("branch_committee_member") || memberPositions.includes("\u1EE6y vi\xEAn Chi b\u1ED9");
  const canAccessParty = isAdmin || user.isPartyMember || Boolean(linkedMember) || PARTY_ROLES.some((r) => roleSet.has(r));
  if (!canAccessParty) return denied;
  const ownBranchId = linkedMember?.branchId || null;
  const managedSet = /* @__PURE__ */ new Set();
  if (ownBranchId && (isBranchSecretary || isBranchViceSecretary || isBranchCommitteeMember)) {
    managedSet.add(ownBranchId);
  }
  for (const br of partyBranches) {
    if (user.staffId && (br.secretaryStaffId === user.staffId || br.viceSecretaryStaffId === user.staffId || (br.committeeMemberStaffIds || []).includes(user.staffId)) || br.secretaryName?.trim().toLowerCase() === user.fullName.trim().toLowerCase() || br.viceSecretaryName?.trim().toLowerCase() === user.fullName.trim().toLowerCase()) {
      managedSet.add(br.id);
    }
  }
  const managedBranchIds = Array.from(managedSet);
  const partyRoleLevel = isPartySecretary ? "admin_or_secretary" : isPartyViceSecretary ? "vice_secretary" : isPartyCommitteeMember ? "committee_member" : isBranchSecretary ? "branch_secretary" : isBranchViceSecretary ? "branch_vice_secretary" : isBranchCommitteeMember ? "branch_committee_member" : "party_member";
  const partyRoleBadge = isAdmin ? "Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng / \u0110\u1EA3ng b\u1ED9" : isPartySecretary ? "B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9" : isPartyViceSecretary ? "Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9" : isPartyCommitteeMember ? "\u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9" : isBranchSecretary ? "B\xED th\u01B0 Chi b\u1ED9" : isBranchViceSecretary ? "Ph\xF3 B\xED th\u01B0 Chi b\u1ED9" : isBranchCommitteeMember ? "\u1EE6y vi\xEAn Chi b\u1ED9" : "\u0110\u1EA3ng vi\xEAn";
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
    canEditBranch: (branchId) => canManageAllBranches || isBranchSecretary && managedBranchIds.includes(branchId),
    canViewBranchManagement: (branchId) => canViewAllBranchesManagement || managedBranchIds.includes(branchId) || Boolean(ownBranchId) && ownBranchId === branchId,
    canEditMember: (member) => canManageAllBranches || (isBranchSecretary || isBranchViceSecretary) && managedBranchIds.includes(member.branchId),
    canAssignBranchPositions: (branchId) => canManageAllBranches || isBranchSecretary && managedBranchIds.includes(branchId),
    canRecordTransfer: isPartySecretary || isPartyViceSecretary || isBranchSecretary,
    canAddMeeting: (branchId) => {
      if (canViewAllBranchesManagement) return true;
      if (isBranchSecretary || isBranchViceSecretary) {
        return !branchId || managedBranchIds.includes(branchId);
      }
      return false;
    },
    canExportReports: canViewAllBranchesManagement || isBranchSecretary || isBranchViceSecretary,
    canViewFullCccd: (branchId) => isPartySecretary || isPartyViceSecretary || isBranchSecretary && Boolean(branchId) && managedBranchIds.includes(branchId),
    canExportFullCccd: isPartySecretary || isPartyViceSecretary,
    canManagePartyBackups: isPartySecretary
  };
}
function defaultBranchForTeam(teamName, branches) {
  const activeBranches = branches.filter((b) => b.branchStatus !== "\u0110\xE3 k\u1EBFt th\xFAc" && b.status !== "ended");
  if (activeBranches.length === 0) return branches[0];
  const lower = (teamName || "").toLowerCase();
  if (lower.includes("m\xF4n 1") || lower.includes("m\xF4n 2") || lower.includes("kh\u1ED1i 1") || lower.includes("kh\u1ED1i 2")) {
    return activeBranches[0];
  }
  if (lower.includes("m\xF4n 3") || lower.includes("m\xF4n 4") || lower.includes("kh\u1ED1i 3") || lower.includes("kh\u1ED1i 4")) {
    return activeBranches[1] || activeBranches[0];
  }
  return activeBranches[2] || activeBranches[activeBranches.length - 1];
}
function syncPartyMembersWithStaff(params) {
  const { staff, existingPartyMembers, partyBranches, actorUid = "u-admin" } = params;
  const staffById = new Map(staff.map((s) => [s.id, s]));
  const legacyPlaceholderIds = /* @__PURE__ */ new Set(["st-01", "st-02", "st-03", "st-04", "st-05", "st-06", "st-07", "st-08"]);
  const hasRealStaff = staff.some((s) => /^st-\d{3,}$/.test(s.id));
  let migratedLegacyCount = 0;
  const byStaffId = /* @__PURE__ */ new Map();
  const keptNonStaffRecords = [];
  for (const pm of existingPartyMembers) {
    if (hasRealStaff && pm.staffId && legacyPlaceholderIds.has(pm.staffId) && !staffById.has(pm.staffId)) {
      migratedLegacyCount++;
      continue;
    }
    const normalizedPositions = normalizePartyPositions(pm);
    const syncedMember = {
      ...pm,
      partyPositions: normalizedPositions,
      partyPosition: formatPartyPositionsLabel(normalizedPositions),
      partyStatus: pm.partyStatus || pm.status || "\u0110ang sinh ho\u1EA1t",
      isActivePartyMember: pm.isActivePartyMember ?? true
    };
    if (pm.staffId) {
      const linkedStaff = staffById.get(pm.staffId);
      if (linkedStaff) {
        syncedMember.fullName = linkedStaff.fullName;
        syncedMember.dob = linkedStaff.dob || syncedMember.dob;
        syncedMember.isActivePartyMember = linkedStaff.isPartyMember;
        if (!linkedStaff.isPartyMember && syncedMember.partyStatus === "\u0110ang sinh ho\u1EA1t") {
          syncedMember.partyStatus = "Ng\u1EEBng sinh ho\u1EA1t \u0110\u1EA3ng";
          syncedMember.status = "Ng\u1EEBng sinh ho\u1EA1t \u0110\u1EA3ng";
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
      if (existing.partyStatus === "Ng\u1EEBng sinh ho\u1EA1t \u0110\u1EA3ng") {
        existing.partyStatus = "\u0110ang sinh ho\u1EA1t";
        existing.status = "\u0110ang sinh ho\u1EA1t";
      }
      continue;
    }
    seq += 1;
    createdCount += 1;
    const defaultBranch = defaultBranchForTeam(st.teamName, partyBranches);
    const created = {
      id: `pm-${st.id}`,
      recordCode: `DV-${String(seq).padStart(3, "0")}`,
      staffId: st.id,
      fullName: st.fullName,
      dob: st.dob || "",
      joinPartyDate: "",
      officialDate: "",
      branchId: defaultBranch?.id || partyBranches[0]?.id || "pb-1",
      branchName: defaultBranch?.name || partyBranches[0]?.name || "Chi b\u1ED9 tr\u1EF1c thu\u1ED9c 1",
      partyPosition: "\u0110\u1EA3ng vi\xEAn",
      partyPositions: ["\u0110\u1EA3ng vi\xEAn"],
      qualification: st.qualification || "",
      memberType: "Ch\xEDnh th\u1EE9c",
      transferHistory: "\u0110ang sinh ho\u1EA1t t\u1EA1i \u0110\u1EA3ng b\u1ED9 nh\xE0 tr\u01B0\u1EDDng",
      cccdMasked: "Ch\u01B0a c\u1EADp nh\u1EADt",
      hasCccd: false,
      attachments: [],
      partyStatus: "\u0110ang sinh ho\u1EA1t",
      isActivePartyMember: true,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      status: "\u0110ang sinh ho\u1EA1t",
      createdBy: actorUid
    };
    byStaffId.set(st.id, created);
  }
  return {
    partyMembers: [...Array.from(byStaffId.values()), ...keptNonStaffRecords],
    createdCount,
    migratedLegacyCount
  };
}
function scopePartyDataForUser(params) {
  const { state, user, canAccessParty } = params;
  const base = scopeSchoolStateForAccess(state, canAccessParty);
  if (!canAccessParty || !user) return base;
  const partyPerms = resolvePartyPermissions(user, state.partyMembers || [], state.partyBranches || []);
  if (partyPerms.canViewAllBranchesManagement) {
    return base;
  }
  const allowedBranchIds = /* @__PURE__ */ new Set([
    ...partyPerms.managedBranchIds,
    ...partyPerms.ownBranchId ? [partyPerms.ownBranchId] : []
  ]);
  const scopedMembers = (base.partyMembers || []).map((m) => {
    const isOwnRecord = Boolean(user.staffId && m.staffId === user.staffId);
    const inAllowedBranch = allowedBranchIds.has(m.branchId);
    if (isOwnRecord || inAllowedBranch && partyPerms.partyRoleLevel !== "party_member") {
      return m;
    }
    return {
      ...m,
      cccdMasked: "********",
      partyCardNumber: void 0,
      notes: void 0,
      partyWorkProcess: void 0,
      attachments: [],
      statusChangeReason: void 0
    };
  });
  const scopedTransfers = (base.partyTransferHistory || []).filter((tr) => {
    if (user.staffId && tr.staffId === user.staffId) return true;
    if (partyPerms.partyRoleLevel === "party_member") return false;
    return tr.fromBranchId && allowedBranchIds.has(tr.fromBranchId) || tr.toBranchId && allowedBranchIds.has(tr.toBranchId);
  });
  const scopedEvents = (base.partyChangeEvents || []).filter((ev) => {
    if (user.staffId && ev.staffId === user.staffId) return true;
    if (partyPerms.partyRoleLevel === "party_member") return false;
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
    partyMeetings: scopedMeetings
  };
}
function validateSuperAdminProtection(params) {
  const { users, targetUid, nextStatus, nextRoles } = params;
  const target = users.find((u) => u.uid === targetUid);
  if (!target) return { ok: false, error: "Kh\xF4ng t\xECm th\u1EA5y t\xE0i kho\u1EA3n." };
  const targetIsRootAdmin = target.uid === DEFAULT_ADMIN_UID || target.username?.toLowerCase() === DEFAULT_ADMIN_USERNAME;
  const targetCurrentlySuperAdmin = target.status !== "inactive" && isAdminAccount(target);
  if (!targetCurrentlySuperAdmin && !targetIsRootAdmin) return { ok: true };
  const willStayActive = (nextStatus ?? target.status) !== "inactive";
  const willKeepSuperAdmin = (nextRoles ?? target.roles).includes("system_admin");
  if (targetIsRootAdmin && (!willStayActive || !willKeepSuperAdmin)) {
    return {
      ok: false,
      error: "T\xE0i kho\u1EA3n qu\u1EA3n tr\u1ECB t\u1ED1i cao (admin) \u0111\u01B0\u1EE3c b\u1EA3o v\u1EC7 to\xE0n quy\u1EC1n tuy\u1EC7t \u0111\u1ED1i \u2014 kh\xF4ng th\u1EC3 kh\xF3a ho\u1EB7c thu h\u1ED3i quy\u1EC1n SUPER ADMIN."
    };
  }
  if (willStayActive && willKeepSuperAdmin) return { ok: true };
  const otherActiveSuperAdmins = users.filter(
    (u) => u.uid !== targetUid && u.status !== "inactive" && isAdminAccount(u)
  );
  if (otherActiveSuperAdmins.length === 0) {
    return {
      ok: false,
      error: "Kh\xF4ng th\u1EC3 kh\xF3a, v\xF4 hi\u1EC7u h\xF3a ho\u1EB7c thu h\u1ED3i quy\u1EC1n SUPER ADMIN c\u1EE7a t\xE0i kho\u1EA3n qu\u1EA3n tr\u1ECB c\u1EA5p cao cu\u1ED1i c\xF9ng."
    };
  }
  return { ok: true };
}
var DEFAULT_LEARNING_MATERIAL_CATEGORIES = [
  "H\u1ECDc li\u1EC7u c\u1EA5p tr\u01B0\u1EDDng",
  "H\u1ECDc li\u1EC7u chuy\xEAn m\xF4n",
  "H\u1ECDc li\u1EC7u t\u1ED5 chuy\xEAn m\xF4n",
  "H\u1ECDc li\u1EC7u l\u1EDBp 1",
  "H\u1ECDc li\u1EC7u l\u1EDBp 2",
  "H\u1ECDc li\u1EC7u l\u1EDBp 3",
  "H\u1ECDc li\u1EC7u l\u1EDBp 4",
  "H\u1ECDc li\u1EC7u l\u1EDBp 5",
  "Gi\xE1o \xE1n",
  "\u0110\u1EC1 ki\u1EC3m tra",
  "Ma tr\u1EADn v\xE0 \u0111\u1EB7c t\u1EA3 \u0111\u1EC1 ki\u1EC3m tra",
  "B\xE0i gi\u1EA3ng \u0111i\u1EC7n t\u1EED",
  "T\xE0i li\u1EC7u t\u1EADp hu\u1EA5n",
  "H\u1ECDc li\u1EC7u STEM",
  "H\u1ECDc li\u1EC7u AI v\xE0 c\xF4ng ngh\u1EC7",
  "T\xE0i li\u1EC7u tham kh\u1EA3o"
];
function extractGoogleSheetId(input) {
  const trimmed = String(input || "").trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{15,})/);
  if (urlMatch) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{15,}$/.test(trimmed)) return trimmed;
  return null;
}
function parseCsvToRecords(csvText) {
  const clean = String(csvText || "").replace(/^\uFEFF/, "");
  const matrix = [];
  let row = [];
  let field = "";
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
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r") {
      if (clean[i + 1] === "\n") i++;
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) matrix.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) matrix.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== "")) matrix.push(row);
  if (matrix.length === 0) return { headers: [], rows: [] };
  const headers = matrix[0].map((h, idx) => h || `C\u1ED9t ${idx + 1}`);
  const rows = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (!line.some((v) => v && v.trim())) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = (line[idx] ?? "").trim();
    });
    rows.push(obj);
  }
  return { headers, rows };
}
function normalizeVnName(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase().replace(/\s+/g, " ").trim();
}
function canUserAccessLearningMaterial(user, material, perms) {
  if (!user) return false;
  if (material.status === "archived") {
    return perms.isAdmin || perms.isLeadership || material.uploadedByUid === user.uid;
  }
  if (perms.isAdmin || perms.isLeadership) return true;
  if (material.uploadedByUid === user.uid) return true;
  if (material.accessScope === "leadership_only") return false;
  if (material.accessScope === "team_only") {
    if (!material.teamName) return true;
    return user.department.trim().toLowerCase() === material.teamName.trim().toLowerCase();
  }
  return true;
}
function canUserManageLearningMaterial(user, material, perms) {
  if (!user) return false;
  if (perms.isAdmin || perms.isLeadership) return true;
  if (material.uploadedByUid === user.uid) return true;
  if (perms.isTeamLeader && material.teamName) {
    return user.department.trim().toLowerCase() === material.teamName.trim().toLowerCase();
  }
  return false;
}
function classifyDemoAndOfficialAccounts(params) {
  const { users, staff, officialStaffIds, officialStaffEmails, state } = params;
  const staffById = /* @__PURE__ */ new Map();
  for (const s of staff) staffById.set(s.id, s);
  const items = users.map((u) => {
    const linkedStaff = u.staffId ? staffById.get(u.staffId) : void 0;
    const emailLower = (u.email || "").trim().toLowerCase();
    const isOfficialId = Boolean(u.staffId && officialStaffIds.has(u.staffId));
    const isOfficialEmail = Boolean(emailLower && officialStaffEmails.has(emailLower));
    const hasDemoDomain = /@(hoainhon\.edu\.vn|example\.com|demo\.local|test\.local)$/i.test(emailLower);
    const hasDemoUid = /^u-(demo|test|sample|mock)/i.test(u.uid);
    const hasDemoName = /\b(demo|test|thử nghiệm|tài khoản mẫu)\b/i.test(`${u.fullName} ${u.username || ""}`);
    const reasons = [];
    let classification = "unclassified";
    if (isAdminAccount(u)) {
      classification = "official";
      reasons.push("T\xE0i kho\u1EA3n qu\u1EA3n tr\u1ECB t\u1ED1i cao ch\xEDnh th\u1EE9c c\u1EE7a h\u1EC7 th\u1ED1ng (SUPER ADMIN).");
    } else if (isOfficialId && linkedStaff && !hasDemoDomain) {
      classification = "official";
      reasons.push(`Kh\u1EDBp m\xE3 nh\xE2n s\u1EF1 ch\xEDnh th\u1EE9c (${linkedStaff.id}) v\xE0 h\u1ED3 s\u01A1 CBGVNV.`);
      if (isOfficialEmail) reasons.push("Email tr\xF9ng kh\u1EDBp danh s\xE1ch ch\xEDnh th\u1EE9c.");
    } else if (!isOfficialId && !isOfficialEmail && (hasDemoDomain || hasDemoUid || hasDemoName)) {
      classification = "confirmed_demo";
      if (hasDemoDomain) reasons.push(`S\u1EED d\u1EE5ng email mi\u1EC1n demo (${emailLower}).`);
      if (hasDemoUid) reasons.push(`M\xE3 t\xE0i kho\u1EA3n th\u1EED nghi\u1EC7m (${u.uid}).`);
      if (hasDemoName) reasons.push("T\xEAn/\u0111\u1ECBnh danh mang d\u1EA5u hi\u1EC7u t\xE0i kho\u1EA3n th\u1EED nghi\u1EC7m.");
      reasons.push("Kh\xF4ng thu\u1ED9c danh s\xE1ch 112 nh\xE2n s\u1EF1 ch\xEDnh th\u1EE9c.");
    } else {
      classification = "unclassified";
      if (!isOfficialId) reasons.push("Ch\u01B0a li\xEAn k\u1EBFt m\xE3 nh\xE2n s\u1EF1 ch\xEDnh th\u1EE9c.");
      if (!isOfficialEmail) reasons.push("Email ch\u01B0a kh\u1EDBp danh s\xE1ch nh\xE2n s\u1EF1 ch\xEDnh th\u1EE9c.");
      reasons.push("Gi\u1EEF nguy\xEAn v\xE0 y\xEAu c\u1EA7u Ban gi\xE1m hi\u1EC7u / SUPER ADMIN x\xE1c minh th\u1EE7 c\xF4ng.");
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
        (c) => c.homeroomTeacherUserId === u.uid || u.staffId && c.homeroomTeacherId === u.staffId
      ).length,
      partyMember: state.partyMembers.some((p) => Boolean(u.staffId && p.staffId === u.staffId)),
      auditLogs: state.auditLogs.filter((l) => l.actorUid === u.uid || l.createdBy === u.uid).length
    };
    return {
      uid: u.uid,
      staffId: u.staffId,
      staffCode: linkedStaff?.staffCode,
      fullName: u.fullName,
      email: u.email,
      username: u.username,
      position: linkedStaff?.position || u.title || "Ch\u01B0a r\xF5",
      teamName: linkedStaff?.teamName || u.department || "Ch\u01B0a ph\xE2n t\u1ED5",
      roles: u.roles,
      status: u.status,
      classification,
      reasons,
      linkedRecords
    };
  });
  return {
    items,
    counts: {
      total: items.length,
      official: items.filter((i) => i.classification === "official").length,
      confirmedDemo: items.filter((i) => i.classification === "confirmed_demo").length,
      unclassified: items.filter((i) => i.classification === "unclassified").length,
      alreadyInactiveDemo: items.filter(
        (i) => i.classification === "confirmed_demo" && i.status === "inactive"
      ).length
    }
  };
}
function ensureNguyenDucDuDualRoles(state) {
  const targetStaff = state.staff.find(
    (s) => s.id === "st-012" || normalizeVnName(s.fullName) === "nguyen duc du"
  );
  if (!targetStaff) return { state, changed: false };
  let changed = false;
  const nextStaff = state.staff.map((s) => {
    if (s.id !== targetStaff.id) return s;
    if (s.position === "Hi\u1EC7u tr\u01B0\u1EDFng" && s.isPartyMember === true) return s;
    changed = true;
    return {
      ...s,
      position: "Hi\u1EC7u tr\u01B0\u1EDFng",
      isPartyMember: true
    };
  });
  const existingPm = (state.partyMembers || []).find((m) => m.staffId === targetStaff.id);
  let nextPartyMembers = [...state.partyMembers || []];
  if (!existingPm) {
    const synced = syncPartyMembersWithStaff({
      staff: nextStaff,
      existingPartyMembers: nextPartyMembers,
      partyBranches: state.partyBranches || [],
      actorUid: "u-admin"
    });
    nextPartyMembers = synced.partyMembers;
    changed = true;
  }
  nextPartyMembers = nextPartyMembers.map((pm) => {
    if (pm.staffId !== targetStaff.id) return pm;
    const currentPos = normalizePartyPositions(pm);
    if (currentPos.includes("B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9") && pm.isActivePartyMember !== false) return pm;
    changed = true;
    const updatedPos = Array.from(
      /* @__PURE__ */ new Set(["B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9", ...currentPos.filter((p) => p !== "\u0110\u1EA3ng vi\xEAn")])
    );
    return {
      ...pm,
      partyPositions: updatedPos,
      partyPosition: formatPartyPositionsLabel(updatedPos),
      partyStatus: "\u0110ang sinh ho\u1EA1t",
      isActivePartyMember: true
    };
  });
  let nextPartyCommittee = state.partyCommittee;
  if (!nextPartyCommittee.secretaryStaffId || nextPartyCommittee.secretaryName === "Ch\u01B0a x\xE1c nh\u1EADn theo quy\u1EBFt \u0111\u1ECBnh") {
    changed = true;
    nextPartyCommittee = {
      ...nextPartyCommittee,
      secretaryStaffId: targetStaff.id,
      secretaryName: targetStaff.fullName
    };
  }
  const nextUsers = state.users.map((u) => {
    if (u.staffId !== targetStaff.id) return u;
    const hasPrincipal = u.roles.includes("principal");
    const hasPartySec = u.roles.includes("party_secretary");
    const hasAdmin = u.roles.includes("system_admin");
    if (hasPrincipal && hasPartySec && !hasAdmin && u.isPartyMember) return u;
    changed = true;
    const rolesWithoutAdmin = u.roles.filter((r) => r !== "system_admin");
    return {
      ...u,
      roles: Array.from(/* @__PURE__ */ new Set([...rolesWithoutAdmin, "principal", "party_secretary"])),
      isPartyMember: true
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
      users: nextUsers
    }
  };
}

// src/data/staffData.ts
var OFFICIAL_STAFF_2026_2027 = [
  {
    "id": "st-001",
    "staffCode": "98199-01-41",
    "fullName": "Tr\u1EA7n Th\u1ECB Ng\u1ECDc Anh",
    "dob": "1994-01-02",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0362394030",
    "email": "ngocanh091193@gmail.com",
    "joinDate": "2017-07-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-002",
    "staffCode": "98200-01-12",
    "fullName": "B\xF9i Qu\u1ED1c B\u1EA3o",
    "dob": "1969-07-18",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0985557198",
    "email": "buiquocbao1969@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-003",
    "staffCode": "98200-01-28",
    "fullName": "Hu\u1EF3nh Th\u1ECB Ng\u1ECDc B\xEDch",
    "dob": "1994-10-15",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0326190843",
    "email": "huynhbich1510@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-004",
    "staffCode": "52543415-01-10",
    "fullName": "Nguy\u1EC5n Th\u1ECB B\xFAt",
    "dob": "1972-02-18",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0976062650",
    "email": "nguyenthibutth2@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-005",
    "staffCode": "98200-01-17",
    "fullName": "Ph\u1EA1m Th\u1ECB C\u1EA9n",
    "dob": "1984-01-06",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "\xC2m nh\u1EA1c",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0962161449",
    "email": "canthipham@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-006",
    "staffCode": "98200-01-32",
    "fullName": "Hu\u1EF3nh Th\u1ECB M\u1EF9 Ch\xE2u",
    "dob": "1984-11-03",
    "gender": "N\u1EEF",
    "position": "Nh\xE2n vi\xEAn k\u1EBF to\xE1n",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-6",
    "teamName": "T\u1ED4 V\u0102N PH\xD2NG",
    "subject": "Nh\xE2n vi\xEAn k\u1EBF to\xE1n",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0967866437",
    "email": "chauhuynhht0311@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-007",
    "staffCode": "98200-01-16",
    "fullName": "Hu\u1EF3nh C\xF4ng Ch\xED",
    "dob": "1970-08-12",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0964636767",
    "email": "huynhcongchi70@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-008",
    "staffCode": "98200-01-35",
    "fullName": "B\xF9i V\xF5 Ph\u01B0\u01A1ng Chi",
    "dob": "2003-01-25",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Gi\xE1o d\u1EE5c th\u1EC3 ch\u1EA5t",
    "qualification": "H\u1EE3p \u0111\u1ED3ng lao \u0111\u1ED9ng d\u01B0\u1EDBi 1 n\u0103m",
    "phone": "0337797289",
    "email": "cutechi79@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-009",
    "staffCode": "98199-01-25",
    "fullName": "Tr\u1EA7n Nam C\u01B0\u01A1ng",
    "dob": "1988-05-01",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Th\u1EC3 d\u1EE5c",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0963529744",
    "email": "trannamcuongtd@gmail.com",
    "joinDate": "2011-08-15",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-010",
    "staffCode": "98199-01-34",
    "fullName": "Nguy\u1EC5n Th\u1ECB M\u1EF9 Di\u1EC7u",
    "dob": "1986-09-20",
    "gender": "N\u1EEF",
    "position": "Nh\xE2n vi\xEAn v\u0103n th\u01B0",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-6",
    "teamName": "T\u1ED4 V\u0102N PH\xD2NG",
    "subject": "Nh\xE2n vi\xEAn v\u0103n th\u01B0",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0907512245",
    "email": "nguyenvdh192027@gmail.com",
    "joinDate": "2020-10-20",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-011",
    "staffCode": "98200-01-27",
    "fullName": "Nguy\u1EC5n Linh Di\u1EC7u",
    "dob": "1991-07-02",
    "gender": "N\u1EEF",
    "position": "Nh\xE2n vi\xEAn y t\u1EBF",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-6",
    "teamName": "T\u1ED4 V\u0102N PH\xD2NG",
    "subject": "Nh\xE2n vi\xEAn y t\u1EBF",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0983103160",
    "email": "linhdieu27@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-012",
    "staffCode": "98199-01-48",
    "fullName": "Nguy\u1EC5n \u0110\u1EE9c D\u01B0",
    "dob": "1975-04-15",
    "gender": "Nam",
    "position": "Hi\u1EC7u tr\u01B0\u1EDFng",
    "staffType": "C\xE1n b\u1ED9 qu\u1EA3n l\xFD",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Qu\u1EA3n l\xFD gi\xE1o d\u1EE5c",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0918669479",
    "email": "ducdutqb1@gmail.com",
    "joinDate": "2024-01-04",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-013",
    "staffCode": "98200-01-11",
    "fullName": "Tr\u1EA7n Th\u1ECB D\u01B0",
    "dob": "1976-12-10",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0339366437",
    "email": "tranthidu1976@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-014",
    "staffCode": "98200-01-8",
    "fullName": "Phan V\u0103n D\u1EE5m",
    "dob": "1970-09-06",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0379363149",
    "email": "phanvandum1970@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-015",
    "staffCode": "98199-01-28",
    "fullName": "Tr\u01B0\u01A1ng Tu\u1EA5n D\u01B0\u01A1ng",
    "dob": "1995-08-14",
    "gender": "Nam",
    "position": "T\u1ED5 tr\u01B0\u1EDFng chuy\xEAn m\xF4n",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0966459861",
    "email": "tuanduong.gdth@gmail.com",
    "joinDate": "2017-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-016",
    "staffCode": "52543415-01-15",
    "fullName": "Nguy\u1EC5n Th\u1ECB Hoa G\u1EA5m",
    "dob": "1989-04-29",
    "gender": "N\u1EEF",
    "position": "Nh\xE2n vi\xEAn th\u01B0 vi\u1EC7n",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Nh\xE2n vi\xEAn th\u01B0 vi\u1EC7n",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0982733442",
    "email": "nguyenthihoagam@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-017",
    "staffCode": "98199-01-4",
    "fullName": "Nguy\u1EC5n Th\u1ECB Tr\xE0 Giang",
    "dob": "1993-02-25",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0936785227",
    "email": "tragiang2521993@gmail.com",
    "joinDate": "2020-11-07",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-018",
    "staffCode": "98199-01-6",
    "fullName": "Ph\u1EA1m Th\u1ECB Thanh H\xE0",
    "dob": "1981-12-05",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0938413126",
    "email": "phamthanhha542@gmail.com",
    "joinDate": "2020-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-019",
    "staffCode": "98199-01-7",
    "fullName": "Hu\u1EF3nh Th\u1ECB Thanh H\u1EA3i",
    "dob": "1977-01-10",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0962349679",
    "email": "h0962349679@gmail.com",
    "joinDate": "2020-11-07",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-020",
    "staffCode": "98200-01-10",
    "fullName": "Ph\u1EA1m V\u0103n H\u1EA3i",
    "dob": "1975-09-16",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0347621779",
    "email": "haivanpham1975@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-021",
    "staffCode": "52543415-01-16",
    "fullName": "Nguy\u1EC5n Th\u1ECB H\u1EB1ng",
    "dob": "1982-08-20",
    "gender": "N\u1EEF",
    "position": "Nh\xE2n vi\xEAn y t\u1EBF",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-6",
    "teamName": "T\u1ED4 V\u0102N PH\xD2NG",
    "subject": "Nh\xE2n vi\xEAn y t\u1EBF",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0988830402",
    "email": "nguyenthihang@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-022",
    "staffCode": "98199-01-8",
    "fullName": "Tr\u1EA7n Th\u1ECB H\u1EA1nh",
    "dob": "1977-06-08",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0778490907",
    "email": "tranhanhhtt1977@gmail.com",
    "joinDate": "1997-09-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-023",
    "staffCode": "98200-01-33",
    "fullName": "Phan Th\u1ECB H\u1ED3ng H\u1EA1nh",
    "dob": "1992-06-04",
    "gender": "N\u1EEF",
    "position": "Nh\xE2n vi\xEAn b\u1EA3o v\u1EC7",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-6",
    "teamName": "T\u1ED4 V\u0102N PH\xD2NG",
    "subject": "Nh\xE2n vi\xEAn b\u1EA3o v\u1EC7",
    "qualification": "H\u1EE3p \u0111\u1ED3ng lao \u0111\u1ED9ng d\u01B0\u1EDBi 1 n\u0103m",
    "phone": "0975906712",
    "email": "9820000038@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-024",
    "staffCode": "98200-01-23",
    "fullName": "Phan Th\u1ECB H\u1EA1nh",
    "dob": "1988-09-04",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EBFng Anh",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0972670061",
    "email": "shpigs032@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-025",
    "staffCode": "52543415-01-17",
    "fullName": "Tr\u1EA7n Th\u1ECB H\u1EA1nh",
    "dob": "1971-05-15",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0364369149",
    "email": "tranthihanhht2@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-026",
    "staffCode": "98199-01-17",
    "fullName": "Tr\u1EA7n Th\u1ECB Kh\xE1nh H\xF2a",
    "dob": "1978-01-01",
    "gender": "N\u1EEF",
    "position": "T\u1ED5 tr\u01B0\u1EDFng chuy\xEAn m\xF4n",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0986822063",
    "email": "hoadieu78@gmail.com",
    "joinDate": "1999-11-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-027",
    "staffCode": "98199-01-10",
    "fullName": "Ho\xE0ng Th\xFAy Hoa",
    "dob": "1973-10-31",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0399848252",
    "email": "hoangthuyhoa131@gmail.com",
    "joinDate": "1994-12-29",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-028",
    "staffCode": "52543415-01-19",
    "fullName": "\u0110\u1ED7 Th\u1ECB H\xF2a",
    "dob": "1979-02-23",
    "gender": "N\u1EEF",
    "position": "T\u1ED5 tr\u01B0\u1EDFng chuy\xEAn m\xF4n",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0392329486",
    "email": "hoaht2@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-029",
    "staffCode": "98199-01-19",
    "fullName": "Hu\u1EF3nh Th\u1ECB Mai Ho\xE0ng",
    "dob": "1978-03-03",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0386848784",
    "email": "hoangkhang7809@gmail.com",
    "joinDate": "2000-10-20",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-030",
    "staffCode": "98199-01-21",
    "fullName": "Nguy\u1EC5n Th\u1ECB Thu Hu\u1EC7",
    "dob": "1995-06-19",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0396177806",
    "email": "huenguyen190695@gmail.com",
    "joinDate": "2016-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-031",
    "staffCode": "98200-01-24",
    "fullName": "B\xF9i Th\u1ECB Ng\u1ECDc H\u01B0\u01A1ng",
    "dob": "1988-07-03",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EBFng Anh",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0975611016",
    "email": "buithingochuong.gv@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-032",
    "staffCode": "98200-01-30",
    "fullName": "Tr\u1EA7n Th\u1ECB Ng\u1ECDc H\u01B0\u01A1ng",
    "dob": "2001-02-06",
    "gender": "N\u1EEF",
    "position": "T\u1ED5 ph\xF3 chuy\xEAn m\xF4n",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0842034489",
    "email": "ngochuongg.tt@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-033",
    "staffCode": "52543415-01-20",
    "fullName": "Ho\xE0ng Th\xFAy H\u01B0\u01A1ng",
    "dob": "1971-12-18",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0905209697",
    "email": "hoangthuyhuong71@gmail.com",
    "joinDate": "1990-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-034",
    "staffCode": "98199-01-22",
    "fullName": "Hu\u1EF3nh Th\u1ECB Huy\u1EC1n",
    "dob": "1970-09-02",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0979252260",
    "email": "huyennhat73@gmail.com",
    "joinDate": "1992-09-19",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-035",
    "staffCode": "52543416-01-61",
    "fullName": "PH\u1EA0M TH\u1ECA THANH HUY\u1EC0N",
    "dob": "1988-03-01",
    "gender": "N\u1EEF",
    "position": "Nh\xE2n vi\xEAn k\u1EBF to\xE1n",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-6",
    "teamName": "T\u1ED4 V\u0102N PH\xD2NG",
    "subject": "Nh\xE2n vi\xEAn k\u1EBF to\xE1n",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0828668731",
    "email": "thanhhuyenpham0103@gmail.com",
    "joinDate": "2022-05-12",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-036",
    "staffCode": "98199-01-23",
    "fullName": "Nguy\u1EC5n Th\u1ECB B\xEDch Ki\u1EC1u",
    "dob": "1988-07-12",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EBFng Anh",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0935862779",
    "email": "bichkieuht@gmail.com",
    "joinDate": "2015-09-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-037",
    "staffCode": "98199-01-51",
    "fullName": "L\xEA Thanh Ki\u1EC1u",
    "dob": "1993-11-25",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EBFng Anh",
    "qualification": "H\u1EE3p \u0111\u1ED3ng lao \u0111\u1ED9ng tr\xEAn 1 n\u0103m",
    "phone": "0983525544",
    "email": "kieu2511@gmail.com",
    "joinDate": "2024-04-23",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-038",
    "staffCode": "52543415-01-21",
    "fullName": "Nguy\u1EC5n Th\u1ECB Th\xFAy Ki\u1EC1u",
    "dob": "1978-09-11",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0986947781",
    "email": "thuykieuht2@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-039",
    "staffCode": "98199-01-42",
    "fullName": "Nguy\u1EC5n Th\u1ECB Lan",
    "dob": "1992-11-14",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Tin h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0358967808",
    "email": "lannguyenhtt321@gmail.com",
    "joinDate": "2018-01-02",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-040",
    "staffCode": "52543415-01-22",
    "fullName": "Nguy\u1EC5n Th\u1ECB Lan",
    "dob": "1972-07-28",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0398940904",
    "email": "landieu.ht@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-041",
    "staffCode": "52543415-01-23",
    "fullName": "Ph\u1EA1m Th\u1ECB Lang",
    "dob": "1979-08-17",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0396173137",
    "email": "phamthilang79@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-042",
    "staffCode": "52543415-01-42",
    "fullName": "L\xEA Th\u1ECB L\xE3nh",
    "dob": "1979-02-26",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0399952469",
    "email": "lelanh2621979@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-043",
    "staffCode": "52543415-01-24",
    "fullName": "Hu\u1EF3nh Trung L\u1EADp",
    "dob": "1986-06-13",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn, qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Tin h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0984023045",
    "email": "trunglapgv@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-044",
    "staffCode": "98200-01-21",
    "fullName": "V\xD5 V\u0102N L\u1EB8",
    "dob": "1975-06-13",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0977199287",
    "email": "vanle2871975@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-045",
    "staffCode": "52543415-01-35",
    "fullName": "Tr\u1EA7n Th\u1ECB L\xEAn",
    "dob": "1996-02-05",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0969180377",
    "email": "tranlen1996@gmail.com",
    "joinDate": "2024-01-31",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-046",
    "staffCode": "52543415-01-25",
    "fullName": "Tr\u1EA7n Th\u1ECB Anh Linh",
    "dob": "1980-11-03",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "\xC2m nh\u1EA1c",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0377664243",
    "email": "anhlinhht2@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-047",
    "staffCode": "98199-01-40",
    "fullName": "Nguy\u1EC5n Th\u1ECB Kim Loan",
    "dob": "1978-07-20",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0984907800",
    "email": "nguyenloanhtt@gmail.com",
    "joinDate": "2000-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-048",
    "staffCode": "98199-01-39",
    "fullName": "Tr\u1EA7n Th\u1ECB Xu\xE2n L\u1ED9c",
    "dob": "1983-08-02",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "M\u1EF9 thu\u1EADt",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0961344770",
    "email": "locxuan27@gmail.com",
    "joinDate": "2011-09-05",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-049",
    "staffCode": "98200-01-19",
    "fullName": "T\u1ED1ng V\u0103n Long",
    "dob": "1967-02-10",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0365821598",
    "email": "tongvanlong1234@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-050",
    "staffCode": "52543415-01-40",
    "fullName": "H\u1ED3 Th\u1ECB L\xFD",
    "dob": "1996-11-13",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0386774276",
    "email": "hothily1906@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-051",
    "staffCode": "52543415-01-9",
    "fullName": "Tr\u01B0\u01A1ng Th\u1ECB M\u01A1",
    "dob": "1995-11-06",
    "gender": "N\u1EEF",
    "position": "T\u1ED5 tr\u01B0\u1EDFng chuy\xEAn m\xF4n",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0348232264",
    "email": "skinytruong1995@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-052",
    "staffCode": "98199-01-38",
    "fullName": "Nguy\u1EC5n Th\u1ECB M\u01B0\u01A1i",
    "dob": "1971-11-20",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0335989974",
    "email": "nguyenthimuoihtt@gmail.com",
    "joinDate": "1992-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-053",
    "staffCode": "52543415-01-29",
    "fullName": "V\u0169 \u0110\xECnh Nam",
    "dob": "1971-09-26",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0345676784",
    "email": "namhoaihuong@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-054",
    "staffCode": "98199-01-43",
    "fullName": "Tr\u1EA7n Th\u1ECB H\u1ED3ng Nga",
    "dob": "1995-10-20",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0396958073",
    "email": "ngatran201095@gmail.com",
    "joinDate": "2017-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-055",
    "staffCode": "98199-01-44",
    "fullName": "Nguy\u1EC5n Nghi\u1EC7p",
    "dob": "1965-05-15",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Th\u1EC3 d\u1EE5c",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0768760863",
    "email": "nghiepns64@gmail.com",
    "joinDate": "1997-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-056",
    "staffCode": "98199-01-24",
    "fullName": "Nguy\u1EC5n Kh\xF4i Nguy\xEAn",
    "dob": "1995-11-10",
    "gender": "Nam",
    "position": "T\u1ED5 ph\xF3 chuy\xEAn m\xF4n",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0976010985",
    "email": "nguyenkhoinguyen101195@gmail.com",
    "joinDate": "2017-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-057",
    "staffCode": "98199-01-35",
    "fullName": "\u0110\u1ED7 Th\u1ECB Nguy\xEAn",
    "dob": "1979-09-20",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EBFng Anh",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0366652624",
    "email": "dothinguyenhtt@gmail.com",
    "joinDate": "2016-09-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-058",
    "staffCode": "98199-01-36",
    "fullName": "Ph\u1EA1m Th\u1ECB \xC1nh Nguy\u1EC7t",
    "dob": "1979-07-30",
    "gender": "N\u1EEF",
    "position": "T\u1ED5 tr\u01B0\u1EDFng chuy\xEAn m\xF4n",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0395489197",
    "email": "anhnguyethtt@gmail.com",
    "joinDate": "2000-09-05",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-059",
    "staffCode": "52543415-01-26",
    "fullName": "Nguy\u1EC5n Th\u1ECB Nguy\u1EC7t",
    "dob": "1996-11-20",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EBFng Anh",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0965428560",
    "email": "ntnguyet239@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-060",
    "staffCode": "52543415-01-32",
    "fullName": "Tr\u01B0\u01A1ng Ho\xE0ng Nh\u01B0 Nguy\u1EC7t",
    "dob": "1996-03-26",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0349317867",
    "email": "truonghoangnhunguyet1996@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-061",
    "staffCode": "98200-01-3",
    "fullName": "Nguy\u1EC5n Th\u1ECB Nh\xE0n",
    "dob": "1987-05-17",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0977817652",
    "email": "lehongquan659@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-062",
    "staffCode": "98200-01-2",
    "fullName": "Tr\u01B0\u01A1ng Song Nh\u1EA1n",
    "dob": "1995-02-19",
    "gender": "N\u1EEF",
    "position": "T\u1ED5 ph\xF3 chuy\xEAn m\xF4n",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0968322036",
    "email": "songnhan.tsn@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-063",
    "staffCode": "98200-01-4",
    "fullName": "Tr\u1EA7n Th\u1ECB Nh\xE2n",
    "dob": "1978-02-15",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0967196289",
    "email": "nhanthitran1978@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-064",
    "staffCode": "52543415-01-39",
    "fullName": "Tr\u01B0\u01A1ng Nguy\u1EC5n Nh\xE2n",
    "dob": "1993-09-30",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0979240856",
    "email": "truongnguyennhantqn@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-065",
    "staffCode": "98200-01-22",
    "fullName": "T\xE0o Tuy\u1EBFt Nhu\u1EADn",
    "dob": "1976-10-17",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Th\u1EC3 d\u1EE5c",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0395742978",
    "email": "taotuyetnhuan@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-066",
    "staffCode": "52543415-01-27",
    "fullName": "Nguy\u1EC5n Th\u1ECB Nhung",
    "dob": "1991-02-28",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0336689537",
    "email": "nhungnguyen14191@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-067",
    "staffCode": "98199-01-55",
    "fullName": "B\xF9i Ng\u1ECDc Phi",
    "dob": "2000-02-16",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0392094116",
    "email": "cauhaianlao@gmail.com",
    "joinDate": "2025-04-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-068",
    "staffCode": "52543415-01-38",
    "fullName": "L\xEA Th\u1ECB M\u1EF9 Ph\u1EE5ng",
    "dob": "1998-01-20",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0968188843",
    "email": "phunglmt20@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-069",
    "staffCode": "98199-01-58",
    "fullName": "Nguy\u1EC5n Th\u1ECB Thu Ph\u01B0\u01A1ng",
    "dob": "2003-09-21",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0329405314",
    "email": "nguyenthithuphuong21092003@gmail.com",
    "joinDate": "2025-09-15",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-070",
    "staffCode": "98199-01-14",
    "fullName": "\u0110\u1EB7ng Th\u1ECB B\xEDch Ph\u01B0\u1EE3ng",
    "dob": "1979-12-24",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0988135727",
    "email": "phuong.bich.dang@gmail.com",
    "joinDate": "2003-09-15",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-071",
    "staffCode": "98199-01-54",
    "fullName": "Nguy\u1EC5n Th\u1ECB Ph\u01B0\u1EE3ng",
    "dob": "1998-02-21",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EBFng Anh",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0981248400",
    "email": "nguyenthiphuong19398@gmail.com",
    "joinDate": "2024-12-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-072",
    "staffCode": "98199-01-33",
    "fullName": "Tr\u1EA7n Th\u1ECB Tuy\u1EBFt Ph\u01B0\u01A1ng",
    "dob": "1977-10-13",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0352225448",
    "email": "tuyetphuong1310@gmail.com",
    "joinDate": "1997-09-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-073",
    "staffCode": "52543415-01-8",
    "fullName": "B\xF9i Minh Quang",
    "dob": "1978-01-01",
    "gender": "Nam",
    "position": "Nh\xE2n vi\xEAn gi\xE1o v\u1EE5",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-6",
    "teamName": "T\u1ED4 V\u0102N PH\xD2NG",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "H\u1EE3p \u0111\u1ED3ng lao \u0111\u1ED9ng tr\xEAn 1 n\u0103m",
    "phone": "0918396747",
    "email": "buiminhquang@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-074",
    "staffCode": "98199-01-46",
    "fullName": "\u0110\u1EB7ng Xu\xE2n Qu\u1ED1c",
    "dob": "1970-10-01",
    "gender": "Nam",
    "position": "Nh\xE2n vi\xEAn b\u1EA3o v\u1EC7",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-6",
    "teamName": "T\u1ED4 V\u0102N PH\xD2NG",
    "subject": "Nh\xE2n vi\xEAn b\u1EA3o v\u1EC7",
    "qualification": "H\u1EE3p \u0111\u1ED3ng theo ngh\u1ECB \u0111\u1ECBnh 68",
    "phone": "0983778355",
    "email": "981990074@gmail.com",
    "joinDate": "2021-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-075",
    "staffCode": "52543415-01-37",
    "fullName": "Tr\u1EA7n Th\u1ECB Ng\u1ECDc Quy\u1EC1n",
    "dob": "1993-10-20",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EBFng Anh",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0359105180",
    "email": "tiengvietna123@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-076",
    "staffCode": "98199-01-49",
    "fullName": "Tr\u1EA7n Th\u1ECB Nh\u01B0 Qu\u1EF3nh",
    "dob": "1996-02-09",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0338587876",
    "email": "tranthinhuquynh090296@gmail.com",
    "joinDate": "2024-04-23",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-077",
    "staffCode": "52543415-01-41",
    "fullName": "Nguy\u1EC5n Th\u1ECB T\xE2m",
    "dob": "1998-08-10",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0364790490",
    "email": "nguyenthitam10898@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-078",
    "staffCode": "52543416-01-60",
    "fullName": "Nguy\u1EC5n Th\u1ECB T\xE2m",
    "dob": "1975-06-12",
    "gender": "N\u1EEF",
    "position": "Ph\xF3 hi\u1EC7u tr\u01B0\u1EDFng",
    "staffType": "C\xE1n b\u1ED9 qu\u1EA3n l\xFD",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Qu\u1EA3n l\xFD gi\xE1o d\u1EE5c",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0987475879",
    "email": "tamthht2@gmail.com",
    "joinDate": "2026-09-04",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-079",
    "staffCode": "98199-01-18",
    "fullName": "\u0110\xE0o Th\u1ECB Th\xE2n",
    "dob": "1974-03-04",
    "gender": "N\u1EEF",
    "position": "Nh\xE2n vi\xEAn y t\u1EBF",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-6",
    "teamName": "T\u1ED4 V\u0102N PH\xD2NG",
    "subject": "Nh\xE2n vi\xEAn y t\u1EBF",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0396302579",
    "email": "thanhoaithanhtay@gmail.com",
    "joinDate": "1995-09-05",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-080",
    "staffCode": "52543415-01-45",
    "fullName": "Ph\xFA V\u0103n Thanh",
    "dob": "1992-02-06",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0362171172",
    "email": "vanthanhhh1@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-081",
    "staffCode": "52543415-01-2",
    "fullName": "L\xEA Th\u1ECB Thi\u1EC7n",
    "dob": "1994-03-23",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0868357935",
    "email": "lethien1994.hn@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-082",
    "staffCode": "98200-01-13",
    "fullName": "Nguy\u1EC5n V\u0103n Thi\u1EBFt",
    "dob": "1972-05-15",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "M\u1EF9 thu\u1EADt",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0919423105",
    "email": "nguyenvanthiet1551972@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-083",
    "staffCode": "98200-01-1",
    "fullName": "Nguy\u1EC5n Th\u1ECB Th\u01A1m",
    "dob": "1974-01-01",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0346041099",
    "email": "nguyenthithom01011974@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-084",
    "staffCode": "98200-01-31",
    "fullName": "Ph\u1EA1m Th\u1ECB Th\u01A1m",
    "dob": "1996-02-15",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0349242303",
    "email": "thom150296@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-085",
    "staffCode": "52543415-01-3",
    "fullName": "V\u0169 Th\u1ECB Kim Th\u1ED1ng",
    "dob": "1987-03-18",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "M\u1EF9 thu\u1EADt",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0972724772",
    "email": "kimthonght2@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-086",
    "staffCode": "98199-01-27",
    "fullName": "Tr\u1EA7n Th\u1ECB Thu Th\xFAy",
    "dob": "1995-04-30",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0708063564",
    "email": "cobethuthuy300495@gmail.com",
    "joinDate": "2017-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-087",
    "staffCode": "98199-01-20",
    "fullName": "Phan Th\u1ECB B\xEDch Th\u1EE7y",
    "dob": "1976-07-16",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "\xC2m nh\u1EA1c",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0978221319",
    "email": "bichthuyhtt1@gmail.com",
    "joinDate": "2020-11-07",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-088",
    "staffCode": "98199-01-16",
    "fullName": "V\xF5 Th\u1ECB Th\xFAy",
    "dob": "1997-07-25",
    "gender": "N\u1EEF",
    "position": "T\u1ED5 ph\xF3 chuy\xEAn m\xF4n",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0336615981",
    "email": "v.t.thuy.py@gmail.com",
    "joinDate": "2022-05-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-089",
    "staffCode": "98199-01-15",
    "fullName": "L\u1EEF \u0110\xECnh Ti\u1EBFn",
    "dob": "1977-01-01",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0387478579",
    "email": "tienngocson@gmail.com",
    "joinDate": "1997-08-31",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-090",
    "staffCode": "98199-01-31",
    "fullName": "Tr\u01B0\u01A1ng Ng\u1ECDc Ti\u1EC7n",
    "dob": "1978-12-20",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0785566335",
    "email": "ngoctien78@gmail.com",
    "joinDate": "2020-11-08",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-091",
    "staffCode": "98199-01-53",
    "fullName": "Nguy\u1EC5n Trung Tin",
    "dob": "1989-06-26",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Tin h\u1ECDc",
    "qualification": "H\u1EE3p \u0111\u1ED3ng lao \u0111\u1ED9ng d\u01B0\u1EDBi 1 n\u0103m",
    "phone": "0988081132",
    "email": "981990081@gmail.com",
    "joinDate": "2024-08-15",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-092",
    "staffCode": "98199-01-45",
    "fullName": "Nguy\u1EC5n Thanh T\xECnh",
    "dob": "1984-01-01",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Th\u1EC3 d\u1EE5c",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0933192113",
    "email": "thanhtinh6624@gmail.com",
    "joinDate": "2021-02-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-093",
    "staffCode": "52543415-01-4",
    "fullName": "Tr\u1EA7n V\u0103n T\u1ECBnh",
    "dob": "1977-01-10",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0392414849",
    "email": "tranvantinh739@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-094",
    "staffCode": "52543415-01-5",
    "fullName": "Nguy\u1EC5n V\u0103n T\u1ED1t",
    "dob": "1968-01-01",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0973149927",
    "email": "vantot1964@gmai.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-095",
    "staffCode": "98200-01-15",
    "fullName": "Phan Th\u1ECB L\u1EC7 Tr\xE2m",
    "dob": "1982-03-17",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0935006303",
    "email": "phanthiletram82@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-096",
    "staffCode": "98199-01-30",
    "fullName": "V\xF5 Th\u1ECB B\xEDch Tr\xE2n",
    "dob": "1997-08-05",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0329754009",
    "email": "vothibichtran97@gmail.com",
    "joinDate": "2019-01-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-097",
    "staffCode": "98199-01-56",
    "fullName": "Tr\u1EA7n Th\u1ECB M\u1EF9 Trang",
    "dob": "1986-11-16",
    "gender": "N\u1EEF",
    "position": "Nh\xE2n vi\xEAn kh\xE1c",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Nh\xE2n vi\xEAn kh\xE1c",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0397411369",
    "email": "trangkthoaitan@gmail.com",
    "joinDate": "2024-07-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-098",
    "staffCode": "98199-01-1",
    "fullName": "Nguy\u1EC5n Thanh Tu\u1EA5n",
    "dob": "1992-09-07",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0355166984",
    "email": "nguyenthanhtuandhqn@gmail.com",
    "joinDate": "2017-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-099",
    "staffCode": "98200-01-5",
    "fullName": "Phan C\xF4ng Tu\u1EA5n",
    "dob": "1976-06-12",
    "gender": "Nam",
    "position": "Nh\xE2n vi\xEAn th\u01B0 vi\u1EC7n",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Nh\xE2n vi\xEAn th\u01B0 vi\u1EC7n",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0905496266",
    "email": "phancongtuanht@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-100",
    "staffCode": "98199-01-2",
    "fullName": "\u0110\u1ED7 V\u0103n T\xF9ng",
    "dob": "1971-09-16",
    "gender": "Nam",
    "position": "Ph\xF3 hi\u1EC7u tr\u01B0\u1EDFng",
    "staffType": "C\xE1n b\u1ED9 qu\u1EA3n l\xFD",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0914052438",
    "email": "dvtung169@gmail.com",
    "joinDate": "2016-11-15",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-101",
    "staffCode": "98199-01-3",
    "fullName": "Nguy\u1EC5n Th\u1ECB V\xE2n",
    "dob": "1972-02-04",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0963737057",
    "email": "vannguyenhtt9@gmail.com",
    "joinDate": "1997-09-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-102",
    "staffCode": "98199-01-5",
    "fullName": "Tr\u1EA7n Th\u1ECB V\xE2n",
    "dob": "1976-08-29",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0987026059",
    "email": "maytran876@gmai.com",
    "joinDate": "1996-09-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-103",
    "staffCode": "52543415-01-6",
    "fullName": "H\u1ED3 Thanh V\xE2n",
    "dob": "1987-07-25",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0975547475",
    "email": "hothanhvan7@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-104",
    "staffCode": "98199-01-50",
    "fullName": "Nguy\u1EC5n Th\u1ECB Y\u1EBFn Vi",
    "dob": "1997-03-20",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-2",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 2",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0382105716",
    "email": "nguyenthiyenvi97@gmail.com",
    "joinDate": "2024-02-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-105",
    "staffCode": "98199-01-11",
    "fullName": "\u0110inh Th\xE1i Vy",
    "dob": "1994-09-02",
    "gender": "N\u1EEF",
    "position": "T\u1ED5 ph\xF3 chuy\xEAn m\xF4n",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0989052197",
    "email": "pevydieu29@gmail.com",
    "joinDate": "2017-10-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-106",
    "staffCode": "98199-01-9",
    "fullName": "Nguy\u1EC5n Th\u1ECB H\u1ED3ng Vy",
    "dob": "1978-01-15",
    "gender": "N\u1EEF",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0977278079",
    "email": "hongvyhtt@gmail.com",
    "joinDate": "1999-03-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-107",
    "staffCode": "98199-01-26",
    "fullName": "T\u0103ng Th\u1ECB M\u1EF9 Xi\xEAn",
    "dob": "1992-08-18",
    "gender": "N\u1EEF",
    "position": "Nh\xE2n vi\xEAn th\u01B0 vi\u1EC7n",
    "staffType": "Nh\xE2n vi\xEAn",
    "teamId": "team-1",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 1",
    "subject": "Nh\xE2n vi\xEAn th\u01B0 vi\u1EC7n",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0389575771",
    "email": "tangthimyxien@gmail.com",
    "joinDate": "2017-10-14",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-108",
    "staffCode": "98199-01-29",
    "fullName": "Nguy\u1EC5n Thanh Xu\xE2n",
    "dob": "1969-12-05",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0375493120",
    "email": "nguyenthanhxuan079@gmail.com",
    "joinDate": "1989-11-01",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-109",
    "staffCode": "52543415-01-7",
    "fullName": "D\u01B0\u01A1ng Ng\u1ECDc Xuy\xEAn",
    "dob": "1993-04-30",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0394400593",
    "email": "xuyen3004@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-110",
    "staffCode": "98200-01-25",
    "fullName": "Nguy\u1EC5n Thanh \u0110\u1EADm",
    "dob": "1992-05-05",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-3",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 3",
    "subject": "Tin h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0985808344",
    "email": "thanhdambst@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": true,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-111",
    "staffCode": "52543415-01-11",
    "fullName": "V\xF5 Xu\xE2n \u0110\xE0o",
    "dob": "1970-08-02",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-5",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 5",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0987709277",
    "email": "daovo75@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  },
  {
    "id": "st-112",
    "staffCode": "52543415-01-12",
    "fullName": "Tr\u01B0\u01A1ng Thanh \u0110i\u1EC1u",
    "dob": "1970-09-16",
    "gender": "Nam",
    "position": "Gi\xE1o vi\xEAn",
    "staffType": "Gi\xE1o vi\xEAn",
    "teamId": "team-4",
    "teamName": "T\u1ED4 CHUY\xCAN M\xD4N 4",
    "subject": "Ti\u1EC3u h\u1ECDc",
    "qualification": "Vi\xEAn ch\u1EE9c H\u0110LV kh\xF4ng x\xE1c \u0111\u1ECBnh th\u1EDDi h\u1EA1n",
    "phone": "0978156026",
    "email": "thanhdieu1970@gmail.com",
    "joinDate": "2026-08-30",
    "workStatus": "\u0110ang c\xF4ng t\xE1c",
    "isPartyMember": false,
    "schoolYear": "2026-2027",
    "schoolId": "TH_HOAINHON",
    "status": "active",
    "createdBy": "u-admin"
  }
];

// src/data/initialData.ts
function createInitialSchoolData() {
  const sy = "2026-2027";
  const now = "2026-12-21T07:30:00.000Z";
  const staff = OFFICIAL_STAFF_2026_2027.map((s) => ({ ...s }));
  const adminSeedUser = {
    id: "u-admin",
    uid: "u-admin",
    username: "admin",
    email: "trunglapgv@gmail.com",
    fullName: "Hu\u1EF3nh Trung L\u1EADp",
    title: "Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng \u2013 Gi\xE1o vi\xEAn Tin h\u1ECDc",
    department: "T\u1ED4 CHUY\xCAN M\xD4N 3",
    staffId: "st-043",
    roles: ["system_admin", "principal", "party_secretary", "teacher"],
    isPartyMember: true,
    status: "active",
    schoolId: SCHOOL_ID,
    schoolYear: sy,
    createdBy: "u-admin",
    createdAt: now
  };
  const users = syncUsersWithStaff([adminSeedUser], staff, sy).map((u) => {
    if (u.staffId === "st-012") {
      const baseRoles = u.roles.filter((r) => r !== "system_admin");
      const mergedRoles = Array.from(/* @__PURE__ */ new Set([...baseRoles, "principal", "party_secretary"]));
      return {
        ...u,
        roles: mergedRoles,
        isPartyMember: true
      };
    }
    return u;
  });
  const userByStaffId = (staffId) => users.find((u) => u.staffId === staffId);
  const principalUser = userByStaffId("st-012") || adminSeedUser;
  const vp1User = userByStaffId("st-078") || adminSeedUser;
  const t1User = userByStaffId("st-051") || adminSeedUser;
  const t2User = userByStaffId("st-058") || adminSeedUser;
  const t3User = userByStaffId("st-028") || adminSeedUser;
  const t4User = userByStaffId("st-015") || adminSeedUser;
  const t5User = userByStaffId("st-026") || adminSeedUser;
  const clerkUser = userByStaffId("st-010") || adminSeedUser;
  const accountantUser = userByStaffId("st-006") || adminSeedUser;
  const allUserIds = users.map((u) => u.uid);
  const partyUserIds = users.filter((u) => resolvePermissions(u).canAccessParty).map((u) => u.uid);
  const initializedStructure = initializeOfficialCampusesAndClasses({
    existingCampuses: [],
    existingClasses: [],
    schoolYear: sy,
    actorUid: "u-admin"
  });
  const homeroomOverrides = {
    "1A1": { staffId: "st-051", uid: t1User.uid, fullName: t1User.fullName },
    "2A1": { staffId: "st-058", uid: t2User.uid, fullName: t2User.fullName },
    "3A1": { staffId: "st-028", uid: t3User.uid, fullName: t3User.fullName },
    "4A1": { staffId: "st-015", uid: t4User.uid, fullName: t4User.fullName },
    "5A1": { staffId: "st-026", uid: t5User.uid, fullName: t5User.fullName },
    "1B1": { staffId: "st-105", uid: userByStaffId("st-105")?.uid || t1User.uid, fullName: "\u0110inh Th\xE1i Vy" },
    "2B1": { staffId: "st-032", uid: userByStaffId("st-032")?.uid || t2User.uid, fullName: "Tr\u1EA7n Th\u1ECB Ng\u1ECDc H\u01B0\u01A1ng" },
    "3C1": { staffId: "st-088", uid: userByStaffId("st-088")?.uid || t3User.uid, fullName: "V\xF5 Th\u1ECB Th\xFAy" },
    "4C1": { staffId: "st-001", uid: userByStaffId("st-001")?.uid || t4User.uid, fullName: "Tr\u1EA7n Th\u1ECB Ng\u1ECDc Anh" },
    "5C1": { staffId: "st-056", uid: userByStaffId("st-056")?.uid || t5User.uid, fullName: "Nguy\u1EC5n Kh\xF4i Nguy\xEAn" }
  };
  const classes = initializedStructure.classes.map((cls) => {
    const ov = homeroomOverrides[cls.name];
    if (!ov) return cls;
    return {
      ...cls,
      homeroomTeacherId: ov.staffId,
      homeroomTeacherUserId: ov.uid,
      homeroomTeacherName: ov.fullName
    };
  });
  const initialPartyBranches = [
    {
      id: "pb-1",
      code: "CB-01",
      name: "Chi b\u1ED9 tr\u1EF1c thu\u1ED9c 1 (Kh\u1ED1i 1 \u2013 Kh\u1ED1i 2)",
      secretaryName: "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh",
      viceSecretaryName: "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh",
      committeeMemberName: "Ch\u01B0a ph\xE2n c\xF4ng",
      committeeMemberNames: [],
      committeeMemberStaffIds: [],
      meetingSchedule: "Ng\xE0y 03 h\xE0ng th\xE1ng",
      establishedDate: "2025-09-01",
      branchStatus: "\u0110ang ho\u1EA1t \u0111\u1ED9ng",
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      status: "active",
      createdBy: "u-admin"
    },
    {
      id: "pb-2",
      code: "CB-02",
      name: "Chi b\u1ED9 tr\u1EF1c thu\u1ED9c 2 (Kh\u1ED1i 3 \u2013 Kh\u1ED1i 4)",
      secretaryName: "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh",
      viceSecretaryName: "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh",
      committeeMemberName: "Ch\u01B0a ph\xE2n c\xF4ng",
      committeeMemberNames: [],
      committeeMemberStaffIds: [],
      meetingSchedule: "Ng\xE0y 03 h\xE0ng th\xE1ng",
      establishedDate: "2025-09-01",
      branchStatus: "\u0110ang ho\u1EA1t \u0111\u1ED9ng",
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      status: "active",
      createdBy: "u-admin"
    },
    {
      id: "pb-3",
      code: "CB-03",
      name: "Chi b\u1ED9 tr\u1EF1c thu\u1ED9c 3 (Kh\u1ED1i 5 \u2013 V\u0103n ph\xF2ng)",
      secretaryName: "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh",
      viceSecretaryName: "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh",
      committeeMemberName: "Ch\u01B0a ph\xE2n c\xF4ng",
      committeeMemberNames: [],
      committeeMemberStaffIds: [],
      meetingSchedule: "Ng\xE0y 04 h\xE0ng th\xE1ng",
      establishedDate: "2025-09-01",
      branchStatus: "\u0110ang ho\u1EA1t \u0111\u1ED9ng",
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      status: "active",
      createdBy: "u-admin"
    }
  ];
  const syncedParty = syncPartyMembersWithStaff({
    staff,
    existingPartyMembers: [],
    partyBranches: initialPartyBranches,
    actorUid: "u-admin"
  });
  const seededPartyMembers = syncedParty.partyMembers.map((pm) => {
    if (pm.staffId === "st-012") {
      return {
        ...pm,
        partyPositions: ["B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9"],
        partyPosition: "B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9",
        partyStatus: "\u0110ang sinh ho\u1EA1t",
        isActivePartyMember: true
      };
    }
    return pm;
  });
  return {
    schoolYears: [
      {
        id: "sy-2026-2027",
        label: "2026-2027",
        isCurrent: true,
        startDate: "2026-09-05",
        endDate: "2027-05-31",
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "sy-2025-2026",
        label: "2025-2026",
        isCurrent: false,
        startDate: "2025-09-05",
        endDate: "2026-05-31",
        schoolId: SCHOOL_ID,
        status: "archived",
        createdBy: "u-admin"
      }
    ],
    campuses: initializedStructure.campuses,
    users,
    teams: [
      {
        id: "team-1",
        code: "TCM1",
        name: "T\u1ED4 CHUY\xCAN M\xD4N 1",
        leaderId: "st-051",
        leaderName: "Tr\u01B0\u01A1ng Th\u1ECB M\u01A1",
        viceLeaderId: "st-105",
        viceLeaderName: "\u0110inh Th\xE1i Vy",
        description: "Ph\u1EE5 tr\xE1ch chuy\xEAn m\xF4n Kh\u1ED1i 1 theo Ch\u01B0\u01A1ng tr\xECnh GDPT 2018.",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "team-2",
        code: "TCM2",
        name: "T\u1ED4 CHUY\xCAN M\xD4N 2",
        leaderId: "st-058",
        leaderName: "Ph\u1EA1m Th\u1ECB \xC1nh Nguy\u1EC7t",
        viceLeaderId: "st-032",
        viceLeaderName: "Tr\u1EA7n Th\u1ECB Ng\u1ECDc H\u01B0\u01A1ng",
        description: "Ph\u1EE5 tr\xE1ch chuy\xEAn m\xF4n Kh\u1ED1i 2 v\xE0 r\xE8n k\u1EF9 n\u0103ng \u0111\u1ECDc vi\u1EBFt.",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "team-3",
        code: "TCM3",
        name: "T\u1ED4 CHUY\xCAN M\xD4N 3",
        leaderId: "st-028",
        leaderName: "\u0110\u1ED7 Th\u1ECB H\xF2a",
        viceLeaderId: "st-088",
        viceLeaderName: "V\xF5 Th\u1ECB Th\xFAy",
        description: "Ph\u1EE5 tr\xE1ch chuy\xEAn m\xF4n Kh\u1ED1i 3 v\xE0 ngo\u1EA1i ng\u1EEF \u2013 tin h\u1ECDc n\u1EC1n t\u1EA3ng.",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "team-4",
        code: "TCM4",
        name: "T\u1ED4 CHUY\xCAN M\xD4N 4",
        leaderId: "st-015",
        leaderName: "Tr\u01B0\u01A1ng Tu\u1EA5n D\u01B0\u01A1ng",
        viceLeaderId: "st-062",
        viceLeaderName: "Tr\u01B0\u01A1ng Song Nh\u1EA1n",
        description: "Ph\u1EE5 tr\xE1ch chuy\xEAn m\xF4n Kh\u1ED1i 4, Tin h\u1ECDc v\xE0 C\xF4ng ngh\u1EC7.",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "team-5",
        code: "TCM5",
        name: "T\u1ED4 CHUY\xCAN M\xD4N 5",
        leaderId: "st-026",
        leaderName: "Tr\u1EA7n Th\u1ECB Kh\xE1nh H\xF2a",
        viceLeaderId: "st-056",
        viceLeaderName: "Nguy\u1EC5n Kh\xF4i Nguy\xEAn",
        description: "Ph\u1EE5 tr\xE1ch chuy\xEAn m\xF4n Kh\u1ED1i 5 v\xE0 ho\xE0n th\xE0nh ch\u01B0\u01A1ng tr\xECnh ti\u1EC3u h\u1ECDc.",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "team-6",
        code: "TVP",
        name: "T\u1ED4 V\u0102N PH\xD2NG",
        leaderId: "st-010",
        leaderName: "Nguy\u1EC5n Th\u1ECB M\u1EF9 Di\u1EC7u",
        viceLeaderId: "st-006",
        viceLeaderName: "Hu\u1EF3nh Th\u1ECB M\u1EF9 Ch\xE2u",
        description: "Ph\u1EE5 tr\xE1ch h\xE0nh ch\xEDnh, v\u0103n th\u01B0, k\u1EBF to\xE1n, th\u01B0 vi\u1EC7n, y t\u1EBF h\u1ECDc \u0111\u01B0\u1EDDng v\xE0 CSVC.",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      }
    ],
    staff,
    classes,
    students: [
      { id: "hs-01", studentCode: "HN26001", fullName: "Nguy\u1EC5n Minh Khang", dob: "2020-03-14", gender: "Nam", ethnicity: "Kinh", address: "Khu ph\u1ED1 1, Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "Nguy\u1EC5n V\u0103n T\xF9ng", parentPhone: "0912345001", classId: "cl-1a1", className: "1A1", grade: 1, campusId: "cp-main", campusName: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh", schoolYear: sy, studyStatus: "\u0110ang h\u1ECDc", isDisability: false, isPolicyStudent: false, accountUsername: "hs.hn26001", accountPassword: "HN@00114", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now },
      { id: "hs-02", studentCode: "HN26002", fullName: "Tr\u1EA7n Ng\u1ECDc B\u1EA3o H\xE2n", dob: "2020-07-22", gender: "N\u1EEF", ethnicity: "Kinh", address: "Khu ph\u1ED1 2, Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "Tr\u1EA7n Qu\u1ED1c D\u0169ng", parentPhone: "0912345002", classId: "cl-1a1", className: "1A1", grade: 1, campusId: "cp-main", campusName: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh", schoolYear: sy, studyStatus: "\u0110ang h\u1ECDc", isDisability: false, isPolicyStudent: true, policyNote: "H\u1ED9 c\u1EADn ngh\xE8o", accountUsername: "hs.hn26002", accountPassword: "HN@00222", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now },
      { id: "hs-03", studentCode: "HN26003", fullName: "L\xEA Ho\xE0ng Gia Huy", dob: "2020-10-05", gender: "Nam", ethnicity: "Kinh", address: "Ph\xE2n hi\u1EC7u 1, Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "L\xEA Thanh B\xECnh", parentPhone: "0912345003", classId: "cl-1b1", className: "1B1", grade: 1, campusId: "cp-ph1", campusName: "Ph\xE2n hi\u1EC7u 1", schoolYear: sy, studyStatus: "Chuy\u1EC3n \u0111\u1EBFn", isDisability: true, isPolicyStudent: true, policyNote: "H\xF2a nh\u1EADp khuy\u1EBFt t\u1EADt nh\u1EB9", accountUsername: "hs.hn26003", accountPassword: "HN@00305", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now },
      { id: "hs-04", studentCode: "HN26004", fullName: "Ph\u1EA1m Th\u1ECB Th\u1EA3o Vy", dob: "2019-02-11", gender: "N\u1EEF", ethnicity: "Kinh", address: "Khu ph\u1ED1 1, Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "Ph\u1EA1m Minh Tu\u1EA5n", parentPhone: "0912345004", classId: "cl-2a1", className: "2A1", grade: 2, campusId: "cp-main", campusName: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh", schoolYear: sy, studyStatus: "\u0110ang h\u1ECDc", isDisability: false, isPolicyStudent: false, accountUsername: "hs.hn26004", accountPassword: "HN@00411", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now },
      { id: "hs-05", studentCode: "HN26005", fullName: "V\xF5 \u0110\u1EE9c Anh", dob: "2019-09-18", gender: "Nam", ethnicity: "Ba Na", address: "Ph\xE2n hi\u1EC7u 1, Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "V\xF5 V\u0103n H\u1EA3i", parentPhone: "0912345005", classId: "cl-2b1", className: "2B1", grade: 2, campusId: "cp-ph1", campusName: "Ph\xE2n hi\u1EC7u 1", schoolYear: sy, studyStatus: "\u0110ang h\u1ECDc", isDisability: false, isPolicyStudent: true, policyNote: "D\xE2n t\u1ED9c thi\u1EC3u s\u1ED1", accountUsername: "hs.hn26005", accountPassword: "HN@00518", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now },
      { id: "hs-06", studentCode: "HN26006", fullName: "Hu\u1EF3nh B\u1EA3o Ng\u1ECDc", dob: "2018-04-29", gender: "N\u1EEF", ethnicity: "Kinh", address: "Khu ph\u1ED1 2, Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "Hu\u1EF3nh V\u0103n Long", parentPhone: "0912345006", classId: "cl-3a1", className: "3A1", grade: 3, campusId: "cp-main", campusName: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh", schoolYear: sy, studyStatus: "\u0110ang h\u1ECDc", isDisability: false, isPolicyStudent: false, accountUsername: "hs.hn26006", accountPassword: "HN@00629", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now },
      { id: "hs-07", studentCode: "HN26007", fullName: "\u0110\u1EB7ng Qu\u1ED1c Th\u1ECBnh", dob: "2018-11-09", gender: "Nam", ethnicity: "Kinh", address: "Ph\xE2n hi\u1EC7u 2, Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "\u0110\u1EB7ng Ng\u1ECDc S\u01A1n", parentPhone: "0912345007", classId: "cl-3c1", className: "3C1", grade: 3, campusId: "cp-ph2", campusName: "Ph\xE2n hi\u1EC7u 2", schoolYear: sy, studyStatus: "\u0110ang h\u1ECDc", isDisability: false, isPolicyStudent: false, accountUsername: "hs.hn26007", accountPassword: "HN@00709", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now },
      { id: "hs-08", studentCode: "HN26008", fullName: "B\xF9i Ph\u01B0\u01A1ng Linh", dob: "2017-01-17", gender: "N\u1EEF", ethnicity: "Kinh", address: "Khu ph\u1ED1 3, Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "B\xF9i V\u0103n Th\u1EAFng", parentPhone: "0912345008", classId: "cl-4a1", className: "4A1", grade: 4, campusId: "cp-main", campusName: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh", schoolYear: sy, studyStatus: "\u0110ang h\u1ECDc", isDisability: false, isPolicyStudent: false, accountUsername: "hs.hn26008", accountPassword: "HN@00817", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now },
      { id: "hs-09", studentCode: "HN26009", fullName: "Ng\xF4 T\u1EA5n Ph\xE1t", dob: "2017-08-25", gender: "Nam", ethnicity: "Gia Rai", address: "Ph\xE2n hi\u1EC7u 2, Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "Ng\xF4 Minh H\u1EA3i", parentPhone: "0912345009", classId: "cl-4c1", className: "4C1", grade: 4, campusId: "cp-ph2", campusName: "Ph\xE2n hi\u1EC7u 2", schoolYear: sy, studyStatus: "\u0110ang h\u1ECDc", isDisability: true, isPolicyStudent: true, policyNote: "H\u1ECDc sinh khuy\u1EBFt t\u1EADt h\xF2a nh\u1EADp", accountUsername: "hs.hn26009", accountPassword: "HN@00925", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now },
      { id: "hs-10", studentCode: "HN26010", fullName: "Tr\u01B0\u01A1ng Kh\xE1nh Ng\xE2n", dob: "2016-05-03", gender: "N\u1EEF", ethnicity: "Kinh", address: "Trung t\xE2m Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "Tr\u01B0\u01A1ng V\u0103n Ph\xFAc", parentPhone: "0912345010", classId: "cl-5a1", className: "5A1", grade: 5, campusId: "cp-main", campusName: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh", schoolYear: sy, studyStatus: "\u0110ang h\u1ECDc", isDisability: false, isPolicyStudent: false, accountUsername: "hs.hn26010", accountPassword: "HN@01003", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now },
      { id: "hs-11", studentCode: "HN26011", fullName: "\u0110\u1ED7 Ho\xE0ng Ph\xFAc", dob: "2016-09-12", gender: "Nam", ethnicity: "Kinh", address: "Ph\xE2n hi\u1EC7u 2, Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "\u0110\u1ED7 V\u0103n Nam", parentPhone: "0912345011", classId: "cl-5c1", className: "5C1", grade: 5, campusId: "cp-ph2", campusName: "Ph\xE2n hi\u1EC7u 2", schoolYear: sy, studyStatus: "\u0110ang h\u1ECDc", isDisability: false, isPolicyStudent: false, accountUsername: "hs.hn26011", accountPassword: "HN@01112", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now },
      { id: "hs-12", studentCode: "HN26012", fullName: "Phan Thanh Tr\xFAc", dob: "2016-12-01", gender: "N\u1EEF", ethnicity: "Kinh", address: "Khu ph\u1ED1 1, Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", parentName: "Phan Qu\u1ED1c Vi\u1EC7t", parentPhone: "0912345012", classId: "cl-5a1", className: "5A1", grade: 5, campusId: "cp-main", campusName: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh", schoolYear: sy, studyStatus: "\u0110ang h\u1ECDc", isDisability: false, isPolicyStudent: true, policyNote: "Con th\u01B0\u01A1ng binh", accountUsername: "hs.hn26012", accountPassword: "HN@01201", transferHistory: [], schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin", createdAt: now }
    ],
    studentWeeklyRecords: [
      {
        id: "cl-1a1_hs-01_w17",
        classId: "cl-1a1",
        studentId: "hs-01",
        weekNumber: 17,
        weekLabel: "Tu\u1EA7n 17 (21/12/2026 \u2013 27/12/2026)",
        mon: "C",
        tue: "C",
        wed: "C",
        thu: "C",
        fri: "C",
        comment: "Ch\u0103m ngoan, \u0111\u1ECDc tr\xF4i ch\u1EA3y b\xE0i t\u1EADp \u0111\u1ECDc tu\u1EA7n 17, t\xEDch c\u1EF1c ph\xE1t bi\u1EC3u x\xE2y d\u1EF1ng b\xE0i.",
        updatedByName: "L\xEA Th\u1ECB Thu H\xE0",
        updatedAt: "2026-12-21T09:30:00.000Z",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-t1"
      },
      {
        id: "cl-1a1_hs-02_w17",
        classId: "cl-1a1",
        studentId: "hs-02",
        weekNumber: 17,
        weekLabel: "Tu\u1EA7n 17 (21/12/2026 \u2013 27/12/2026)",
        mon: "C",
        tue: "P",
        wed: "C",
        thu: "C",
        fri: "C",
        comment: "Ngh\u1EC9 ph\xE9p th\u1EE9 Ba do s\u1ED1t nh\u1EB9, ch\u1EEF vi\u1EBFt n\u1EAFn n\xF3t, ho\xE0n th\xE0nh t\u1ED1t b\xE0i t\u1EADp To\xE1n.",
        updatedByName: "L\xEA Th\u1ECB Thu H\xE0",
        updatedAt: "2026-12-21T09:32:00.000Z",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-t1"
      },
      {
        id: "cl-1a1_hs-01_w16",
        classId: "cl-1a1",
        studentId: "hs-01",
        weekNumber: 16,
        weekLabel: "Tu\u1EA7n 16 (14/12/2026 \u2013 20/12/2026)",
        mon: "C",
        tue: "C",
        wed: "M",
        thu: "C",
        fri: "C",
        comment: "\u0110i h\u1ECDc chuy\xEAn c\u1EA7n, c\u1EA7n ch\xFA \xFD \u0111\u1EBFn l\u1EDBp \u0111\xFAng gi\u1EDD v\xE0o s\xE1ng th\u1EE9 T\u01B0.",
        updatedByName: "L\xEA Th\u1ECB Thu H\xE0",
        updatedAt: "2026-12-18T16:15:00.000Z",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-t1"
      },
      {
        id: "cl-1a1_hs-02_w16",
        classId: "cl-1a1",
        studentId: "hs-02",
        weekNumber: 16,
        weekLabel: "Tu\u1EA7n 16 (14/12/2026 \u2013 20/12/2026)",
        mon: "C",
        tue: "C",
        wed: "C",
        thu: "C",
        fri: "C",
        comment: "Chuy\xEAn c\u1EA7n t\u1ED1t 5/5 bu\u1ED5i, l\u1EC5 ph\xE9p, h\xF2a \u0111\u1ED3ng v\u1EDBi b\u1EA1n b\xE8.",
        updatedByName: "L\xEA Th\u1ECB Thu H\xE0",
        updatedAt: "2026-12-18T16:20:00.000Z",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-t1"
      },
      {
        id: "cl-2a1_hs-04_w17",
        classId: "cl-2a1",
        studentId: "hs-04",
        weekNumber: 17,
        weekLabel: "Tu\u1EA7n 17 (21/12/2026 \u2013 27/12/2026)",
        mon: "C",
        tue: "C",
        wed: "C",
        thu: "C",
        fri: "C",
        comment: "H\u1ECDc t\u1EADp ti\u1EBFn b\u1ED9 r\xF5 r\u1EC7t m\xF4n To\xE1n, gi\u1EEF v\u1EDF s\u1EA1ch ch\u1EEF \u0111\u1EB9p.",
        updatedByName: "Ph\u1EA1m V\u0103n H\xF9ng",
        updatedAt: "2026-12-21T10:00:00.000Z",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-t2"
      },
      {
        id: "cl-4c1_hs-09_w17",
        classId: "cl-4c1",
        studentId: "hs-09",
        weekNumber: 17,
        weekLabel: "Tu\u1EA7n 17 (21/12/2026 \u2013 27/12/2026)",
        mon: "C",
        tue: "C",
        wed: "P",
        thu: "C",
        fri: "C",
        comment: "T\xEDch c\u1EF1c tham gia ho\u1EA1t \u0111\u1ED9ng nh\xF3m, c\xF3 nhi\u1EC1u ti\u1EBFn b\u1ED9 trong k\u1EF9 n\u0103ng \u0111\u1ECDc hi\u1EC3u h\xF2a nh\u1EADp.",
        updatedByName: "Nguy\u1EC5n Minh Qu\xE2n",
        updatedAt: "2026-12-21T10:15:00.000Z",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-gv1"
      }
    ],
    plans: [
      { id: "pl-1", teamId: "team-1", teamName: "T\u1ED4 CHUY\xCAN M\xD4N 1", periodType: "Chuy\xEAn \u0111\u1EC1", title: "Chuy\xEAn \u0111\u1EC1 \u0111\u1ED5i m\u1EDBi ph\u01B0\u01A1ng ph\xE1p d\u1EA1y h\u1ECDc Ti\u1EBFng Vi\u1EC7t l\u1EDBp 1", date: "2026-12-24", ownerName: "L\xEA Th\u1ECB Thu H\xE0", progress: 85, notes: "D\u1EF1 gi\u1EDD minh h\u1ECDa t\u1EA1i l\u1EDBp 1A", schoolYear: sy, schoolId: SCHOOL_ID, status: "\u0110ang th\u1EF1c hi\u1EC7n", createdBy: "u-t1" },
      { id: "pl-2", teamId: "team-4", teamName: "T\u1ED4 CHUY\xCAN M\xD4N 4", periodType: "Thao gi\u1EA3ng", title: "Thao gi\u1EA3ng \u1EE9ng d\u1EE5ng AI v\xE0 h\u1ECDc li\u1EC7u s\u1ED1 m\xF4n Tin h\u1ECDc \u2013 C\xF4ng ngh\u1EC7", date: "2026-12-26", ownerName: "Nguy\u1EC5n Minh Qu\xE2n", progress: 70, notes: "Tri\u1EC3n khai t\u1EA1i ph\xF2ng Tin h\u1ECDc \u0111i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh", schoolYear: sy, schoolId: SCHOOL_ID, status: "\u0110ang th\u1EF1c hi\u1EC7n", createdBy: "u-t4" },
      { id: "pl-3", teamId: "team-5", teamName: "T\u1ED4 CHUY\xCAN M\xD4N 5", periodType: "K\u1EBF ho\u1EA1ch th\xE1ng", title: "\xD4n t\u1EADp ki\u1EC3m tra cu\u1ED1i h\u1ECDc k\u1EF3 I theo Th\xF4ng t\u01B0 27", date: "2026-12-28", ownerName: "\u0110\u1EB7ng Th\u1ECB Ng\u1ECDc \xC1nh", progress: 100, notes: "\u0110\xE3 ho\xE0n th\xE0nh ma tr\u1EADn \u0111\u1EC1 chu\u1EA9n", schoolYear: sy, schoolId: SCHOOL_ID, status: "Ho\xE0n th\xE0nh", createdBy: "u-t5" }
    ],
    teamMeetings: [
      { id: "tm-1", teamId: "team-1", teamName: "T\u1ED4 CHUY\xCAN M\xD4N 1", title: "Sinh ho\u1EA1t chuy\xEAn m\xF4n theo nghi\xEAn c\u1EE9u b\xE0i h\u1ECDc tu\u1EA7n 16", meetingDate: "2026-12-18", attendeesCount: 12, agenda: "R\xFAt kinh nghi\u1EC7m ti\u1EBFt d\u1EA1y minh h\u1ECDa v\xE0 th\u1ED1ng nh\u1EA5t \u0111\u1EC1 \xF4n t\u1EADp HK I.", conclusion: "100% gi\xE1o vi\xEAn th\u1ED1ng nh\u1EA5t \u0111i\u1EC1u ch\u1EC9nh phi\u1EBFu h\u1ECDc t\u1EADp ph\xE2n h\xF3a.", assignedTaskTitle: "Ho\xE0n thi\u1EC7n b\u1ED9 \u0111\u1EC1 \xF4n t\u1EADp kh\u1ED1i 1", schoolYear: sy, schoolId: SCHOOL_ID, status: "\u0110\xE3 ho\xE0n th\xE0nh", createdBy: "u-t1" },
      { id: "tm-2", teamId: "team-6", teamName: "T\u1ED4 V\u0102N PH\xD2NG", title: "H\u1ECDp r\xE0 so\xE1t h\u1ED3 s\u01A1 v\u0103n th\u01B0, ki\u1EC3m k\xEA t\xE0i s\u1EA3n cu\u1ED1i n\u0103m", meetingDate: "2026-12-19", attendeesCount: 8, agenda: "\u0110\u1ED1i chi\u1EBFu s\u1ED5 t\xE0i s\u1EA3n t\u1EA1i 5 \u0111i\u1EC3m tr\u01B0\u1EDDng v\xE0 ki\u1EC3m tra thi\u1EBFt b\u1ECB d\u1EA1y h\u1ECDc.", conclusion: "L\u1EADp phi\u1EBFu b\u1EA3o tr\xEC m\xE1y chi\u1EBFu ph\xF2ng 3A v\xE0 m\xE1y t\xEDnh ph\xF2ng Tin h\u1ECDc.", assignedTaskTitle: "Ki\u1EC3m k\xEA thi\u1EBFt b\u1ECB 5 \u0111i\u1EC3m tr\u01B0\u1EDDng", schoolYear: sy, schoolId: SCHOOL_ID, status: "\u0110\xE3 ho\xE0n th\xE0nh", createdBy: "u-vp" }
    ],
    partyCommittee: {
      id: "pc-main",
      name: "\u0110\u1EA2NG B\u1ED8 TR\u01AF\u1EDCNG TI\u1EC2U H\u1ECCC HO\xC0I NH\u01A0N",
      term: "Nhi\u1EC7m k\u1EF3 2025 \u2013 2030",
      secretaryStaffId: "st-012",
      secretaryName: "Nguy\u1EC5n \u0110\u1EE9c D\u01B0",
      viceSecretaryName: "Ch\u01B0a x\xE1c nh\u1EADn theo quy\u1EBFt \u0111\u1ECBnh",
      committeeMembers: [],
      committeeMemberStaffIds: [],
      workProgram: "X\xE2y d\u1EF1ng \u0110\u1EA3ng b\u1ED9 trong s\u1EA1ch, v\u1EEFng m\u1EA1nh; l\xE3nh \u0111\u1EA1o th\u1EF1c hi\u1EC7n th\u1EAFng l\u1EE3i nhi\u1EC7m v\u1EE5 n\u0103m h\u1ECDc 2026\u20132027 v\xE0 chuy\u1EC3n \u0111\u1ED5i s\u1ED1 gi\xE1o d\u1EE5c.",
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      status: "active",
      createdBy: "u-admin"
    },
    partyBranches: initialPartyBranches,
    partyMembers: seededPartyMembers,
    partyPositionHistory: [],
    partyTransferHistory: [],
    partyChangeEvents: [],
    partyMeetings: [
      { id: "pmt-1", branchId: "pb-1", branchName: "Chi b\u1ED9 tr\u1EF1c thu\u1ED9c 1 (Kh\u1ED1i 1 \u2013 Kh\u1ED1i 2)", meetingType: "Sinh ho\u1EA1t \u0111\u1ECBnh k\u1EF3", title: "\u0110\xE1nh gi\xE1, x\u1EBFp lo\u1EA1i ch\u1EA5t l\u01B0\u1EE3ng \u0111\u1EA3ng vi\xEAn n\u0103m 2026", date: "2026-12-03", resolutionSummary: "Th\u1ED1ng nh\u1EA5t \u0111\u1EC1 ngh\u1ECB x\u1EBFp lo\u1EA1i Ho\xE0n th\xE0nh t\u1ED1t v\xE0 Ho\xE0n th\xE0nh xu\u1EA5t s\u1EAFc nhi\u1EC7m v\u1EE5 n\u0103m 2026.", evaluationResult: "100% \u0111\u1EA3ng vi\xEAn tham d\u1EF1 \u0111\u1EA7y \u0111\u1EE7", partyScope: PARTY_SCOPE, schoolId: SCHOOL_ID, status: "Ho\xE0n th\xE0nh", createdBy: "u-admin" },
      { id: "pmt-2", branchId: "pb-3", branchName: "Chi b\u1ED9 tr\u1EF1c thu\u1ED9c 3 (Kh\u1ED1i 5 \u2013 V\u0103n ph\xF2ng)", meetingType: "Sinh ho\u1EA1t chuy\xEAn \u0111\u1EC1", title: "H\u1ECDc t\u1EADp v\xE0 l\xE0m theo t\u01B0 t\u01B0\u1EDFng, \u0111\u1EA1o \u0111\u1EE9c, phong c\xE1ch H\u1ED3 Ch\xED Minh v\u1EC1 tr\xE1ch nhi\u1EC7m n\xEAu g\u01B0\u01A1ng", date: "2026-12-15", resolutionSummary: "G\u1EAFn ti\xEAu ch\xED n\xEAu g\u01B0\u01A1ng v\u1EDBi k\u1EF7 lu\u1EADt h\xE0nh ch\xEDnh v\xE0 chuy\u1EC3n \u0111\u1ED5i s\u1ED1 h\u1ED3 s\u01A1 \u0111i\u1EC7n t\u1EED.", evaluationResult: "\u0110\xE3 ban h\xE0nh ngh\u1ECB quy\u1EBFt chuy\xEAn \u0111\u1EC1", partyScope: PARTY_SCOPE, schoolId: SCHOOL_ID, status: "Ho\xE0n th\xE0nh", createdBy: "u-admin" }
    ],
    tasks: [
      {
        id: "tsk-1",
        title: "Ho\xE0n thi\u1EC7n \u0111\u1EC1 ki\u1EC3m tra cu\u1ED1i h\u1ECDc k\u1EF3 I c\xE1c kh\u1ED1i 1\u20135",
        description: "C\xE1c t\u1ED5 chuy\xEAn m\xF4n r\xE0 so\xE1t ma tr\u1EADn \u0111\u1EC1 theo Th\xF4ng t\u01B0 27 v\xE0 g\u1EEDi Ph\xF3 Hi\u1EC7u tr\u01B0\u1EDFng duy\u1EC7t tr\u01B0\u1EDBc ng\xE0y 25/12.",
        assigneeName: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
        assigneeDepartment: "Ban gi\xE1m hi\u1EC7u",
        targetType: "T\u1ED5 chuy\xEAn m\xF4n",
        domainScope: "professional",
        dueDate: "2026-12-25",
        progress: 75,
        taskStatus: "\u0110ang th\u1EF1c hi\u1EC7n",
        linkedAnnouncementId: "ann-cm-1",
        linkedDocumentNumber: "42/KH-THHN",
        comments: [{ id: "c1", author: "L\xEA Th\u1ECB Thu H\xE0", text: "T\u1ED5 1 \u0111\xE3 ho\xE0n t\u1EA5t b\u1EA3n th\u1EA3o \u0111\u1EC1 Ti\u1EBFng Vi\u1EC7t v\xE0 To\xE1n.", createdAt: "2026-12-20T09:15:00Z" }],
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin",
        createdAt: now
      },
      {
        id: "tsk-2",
        title: "Ki\u1EC3m k\xEA t\xE0i s\u1EA3n v\xE0 b\u1EA3o tr\xEC thi\u1EBFt b\u1ECB d\u1EA1y h\u1ECDc 5 \u0111i\u1EC3m tr\u01B0\u1EDDng",
        description: "\u0110\u1ED1i chi\u1EBFu danh m\u1EE5c m\xE1y t\xEDnh, tivi, b\xE0n gh\u1EBF v\xE0 b\xE1o c\xE1o t\xECnh tr\u1EA1ng thi\u1EBFt b\u1ECB h\u01B0 h\u1ECFng.",
        assigneeName: "Tr\u01B0\u01A1ng Th\u1ECB Kim Chi",
        assigneeDepartment: "T\u1ED5 V\u0103n ph\xF2ng",
        targetType: "T\u1ED5 V\u0103n ph\xF2ng",
        domainScope: "school",
        dueDate: "2026-12-19",
        progress: 60,
        taskStatus: "Qu\xE1 h\u1EA1n",
        linkedDocumentNumber: "38/TB-THHN",
        comments: [],
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin",
        createdAt: now
      },
      {
        id: "tsk-3",
        title: "T\u1ED5ng h\u1EE3p b\xE1o c\xE1o x\xE1c nh\u1EADn \u0111\xE3 \u0111\u1ECDc v\u0103n b\u1EA3n ch\u1EC9 \u0111\u1EA1o th\xE1ng 12",
        description: "V\u0103n th\u01B0 \u0111\xF4n \u0111\u1ED1c CBGVNV ho\xE0n th\xE0nh x\xE1c nh\u1EADn \u0111\xE3 \u0111\u1ECDc c\xF4ng v\u0103n h\u01B0\u1EDBng d\u1EABn ki\u1EC3m tra cu\u1ED1i k\u1EF3.",
        assigneeName: "B\xF9i Thanh T\xE2m",
        assigneeDepartment: "T\u1ED5 V\u0103n ph\xF2ng",
        targetType: "Nh\xE2n vi\xEAn",
        domainScope: "school",
        dueDate: "2026-12-23",
        progress: 90,
        taskStatus: "Ch\u1EDD duy\u1EC7t",
        linkedAnnouncementId: "ann-ct-1",
        comments: [],
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin",
        createdAt: now
      },
      {
        id: "tsk-4",
        title: "C\u1EADp nh\u1EADt h\u1ED3 s\u01A1 h\u1ECDc sinh khuy\u1EBFt t\u1EADt v\xE0 h\u1ECDc sinh ch\xEDnh s\xE1ch",
        description: "Gi\xE1o vi\xEAn ch\u1EE7 nhi\u1EC7m r\xE0 so\xE1t \u0111\u1EA7y \u0111\u1EE7 th\xF4ng tin li\xEAn h\u1EC7 ph\u1EE5 huynh v\xE0 minh ch\u1EE9ng ch\xEDnh s\xE1ch.",
        assigneeName: "V\xF5 Th\u1ECB M\u1EF9 Linh",
        assigneeDepartment: "T\u1ED5 Chuy\xEAn m\xF4n 3",
        targetType: "Gi\xE1o vi\xEAn",
        domainScope: "school",
        dueDate: "2026-12-27",
        progress: 100,
        taskStatus: "Ho\xE0n th\xE0nh",
        comments: [],
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-vp1",
        createdAt: now
      },
      {
        id: "tsk-5",
        title: "T\u1ED5 ch\u1EE9c thao gi\u1EA3ng chuy\xEAn \u0111\u1EC1 STEM \u2013 Tin h\u1ECDc l\u1EDBp 4 v\xE0 l\u1EDBp 5",
        description: "Ho\xE0n th\xE0nh b\xE0i d\u1EA1y minh h\u1ECDa \u1EE9ng d\u1EE5ng h\u1ECDc li\u1EC7u s\u1ED1 v\xE0 r\xFAt kinh nghi\u1EC7m t\u1ED5 chuy\xEAn m\xF4n.",
        assigneeName: "Nguy\u1EC5n Minh Qu\xE2n",
        assigneeDepartment: "T\u1ED5 Chuy\xEAn m\xF4n 4",
        targetType: "T\u1ED5 chuy\xEAn m\xF4n",
        domainScope: "professional",
        dueDate: "2026-12-20",
        progress: 100,
        taskStatus: "Ho\xE0n th\xE0nh",
        comments: [],
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-vp1",
        createdAt: now
      },
      {
        id: "tsk-6",
        title: "T\u1ED5ng h\u1EE3p b\xE1o c\xE1o ki\u1EC3m \u0111i\u1EC3m, x\u1EBFp lo\u1EA1i ch\u1EA5t l\u01B0\u1EE3ng \u0111\u1EA3ng vi\xEAn cu\u1ED1i n\u0103m 2026",
        description: "C\xE1c B\xED th\u01B0 chi b\u1ED9 ho\xE0n thi\u1EC7n bi\xEAn b\u1EA3n h\u1ECDp chi b\u1ED9 v\xE0 g\u1EEDi \u0110\u1EA3ng \u1EE7y tr\u01B0\u1EDDng t\u1ED5ng h\u1EE3p.",
        assigneeName: "L\xEA Th\u1ECB Thu H\xE0",
        assigneeDepartment: "\u0110\u1EA3ng \u1EE7y nh\xE0 tr\u01B0\u1EDDng",
        targetType: "Ban gi\xE1m hi\u1EC7u",
        domainScope: "party",
        dueDate: "2026-12-28",
        progress: 65,
        taskStatus: "\u0110ang th\u1EF1c hi\u1EC7n",
        linkedAnnouncementId: "ann-dg-1",
        linkedDocumentNumber: "15-TB/\u0110U",
        comments: [],
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin",
        createdAt: now
      },
      {
        id: "tsk-7",
        title: "Ban h\xE0nh Ngh\u1ECB quy\u1EBFt chuy\xEAn \u0111\u1EC1 v\u1EC1 tr\xE1ch nhi\u1EC7m n\xEAu g\u01B0\u01A1ng trong chuy\u1EC3n \u0111\u1ED5i s\u1ED1",
        description: "Ho\xE0n th\xE0nh tri\u1EC3n khai ngh\u1ECB quy\u1EBFt chuy\xEAn \u0111\u1EC1 t\u1EA1i 03 chi b\u1ED9 tr\u1EF1c thu\u1ED9c.",
        assigneeName: "\u0110\u1EB7ng Th\u1ECB Ng\u1ECDc \xC1nh",
        assigneeDepartment: "\u0110\u1EA3ng \u1EE7y nh\xE0 tr\u01B0\u1EDDng",
        targetType: "Ban gi\xE1m hi\u1EC7u",
        domainScope: "party",
        dueDate: "2026-12-18",
        progress: 100,
        taskStatus: "Ho\xE0n th\xE0nh",
        comments: [],
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin",
        createdAt: now
      }
    ],
    assets: [
      { id: "as-1", assetCode: "TS-001", name: "Ph\xF2ng h\u1ECDc chu\u1EA9n 1A1 \u2013 5A5", category: "Ph\xF2ng h\u1ECDc", campusId: "cp-main", campusName: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh", location: "D\xE3y nh\xE0 A \u2013 T\u1EA7ng 1 & 2", quantity: 24, condition: "T\u1ED1t", maintenanceNote: "\u0110\xE3 b\u1EA3o d\u01B0\u1EE1ng qu\u1EA1t v\xE0 \u0111\xE8n chi\u1EBFu s\xE1ng \u0111\u1EA7u n\u0103m h\u1ECDc", lastCheckedDate: "2026-12-10", schoolYear: sy, schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin" },
      { id: "as-2", assetCode: "TS-002", name: "B\u1ED9 m\xE1y t\xEDnh ph\xF2ng Tin h\u1ECDc", category: "M\xE1y t\xEDnh", campusId: "cp-main", campusName: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh", location: "Ph\xF2ng Tin h\u1ECDc", quantity: 26, condition: "T\u1ED1t", maintenanceNote: "K\u1EBFt n\u1ED1i m\u1EA1ng LAN \u1ED5n \u0111\u1ECBnh", lastCheckedDate: "2026-12-15", schoolYear: sy, schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin" },
      { id: "as-3", assetCode: "TS-003", name: "M\xE1y chi\u1EBFu Epson ph\xF2ng 3A1", category: "M\xE1y chi\u1EBFu", campusId: "cp-main", campusName: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh", location: "Ph\xF2ng 3A1", quantity: 1, condition: "H\u01B0 h\u1ECFng", maintenanceNote: "B\xF3ng \u0111\xE8n chi\u1EBFu b\u1ECB m\u1EDD, c\u1EA7n thay th\u1EBF tr\u01B0\u1EDBc k\u1EF3 thao gi\u1EA3ng", lastCheckedDate: "2026-12-18", schoolYear: sy, schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin" },
      { id: "as-4", assetCode: "TS-004", name: "Tivi th\xF4ng minh 65 inch d\u1EA1y h\u1ECDc", category: "Tivi", campusId: "cp-ph1", campusName: "Ph\xE2n hi\u1EC7u 1", location: "Ph\xF2ng 1B1 \u2013 5B2", quantity: 12, condition: "T\u1ED1t", maintenanceNote: "Ho\u1EA1t \u0111\u1ED9ng b\xECnh th\u01B0\u1EDDng", lastCheckedDate: "2026-12-12", schoolYear: sy, schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin" },
      { id: "as-5", assetCode: "TS-005", name: "B\u1ED9 b\xE0n gh\u1EBF h\u1ECDc sinh 2 ch\u1ED7 ng\u1ED3i", category: "B\xE0n gh\u1EBF", campusId: "cp-ph2", campusName: "Ph\xE2n hi\u1EC7u 2", location: "Ph\xF2ng 2C1 \u2013 5C4", quantity: 18, condition: "\u0110ang b\u1EA3o tr\xEC", maintenanceNote: "Gia c\u1ED1 03 b\u1ED9 khung s\u1EAFt", lastCheckedDate: "2026-12-17", schoolYear: sy, schoolId: SCHOOL_ID, status: "active", createdBy: "u-admin" }
    ],
    equipmentReports: [],
    documents: [
      { id: "doc-1", direction: "V\u0103n b\u1EA3n \u0111\u1EBFn", documentNumber: "2456/SGD\u0110T-GDTH", issuedDate: "2026-12-12", issuingAgency: "S\u1EDF GD&\u0110T Gia Lai", summary: "H\u01B0\u1EDBng d\u1EABn t\u1ED5 ch\u1EE9c ki\u1EC3m tra, \u0111\xE1nh gi\xE1 \u0111\u1ECBnh k\u1EF3 cu\u1ED1i h\u1ECDc k\u1EF3 I c\u1EA5p Ti\u1EC3u h\u1ECDc n\u0103m h\u1ECDc 2026\u20132027", docType: "C\xF4ng v\u0103n", handlerName: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh", dueDate: "2026-12-26", processingStatus: "\u0110ang x\u1EED l\xFD", sourceAgencyKey: "gialai_doet", sourceUrl: "https://gialai.edu.vn/", schoolYear: sy, schoolId: SCHOOL_ID, status: "active", createdBy: "u-vp" },
      { id: "doc-2", direction: "V\u0103n b\u1EA3n \u0111\u1EBFn", documentNumber: "27/2020/TT-BGD\u0110T", issuedDate: "2020-09-04", issuingAgency: "B\u1ED9 Gi\xE1o d\u1EE5c v\xE0 \u0110\xE0o t\u1EA1o", summary: "Quy \u0111\u1ECBnh \u0111\xE1nh gi\xE1 h\u1ECDc sinh ti\u1EC3u h\u1ECDc (\xE1p d\u1EE5ng xuy\xEAn su\u1ED1t Ch\u01B0\u01A1ng tr\xECnh GDPT 2018)", docType: "Th\xF4ng t\u01B0", handlerName: "Nguy\u1EC5n Trung L\u1EADp", dueDate: "2026-12-31", processingStatus: "\u0110\xE3 x\u1EED l\xFD", sourceAgencyKey: "moet", sourceUrl: "https://moet.gov.vn/", schoolYear: sy, schoolId: SCHOOL_ID, status: "active", createdBy: "u-vp" },
      { id: "doc-3", direction: "V\u0103n b\u1EA3n \u0111\u1EBFn", documentNumber: "118/KH-UBND", issuedDate: "2026-12-16", issuingAgency: "UBND Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n", summary: "K\u1EBF ho\u1EA1ch ph\u1ED1i h\u1EE3p \u0111\u1EA3m b\u1EA3o an to\xE0n giao th\xF4ng c\u1ED5ng tr\u01B0\u1EDDng v\xE0 c\xF4ng t\xE1c y t\u1EBF h\u1ECDc \u0111\u01B0\u1EDDng", docType: "K\u1EBF ho\u1EA1ch", handlerName: "B\xF9i Thanh T\xE2m", dueDate: "2026-12-24", processingStatus: "Ch\u1EDD x\u1EED l\xFD", sourceAgencyKey: "ubnd_hoainhon", sourceUrl: "https://hoainhon.gialai.gov.vn/", schoolYear: sy, schoolId: SCHOOL_ID, status: "active", createdBy: "u-vp" },
      { id: "doc-4", direction: "V\u0103n b\u1EA3n \u0111i", documentNumber: "42/KH-THHN", issuedDate: "2026-12-18", issuingAgency: "Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n", summary: "K\u1EBF ho\u1EA1ch ki\u1EC3m tra \u0111\u1ECBnh k\u1EF3 cu\u1ED1i h\u1ECDc k\u1EF3 I v\xE0 s\u01A1 k\u1EBFt thi \u0111ua \u0111\u1EE3t 2 n\u0103m h\u1ECDc 2026\u20132027", docType: "K\u1EBF ho\u1EA1ch", handlerName: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh", dueDate: "2026-12-28", processingStatus: "\u0110\xE3 x\u1EED l\xFD", sourceAgencyKey: "school", schoolYear: sy, schoolId: SCHOOL_ID, status: "active", createdBy: "u-vp" }
    ],
    schedules: [
      {
        id: "sch-1",
        title: "Ch\xE0o c\u1EDD \u0111\u1EA7u tu\u1EA7n, giao ban Ban gi\xE1m hi\u1EC7u v\xE0 T\u1ED5 tr\u01B0\u1EDFng chuy\xEAn m\xF4n r\xE0 so\xE1t n\u1EC1 n\u1EBFp t\u1EA1i 05 \u0111i\u1EC3m tr\u01B0\u1EDDng",
        scheduleType: "L\u1ECBch c\xF4ng t\xE1c tu\u1EA7n",
        weekNumber: 17,
        weekLabel: "Tu\u1EA7n 17 (21/12/2026 \u2013 27/12/2026)",
        weekStartDate: "2026-12-21",
        weekEndDate: "2026-12-27",
        date: "2026-12-21",
        session: "S\xE1ng",
        timeRange: "07:30 \u2013 09:00",
        location: "Ph\xF2ng H\u1ED9i \u0111\u1ED3ng \u2013 \u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh",
        participants: "BGH, 6 T\u1ED5 tr\u01B0\u1EDFng",
        hostName: "Nguy\u1EC5n Trung L\u1EADp",
        assigneeName: "Nguy\u1EC5n Trung L\u1EADp",
        assigneeUserId: "u-admin",
        workStatus: "\u0110\xE3 x\u1EED l\xFD",
        note: "\u0110\xE3 tri\u1EC3n khai bi\xEAn b\u1EA3n t\u1EDBi c\xE1c t\u1ED5 chuy\xEAn m\xF4n.",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "sch-8",
        title: "Ki\u1EC3m tra s\u0129 s\u1ED1, chuy\xEAn c\u1EA7n v\xE0 c\u1EADp nh\u1EADt h\u1ED3 s\u01A1 h\u1ECDc sinh khuy\u1EBFt t\u1EADt h\u1ECDc k\u1EF3 I",
        scheduleType: "L\u1ECBch c\xF4ng t\xE1c tu\u1EA7n",
        weekNumber: 17,
        weekLabel: "Tu\u1EA7n 17 (21/12/2026 \u2013 27/12/2026)",
        weekStartDate: "2026-12-21",
        weekEndDate: "2026-12-27",
        date: "2026-12-21",
        session: "Chi\u1EC1u",
        timeRange: "14:00 \u2013 16:00",
        location: "Ph\xF2ng 4A \u2013 \u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh",
        participants: "GVCN c\xE1c kh\u1ED1i",
        hostName: "Nguy\u1EC5n Minh Qu\xE2n",
        assigneeName: "Nguy\u1EC5n Minh Qu\xE2n",
        assigneeUserId: "u-gv1",
        workStatus: "Ch\u01B0a x\u1EED l\xFD",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "sch-5",
        title: "Ki\u1EC3m tra an to\xE0n giao th\xF4ng c\u1ED5ng tr\u01B0\u1EDDng, v\u1EC7 sinh y t\u1EBF h\u1ECDc \u0111\u01B0\u1EDDng v\xE0 CSVC c\xE1c \u0111i\u1EC3m tr\u01B0\u1EDDng",
        scheduleType: "L\u1ECBch c\xF4ng t\xE1c tu\u1EA7n",
        weekNumber: 17,
        weekLabel: "Tu\u1EA7n 17 (21/12/2026 \u2013 27/12/2026)",
        weekStartDate: "2026-12-21",
        weekEndDate: "2026-12-27",
        date: "2026-12-22",
        session: "S\xE1ng",
        timeRange: "08:00 \u2013 10:30",
        location: "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh & c\xE1c \u0111i\u1EC3m tr\u01B0\u1EDDng l\u1EBB",
        participants: "T\u1ED5 V\u0103n ph\xF2ng, Y t\u1EBF h\u1ECDc \u0111\u01B0\u1EDDng",
        hostName: "B\xF9i Thanh T\xE2m",
        assigneeName: "B\xF9i Thanh T\xE2m",
        assigneeUserId: "u-vp",
        workStatus: "Ch\u1EDD x\u1EED l\xFD",
        note: "\u0110ang t\u1ED5ng h\u1EE3p bi\xEAn b\u1EA3n ki\u1EC3m tra t\u1EA1i \u0110i\u1EC3m tr\u01B0\u1EDDng s\u1ED1 3.",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "sch-6",
        title: "Duy\u1EC7t ma tr\u1EADn \u0111\u1EC1 v\xE0 \u0111\u1EC1 ki\u1EC3m tra \u0111\u1ECBnh k\u1EF3 cu\u1ED1i h\u1ECDc k\u1EF3 I c\xE1c kh\u1ED1i 1\u20135 theo Th\xF4ng t\u01B0 27",
        scheduleType: "L\u1ECBch c\xF4ng t\xE1c tu\u1EA7n",
        weekNumber: 17,
        weekLabel: "Tu\u1EA7n 17 (21/12/2026 \u2013 27/12/2026)",
        weekStartDate: "2026-12-21",
        weekEndDate: "2026-12-27",
        date: "2026-12-23",
        session: "Chi\u1EC1u",
        timeRange: "14:00 \u2013 16:30",
        location: "Ph\xF2ng Chuy\xEAn m\xF4n",
        participants: "PHT Chuy\xEAn m\xF4n & 5 T\u1ED5 tr\u01B0\u1EDFng CM",
        hostName: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
        assigneeName: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
        assigneeUserId: "u-vp1",
        workStatus: "Ch\u1EDD x\u1EED l\xFD",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "sch-2",
        title: "Sinh ho\u1EA1t chuy\xEAn \u0111\u1EC1 d\u1EA1y h\u1ECDc m\xF4n Ti\u1EBFng Vi\u1EC7t l\u1EDBp 1 theo Ch\u01B0\u01A1ng tr\xECnh GDPT 2018",
        scheduleType: "L\u1ECBch chuy\xEAn m\xF4n",
        weekNumber: 17,
        weekLabel: "Tu\u1EA7n 17 (21/12/2026 \u2013 27/12/2026)",
        weekStartDate: "2026-12-21",
        weekEndDate: "2026-12-27",
        date: "2026-12-24",
        session: "Chi\u1EC1u",
        timeRange: "14:00 \u2013 16:30",
        location: "Ph\xF2ng 1A",
        participants: "T\u1ED5 Chuy\xEAn m\xF4n 1 & BGH",
        hostName: "L\xEA Th\u1ECB Thu H\xE0",
        assigneeName: "L\xEA Th\u1ECB Thu H\xE0",
        assigneeUserId: "u-t1",
        workStatus: "Ch\u01B0a x\u1EED l\xFD",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "sch-7",
        title: "N\u1ED9p b\xE1o c\xE1o th\u1ED1ng k\xEA chuy\xEAn c\u1EA7n v\xE0 ki\u1EC3m k\xEA thi\u1EBFt b\u1ECB d\u1EA1y h\u1ECDc cu\u1ED1i tu\u1EA7n 17",
        scheduleType: "L\u1ECBch c\xF4ng t\xE1c tu\u1EA7n",
        weekNumber: 17,
        weekLabel: "Tu\u1EA7n 17 (21/12/2026 \u2013 27/12/2026)",
        weekStartDate: "2026-12-21",
        weekEndDate: "2026-12-27",
        date: "2026-12-25",
        session: "Chi\u1EC1u",
        timeRange: "15:00 \u2013 16:30",
        location: "V\u0103n ph\xF2ng nh\xE0 tr\u01B0\u1EDDng",
        participants: "T\u1ED5 V\u0103n ph\xF2ng, Thi\u1EBFt b\u1ECB",
        hostName: "Tr\u01B0\u01A1ng Th\u1ECB Kim Chi",
        assigneeName: "Tr\u01B0\u01A1ng Th\u1ECB Kim Chi",
        assigneeUserId: "u-nv1",
        workStatus: "Ch\u01B0a x\u1EED l\xFD",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "sch-3",
        title: "H\u1ECDp Ban ch\u1EA5p h\xE0nh \u0110\u1EA3ng b\u1ED9 tri\u1EC3n khai ngh\u1ECB quy\u1EBFt th\xE1ng 01/2027",
        scheduleType: "L\u1ECBch sinh ho\u1EA1t \u0110\u1EA3ng",
        weekNumber: 18,
        weekLabel: "Tu\u1EA7n 18 (28/12/2026 \u2013 03/01/2027)",
        weekStartDate: "2026-12-28",
        weekEndDate: "2027-01-03",
        date: "2026-12-29",
        session: "Chi\u1EC1u",
        timeRange: "15:30 \u2013 17:00",
        location: "Ph\xF2ng h\u1ECDp \u0110\u1EA3ng \u1EE7y",
        participants: "\u0110\u1EA3ng \u1EE7y & B\xED th\u01B0 c\xE1c Chi b\u1ED9",
        hostName: "Nguy\u1EC5n Trung L\u1EADp",
        assigneeName: "Nguy\u1EC5n Trung L\u1EADp",
        assigneeUserId: "u-admin",
        workStatus: "Ch\u01B0a x\u1EED l\xFD",
        isPartyOnly: true,
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "sch-4",
        title: "H\u1ED9i thi H\xF9ng bi\u1EC7n Ti\u1EBFng Anh v\xE0 Tr\u01B0ng b\xE0y s\u1EA3n ph\u1EA9m STEM c\u1EA5p tr\u01B0\u1EDDng",
        scheduleType: "L\u1ECBch ngo\u1EA1i kh\xF3a",
        weekNumber: 18,
        weekLabel: "Tu\u1EA7n 18 (28/12/2026 \u2013 03/01/2027)",
        weekStartDate: "2026-12-28",
        weekEndDate: "2027-01-03",
        date: "2026-12-30",
        session: "S\xE1ng",
        timeRange: "07:30 \u2013 10:30",
        location: "S\xE2n tr\u01B0\u1EDDng ch\xEDnh",
        participants: "To\xE0n th\u1EC3 GV v\xE0 HS kh\u1ED1i 3\u20135",
        hostName: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
        assigneeName: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
        assigneeUserId: "u-vp1",
        workStatus: "Ch\u01B0a x\u1EED l\xFD",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      }
    ],
    activityPhotos: [
      {
        id: "pho-1",
        title: "L\u1EC5 khai gi\u1EA3ng n\u0103m h\u1ECDc 2026 \u2013 2027",
        category: "Nh\xE0 tr\u01B0\u1EDDng",
        imageUrl: "/assets/school/activity-khai-giang.jpg",
        description: "Kh\xF4ng kh\xED t\u01B0ng b\u1EEBng ng\xE0y h\u1ED9i to\xE0n d\xE2n \u0111\u01B0a tr\u1EBB \u0111\u1EBFn tr\u01B0\u1EDDng v\xE0 ch\xE0o \u0111\xF3n h\u1ECDc sinh l\u1EDBp 1 t\u1EA1i \u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n.",
        eventDate: "2026-09-05",
        views: 428,
        uploadedByName: "Nguy\u1EC5n Trung L\u1EADp",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin",
        createdAt: "2026-09-05T09:30:00.000Z"
      },
      {
        id: "pho-2",
        title: "Ho\u1EA1t \u0111\u1ED9ng tr\u1EA3i nghi\u1EC7m STEM",
        category: "Chuy\xEAn m\xF4n",
        imageUrl: "/assets/school/activity-stem.jpg",
        description: "H\u1ECDc sinh c\xE1c kh\u1ED1i l\u1EDBp h\xE0o h\u1EE9ng tham gia ho\u1EA1t \u0111\u1ED9ng gi\xE1o d\u1EE5c STEM, s\xE1ng t\u1EA1o m\xF4 h\xECnh khoa h\u1ECDc v\xE0 l\xE0m vi\u1EC7c nh\xF3m ngay t\u1EA1i s\xE2n tr\u01B0\u1EDDng.",
        eventDate: "2026-12-15",
        views: 316,
        uploadedByName: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-vp1",
        createdAt: "2026-12-15T14:20:00.000Z"
      },
      {
        id: "pho-3",
        title: "Gi\u1EDD h\u1ECDc Tin h\u1ECDc l\u1EDBp 5",
        category: "Chuy\xEAn m\xF4n",
        imageUrl: "/assets/school/activity-tinhoc.jpg",
        description: "Ti\u1EBFt th\u1EF1c h\xE0nh \u1EE9ng d\u1EE5ng c\xF4ng ngh\u1EC7 th\xF4ng tin v\xE0 k\u1EF9 n\u0103ng s\u1ED1 t\u1EA1i Ph\xF2ng Tin h\u1ECDc \u0111\u1EA1t chu\u1EA9n c\u1EE7a Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n.",
        eventDate: "2026-12-18",
        views: 284,
        uploadedByName: "Nguy\u1EC5n Minh Qu\xE2n",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-vp1",
        createdAt: "2026-12-18T10:10:00.000Z"
      },
      {
        id: "pho-4",
        title: "To\xE0n c\u1EA3nh khu\xF4n vi\xEAn xanh \u2013 s\u1EA1ch \u2013 \u0111\u1EB9p Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n",
        category: "Nh\xE0 tr\u01B0\u1EDDng",
        imageUrl: "/assets/school/campus-aerial.jpg",
        description: "G\xF3c nh\xECn to\xE0n c\u1EA3nh t\u1EEB tr\xEAn cao khu ph\xF2ng h\u1ECDc, s\xE2n b\xF3ng mini v\xE0 khu\xF4n vi\xEAn r\u1EE3p b\xF3ng c\xE2y xanh t\u1EA1i \u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh.",
        eventDate: "2026-08-25",
        views: 512,
        uploadedByName: "B\xF9i Thanh T\xE2m",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-vp",
        createdAt: "2026-11-20T08:00:00.000Z"
      }
    ],
    announcements: [
      {
        id: "ann-cm-1",
        code: "TB-CM-2026-18",
        category: "professional",
        title: "K\u1EBF ho\u1EA1ch ki\u1EC3m tra cu\u1ED1i h\u1ECDc k\u1EF3 I v\xE0 thao gi\u1EA3ng chuy\xEAn \u0111\u1EC1 th\xE1ng 12",
        summary: "Tri\u1EC3n khai ra \u0111\u1EC1 ki\u1EC3m tra theo Th\xF4ng t\u01B0 27 cho c\xE1c kh\u1ED1i 1\u20135, ho\xE0n th\xE0nh n\u1ED9p ma tr\u1EADn \u0111\u1EC1 tr\u01B0\u1EDBc ng\xE0y 25/12/2026 v\xE0 t\u1ED5 ch\u1EE9c d\u1EF1 gi\u1EDD chuy\xEAn \u0111\u1EC1 t\u1EA1i T\u1ED5 1, T\u1ED5 4.",
        content: "Th\u1EF1c hi\u1EC7n K\u1EBF ho\u1EA1ch gi\xE1o d\u1EE5c n\u0103m h\u1ECDc 2026\u20132027 c\u1EE7a Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n, Ban gi\xE1m hi\u1EC7u \u0111\u1EC1 ngh\u1ECB c\xE1c T\u1ED5 chuy\xEAn m\xF4n 1\u20135 tri\u1EC3n khai:\n1. Ho\xE0n thi\u1EC7n ma tr\u1EADn \u0111\u1EC1 v\xE0 \u0111\u1EC1 ki\u1EC3m tra cu\u1ED1i h\u1ECDc k\u1EF3 I \u0111\xFAng chu\u1EA9n ki\u1EBFn th\u1EE9c, k\u1EF9 n\u0103ng theo Th\xF4ng t\u01B0 27/2020/TT-BGD\u0110T.\n2. N\u1ED9p h\u1ED3 s\u01A1 \u0111\u1EC1 ki\u1EC3m tra v\u1EC1 Ph\xF3 Hi\u1EC7u tr\u01B0\u1EDFng chuy\xEAn m\xF4n duy\u1EC7t tr\u01B0\u1EDBc 16h00 ng\xE0y 25/12/2026.\n3. T\u1ED5 ch\u1EE9c d\u1EF1 gi\u1EDD chuy\xEAn \u0111\u1EC1 \u0111\u1ED5i m\u1EDBi ph\u01B0\u01A1ng ph\xE1p d\u1EA1y h\u1ECDc v\xE0 \u1EE9ng d\u1EE5ng c\xF4ng c\u1EE5 AI h\u1ED7 tr\u1EE3 h\u1ECDc li\u1EC7u s\u1ED1.\n\u0110\u1EC1 ngh\u1ECB to\xE0n th\u1EC3 gi\xE1o vi\xEAn \u0111\u1ECDc k\u1EF9 v\xE0 t\xEDch x\xE1c nh\u1EADn \u0111\xE3 \u0111\u1ECDc tr\xEAn h\u1EC7 th\u1ED1ng.",
        documentNumber: "42/KH-THHN",
        issuedDate: "2026-12-18",
        issuingAgency: "Ban gi\xE1m hi\u1EC7u \u2013 B\u1ED9 ph\u1EADn Chuy\xEAn m\xF4n",
        actionRequirements: "C\xE1c t\u1ED5 chuy\xEAn m\xF4n n\u1ED9p ma tr\u1EADn \u0111\u1EC1 tr\u01B0\u1EDBc 25/12/2026; GVCN th\xF4ng b\xE1o l\u1ECBch \xF4n t\u1EADp cho ph\u1EE5 huynh.",
        targetScope: `To\xE0n th\u1EC3 CBGVNV (${allUserIds.length} t\xE0i kho\u1EA3n)`,
        recipientUserIds: allUserIds,
        priority: "Cao",
        confirmDeadline: "2026-12-23",
        version: 1,
        versions: [
          {
            version: 1,
            title: "K\u1EBF ho\u1EA1ch ki\u1EC3m tra cu\u1ED1i h\u1ECDc k\u1EF3 I v\xE0 thao gi\u1EA3ng chuy\xEAn \u0111\u1EC1 th\xE1ng 12",
            summary: "Phi\xEAn b\u1EA3n ban h\xE0nh ban \u0111\u1EA7u ng\xE0y 18/12/2026.",
            content: "Phi\xEAn b\u1EA3n g\u1ED1c.",
            updatedBy: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
            updatedAt: "2026-12-18T08:00:00.000Z",
            changeNote: "Ph\xE1t h\xE0nh l\u1EA7n \u0111\u1EA7u"
          }
        ],
        authorName: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
        authorDepartment: "Ban gi\xE1m hi\u1EC7u",
        sourceFileName: "42_KH_THHN_KiemTraHK1.pdf",
        status: "published",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        createdBy: "u-vp1",
        createdAt: "2026-12-18T08:00:00.000Z"
      },
      {
        id: "ann-dg-1",
        code: "TB-DB-2026-12",
        category: "party",
        title: "Tri\u1EC7u t\u1EADp sinh ho\u1EA1t \u0110\u1EA3ng b\u1ED9 \u0111\u1ECBnh k\u1EF3 th\xE1ng 12 v\xE0 t\u1ED5ng k\u1EBFt c\xF4ng t\xE1c \u0110\u1EA3ng n\u0103m 2026",
        summary: "\u0110\u1EA3ng \u1EE7y Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n tri\u1EC7u t\u1EADp to\xE0n th\u1EC3 \u0111\u1EA3ng vi\xEAn 03 chi b\u1ED9 tr\u1EF1c thu\u1ED9c tham d\u1EF1 h\u1ED9i ngh\u1ECB t\u1ED5ng k\u1EBFt n\u0103m 2026 v\xE0 th\xF4ng qua Ngh\u1ECB quy\u1EBFt qu\xFD I/2027.",
        content: "C\u0103n c\u1EE9 Ch\u01B0\u01A1ng tr\xECnh c\xF4ng t\xE1c n\u0103m 2026 c\u1EE7a \u0110\u1EA3ng b\u1ED9 Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n:\n1. Th\u1EDDi gian: 15h30 ng\xE0y 29/12/2026 t\u1EA1i Ph\xF2ng h\u1ECDp \u0110\u1EA3ng \u1EE7y (\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh).\n2. Th\xE0nh ph\u1EA7n: To\xE0n th\u1EC3 \u0111\u1EA3ng vi\xEAn thu\u1ED9c Chi b\u1ED9 1, Chi b\u1ED9 2, Chi b\u1ED9 3.\n3. N\u1ED9i dung: Th\xF4ng qua b\xE1o c\xE1o t\u1ED5ng k\u1EBFt c\xF4ng t\xE1c x\xE2y d\u1EF1ng \u0110\u1EA3ng n\u0103m 2026; c\xF4ng b\u1ED1 k\u1EBFt qu\u1EA3 \u0111\xE1nh gi\xE1, x\u1EBFp lo\u1EA1i \u0111\u1EA3ng vi\xEAn v\xE0 tri\u1EC3n khai Ngh\u1ECB quy\u1EBFt nhi\u1EC7m v\u1EE5 tr\u1ECDng t\xE2m qu\xFD I/2027.\nL\u01B0u \xFD: \u0110\xE2y l\xE0 th\xF4ng b\xE1o n\u1ED9i b\u1ED9 \u0110\u1EA3ng b\u1ED9, ch\u1EC9 hi\u1EC3n th\u1ECB v\u1EDBi t\xE0i kho\u1EA3n \u0111\u1EA3ng vi\xEAn \u0111\u01B0\u1EE3c ph\xE2n quy\u1EC1n.",
        documentNumber: "15-TB/\u0110U",
        issuedDate: "2026-12-19",
        issuingAgency: "\u0110\u1EA3ng \u1EE7y Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n",
        actionRequirements: "C\xE1c B\xED th\u01B0 chi b\u1ED9 chu\u1EA9n b\u1ECB b\xE1o c\xE1o tham lu\u1EADn; to\xE0n th\u1EC3 \u0111\u1EA3ng vi\xEAn x\xE1c nh\u1EADn \u0111\xE3 \u0111\u1ECDc tr\u01B0\u1EDBc 24/12/2026.",
        targetScope: `To\xE0n th\u1EC3 \u0110\u1EA3ng vi\xEAn \u0110\u1EA3ng b\u1ED9 (${partyUserIds.length} t\xE0i kho\u1EA3n)`,
        recipientUserIds: partyUserIds,
        priority: "Kh\u1EA9n",
        confirmDeadline: "2026-12-24",
        version: 1,
        versions: [
          {
            version: 1,
            title: "Tri\u1EC7u t\u1EADp sinh ho\u1EA1t \u0110\u1EA3ng b\u1ED9 \u0111\u1ECBnh k\u1EF3 th\xE1ng 12 v\xE0 t\u1ED5ng k\u1EBFt c\xF4ng t\xE1c \u0110\u1EA3ng n\u0103m 2026",
            summary: "Phi\xEAn b\u1EA3n ban h\xE0nh ban \u0111\u1EA7u.",
            content: "Phi\xEAn b\u1EA3n g\u1ED1c.",
            updatedBy: "Nguy\u1EC5n Trung L\u1EADp",
            updatedAt: "2026-12-19T07:45:00.000Z",
            changeNote: "Ph\xE1t h\xE0nh l\u1EA7n \u0111\u1EA7u"
          }
        ],
        authorName: "Nguy\u1EC5n Trung L\u1EADp",
        authorDepartment: "\u0110\u1EA3ng \u1EE7y nh\xE0 tr\u01B0\u1EDDng",
        sourceFileName: "15_TB_DU_TongKetDang2026.pdf",
        status: "published",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        createdBy: "u-admin",
        createdAt: "2026-12-19T07:45:00.000Z"
      },
      {
        id: "ann-nt-1",
        code: "TB-NT-2026-24",
        category: "school",
        title: "L\u1ECBch c\xF4ng t\xE1c tu\u1EA7n 17 v\xE0 k\u1EBF ho\u1EA1ch t\u1ED5 ch\u1EE9c Ng\xE0y h\u1ED9i STEM c\u1EA5p tr\u01B0\u1EDDng",
        summary: "Th\xF4ng b\xE1o l\u1ECBch tr\u1EF1c ban, l\u1ECBch h\u1ECDp h\u1ED9i \u0111\u1ED3ng s\u01B0 ph\u1EA1m tu\u1EA7n 17 v\xE0 ph\xE2n c\xF4ng chu\u1EA9n b\u1ECB Ng\xE0y h\u1ED9i STEM \u2013 H\xF9ng bi\u1EC7n Ti\u1EBFng Anh t\u1EA1i \u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh.",
        content: "Hi\u1EC7u tr\u01B0\u1EDFng Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n th\xF4ng b\xE1o \u0111\u1EBFn to\xE0n th\u1EC3 c\xE1n b\u1ED9, gi\xE1o vi\xEAn, nh\xE2n vi\xEAn:\n1. Th\u1EF1c hi\u1EC7n nghi\xEAm t\xFAc l\u1ECBch c\xF4ng t\xE1c tu\u1EA7n 17 t\u1EA1i 05 \u0111i\u1EC3m tr\u01B0\u1EDDng.\n2. T\u1ED5 V\u0103n ph\xF2ng ho\xE0n t\u1EA5t ki\u1EC3m tra h\u1EC7 th\u1ED1ng \xE2m thanh, \u0111i\u1EC7n n\u01B0\u1EDBc v\xE0 an to\xE0n c\u1ED5ng tr\u01B0\u1EDDng.\n3. C\xE1c kh\u1ED1i l\u1EDBp 3\u20135 \u0111\u0103ng k\xFD danh m\u1EE5c s\u1EA3n ph\u1EA9m STEM tr\u01B0ng b\xE0y tr\u01B0\u1EDBc ng\xE0y 26/12/2026.\n\u0110\u1EC1 ngh\u1ECB to\xE0n th\u1EC3 CBGVNV t\xEDch x\xE1c nh\u1EADn \u0111\xE3 \u0111\u1ECDc \u0111\u1EC3 nh\xE0 tr\u01B0\u1EDDng t\u1ED5ng h\u1EE3p.",
        documentNumber: "45/TB-THHN",
        issuedDate: "2026-12-20",
        issuingAgency: "Hi\u1EC7u tr\u01B0\u1EDFng Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n",
        actionRequirements: "T\u1ED5 V\u0103n ph\xF2ng r\xE0 so\xE1t CSVC; c\xE1c l\u1EDBp n\u1ED9p danh s\xE1ch s\u1EA3n ph\u1EA9m STEM tr\u01B0\u1EDBc 26/12.",
        targetScope: `To\xE0n th\u1EC3 CBGVNV (${allUserIds.length} t\xE0i kho\u1EA3n)`,
        recipientUserIds: allUserIds,
        priority: "B\xECnh th\u01B0\u1EDDng",
        confirmDeadline: "2026-12-24",
        version: 1,
        versions: [
          {
            version: 1,
            title: "L\u1ECBch c\xF4ng t\xE1c tu\u1EA7n 17 v\xE0 k\u1EBF ho\u1EA1ch t\u1ED5 ch\u1EE9c Ng\xE0y h\u1ED9i STEM c\u1EA5p tr\u01B0\u1EDDng",
            summary: "Phi\xEAn b\u1EA3n ban h\xE0nh ban \u0111\u1EA7u.",
            content: "Phi\xEAn b\u1EA3n g\u1ED1c.",
            updatedBy: "Nguy\u1EC5n Trung L\u1EADp",
            updatedAt: "2026-12-20T09:00:00.000Z",
            changeNote: "Ph\xE1t h\xE0nh l\u1EA7n \u0111\u1EA7u"
          }
        ],
        authorName: "Nguy\u1EC5n Trung L\u1EADp",
        authorDepartment: "Ban gi\xE1m hi\u1EC7u",
        sourceFileName: "45_TB_THHN_LichTuan17.docx",
        status: "published",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        createdBy: "u-admin",
        createdAt: "2026-12-20T09:00:00.000Z"
      },
      {
        id: "ann-nt-2",
        code: "TB-NT-2026-25",
        category: "school",
        title: "Th\xF4ng b\xE1o ki\u1EC3m k\xEA c\u01A1 s\u1EDF v\u1EADt ch\u1EA5t, thi\u1EBFt b\u1ECB d\u1EA1y h\u1ECDc cu\u1ED1i h\u1ECDc k\u1EF3 I t\u1EA1i 05 \u0111i\u1EC3m tr\u01B0\u1EDDng",
        summary: "Ban gi\xE1m hi\u1EC7u ph\u1ED1i h\u1EE3p T\u1ED5 V\u0103n ph\xF2ng v\xE0 GVCN t\u1ED5 ch\u1EE9c r\xE0 so\xE1t, ki\u1EC3m k\xEA t\xE0i s\u1EA3n, b\xE0n gh\u1EBF, m\xE1y chi\u1EBFu, thi\u1EBFt b\u1ECB t\u1EA1i \u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh v\xE0 04 \u0111i\u1EC3m l\u1EBB.",
        content: "Nh\xE0 tr\u01B0\u1EDDng th\xF4ng b\xE1o k\u1EBF ho\u1EA1ch ki\u1EC3m k\xEA c\u01A1 s\u1EDF v\u1EADt ch\u1EA5t cu\u1ED1i h\u1ECDc k\u1EF3 I n\u0103m h\u1ECDc 2026\u20132027:\n1. Th\u1EDDi gian th\u1EF1c hi\u1EC7n: T\u1EEB 23/12/2026 \u0111\u1EBFn 26/12/2026.\n2. Th\xE0nh ph\u1EA7n: Ban gi\xE1m hi\u1EC7u, K\u1EBF to\xE1n \u2013 Thi\u1EBFt b\u1ECB v\xE0 to\xE0n th\u1EC3 GVCN c\xE1c l\u1EDBp.\n3. N\u1ED9i dung: B\xE1o c\xE1o t\xECnh tr\u1EA1ng thi\u1EBFt b\u1ECB h\u01B0 h\u1ECFng, c\u1EA7n b\u1EA3o tr\xEC \u0111\u1EC3 k\u1ECBp th\u1EDDi s\u1EEDa ch\u1EEFa ph\u1EE5c v\u1EE5 h\u1ECDc k\u1EF3 II.\n\u0110\u1EC1 ngh\u1ECB CBGVNV ph\u1ED1i h\u1EE3p th\u1EF1c hi\u1EC7n \u0111\xFAng ti\u1EBFn \u0111\u1ED9.",
        documentNumber: "47/TB-THHN",
        issuedDate: "2026-12-21",
        issuingAgency: "Ban gi\xE1m hi\u1EC7u Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n",
        actionRequirements: "GVCN c\u1EADp nh\u1EADt phi\u1EBFu ki\u1EC3m k\xEA ph\xF2ng h\u1ECDc tr\u01B0\u1EDBc 16h00 ng\xE0y 26/12/2026.",
        targetScope: `To\xE0n th\u1EC3 CBGVNV (${allUserIds.length} t\xE0i kho\u1EA3n)`,
        recipientUserIds: allUserIds,
        priority: "Cao",
        confirmDeadline: "2026-12-25",
        version: 1,
        versions: [
          {
            version: 1,
            title: "Th\xF4ng b\xE1o ki\u1EC3m k\xEA c\u01A1 s\u1EDF v\u1EADt ch\u1EA5t, thi\u1EBFt b\u1ECB d\u1EA1y h\u1ECDc cu\u1ED1i h\u1ECDc k\u1EF3 I t\u1EA1i 05 \u0111i\u1EC3m tr\u01B0\u1EDDng",
            summary: "Phi\xEAn b\u1EA3n ban h\xE0nh ban \u0111\u1EA7u.",
            content: "Phi\xEAn b\u1EA3n g\u1ED1c.",
            updatedBy: "Nguy\u1EC5n Trung L\u1EADp",
            updatedAt: "2026-12-21T07:45:00.000Z",
            changeNote: "Ph\xE1t h\xE0nh l\u1EA7n \u0111\u1EA7u"
          }
        ],
        authorName: "Nguy\u1EC5n Trung L\u1EADp",
        authorDepartment: "Ban gi\xE1m hi\u1EC7u",
        sourceFileName: "47_TB_THHN_KiemKeCSVC.pdf",
        status: "published",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        createdBy: "u-admin",
        createdAt: "2026-12-21T07:45:00.000Z"
      },
      {
        id: "ann-cm-2",
        code: "TB-CM-2026-19",
        category: "professional",
        title: "L\u1ECBch sinh ho\u1EA1t chuy\xEAn m\xF4n theo nghi\xEAn c\u1EE9u b\xE0i h\u1ECDc v\xE0 d\u1EF1 gi\u1EDD T\u1ED5 1 \u2013 T\u1ED5 4",
        summary: "Tri\u1EC3n khai ti\u1EBFt d\u1EA1y minh h\u1ECDa t\xEDch h\u1EE3p STEM v\xE0 \u1EE9ng d\u1EE5ng h\u1ECDc li\u1EC7u s\u1ED1 m\xF4n Ti\u1EBFng Vi\u1EC7t l\u1EDBp 1 v\xE0 Tin h\u1ECDc l\u1EDBp 4 trong tu\u1EA7n 17.",
        content: "B\u1ED9 ph\u1EADn Chuy\xEAn m\xF4n Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n th\xF4ng b\xE1o l\u1ECBch sinh ho\u1EA1t chuy\xEAn m\xF4n tu\u1EA7n 17:\n1. T\u1ED5 Chuy\xEAn m\xF4n 1: D\u1EF1 gi\u1EDD minh h\u1ECDa m\xF4n Ti\u1EBFng Vi\u1EC7t l\u1EDBp 1A v\xE0o chi\u1EC1u th\u1EE9 Ba (22/12/2026).\n2. T\u1ED5 Chuy\xEAn m\xF4n 4: D\u1EF1 gi\u1EDD chuy\xEAn \u0111\u1EC1 Tin h\u1ECDc \u2013 C\xF4ng ngh\u1EC7 l\u1EDBp 4A v\xE0o chi\u1EC1u th\u1EE9 N\u0103m (24/12/2026).\n3. C\xE1c t\u1ED5 tr\u01B0\u1EDFng t\u1ED5ng h\u1EE3p bi\xEAn b\u1EA3n r\xFAt kinh nghi\u1EC7m n\u1ED9p tr\xEAn ph\xE2n h\u1EC7 T\u1ED5 chuy\xEAn m\xF4n.",
        documentNumber: "44/KH-CM",
        issuedDate: "2026-12-20",
        issuingAgency: "B\u1ED9 ph\u1EADn Chuy\xEAn m\xF4n \u2013 Tr\u01B0\u1EDDng TH Ho\xE0i Nh\u01A1n",
        actionRequirements: "Gi\xE1o vi\xEAn tham gia d\u1EF1 gi\u1EDD \u0111\u1EA7y \u0111\u1EE7 v\xE0 \u0111\xF3ng g\xF3p \xFD ki\u1EBFn ph\xE2n t\xEDch b\xE0i h\u1ECDc.",
        targetScope: `To\xE0n th\u1EC3 CBGVNV (${allUserIds.length} t\xE0i kho\u1EA3n)`,
        recipientUserIds: allUserIds,
        priority: "B\xECnh th\u01B0\u1EDDng",
        confirmDeadline: "2026-12-24",
        version: 1,
        versions: [
          {
            version: 1,
            title: "L\u1ECBch sinh ho\u1EA1t chuy\xEAn m\xF4n theo nghi\xEAn c\u1EE9u b\xE0i h\u1ECDc v\xE0 d\u1EF1 gi\u1EDD T\u1ED5 1 \u2013 T\u1ED5 4",
            summary: "Phi\xEAn b\u1EA3n ban h\xE0nh ban \u0111\u1EA7u.",
            content: "Phi\xEAn b\u1EA3n g\u1ED1c.",
            updatedBy: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
            updatedAt: "2026-12-20T10:00:00.000Z",
            changeNote: "Ph\xE1t h\xE0nh l\u1EA7n \u0111\u1EA7u"
          }
        ],
        authorName: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
        authorDepartment: "B\u1ED9 ph\u1EADn Chuy\xEAn m\xF4n",
        sourceFileName: "44_KH_CM_SinhHoatChuyenMon.pdf",
        status: "published",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        createdBy: "u-vp1",
        createdAt: "2026-12-20T10:00:00.000Z"
      },
      {
        id: "ann-dg-2",
        code: "TB-DB-2026-13",
        category: "party",
        title: "H\u01B0\u1EDBng d\u1EABn sinh ho\u1EA1t chuy\xEAn \u0111\u1EC1 Chi b\u1ED9 th\xE1ng 12: H\u1ECDc t\u1EADp v\xE0 l\xE0m theo t\u01B0 t\u01B0\u1EDFng, \u0111\u1EA1o \u0111\u1EE9c, phong c\xE1ch H\u1ED3 Ch\xED Minh",
        summary: "C\xE1c Chi b\u1ED9 1, 2, 3 t\u1ED5 ch\u1EE9c sinh ho\u1EA1t chuy\xEAn \u0111\u1EC1 qu\xFD IV/2026 v\xE0 ho\xE0n thi\u1EC7n b\u1EA3n cam k\u1EBFt tu d\u01B0\u1EE1ng, r\xE8n luy\u1EC7n c\u1EE7a \u0111\u1EA3ng vi\xEAn.",
        content: "\u0110\u1EA3ng \u1EE7y Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n h\u01B0\u1EDBng d\u1EABn n\u1ED9i dung sinh ho\u1EA1t chuy\xEAn \u0111\u1EC1 t\u1EA1i c\xE1c Chi b\u1ED9 tr\u1EF1c thu\u1ED9c:\n1. Ch\u1EE7 \u0111\u1EC1: N\xEAu g\u01B0\u01A1ng tr\xE1ch nhi\u1EC7m s\u01B0 ph\u1EA1m, t\u1EADn t\u1EE5y v\xEC h\u1ECDc sinh th\xE2n y\xEAu.\n2. C\xE1c Chi b\u1ED9 ho\xE0n th\xE0nh sinh ho\u1EA1t tr\u01B0\u1EDBc ng\xE0y 27/12/2026 v\xE0 g\u1EEDi bi\xEAn b\u1EA3n v\u1EC1 \u0110\u1EA3ng \u1EE7y.\n3. To\xE0n th\u1EC3 \u0111\u1EA3ng vi\xEAn \u0111\u0103ng nh\u1EADp ph\xE2n h\u1EC7 \u0110\u1EA3ng b\u1ED9 \u0111\u1EC3 theo d\xF5i t\xE0i li\u1EC7u v\xE0 x\xE1c nh\u1EADn \u0111\xE3 \u0111\u1ECDc.",
        documentNumber: "16-HD/\u0110U",
        issuedDate: "2026-12-20",
        issuingAgency: "\u0110\u1EA3ng \u1EE7y Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n",
        actionRequirements: "B\xED th\u01B0 c\xE1c chi b\u1ED9 tri\u1EC3n khai sinh ho\u1EA1t chuy\xEAn \u0111\u1EC1 tr\u01B0\u1EDBc 27/12/2026.",
        targetScope: `To\xE0n th\u1EC3 \u0110\u1EA3ng vi\xEAn \u0110\u1EA3ng b\u1ED9 (${partyUserIds.length} t\xE0i kho\u1EA3n)`,
        recipientUserIds: partyUserIds,
        priority: "Cao",
        confirmDeadline: "2026-12-26",
        version: 1,
        versions: [
          {
            version: 1,
            title: "H\u01B0\u1EDBng d\u1EABn sinh ho\u1EA1t chuy\xEAn \u0111\u1EC1 Chi b\u1ED9 th\xE1ng 12: H\u1ECDc t\u1EADp v\xE0 l\xE0m theo t\u01B0 t\u01B0\u1EDFng, \u0111\u1EA1o \u0111\u1EE9c, phong c\xE1ch H\u1ED3 Ch\xED Minh",
            summary: "Phi\xEAn b\u1EA3n ban h\xE0nh ban \u0111\u1EA7u.",
            content: "Phi\xEAn b\u1EA3n g\u1ED1c.",
            updatedBy: "Nguy\u1EC5n Trung L\u1EADp",
            updatedAt: "2026-12-20T14:30:00.000Z",
            changeNote: "Ph\xE1t h\xE0nh l\u1EA7n \u0111\u1EA7u"
          }
        ],
        authorName: "Nguy\u1EC5n Trung L\u1EADp",
        authorDepartment: "\u0110\u1EA3ng \u1EE7y nh\xE0 tr\u01B0\u1EDDng",
        sourceFileName: "16_HD_DU_SinhHoatChuyenDe.pdf",
        status: "published",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        createdBy: "u-admin",
        createdAt: "2026-12-20T14:30:00.000Z"
      },
      {
        id: "ann-ct-1",
        code: "VB-CT-2026-09",
        category: "directive",
        title: "C\xF4ng v\u0103n s\u1ED1 2456/SGD\u0110T-GDTH c\u1EE7a S\u1EDF GD&\u0110T Gia Lai v\u1EC1 ki\u1EC3m tra cu\u1ED1i h\u1ECDc k\u1EF3 I",
        summary: "S\u1EDF GD&\u0110T Gia Lai h\u01B0\u1EDBng d\u1EABn quy tr\xECnh ra \u0111\u1EC1, coi ki\u1EC3m tra, ch\u1EA5m b\xE0i v\xE0 b\xE1o c\xE1o ch\u1EA5t l\u01B0\u1EE3ng gi\xE1o d\u1EE5c ti\u1EC3u h\u1ECDc cu\u1ED1i h\u1ECDc k\u1EF3 I n\u0103m h\u1ECDc 2026\u20132027.",
        content: 'Tri\u1EC3n khai C\xF4ng v\u0103n s\u1ED1 2456/SGD\u0110T-GDTH ng\xE0y 12/12/2026 c\u1EE7a S\u1EDF Gi\xE1o d\u1EE5c v\xE0 \u0110\xE0o t\u1EA1o t\u1EC9nh Gia Lai v\u1EC1 vi\u1EC7c h\u01B0\u1EDBng d\u1EABn t\u1ED5 ch\u1EE9c ki\u1EC3m tra \u0111\u1ECBnh k\u1EF3 cu\u1ED1i h\u1ECDc k\u1EF3 I \u0111\u1ED1i v\u1EDBi c\u1EA5p Ti\u1EC3u h\u1ECDc:\n- \u0110\u1EA3m b\u1EA3o \u0111\xE1nh gi\xE1 \u0111\xFAng th\u1EF1c ch\u1EA5t, nh\u1EB9 nh\xE0ng, kh\xF4ng g\xE2y \xE1p l\u1EF1c cho h\u1ECDc sinh.\n- Th\u1EF1c hi\u1EC7n nghi\xEAm t\xFAc quy \u0111\u1ECBnh \u0111\xE1nh gi\xE1 h\u1ECDc sinh khuy\u1EBFt t\u1EADt h\xF2a nh\u1EADp.\n- B\xE1o c\xE1o k\u1EBFt qu\u1EA3 t\u1ED5ng h\u1EE3p v\u1EC1 S\u1EDF GD&\u0110T tr\u01B0\u1EDBc ng\xE0y 15/01/2027.\nGi\xE1o vi\xEAn nh\u1EA5n "Xem v\u0103n b\u1EA3n g\u1ED1c" ho\u1EB7c m\u1EDF ngu\u1ED3n S\u1EDF GD&\u0110T Gia Lai \u0111\u1EC3 xem to\xE0n v\u0103n.',
        documentNumber: "2456/SGD\u0110T-GDTH",
        issuedDate: "2026-12-12",
        issuingAgency: "S\u1EDF Gi\xE1o d\u1EE5c v\xE0 \u0110\xE0o t\u1EA1o t\u1EC9nh Gia Lai",
        actionRequirements: "To\xE0n th\u1EC3 GV nghi\xEAn c\u1EE9u k\u1EF9 h\u01B0\u1EDBng d\u1EABn ch\u1EA5m b\xE0i v\xE0 nh\u1EADp k\u1EBFt qu\u1EA3 \u0111\xE1nh gi\xE1 \u0111\xFAng h\u1EA1n.",
        targetScope: `To\xE0n th\u1EC3 CBGVNV (${allUserIds.length} t\xE0i kho\u1EA3n)`,
        recipientUserIds: allUserIds,
        priority: "Kh\u1EA9n",
        confirmDeadline: "2026-12-22",
        version: 1,
        versions: [
          {
            version: 1,
            title: "C\xF4ng v\u0103n s\u1ED1 2456/SGD\u0110T-GDTH c\u1EE7a S\u1EDF GD&\u0110T Gia Lai v\u1EC1 ki\u1EC3m tra cu\u1ED1i h\u1ECDc k\u1EF3 I",
            summary: "Ti\u1EBFp nh\u1EADn t\u1EEB S\u1EDF GD&\u0110T Gia Lai.",
            content: "Phi\xEAn b\u1EA3n g\u1ED1c.",
            updatedBy: "B\xF9i Thanh T\xE2m",
            updatedAt: "2026-12-14T10:30:00.000Z",
            changeNote: "Ti\u1EBFp nh\u1EADn v\xE0 ph\xE1t h\xE0nh"
          }
        ],
        authorName: "B\xF9i Thanh T\xE2m",
        authorDepartment: "T\u1ED5 V\u0103n ph\xF2ng",
        sourceFileName: "2456_SGDDT_GiaLai_GDTH.pdf",
        sourceUrl: "https://gialai.edu.vn/",
        status: "published",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        createdBy: "u-vp",
        createdAt: "2026-12-14T10:30:00.000Z"
      },
      {
        id: "ann-ct-2",
        code: "VB-CT-2026-10",
        category: "directive",
        title: "CV s\u1ED1 123/BGD\u0110T v\u1EC1 tri\u1EC3n khai nhi\u1EC7m v\u1EE5 chuy\u1EC3n \u0111\u1ED5i s\u1ED1 v\xE0 h\u1ECDc b\u1EA1 s\u1ED1 c\u1EA5p Ti\u1EC3u h\u1ECDc",
        summary: "B\u1ED9 GD&\u0110T h\u01B0\u1EDBng d\u1EABn tri\u1EC3n khai \u0111\u1ED3ng b\u1ED9 h\u1ECDc b\u1EA1 s\u1ED1, chu\u1EA9n h\xF3a c\u01A1 s\u1EDF d\u1EEF li\u1EC7u ng\xE0nh v\xE0 \u1EE9ng d\u1EE5ng AI an to\xE0n trong qu\u1EA3n tr\u1ECB tr\u01B0\u1EDDng ti\u1EC3u h\u1ECDc.",
        content: "Th\u1EF1c hi\u1EC7n C\xF4ng v\u0103n s\u1ED1 123/BGD\u0110T-GDTH c\u1EE7a B\u1ED9 Gi\xE1o d\u1EE5c v\xE0 \u0110\xE0o t\u1EA1o:\n1. Ho\xE0n t\u1EA5t r\xE0 so\xE1t, \u0111\u1ED1i kh\u1EDBp m\xE3 \u0111\u1ECBnh danh h\u1ECDc sinh tr\xEAn c\u01A1 s\u1EDF d\u1EEF li\u1EC7u ng\xE0nh.\n2. T\u1ED5 ch\u1EE9c t\u1EADp hu\u1EA5n gi\xE1o vi\xEAn s\u1EED d\u1EE5ng h\u1ECDc b\u1EA1 s\u1ED1 v\xE0 kho h\u1ECDc li\u1EC7u s\u1ED1 d\xF9ng chung.\n3. \u0110\u1EA3m b\u1EA3o an to\xE0n th\xF4ng tin c\xE1 nh\xE2n c\u1EE7a h\u1ECDc sinh, gi\xE1o vi\xEAn trong m\u1ECDi ho\u1EA1t \u0111\u1ED9ng chuy\u1EC3n \u0111\u1ED5i s\u1ED1.\n\u0110\u1EC1 ngh\u1ECB to\xE0n th\u1EC3 CBGVNV nghi\xEAn c\u1EE9u v\u0103n b\u1EA3n g\u1ED1c v\xE0 t\xEDch x\xE1c nh\u1EADn \u0111\xE3 \u0111\u1ECDc.",
        documentNumber: "123/BGD\u0110T-GDTH",
        issuedDate: "2026-12-19",
        issuingAgency: "B\u1ED9 GD&\u0110T",
        actionRequirements: "C\xE1c t\u1ED5 chuy\xEAn m\xF4n v\xE0 GVCN r\xE0 so\xE1t d\u1EEF li\u1EC7u l\u1EDBp h\u1ECDc tr\u01B0\u1EDBc 28/12/2026.",
        targetScope: `To\xE0n th\u1EC3 CBGVNV (${allUserIds.length} t\xE0i kho\u1EA3n)`,
        recipientUserIds: allUserIds,
        priority: "Cao",
        confirmDeadline: "2026-12-26",
        version: 1,
        versions: [
          {
            version: 1,
            title: "CV s\u1ED1 123/BGD\u0110T v\u1EC1 tri\u1EC3n khai nhi\u1EC7m v\u1EE5 chuy\u1EC3n \u0111\u1ED5i s\u1ED1 v\xE0 h\u1ECDc b\u1EA1 s\u1ED1 c\u1EA5p Ti\u1EC3u h\u1ECDc",
            summary: "Ti\u1EBFp nh\u1EADn t\u1EEB B\u1ED9 GD&\u0110T.",
            content: "Phi\xEAn b\u1EA3n g\u1ED1c.",
            updatedBy: "B\xF9i Thanh T\xE2m",
            updatedAt: "2026-12-19T09:15:00.000Z",
            changeNote: "Ti\u1EBFp nh\u1EADn v\xE0 ph\xE1t h\xE0nh"
          }
        ],
        authorName: "B\xF9i Thanh T\xE2m",
        authorDepartment: "T\u1ED5 V\u0103n ph\xF2ng",
        sourceFileName: "123_BGDDT_ChuyenDoiSo_TH.pdf",
        sourceUrl: "https://moet.gov.vn/",
        status: "published",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        createdBy: "u-vp",
        createdAt: "2026-12-19T09:15:00.000Z"
      },
      {
        id: "ann-ct-3",
        code: "VB-CT-2026-11",
        category: "directive",
        title: "CV s\u1ED1 789/UBND v\u1EC1 \u0111\u1EA3m b\u1EA3o ATGT c\u1ED5ng tr\u01B0\u1EDDng v\xE0 an ninh h\u1ECDc \u0111\u01B0\u1EDDng cu\u1ED1i n\u0103m",
        summary: "UBND t\u1EC9nh v\xE0 UBND Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n ch\u1EC9 \u0111\u1EA1o t\u0103ng c\u01B0\u1EDDng m\xF4 h\xECnh c\u1ED5ng tr\u01B0\u1EDDng an to\xE0n giao th\xF4ng, ph\xF2ng ch\u1ED1ng tai n\u1EA1n th\u01B0\u01A1ng t\xEDch cho h\u1ECDc sinh ti\u1EC3u h\u1ECDc.",
        content: "Tri\u1EC3n khai C\xF4ng v\u0103n s\u1ED1 789/UBND ng\xE0y 16/12/2026 v\u1EC1 c\xF4ng t\xE1c \u0111\u1EA3m b\u1EA3o an to\xE0n giao th\xF4ng c\u1ED5ng tr\u01B0\u1EDDng:\n- B\u1ED1 tr\xED ph\xE2n lu\u1ED3ng ph\u1EE5 huynh \u0111\u01B0a \u0111\xF3n h\u1ECDc sinh t\u1EA1i \u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh v\xE0 c\xE1c \u0111i\u1EC3m tr\u01B0\u1EDDng l\u1EBB.\n- L\u1ED3ng gh\xE9p tuy\xEAn truy\u1EC1n k\u1EF9 n\u0103ng \u0111\u1ED9i m\u0169 b\u1EA3o hi\u1EC3m \u0111\u1EA1t chu\u1EA9n trong ti\u1EBFt ch\xE0o c\u1EDD v\xE0 sinh ho\u1EA1t l\u1EDBp.\n- Ph\u1ED1i h\u1EE3p ch\u1EB7t ch\u1EBD v\u1EDBi C\xF4ng an Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n trong gi\u1EDD cao \u0111i\u1EC3m tan h\u1ECDc.",
        documentNumber: "789/UBND-VHXH",
        issuedDate: "2026-12-16",
        issuingAgency: "UBND t\u1EC9nh / Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n",
        actionRequirements: "GVCN tuy\xEAn truy\u1EC1n t\u1EDBi ph\u1EE5 huynh v\xE0 tr\u1EF1c c\u1ED5ng tr\u01B0\u1EDDng theo l\u1ECBch ph\xE2n c\xF4ng.",
        targetScope: `To\xE0n th\u1EC3 CBGVNV (${allUserIds.length} t\xE0i kho\u1EA3n)`,
        recipientUserIds: allUserIds,
        priority: "B\xECnh th\u01B0\u1EDDng",
        confirmDeadline: "2026-12-25",
        version: 1,
        versions: [
          {
            version: 1,
            title: "CV s\u1ED1 789/UBND v\u1EC1 \u0111\u1EA3m b\u1EA3o ATGT c\u1ED5ng tr\u01B0\u1EDDng v\xE0 an ninh h\u1ECDc \u0111\u01B0\u1EDDng cu\u1ED1i n\u0103m",
            summary: "Ti\u1EBFp nh\u1EADn t\u1EEB UBND Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n.",
            content: "Phi\xEAn b\u1EA3n g\u1ED1c.",
            updatedBy: "B\xF9i Thanh T\xE2m",
            updatedAt: "2026-12-16T14:00:00.000Z",
            changeNote: "Ti\u1EBFp nh\u1EADn v\xE0 ph\xE1t h\xE0nh"
          }
        ],
        authorName: "B\xF9i Thanh T\xE2m",
        authorDepartment: "T\u1ED5 V\u0103n ph\xF2ng",
        sourceFileName: "789_UBND_ATGT_CongTruong.pdf",
        sourceUrl: "https://hoainhon.gialai.gov.vn/",
        status: "published",
        schoolYear: sy,
        schoolId: SCHOOL_ID,
        createdBy: "u-vp",
        createdAt: "2026-12-16T14:00:00.000Z"
      }
    ],
    readReceipts: [
      { id: "rr-1", announcementId: "ann-cm-1", announcementVersion: 1, userId: vp1User.uid, fullName: vp1User.fullName, department: vp1User.department, confirmedAt: "2026-12-18T08:15:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-2", announcementId: "ann-cm-1", announcementVersion: 1, userId: t1User.uid, fullName: t1User.fullName, department: t1User.department, confirmedAt: "2026-12-18T09:10:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-3", announcementId: "ann-cm-1", announcementVersion: 1, userId: t2User.uid, fullName: t2User.fullName, department: t2User.department, confirmedAt: "2026-12-18T10:20:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-4", announcementId: "ann-cm-1", announcementVersion: 1, userId: t3User.uid, fullName: t3User.fullName, department: t3User.department, confirmedAt: "2026-12-18T14:05:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-5", announcementId: "ann-cm-1", announcementVersion: 1, userId: t4User.uid, fullName: t4User.fullName, department: t4User.department, confirmedAt: "2026-12-19T07:30:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-6", announcementId: "ann-cm-1", announcementVersion: 1, userId: t5User.uid, fullName: t5User.fullName, department: t5User.department, confirmedAt: "2026-12-19T08:40:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-7", announcementId: "ann-cm-1", announcementVersion: 1, userId: clerkUser.uid, fullName: clerkUser.fullName, department: clerkUser.department, confirmedAt: "2026-12-19T09:00:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-8", announcementId: "ann-dg-1", announcementVersion: 1, userId: "u-admin", fullName: adminSeedUser.fullName, department: adminSeedUser.department, confirmedAt: "2026-12-19T07:50:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-9", announcementId: "ann-dg-1", announcementVersion: 1, userId: vp1User.uid, fullName: vp1User.fullName, department: vp1User.department, confirmedAt: "2026-12-19T08:15:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-10", announcementId: "ann-dg-1", announcementVersion: 1, userId: clerkUser.uid, fullName: clerkUser.fullName, department: clerkUser.department, confirmedAt: "2026-12-19T11:20:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-13", announcementId: "ann-nt-1", announcementVersion: 1, userId: "u-admin", fullName: adminSeedUser.fullName, department: adminSeedUser.department, confirmedAt: "2026-12-20T09:05:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-14", announcementId: "ann-nt-1", announcementVersion: 1, userId: principalUser.uid, fullName: principalUser.fullName, department: principalUser.department, confirmedAt: "2026-12-20T09:30:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-15", announcementId: "ann-nt-1", announcementVersion: 1, userId: vp1User.uid, fullName: vp1User.fullName, department: vp1User.department, confirmedAt: "2026-12-20T10:00:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-16", announcementId: "ann-nt-1", announcementVersion: 1, userId: accountantUser.uid, fullName: accountantUser.fullName, department: accountantUser.department, confirmedAt: "2026-12-20T13:15:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-19", announcementId: "ann-ct-1", announcementVersion: 1, userId: "u-admin", fullName: adminSeedUser.fullName, department: adminSeedUser.department, confirmedAt: "2026-12-14T11:00:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-20", announcementId: "ann-ct-1", announcementVersion: 1, userId: principalUser.uid, fullName: principalUser.fullName, department: principalUser.department, confirmedAt: "2026-12-14T11:20:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-21", announcementId: "ann-ct-1", announcementVersion: 1, userId: vp1User.uid, fullName: vp1User.fullName, department: vp1User.department, confirmedAt: "2026-12-15T07:35:00.000Z", schoolId: SCHOOL_ID },
      { id: "rr-26", announcementId: "ann-ct-1", announcementVersion: 1, userId: clerkUser.uid, fullName: clerkUser.fullName, department: clerkUser.department, confirmedAt: "2026-12-14T10:35:00.000Z", schoolId: SCHOOL_ID }
    ],
    reminders: [
      {
        id: "rem-1",
        announcementId: "ann-ct-1",
        announcementVersion: 1,
        sentBy: "B\xF9i Thanh T\xE2m",
        sentAt: "2026-12-20T08:00:00.000Z",
        targetCount: 2,
        note: "Nh\u1EAFc nh\u1EDF c\xE1c \u0111\u1ED3ng ch\xED ch\u01B0a x\xE1c nh\u1EADn \u0111\u1ECDc C\xF4ng v\u0103n 2456/SGD\u0110T-GDTH tr\u01B0\u1EDBc h\u1EA1n 22/12."
      }
    ],
    savedPrompts: [
      {
        id: "pr-1",
        category: "Gi\xE1o \xE1n",
        topic: "D\u1EA1y h\u1ECDc Ti\u1EBFng Vi\u1EC7t l\u1EDBp 1 theo h\u01B0\u1EDBng ph\xE1t tri\u1EC3n n\u0103ng l\u1EF1c",
        promptText: "\u0110\xF3ng vai chuy\xEAn gia GDTH, h\xE3y thi\u1EBFt k\u1EBF gi\xE1o \xE1n 1 ti\u1EBFt (35 ph\xFAt) theo C\xF4ng v\u0103n 2345 cho m\xF4n Ti\u1EBFng Vi\u1EC7t l\u1EDBp 1 c\xF3 ho\u1EA1t \u0111\u1ED9ng tr\xF2 ch\u01A1i kh\u1EDFi \u0111\u1ED9ng v\xE0 phi\u1EBFu h\u1ECDc t\u1EADp ph\xE2n h\xF3a.",
        isFavorite: true,
        createdBy: "u-t1",
        createdAt: "2026-12-15T09:00:00.000Z"
      }
    ],
    auditLogs: [
      {
        id: "log-1",
        action: "Kh\u1EDFi t\u1EA1o h\u1EC7 th\u1ED1ng",
        module: "Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng",
        actorName: "Nguy\u1EC5n Trung L\u1EADp",
        actorEmail: "trunglapgv@gmail.com",
        detail: "Thi\u1EBFt l\u1EADp 06 t\u1ED5 chuy\xEAn m\xF4n, 05 \u0111i\u1EC3m tr\u01B0\u1EDDng v\xE0 \u0110\u1EA3ng b\u1ED9 Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n.",
        createdAt: "2026-12-18T07:00:00.000Z",
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-admin"
      },
      {
        id: "log-2",
        action: "Ph\xE1t h\xE0nh th\xF4ng b\xE1o",
        module: "Trung t\xE2m th\xF4ng b\xE1o",
        actorName: "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
        actorEmail: "phohieutruong@hoainhon.edu.vn",
        detail: "Ph\xE1t h\xE0nh TB-CM-2026-18 \u0111\u1EBFn 10 c\xE1n b\u1ED9, gi\xE1o vi\xEAn, nh\xE2n vi\xEAn.",
        createdAt: "2026-12-18T08:00:00.000Z",
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: "u-vp1"
      }
    ]
  };
}

// src/server/documentExtractor.ts
import path2 from "path";
import zlib from "zlib";
import AdmZip from "adm-zip";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import { createExtractorFromData } from "node-unrar-js";
var MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
var MAX_ARCHIVE_FILES = 25;
var MAX_ARCHIVE_ENTRY_BYTES = 10 * 1024 * 1024;
var MAX_ARCHIVE_TOTAL_BYTES = 30 * 1024 * 1024;
var MAX_EXTRACTED_CHARS = 18e3;
var SUPPORTED_INNER_EXTS = /* @__PURE__ */ new Set([
  ".pdf",
  ".docx",
  ".doc",
  ".xlsx",
  ".xls",
  ".csv",
  ".pptx",
  ".ppt",
  ".txt",
  ".md",
  ".rtf",
  ".html",
  ".htm",
  ".xml",
  ".json",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp"
]);
var ALLOWED_DOCUMENT_EXTS = /* @__PURE__ */ new Set([
  ...SUPPORTED_INNER_EXTS,
  ".zip",
  ".rar",
  ".7z",
  ".odt",
  ".ods",
  ".odp"
]);
function isSafeArchiveEntryPath(entryName) {
  if (!entryName || entryName.includes("\0")) return false;
  const normalized = entryName.replace(/\\/g, "/");
  if (normalized.startsWith("/") || normalized.startsWith("../") || normalized.includes("/../")) {
    return false;
  }
  if (normalized.includes("__MACOSX/") || path2.basename(normalized).startsWith("._")) {
    return false;
  }
  return true;
}
function decodeXmlEntities(raw) {
  return raw.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec))).replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}
function extractPptxText(buf) {
  const zip = new AdmZip(buf);
  const slideEntries = zip.getEntries().filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.entryName)).sort((a, b) => {
    const na = Number(/slide(\d+)\.xml/i.exec(a.entryName)?.[1] || 0);
    const nb = Number(/slide(\d+)\.xml/i.exec(b.entryName)?.[1] || 0);
    return na - nb;
  });
  const slides = [];
  for (const entry of slideEntries.slice(0, 60)) {
    const xml = entry.getData().toString("utf8");
    const paragraphs = [];
    const pMatches = xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) || [];
    for (const pXml of pMatches) {
      const texts = Array.from(pXml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map(
        (m) => decodeXmlEntities(m[1])
      );
      const line = texts.join("").trim();
      if (line) paragraphs.push(line);
    }
    if (paragraphs.length > 0) {
      const slideNum = /slide(\d+)\.xml/i.exec(entry.entryName)?.[1] || "";
      slides.push(`--- Slide ${slideNum} ---
${paragraphs.join("\n")}`);
    }
  }
  return slides.join("\n\n").slice(0, MAX_EXTRACTED_CHARS);
}
function extractOpenDocumentXmlText(buf) {
  try {
    const zip = new AdmZip(buf);
    const contentEntry = zip.getEntry("content.xml");
    if (!contentEntry) return "";
    const xml = contentEntry.getData().toString("utf8");
    return decodeXmlEntities(
      xml.replace(/<text:line-break\s*\/>/g, "\n").replace(/<\/text:p>/g, "\n").replace(/<[^>]+>/g, " ")
    ).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_EXTRACTED_CHARS);
  } catch {
    return "";
  }
}
function extractLegacyBinaryOfficeText(buf) {
  const chunks = [];
  const utf16 = buf.toString("utf16le");
  const unicodeMatches = utf16.match(/[\p{L}\p{N}\s.,;:!?/()\-–—"'%:@]{12,}/gu) || [];
  for (const run of unicodeMatches) {
    const cleaned = run.replace(/\s+/g, " ").trim();
    if (cleaned.length >= 12 && !/^[A-Za-z0-9_]+$/.test(cleaned)) {
      chunks.push(cleaned);
    }
  }
  if (chunks.length < 3) {
    const utf8 = buf.toString("utf8");
    const asciiMatches = utf8.match(/[A-Za-z0-9À-ỹ\s.,;:!?/()\-–—"'%]{16,}/g) || [];
    for (const run of asciiMatches) {
      const cleaned = run.replace(/\s+/g, " ").trim();
      if (cleaned.length >= 16) chunks.push(cleaned);
    }
  }
  const unique = Array.from(new Set(chunks));
  return unique.join("\n").slice(0, MAX_EXTRACTED_CHARS);
}
function extractRtfText(raw) {
  return raw.replace(/\\par[d]?/g, "\n").replace(/\\'[0-9a-fA-F]{2}/g, " ").replace(/\\[a-zA-Z]+-?\d* ?/g, "").replace(/[{}]/g, "").replace(/\n{3,}/g, "\n\n").trim();
}
function decodePdfLiteralString(raw) {
  return raw.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\t/g, " ").replace(/\\\(/g, "(").replace(/\\\)/g, ")").replace(/\\\\/g, "\\");
}
function extractBasicPdfText(buf) {
  const chunks = [];
  const latin = buf.toString("latin1");
  const collectTextOps = (content) => {
    const tjMatches = content.match(/\((?:\\.|[^\\()])*\)\s*Tj/g) || [];
    for (const m of tjMatches) {
      const inner = m.replace(/\)\s*Tj$/, "").slice(1);
      const txt = decodePdfLiteralString(inner).trim();
      if (txt) chunks.push(txt);
    }
    const tjArrMatches = content.match(/\[(?:[^\]]*)\]\s*TJ/g) || [];
    for (const m of tjArrMatches) {
      const parts = m.match(/\((?:\\.|[^\\()])*\)/g) || [];
      const joined = parts.map((p) => decodePdfLiteralString(p.slice(1, -1))).join("");
      if (joined.trim()) chunks.push(joined.trim());
    }
  };
  collectTextOps(latin);
  let offset = 0;
  let streamsChecked = 0;
  while (streamsChecked < 40) {
    const startIdx = buf.indexOf(Buffer.from("stream"), offset);
    if (startIdx === -1) break;
    let dataStart = startIdx + 6;
    if (buf[dataStart] === 13 && buf[dataStart + 1] === 10) dataStart += 2;
    else if (buf[dataStart] === 10) dataStart += 1;
    const endIdx = buf.indexOf(Buffer.from("endstream"), dataStart);
    if (endIdx === -1) break;
    offset = endIdx + 9;
    streamsChecked++;
    const slice = buf.subarray(dataStart, endIdx);
    if (slice.length > 0 && slice.length < 2 * 1024 * 1024) {
      try {
        const inflated = zlib.inflateSync(slice).toString("latin1");
        collectTextOps(inflated);
      } catch {
      }
    }
  }
  const combined = chunks.join(" ").replace(/[^\x20-\x7E\nÀ-ỹ]/g, " ").replace(/[ \t]{2,}/g, " ").trim();
  return combined.length >= 20 ? combined.slice(0, MAX_EXTRACTED_CHARS) : "";
}
function extractHtmlText(raw) {
  return decodeXmlEntities(
    raw.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<\/(p|div|li|tr|h[1-6]|br)>/gi, "\n").replace(/<[^>]+>/g, " ")
  ).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
async function extractSingleSupportedBuffer(buf, fileName, mimeType = "") {
  const ext = path2.extname(fileName).toLowerCase();
  const safeMime = mimeType.toLowerCase();
  if (ext === ".docx" || safeMime.includes("wordprocessingml")) {
    const result = await mammoth.extractRawText({ buffer: buf });
    return { text: (result.value || "").trim().slice(0, MAX_EXTRACTED_CHARS), multimodal: null, format: "DOCX" };
  }
  if (ext === ".doc" || safeMime === "application/msword") {
    if (buf.length >= 4 && buf[0] === 80 && buf[1] === 75) {
      try {
        const result = await mammoth.extractRawText({ buffer: buf });
        if (result.value?.trim()) {
          return { text: result.value.trim().slice(0, MAX_EXTRACTED_CHARS), multimodal: null, format: "DOC (DOCX)" };
        }
      } catch {
      }
    }
    return { text: extractLegacyBinaryOfficeText(buf), multimodal: null, format: "DOC" };
  }
  if (ext === ".xlsx" || ext === ".xls" || ext === ".csv" || safeMime.includes("spreadsheetml") || safeMime.includes("ms-excel")) {
    const workbook = XLSX.read(buf, { type: "buffer" });
    const sheets = workbook.SheetNames.slice(0, 6).map((name) => {
      const csv = XLSX.utils.sheet_to_csv(workbook.Sheets[name]);
      return `--- Trang t\xEDnh: ${name} ---
${csv}`;
    });
    return {
      text: sheets.join("\n").slice(0, MAX_EXTRACTED_CHARS),
      multimodal: null,
      format: ext.replace(".", "").toUpperCase() || "EXCEL"
    };
  }
  if (ext === ".pptx" || safeMime.includes("presentationml")) {
    return { text: extractPptxText(buf), multimodal: null, format: "PPTX" };
  }
  if (ext === ".ppt" || safeMime === "application/vnd.ms-powerpoint") {
    if (buf.length >= 4 && buf[0] === 80 && buf[1] === 75) {
      try {
        const pptxText = extractPptxText(buf);
        if (pptxText) return { text: pptxText, multimodal: null, format: "PPT (PPTX)" };
      } catch {
      }
    }
    return { text: extractLegacyBinaryOfficeText(buf), multimodal: null, format: "PPT" };
  }
  if (ext === ".odt" || ext === ".ods" || ext === ".odp") {
    return { text: extractOpenDocumentXmlText(buf), multimodal: null, format: ext.replace(".", "").toUpperCase() };
  }
  if (ext === ".pdf" || safeMime === "application/pdf") {
    const localPdfText = extractBasicPdfText(buf);
    return {
      text: localPdfText,
      multimodal: {
        type: "document",
        mime_type: "application/pdf",
        data: buf.toString("base64")
      },
      format: localPdfText ? "PDF (TEXT)" : "PDF (SCAN)"
    };
  }
  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg" || ext === ".webp" || safeMime.startsWith("image/")) {
    const resolvedMime = ext === ".png" || safeMime === "image/png" ? "image/png" : ext === ".webp" || safeMime === "image/webp" ? "image/webp" : "image/jpeg";
    return {
      text: "",
      multimodal: {
        type: "image",
        mime_type: resolvedMime,
        data: buf.toString("base64")
      },
      format: ext.replace(".", "").toUpperCase() || "IMAGE"
    };
  }
  if (ext === ".rtf") {
    return {
      text: extractRtfText(buf.toString("utf8")).slice(0, MAX_EXTRACTED_CHARS),
      multimodal: null,
      format: "RTF"
    };
  }
  if (ext === ".html" || ext === ".htm" || ext === ".xml") {
    return {
      text: extractHtmlText(buf.toString("utf8")).slice(0, MAX_EXTRACTED_CHARS),
      multimodal: null,
      format: ext.replace(".", "").toUpperCase()
    };
  }
  if (ext === ".txt" || ext === ".md" || ext === ".json" || safeMime.startsWith("text/")) {
    return {
      text: buf.toString("utf8").slice(0, MAX_EXTRACTED_CHARS),
      multimodal: null,
      format: ext.replace(".", "").toUpperCase() || "TEXT"
    };
  }
  return { text: "", multimodal: null, format: "UNSUPPORTED" };
}
async function extractZipArchive(buf) {
  try {
    const zip = new AdmZip(buf);
    const entries = zip.getEntries();
    const archiveEntries = [];
    const textParts = [];
    let firstMultimodal = null;
    let totalBytes = 0;
    let processedCount = 0;
    for (const entry of entries) {
      if (entry.isDirectory) continue;
      if (!isSafeArchiveEntryPath(entry.entryName)) continue;
      if (processedCount >= MAX_ARCHIVE_FILES) break;
      const innerName = path2.basename(entry.entryName);
      const ext = path2.extname(innerName).toLowerCase();
      const size = entry.header.size || 0;
      const supported = SUPPORTED_INNER_EXTS.has(ext);
      if (!supported) {
        archiveEntries.push({ name: entry.entryName, sizeBytes: size, supported: false, extracted: false });
        continue;
      }
      if (size > MAX_ARCHIVE_ENTRY_BYTES || totalBytes + size > MAX_ARCHIVE_TOTAL_BYTES) {
        archiveEntries.push({ name: entry.entryName, sizeBytes: size, supported: true, extracted: false });
        continue;
      }
      processedCount++;
      const innerBuf = entry.getData();
      totalBytes += innerBuf.length;
      try {
        const res = await extractSingleSupportedBuffer(innerBuf, innerName);
        if (res.text.trim()) {
          textParts.push(`=== T\u1EC7p trong g\xF3i n\xE9n: ${entry.entryName} (${res.format}) ===
${res.text}`);
        }
        if (res.multimodal && !firstMultimodal) {
          firstMultimodal = res.multimodal;
        }
        archiveEntries.push({
          name: entry.entryName,
          sizeBytes: innerBuf.length,
          supported: true,
          extracted: Boolean(res.text.trim() || res.multimodal)
        });
      } catch {
        archiveEntries.push({ name: entry.entryName, sizeBytes: innerBuf.length, supported: true, extracted: false });
      }
    }
    if (archiveEntries.length === 0) {
      return {
        ok: false,
        error: "T\u1EC7p n\xE9n ZIP tr\u1ED1ng ho\u1EB7c kh\xF4ng ch\u1EE9a t\u1EC7p t\xE0i li\u1EC7u h\u1EE3p l\u1EC7.",
        extractedText: "",
        multimodalBlock: null,
        archiveEntries: [],
        detectedFormat: "ZIP"
      };
    }
    const combinedText = textParts.join("\n\n").slice(0, MAX_EXTRACTED_CHARS);
    if (!combinedText && !firstMultimodal) {
      return {
        ok: false,
        error: `\u0110\xE3 gi\u1EA3i n\xE9n an to\xE0n t\u1EC7p ZIP (${archiveEntries.length} t\u1EC7p), nh\u01B0ng kh\xF4ng t\xECm th\u1EA5y \u0111\u1ECBnh d\u1EA1ng t\xE0i li\u1EC7u \u0111\u01B0\u1EE3c h\u1ED7 tr\u1EE3 (PDF, Word, Excel, PowerPoint, TXT, \u1EA3nh) \u0111\u1EC3 ph\xE2n t\xEDch.`,
        extractedText: "",
        multimodalBlock: null,
        archiveEntries,
        detectedFormat: "ZIP"
      };
    }
    return {
      ok: true,
      extractedText: combinedText,
      multimodalBlock: firstMultimodal,
      archiveEntries,
      detectedFormat: "ZIP"
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "T\u1EC7p ZIP b\u1ECB h\u1ECFng ho\u1EB7c \u0111\u01B0\u1EE3c \u0111\u1EB7t m\u1EADt kh\u1EA9u.";
    return {
      ok: false,
      error: `Kh\xF4ng th\u1EC3 gi\u1EA3i n\xE9n t\u1EC7p ZIP an to\xE0n: ${msg}`,
      extractedText: "",
      multimodalBlock: null,
      detectedFormat: "ZIP"
    };
  }
}
async function extractRarArchive(buf) {
  try {
    const arrayBuffer = Uint8Array.from(buf).buffer;
    const extractor = await createExtractorFromData({ data: arrayBuffer });
    const list = extractor.getFileList();
    const headers = Array.from(list.fileHeaders);
    const archiveEntries = [];
    const safeSupportedNames = [];
    let totalBytes = 0;
    for (const h of headers) {
      if (h.flags.directory) continue;
      if (!isSafeArchiveEntryPath(h.name)) continue;
      if (h.flags.encrypted) {
        return {
          ok: false,
          error: "T\u1EC7p RAR \u0111ang \u0111\u01B0\u1EE3c b\u1EA3o v\u1EC7 b\u1EB1ng m\u1EADt kh\u1EA9u. Vui l\xF2ng gi\u1EA3i n\xE9n tr\u01B0\u1EDBc ho\u1EB7c b\u1ECF m\u1EADt kh\u1EA9u r\u1ED3i t\u1EA3i l\u1EA1i.",
          extractedText: "",
          multimodalBlock: null,
          detectedFormat: "RAR"
        };
      }
      const ext = path2.extname(h.name).toLowerCase();
      const supported = SUPPORTED_INNER_EXTS.has(ext);
      const size = h.unpSize || 0;
      if (!supported) {
        archiveEntries.push({ name: h.name, sizeBytes: size, supported: false, extracted: false });
        continue;
      }
      if (safeSupportedNames.length >= MAX_ARCHIVE_FILES || size > MAX_ARCHIVE_ENTRY_BYTES || totalBytes + size > MAX_ARCHIVE_TOTAL_BYTES) {
        archiveEntries.push({ name: h.name, sizeBytes: size, supported: true, extracted: false });
        continue;
      }
      totalBytes += size;
      safeSupportedNames.push(h.name);
      archiveEntries.push({ name: h.name, sizeBytes: size, supported: true, extracted: false });
    }
    if (safeSupportedNames.length === 0) {
      return {
        ok: false,
        error: archiveEntries.length === 0 ? "T\u1EC7p n\xE9n RAR tr\u1ED1ng ho\u1EB7c kh\xF4ng ch\u1EE9a t\u1EC7p t\xE0i li\u1EC7u h\u1EE3p l\u1EC7." : `\u0110\xE3 ki\u1EC3m tra t\u1EC7p RAR (${archiveEntries.length} t\u1EC7p), nh\u01B0ng kh\xF4ng c\xF3 t\u1EC7p t\xE0i li\u1EC7u \u0111\u01B0\u1EE3c h\u1ED7 tr\u1EE3 (PDF, Word, Excel, PowerPoint, TXT, \u1EA3nh).`,
        extractedText: "",
        multimodalBlock: null,
        archiveEntries,
        detectedFormat: "RAR"
      };
    }
    const extracted = extractor.extract({ files: safeSupportedNames });
    const textParts = [];
    let firstMultimodal = null;
    for (const file of extracted.files) {
      if (!file.extraction) continue;
      const innerBuf = Buffer.from(file.extraction);
      const innerName = path2.basename(file.fileHeader.name);
      try {
        const res = await extractSingleSupportedBuffer(innerBuf, innerName);
        if (res.text.trim()) {
          textParts.push(`=== T\u1EC7p trong g\xF3i RAR: ${file.fileHeader.name} (${res.format}) ===
${res.text}`);
        }
        if (res.multimodal && !firstMultimodal) {
          firstMultimodal = res.multimodal;
        }
        const entrySummary = archiveEntries.find((e) => e.name === file.fileHeader.name);
        if (entrySummary) {
          entrySummary.extracted = Boolean(res.text.trim() || res.multimodal);
        }
      } catch {
      }
    }
    const combinedText = textParts.join("\n\n").slice(0, MAX_EXTRACTED_CHARS);
    if (!combinedText && !firstMultimodal) {
      return {
        ok: false,
        error: "\u0110\xE3 gi\u1EA3i n\xE9n t\u1EC7p RAR nh\u01B0ng kh\xF4ng th\u1EC3 \u0111\u1ECDc n\u1ED9i dung c\xE1c t\u1EC7p b\xEAn trong.",
        extractedText: "",
        multimodalBlock: null,
        archiveEntries,
        detectedFormat: "RAR"
      };
    }
    return {
      ok: true,
      extractedText: combinedText,
      multimodalBlock: firstMultimodal,
      archiveEntries,
      detectedFormat: "RAR"
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "\u0110\u1ECBnh d\u1EA1ng RAR kh\xF4ng h\u1EE3p l\u1EC7 ho\u1EB7c b\u1ECB l\u1ED7i.";
    return {
      ok: false,
      error: `Kh\xF4ng th\u1EC3 gi\u1EA3i n\xE9n t\u1EC7p RAR an to\xE0n: ${msg}`,
      extractedText: "",
      multimodalBlock: null,
      detectedFormat: "RAR"
    };
  }
}
async function extractDocumentContent(buf, fileName, mimeType = "") {
  if (buf.length > MAX_DOCUMENT_BYTES) {
    return {
      ok: false,
      error: "Dung l\u01B0\u1EE3ng t\u1EC7p v\u01B0\u1EE3t qu\xE1 gi\u1EDBi h\u1EA1n t\u1ED1i \u0111a 20MB cho ph\xE9p.",
      extractedText: "",
      multimodalBlock: null,
      detectedFormat: "TOO_LARGE"
    };
  }
  const ext = path2.extname(fileName || "").toLowerCase();
  const safeMime = (mimeType || "").toLowerCase();
  if (ext === ".zip" || safeMime === "application/zip" || safeMime === "application/x-zip-compressed") {
    return extractZipArchive(buf);
  }
  if (ext === ".rar" || safeMime === "application/vnd.rar" || safeMime === "application/x-rar-compressed") {
    return extractRarArchive(buf);
  }
  if (ext === ".7z" || ext === ".tar" || ext === ".gz") {
    return {
      ok: false,
      error: "H\u1EC7 th\u1ED1ng hi\u1EC7n h\u1ED7 tr\u1EE3 gi\u1EA3i n\xE9n t\u1EF1 \u0111\u1ED9ng t\u1EC7p ZIP v\xE0 RAR. \u0110\u1ED1i v\u1EDBi t\u1EC7p .7z/.tar/.gz, vui l\xF2ng n\xE9n l\u1EA1i sang ZIP ho\u1EB7c t\u1EA3i tr\u1EF1c ti\u1EBFp c\xE1c t\u1EC7p t\xE0i li\u1EC7u b\xEAn trong.",
      extractedText: "",
      multimodalBlock: null,
      detectedFormat: ext.replace(".", "").toUpperCase()
    };
  }
  try {
    const single = await extractSingleSupportedBuffer(buf, fileName, safeMime);
    if (single.format === "UNSUPPORTED") {
      return {
        ok: false,
        error: "\u0110\u1ECBnh d\u1EA1ng t\u1EC7p ch\u01B0a \u0111\u01B0\u1EE3c h\u1ED7 tr\u1EE3 tr\xEDch xu\u1EA5t t\u1EF1 \u0111\u1ED9ng. H\u1ED7 tr\u1EE3: PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, RTF, ODT, JPG, PNG, WEBP, ZIP, RAR.",
        extractedText: "",
        multimodalBlock: null,
        detectedFormat: "UNSUPPORTED"
      };
    }
    return {
      ok: true,
      extractedText: single.text,
      multimodalBlock: single.multimodal,
      detectedFormat: single.format
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "L\u1ED7i \u0111\u1ECDc t\u1EC7p t\xE0i li\u1EC7u.";
    return {
      ok: false,
      error: `Kh\xF4ng th\u1EC3 tr\xEDch xu\u1EA5t n\u1ED9i dung t\u1EC7p "${fileName}": ${msg}`,
      extractedText: "",
      multimodalBlock: null,
      detectedFormat: "ERROR"
    };
  }
}
function analyzeDocumentLocally(params) {
  const { text, fileName = "", selectedCategory, archiveEntries } = params;
  const cleanText = text.trim();
  const lines = cleanText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const docNumMatch = /(?:Số|SỐ)\s*[:.]?\s*([0-9A-Za-zÀ-ỹ/\-_.]{2,35})/.exec(cleanText);
  const documentNumber = docNumMatch ? docNumMatch[1].trim() : "";
  let issuedDate = "";
  const vnDateMatch = /ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(\d{4})/i.exec(cleanText);
  if (vnDateMatch) {
    issuedDate = `${vnDateMatch[3]}-${vnDateMatch[2].padStart(2, "0")}-${vnDateMatch[1].padStart(2, "0")}`;
  } else {
    const slashDate = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(cleanText);
    if (slashDate) {
      issuedDate = `${slashDate[3]}-${slashDate[2].padStart(2, "0")}-${slashDate[1].padStart(2, "0")}`;
    }
  }
  let issuingAgency = "";
  const agencyLine = lines.find(
    (l) => /^(ỦY BAN NHÂN DÂN|UBND|SỞ GIÁO DỤC|BỘ GIÁO DỤC|TRƯỜNG TIỂU HỌC|ĐẢNG ỦY|ĐẢNG BỘ|CHI BỘ|PHÒNG GIÁO DỤC)/i.test(
      l
    )
  );
  if (agencyLine) {
    issuingAgency = agencyLine.slice(0, 120);
  }
  const vvLine = lines.find((l) => /^(V\/v|Về việc|KẾ HOẠCH|THÔNG BÁO|CÔNG VĂN|NGHỊ QUYẾT|HƯỚNG DẪN|QUYẾT ĐỊNH)/i.test(l));
  const fallbackName = fileName ? path2.basename(fileName, path2.extname(fileName)).replace(/[_-]+/g, " ") : "";
  const title = (vvLine || lines[0] || fallbackName || "C\xF4ng v\u0103n / Th\xF4ng b\xE1o m\u1EDBi").slice(0, 180);
  let deadline = "";
  const deadlineMatch = /(?:trước ngày|chậm nhất(?:\s+ngày)?|thời hạn(?:\s+hoàn thành)?|hạn chót|hạn nộp)\s*[:.]?\s*(?:ngày\s+)?(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/i.exec(
    cleanText
  );
  if (deadlineMatch) {
    deadline = `${deadlineMatch[3]}-${deadlineMatch[2].padStart(2, "0")}-${deadlineMatch[1].padStart(2, "0")}`;
  }
  const actionLines = lines.filter(
    (l) => /^(\d+[.)]\s+|-\s+|•\s+|Đề nghị|Yêu cầu|Tổ chức|Triển khai|Hoàn thành|Nộp)/i.test(l)
  );
  const actionRequirements = actionLines.slice(0, 4).join("; ");
  const targetLine = lines.find(
    (l) => /^(Kính gửi|Nơi nhận|Đối tượng|Thành phần)\s*[:.]/i.test(l)
  );
  const targetAudience = targetLine ? targetLine.replace(/^(Kính gửi|Nơi nhận|Đối tượng|Thành phần)\s*[:.]\s*/i, "").trim() : "";
  const noteLine = lines.find((l) => /^(Lưu ý|Chú ý|Ghi chú)\s*[:.]/i.test(l));
  const importantNotes = noteLine ? noteLine.replace(/^(Lưu ý|Chú ý|Ghi chú)\s*[:.]\s*/i, "").trim() : "";
  const lower = cleanText.toLowerCase();
  let suggestedCategory = selectedCategory || "manual_required";
  if (!selectedCategory) {
    if (/(đảng ủy|đảng bộ|chi bộ|đảng viên|nghị quyết đảng)/i.test(lower)) {
      suggestedCategory = "party";
    } else if (/(công đoàn|đoàn thanh niên|đoàn thể|nữ công|thiếu nhi|đội tntp|liên đội)/i.test(lower)) {
      suggestedCategory = "union";
    } else if (/(bộ giáo dục|sở giáo dục|ubnd tỉnh|ubnd phường|công văn số|thông tư số)/i.test(lower)) {
      suggestedCategory = "directive";
    } else if (/(chuyên môn|thao giảng|dự giờ|giáo án|hội giảng|tổ chuyên môn|kiểm tra định kỳ|thông tư 27)/i.test(lower)) {
      suggestedCategory = "professional";
    } else if (/(trường tiểu học|hiệu trưởng|ban giám hiệu|lịch công tác|cơ sở vật chất|thi đua)/i.test(lower)) {
      suggestedCategory = "school";
    }
  }
  const summarySource = lines.filter((l) => !/^(CỘNG HÒA XÃ HỘI|Độc lập|===)/i.test(l)).slice(0, 4).join(" ");
  const summary = summarySource ? summarySource.slice(0, 380) : "Ch\u01B0a tr\xEDch xu\u1EA5t \u0111\u01B0\u1EE3c v\u0103n b\u1EA3n t\u1EEB t\u1EC7p (vui l\xF2ng nh\u1EADp ho\u1EB7c ch\u1EC9nh s\u1EEDa t\xF3m t\u1EAFt th\u1EE7 c\xF4ng).";
  const structuredNotification = formatStructuredNotification({
    summary,
    actionRequirements,
    targetAudience,
    deadline: deadline ? deadline.split("-").reverse().join("/") : "",
    importantNotes
  });
  const priority = /(khẩn|hỏa tốc|ngay lập tức)/i.test(lower) ? "Kh\u1EA9n" : /(quan trọng|đề nghị nghiêm túc|bắt buộc)/i.test(lower) ? "Cao" : "B\xECnh th\u01B0\u1EDDng";
  return {
    title,
    documentNumber,
    issuedDate,
    issuingAgency,
    mainContent: cleanText,
    actionRequirements,
    targetAudience,
    deadline,
    importantNotes,
    structuredNotification,
    suggestedCategory,
    summary,
    priority,
    classificationReason: "Tr\xEDch xu\u1EA5t tr\u1EF1c ti\u1EBFp t\u1EEB n\u1ED9i dung t\u1EC7p tr\xEAn m\xE1y ch\u1EE7 (ch\u1EBF \u0111\u1ED9 \u0111\u1ECDc n\u1ED9i b\u1ED9 \u2014 kh\xF4ng suy di\u1EC5n d\u1EEF li\u1EC7u ngo\xE0i c\xF4ng v\u0103n).",
    analysisMode: "local_extractor",
    archiveEntries
  };
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path3.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var MAX_IMAGE_BYTES = 10 * 1024 * 1024;
var MAX_IMAGES_PER_BATCH = 20;
var SESSION_TTL_MS = 24 * 60 * 60 * 1e3;
var ADMIN_UID = DEFAULT_ADMIN_UID;
var ADMIN_USERNAME = DEFAULT_ADMIN_USERNAME;
var DEFAULT_ADMIN_PASSWORD2 = process.env.SCHOOL_ADMIN_PASSCODE?.trim() || DEFAULT_ADMIN_PASSWORD;
var DEFAULT_STAFF_PASSWORD2 = process.env.DEFAULT_STAFF_PASSWORD?.trim() || DEFAULT_STAFF_PASSWORD;
var IS_VERCEL = process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
var DATA_DIR = IS_VERCEL ? path3.join("/tmp", "edu-hoainhon-data") : path3.resolve(__dirname, "data");
var SCHOOL_DB_FILE = path3.join(DATA_DIR, "school-db.json");
var AUTH_CRED_FILE = path3.join(DATA_DIR, "auth-credentials.json");
var AUTH_SESSIONS_FILE = path3.join(DATA_DIR, "auth-sessions.json");
var AUDIT_LOG_FILE = path3.join(DATA_DIR, "audit-logs.jsonl");
var BACKUPS_DIR = path3.join(DATA_DIR, "backups");
var BACKUPS_INDEX_FILE = path3.join(BACKUPS_DIR, "backups-index.json");
var UPLOADS_DIR = path3.join(DATA_DIR, "uploads");
var DOC_UPLOADS_DIR = path3.join(UPLOADS_DIR, "documents");
var GALLERY_UPLOADS_DIR = path3.join(UPLOADS_DIR, "gallery");
var LEARNING_MATERIALS_UPLOADS_DIR = path3.join(UPLOADS_DIR, "learning-materials");
var FILES_INDEX_FILE = path3.join(UPLOADS_DIR, "files-index.json");
var MAX_LEARNING_MATERIAL_BYTES = 50 * 1024 * 1024;
var LEARNING_MATERIALS_QUOTA_BYTES = (Number(process.env.LEARNING_MATERIALS_QUOTA_MB) || 2048) * 1024 * 1024;
function ensureDataDirs() {
  for (const dir of [
    DATA_DIR,
    BACKUPS_DIR,
    UPLOADS_DIR,
    DOC_UPLOADS_DIR,
    GALLERY_UPLOADS_DIR,
    LEARNING_MATERIALS_UPLOADS_DIR
  ]) {
    if (!fs2.existsSync(dir)) {
      fs2.mkdirSync(dir, { recursive: true });
    }
  }
}
function loadBackupsIndex() {
  ensureDataDirs();
  if (fs2.existsSync(BACKUPS_INDEX_FILE)) {
    try {
      const parsed = JSON.parse(fs2.readFileSync(BACKUPS_INDEX_FILE, "utf8"));
      if (parsed && Array.isArray(parsed.snapshots)) {
        return {
          retentionDays: typeof parsed.retentionDays === "number" && parsed.retentionDays >= 1 ? parsed.retentionDays : 30,
          autoDailyEnabled: parsed.autoDailyEnabled !== false,
          lastBackupAt: parsed.lastBackupAt || null,
          lastBackupStatus: parsed.lastBackupStatus || "none",
          snapshots: parsed.snapshots
        };
      }
    } catch (err) {
      console.warn("Could not read backups-index.json, recreating cleanly:", err);
    }
  }
  const initial = {
    retentionDays: 30,
    autoDailyEnabled: true,
    lastBackupAt: null,
    lastBackupStatus: "none",
    snapshots: []
  };
  writeJsonAtomic(BACKUPS_INDEX_FILE, initial);
  return initial;
}
function loadImmutableAuditLogs() {
  ensureDataDirs();
  if (!fs2.existsSync(AUDIT_LOG_FILE)) return [];
  try {
    const lines = fs2.readFileSync(AUDIT_LOG_FILE, "utf8").split(/\r?\n/).filter(Boolean);
    const items = [];
    for (const line of lines) {
      try {
        items.push(JSON.parse(line));
      } catch {
      }
    }
    return items.reverse();
  } catch {
    return [];
  }
}
var pendingCloudWrites = [];
function queueCloudTask(task) {
  const tracked = task.catch((err) => {
    console.warn("[CloudSync] background write warning:", err instanceof Error ? err.message : err);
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
function getRelativeCloudKey(filePath) {
  const rel = path3.relative(DATA_DIR, filePath).replace(/\\/g, "/");
  if (!rel || rel.startsWith("..")) return null;
  return rel;
}
function writeJsonAtomic(filePath, payload) {
  ensureDataDirs();
  const serialized = JSON.stringify(payload, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs2.writeFileSync(tmpPath, serialized, "utf8");
  fs2.renameSync(tmpPath, filePath);
  if (isCloudBlobEnabled()) {
    const relKey = getRelativeCloudKey(filePath);
    if (relKey) {
      queueCloudTask(writeCloudText(relKey, serialized, "application/json; charset=utf-8"));
    }
  }
}
function loadFilesIndex() {
  ensureDataDirs();
  if (fs2.existsSync(FILES_INDEX_FILE)) {
    try {
      const parsed = JSON.parse(fs2.readFileSync(FILES_INDEX_FILE, "utf8"));
      if (parsed?.files && typeof parsed.files === "object") {
        return { files: parsed.files };
      }
    } catch (err) {
      console.warn("Could not read files-index.json, recreating cleanly:", err);
    }
  }
  const initial = { files: {} };
  writeJsonAtomic(FILES_INDEX_FILE, initial);
  return initial;
}
function loadAuthStore() {
  ensureDataDirs();
  if (fs2.existsSync(AUTH_CRED_FILE)) {
    try {
      const parsed = JSON.parse(fs2.readFileSync(AUTH_CRED_FILE, "utf8"));
      const sessionSecret = process.env.SESSION_SECRET?.trim() || parsed.sessionSecret || crypto.randomBytes(32).toString("hex");
      const store = {
        sessionSecret,
        credentials: parsed.credentials && typeof parsed.credentials === "object" ? parsed.credentials : {}
      };
      if (!parsed.sessionSecret) {
        writeJsonAtomic(AUTH_CRED_FILE, store);
      }
      return store;
    } catch (err) {
      console.warn("Could not read auth-credentials.json, recreating cleanly:", err);
    }
  }
  const initial = {
    sessionSecret: process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString("hex"),
    credentials: {}
  };
  writeJsonAtomic(AUTH_CRED_FILE, initial);
  return initial;
}
function loadSchoolDb() {
  ensureDataDirs();
  const seed = createInitialSchoolData();
  if (fs2.existsSync(SCHOOL_DB_FILE)) {
    try {
      const parsed = JSON.parse(fs2.readFileSync(SCHOOL_DB_FILE, "utf8"));
      if (parsed?.data && Array.isArray(parsed.data.staff) && Array.isArray(parsed.data.announcements)) {
        const mergedData = {
          ...seed,
          ...parsed.data,
          equipmentReports: Array.isArray(parsed.data.equipmentReports) ? parsed.data.equipmentReports : [],
          activityPhotos: Array.isArray(parsed.data.activityPhotos) ? parsed.data.activityPhotos : seed.activityPhotos
        };
        const currentSy2 = mergedData.schoolYears.find((y) => y.isCurrent)?.label || "2026-2027";
        mergedData.users = syncUsersWithStaff(mergedData.users, mergedData.staff, currentSy2);
        const migrated = ensureNguyenDucDuDualRoles(mergedData);
        const finalData = migrated.state;
        const diskAudit = loadImmutableAuditLogs();
        if (diskAudit.length > 0) {
          const seenIds = new Set(diskAudit.map((l) => l.id));
          const mergedLogs = [
            ...diskAudit,
            ...Array.isArray(finalData.auditLogs) ? finalData.auditLogs.filter((l) => !seenIds.has(l.id)) : []
          ].slice(0, 500);
          finalData.auditLogs = mergedLogs;
        }
        const loaded = {
          version: typeof parsed.version === "number" ? parsed.version : 1,
          updatedAt: parsed.updatedAt || (/* @__PURE__ */ new Date()).toISOString(),
          data: finalData
        };
        if (migrated.changed) {
          loaded.version += 1;
          loaded.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
          writeJsonAtomic(SCHOOL_DB_FILE, loaded);
        }
        return loaded;
      }
    } catch (err) {
      console.warn("Could not read school-db.json, initializing with default data:", err);
    }
  }
  const currentSy = seed.schoolYears.find((y) => y.isCurrent)?.label || "2026-2027";
  seed.users = syncUsersWithStaff(seed.users, seed.staff, currentSy);
  const initial = {
    version: 1,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    data: seed
  };
  writeJsonAtomic(SCHOOL_DB_FILE, initial);
  return initial;
}
var authStore = loadAuthStore();
var filesIndex = loadFilesIndex();
var backupsIndex = loadBackupsIndex();
var schoolDb = loadSchoolDb();
function loadSessionsStore() {
  ensureDataDirs();
  if (fs2.existsSync(AUTH_SESSIONS_FILE)) {
    try {
      const parsed = JSON.parse(fs2.readFileSync(AUTH_SESSIONS_FILE, "utf8"));
      if (parsed?.sessions && typeof parsed.sessions === "object") {
        const now = Date.now();
        const active = {};
        for (const [sid, info] of Object.entries(parsed.sessions)) {
          if (info && typeof info.exp === "number" && info.exp > now) {
            active[sid] = info;
          }
        }
        return {
          sessions: active,
          revokedSessionIds: parsed.revokedSessionIds && typeof parsed.revokedSessionIds === "object" ? parsed.revokedSessionIds : {}
        };
      }
    } catch {
    }
  }
  return { sessions: {}, revokedSessionIds: {} };
}
var sessionsStore = loadSessionsStore();
function saveSessionsStore() {
  writeJsonAtomic(AUTH_SESSIONS_FILE, sessionsStore);
}
function revokeUserSessions(uid) {
  let changed = false;
  if (!sessionsStore.revokedSessionIds) sessionsStore.revokedSessionIds = {};
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  for (const [sid, info] of Object.entries(sessionsStore.sessions)) {
    if (info.uid === uid) {
      delete sessionsStore.sessions[sid];
      sessionsStore.revokedSessionIds[sid] = nowIso;
      changed = true;
    }
  }
  if (changed) saveSessionsStore();
}
var lastCloudHydrateAt = 0;
var cloudHydrateInFlight = null;
async function hydrateCloudStateIfStale(force = false) {
  if (!isCloudBlobEnabled()) return;
  const now = Date.now();
  if (!force && lastCloudHydrateAt > 0 && now - lastCloudHydrateAt < 8e3) return;
  if (cloudHydrateInFlight) {
    await cloudHydrateInFlight;
    return;
  }
  cloudHydrateInFlight = (async () => {
    try {
      const [dbTxt, credTxt, sessTxt, auditTxt, filesIdxTxt, bkpIdxTxt] = await Promise.all([
        readCloudText("school-db.json"),
        readCloudText("auth-credentials.json"),
        readCloudText("auth-sessions.json"),
        readCloudText("audit-logs.jsonl"),
        readCloudText("uploads/files-index.json"),
        readCloudText("backups/backups-index.json")
      ]);
      ensureDataDirs();
      if (credTxt) {
        try {
          const parsed = JSON.parse(credTxt);
          if (parsed?.credentials && typeof parsed.credentials === "object") {
            authStore.credentials = { ...parsed.credentials };
            fs2.writeFileSync(AUTH_CRED_FILE, JSON.stringify(authStore, null, 2), "utf8");
          }
        } catch {
        }
      }
      if (sessTxt) {
        try {
          const parsed = JSON.parse(sessTxt);
          if (parsed?.sessions && typeof parsed.sessions === "object") {
            sessionsStore.sessions = { ...parsed.sessions };
          }
          if (parsed?.revokedSessionIds && typeof parsed.revokedSessionIds === "object") {
            sessionsStore.revokedSessionIds = {
              ...sessionsStore.revokedSessionIds || {},
              ...parsed.revokedSessionIds
            };
          }
          fs2.writeFileSync(AUTH_SESSIONS_FILE, JSON.stringify(sessionsStore, null, 2), "utf8");
        } catch {
        }
      }
      if (auditTxt) {
        fs2.writeFileSync(AUDIT_LOG_FILE, auditTxt, "utf8");
      }
      if (filesIdxTxt) {
        try {
          const parsed = JSON.parse(filesIdxTxt);
          if (parsed?.files && typeof parsed.files === "object") {
            filesIndex.files = { ...parsed.files };
            fs2.writeFileSync(FILES_INDEX_FILE, JSON.stringify(filesIndex, null, 2), "utf8");
          }
        } catch {
        }
      }
      if (bkpIdxTxt) {
        try {
          const parsed = JSON.parse(bkpIdxTxt);
          if (Array.isArray(parsed?.snapshots)) {
            backupsIndex.snapshots = parsed.snapshots;
            backupsIndex.lastBackupAt = parsed.lastBackupAt ?? backupsIndex.lastBackupAt;
            backupsIndex.lastBackupStatus = parsed.lastBackupStatus ?? backupsIndex.lastBackupStatus;
            fs2.writeFileSync(BACKUPS_INDEX_FILE, JSON.stringify(backupsIndex, null, 2), "utf8");
          }
        } catch {
        }
      }
      if (dbTxt) {
        try {
          const parsed = JSON.parse(dbTxt);
          if (parsed?.data && Array.isArray(parsed.data.staff)) {
            const cloudVer = typeof parsed.version === "number" ? parsed.version : 1;
            if (lastCloudHydrateAt === 0 || cloudVer >= schoolDb.version) {
              const seed = createInitialSchoolData();
              const mergedData = { ...seed, ...parsed.data };
              const currentSy = mergedData.schoolYears.find((y) => y.isCurrent)?.label || "2026-2027";
              mergedData.users = syncUsersWithStaff(mergedData.users, mergedData.staff, currentSy);
              const migrated = ensureNguyenDucDuDualRoles(mergedData);
              schoolDb = {
                version: cloudVer,
                updatedAt: parsed.updatedAt || (/* @__PURE__ */ new Date()).toISOString(),
                data: migrated.state
              };
              fs2.writeFileSync(SCHOOL_DB_FILE, JSON.stringify(schoolDb, null, 2), "utf8");
            }
          }
        } catch {
        }
      } else if (lastCloudHydrateAt === 0) {
        queueCloudTask(
          writeCloudText("school-db.json", JSON.stringify(schoolDb, null, 2), "application/json; charset=utf-8")
        );
        queueCloudTask(
          writeCloudText("auth-credentials.json", JSON.stringify(authStore, null, 2), "application/json; charset=utf-8")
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
function computeAuditEntryHash(entry, prevHash) {
  const canonical = JSON.stringify({
    id: entry.id,
    createdAt: entry.createdAt,
    actorUid: entry.actorUid || "",
    action: entry.action,
    actionType: entry.actionType || "",
    module: entry.module,
    targetId: entry.targetId || "",
    beforeSummary: entry.beforeSummary || "",
    afterSummary: entry.afterSummary || "",
    detail: entry.detail,
    result: entry.result || "success",
    prevHash
  });
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}
function getLastAuditHash() {
  try {
    if (!fs2.existsSync(AUDIT_LOG_FILE)) return "GENESIS";
    const raw = fs2.readFileSync(AUDIT_LOG_FILE, "utf8").trim();
    if (!raw) return "GENESIS";
    const lines = raw.split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const parsed = JSON.parse(lines[i]);
        if (parsed.entryHash) return parsed.entryHash;
        return computeAuditEntryHash(parsed, parsed.prevHash || "GENESIS");
      } catch {
      }
    }
    return "GENESIS";
  } catch {
    return "GENESIS";
  }
}
function verifyAuditLogChain() {
  try {
    if (!fs2.existsSync(AUDIT_LOG_FILE)) {
      return { valid: true, checkedCount: 0, chainedCount: 0 };
    }
    const raw = fs2.readFileSync(AUDIT_LOG_FILE, "utf8").trim();
    if (!raw) return { valid: true, checkedCount: 0, chainedCount: 0 };
    const lines = raw.split(/\r?\n/);
    let checkedCount = 0;
    let chainedCount = 0;
    let expectedPrev = null;
    for (const line of lines) {
      if (!line.trim()) continue;
      checkedCount++;
      try {
        const parsed = JSON.parse(line);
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
          expectedPrev = computeAuditEntryHash(parsed, parsed.prevHash || "GENESIS");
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
var BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function generateBase32Secret(byteLen = 20) {
  const bytes = crypto.randomBytes(byteLen);
  let bits = 0;
  let value = 0;
  let output = "";
  for (const b of bytes) {
    value = value << 8 | b;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[value >>> bits - 5 & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[value << 5 - bits & 31];
  return output;
}
function decodeBase32(secret) {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = value << 5 | idx;
    bits += 5;
    if (bits >= 8) {
      out.push(value >>> bits - 8 & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
function computeTotpAt(secret, counter) {
  const key = decodeBase32(secret);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const code = (hmac[offset] & 127) << 24 | (hmac[offset + 1] & 255) << 16 | (hmac[offset + 2] & 255) << 8 | hmac[offset + 3] & 255;
  return String(code % 1e6).padStart(6, "0");
}
function verifyTotpCode(secret, candidateCode) {
  const clean = candidateCode.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const step = Math.floor(Date.now() / 3e4);
  for (let delta = -1; delta <= 1; delta++) {
    const expected = computeTotpAt(secret, step + delta);
    if (crypto.timingSafeEqual(Buffer.from(clean, "utf8"), Buffer.from(expected, "utf8"))) {
      return true;
    }
  }
  return false;
}
function appendServerAuditLog(params) {
  const actor = params.actor;
  const perms = resolvePermissions(actor);
  const prevHash = getLastAuditHash();
  const baseEntry = {
    id: makeServerId("audit"),
    action: sanitizeAuditText(params.action),
    actionType: sanitizeAuditText(params.actionType),
    module: sanitizeAuditText(params.module),
    department: sanitizeAuditText(params.department || actor?.department || "H\u1EC7 th\u1ED1ng"),
    actorUid: actor?.uid || "anonymous",
    actorName: sanitizeAuditText(actor?.fullName || params.actorFallbackName || "Kh\xE1ch / Ch\u01B0a \u0111\u0103ng nh\u1EADp"),
    actorUsername: sanitizeAuditText(
      actor ? isAdminAccount(actor) ? ADMIN_USERNAME : actor.email : params.actorFallbackUsername || ""
    ),
    actorEmail: sanitizeAuditText(actor?.email || ""),
    actorRole: sanitizeAuditText(actor ? `${perms.roleGroupLabel} (${actor.title})` : "Kh\xE1ch"),
    targetType: params.targetType ? sanitizeAuditText(params.targetType) : void 0,
    targetId: params.targetId ? sanitizeAuditText(params.targetId) : void 0,
    targetLabel: params.targetLabel ? sanitizeAuditText(params.targetLabel) : void 0,
    result: params.result || "success",
    beforeSummary: params.beforeSummary ? sanitizeAuditText(params.beforeSummary) : void 0,
    afterSummary: params.afterSummary ? sanitizeAuditText(params.afterSummary) : void 0,
    detail: sanitizeAuditText(params.detail),
    sessionId: params.sessionId ? sanitizeAuditText(params.sessionId) : void 0,
    ipAddress: params.ipAddress ? sanitizeAuditText(params.ipAddress) : void 0,
    userAgent: params.userAgent ? sanitizeAuditText(params.userAgent).slice(0, 140) : void 0,
    prevHash,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    schoolId: SCHOOL_ID,
    status: "active",
    createdBy: actor?.uid || "system"
  };
  const entry = {
    ...baseEntry,
    entryHash: computeAuditEntryHash(baseEntry, prevHash)
  };
  ensureDataDirs();
  fs2.appendFileSync(AUDIT_LOG_FILE, `${JSON.stringify(entry)}
`, "utf8");
  if (isCloudBlobEnabled()) {
    try {
      const fullLog = fs2.readFileSync(AUDIT_LOG_FILE, "utf8");
      queueCloudTask(writeCloudText("audit-logs.jsonl", fullLog, "application/x-ndjson; charset=utf-8"));
    } catch {
    }
  }
  schoolDb.data.auditLogs = [entry, ...schoolDb.data.auditLogs || []].slice(0, 500);
  return entry;
}
function copyDirRecursiveSync(src, dest) {
  if (!fs2.existsSync(src)) return 0;
  if (!fs2.existsSync(dest)) fs2.mkdirSync(dest, { recursive: true });
  let copied = 0;
  for (const ent of fs2.readdirSync(src, { withFileTypes: true })) {
    const sPath = path3.join(src, ent.name);
    const dPath = path3.join(dest, ent.name);
    if (ent.isDirectory()) {
      copied += copyDirRecursiveSync(sPath, dPath);
    } else if (ent.isFile() && !ent.name.endsWith(".tmp")) {
      fs2.copyFileSync(sPath, dPath);
      copied++;
    }
  }
  return copied;
}
function pruneExpiredBackups() {
  const cutoffMs = Date.now() - backupsIndex.retentionDays * 24 * 60 * 60 * 1e3;
  const kept = [];
  backupsIndex.snapshots.forEach((snap, idx) => {
    const ts = new Date(snap.createdAt).getTime();
    if (idx < 2 || Number.isNaN(ts) || ts >= cutoffMs) {
      kept.push(snap);
    } else {
      const snapDir = path3.join(BACKUPS_DIR, path3.basename(snap.id));
      if (fs2.existsSync(snapDir)) {
        fs2.rmSync(snapDir, { recursive: true, force: true });
      }
    }
  });
  backupsIndex.snapshots = kept;
}
function createBackupSnapshot(params) {
  ensureDataDirs();
  const backupId = makeServerId("bkp");
  const snapDir = path3.join(BACKUPS_DIR, backupId);
  fs2.mkdirSync(snapDir, { recursive: true });
  const createdAt = (/* @__PURE__ */ new Date()).toISOString();
  const dbPayload = JSON.stringify(schoolDb, null, 2);
  const checksumSha256 = crypto.createHash("sha256").update(dbPayload, "utf8").digest("hex");
  const dbBackupPath = path3.join(snapDir, "school-db.backup.json");
  const filesIdxBackupStr = JSON.stringify(filesIndex, null, 2);
  fs2.writeFileSync(dbBackupPath, dbPayload, "utf8");
  fs2.writeFileSync(path3.join(snapDir, "files-index.backup.json"), filesIdxBackupStr, "utf8");
  if (isCloudBlobEnabled()) {
    queueCloudTask(
      writeCloudText(
        `backups/${backupId}/school-db.backup.json`,
        dbPayload,
        "application/json; charset=utf-8"
      )
    );
    queueCloudTask(
      writeCloudText(
        `backups/${backupId}/files-index.backup.json`,
        filesIdxBackupStr,
        "application/json; charset=utf-8"
      )
    );
  }
  const docCount = copyDirRecursiveSync(DOC_UPLOADS_DIR, path3.join(snapDir, "uploads", "documents"));
  const galCount = copyDirRecursiveSync(GALLERY_UPLOADS_DIR, path3.join(snapDir, "uploads", "gallery"));
  const matCount = copyDirRecursiveSync(
    LEARNING_MATERIALS_UPLOADS_DIR,
    path3.join(snapDir, "uploads", "learning-materials")
  );
  const meta = {
    id: backupId,
    type: params.type,
    createdAt,
    createdByUid: params.actor?.uid || "system",
    createdByName: params.actor?.fullName || "H\u1EC7 th\u1ED1ng t\u1EF1 \u0111\u1ED9ng",
    status: "success",
    sizeBytes: Buffer.byteLength(dbPayload, "utf8"),
    checksumSha256,
    attachmentsCount: docCount + galCount + matCount,
    dbVersion: schoolDb.version,
    counts: {
      campuses: schoolDb.data.campuses.length,
      classes: schoolDb.data.classes.length,
      students: schoolDb.data.students.filter((s) => s.status !== "deleted").length,
      staff: schoolDb.data.staff.length,
      announcements: schoolDb.data.announcements.length,
      equipmentReports: (schoolDb.data.equipmentReports || []).length,
      auditLogs: schoolDb.data.auditLogs.length
    },
    note: params.note
  };
  backupsIndex.snapshots = [meta, ...backupsIndex.snapshots];
  backupsIndex.lastBackupAt = createdAt;
  backupsIndex.lastBackupStatus = "success";
  pruneExpiredBackups();
  writeJsonAtomic(BACKUPS_INDEX_FILE, backupsIndex);
  appendServerAuditLog({
    actor: params.actor,
    actorFallbackName: "H\u1EC7 th\u1ED1ng sao l\u01B0u t\u1EF1 \u0111\u1ED9ng",
    action: params.type === "auto_daily" ? "Sao l\u01B0u t\u1EF1 \u0111\u1ED9ng h\u1EB1ng ng\xE0y" : params.type === "pre_restore" ? "Sao l\u01B0u an to\xE0n tr\u01B0\u1EDBc ph\u1EE5c h\u1ED3i" : "Sao l\u01B0u d\u1EEF li\u1EC7u th\u1EE7 c\xF4ng",
    actionType: "backup_create",
    module: "Sao l\u01B0u & Ph\u1EE5c h\u1ED3i",
    targetType: "backup",
    targetId: backupId,
    targetLabel: backupId,
    detail: `T\u1EA1o b\u1EA3n sao l\u01B0u \u0111\u1ED9c l\u1EADp ${backupId} (${meta.counts.classes} l\u1EDBp, ${meta.counts.students} HS, ${meta.counts.staff} nh\xE2n s\u1EF1, ${meta.attachmentsCount} t\u1EC7p \u0111\xEDnh k\xE8m, SHA-256: ${checksumSha256.slice(0, 12)}...)`
  });
  return meta;
}
function ensureDailyAutoBackup() {
  if (!backupsIndex.autoDailyEnabled) return;
  const lastMs = backupsIndex.lastBackupAt ? new Date(backupsIndex.lastBackupAt).getTime() : 0;
  const twentyFourHours = 24 * 60 * 60 * 1e3;
  if (!lastMs || Date.now() - lastMs >= twentyFourHours) {
    try {
      createBackupSnapshot({
        type: "auto_daily",
        actor: null,
        note: "B\u1EA3n sao l\u01B0u t\u1EF1 \u0111\u1ED9ng \u0111\u1ECBnh k\u1EF3 h\u1EB1ng ng\xE0y"
      });
    } catch (err) {
      backupsIndex.lastBackupStatus = "failed";
      writeJsonAtomic(BACKUPS_INDEX_FILE, backupsIndex);
      console.error("[Auto Backup Error]:", err);
    }
  }
}
var SESSION_SECRET = process.env.SESSION_SECRET?.trim() || authStore.sessionSecret;
var PARTY_CCCD_AES_KEY = crypto.scryptSync(
  process.env.PARTY_ENCRYPTION_KEY?.trim() || SESSION_SECRET,
  "edu-hoainhon-party-cccd-v1",
  32
);
function encryptCccd(plain) {
  const clean = plain.replace(/\D/g, "");
  if (!clean) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", PARTY_CCCD_AES_KEY, iv);
  const enc = Buffer.concat([cipher.update(clean, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
}
function decryptCccd(encrypted) {
  if (!encrypted || !encrypted.startsWith("enc:v1:")) return "";
  try {
    const parts = encrypted.split(":");
    if (parts.length !== 5) return "";
    const iv = Buffer.from(parts[2], "hex");
    const tag = Buffer.from(parts[3], "hex");
    const data = Buffer.from(parts[4], "hex");
    const decipher = crypto.createDecipheriv("aes-256-gcm", PARTY_CCCD_AES_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}
function syncUserPartyRolesFromMember(users, staffId, positions, isActiveParty) {
  if (!staffId) return users;
  const partyRoleSet = new Set(PARTY_ROLES.filter((r) => r !== "system_admin"));
  const nextPartyRoles = isActiveParty ? mapPartyPositionsToRoleCodes(positions) : [];
  return users.map((u) => {
    if (u.staffId !== staffId) return u;
    const nonPartyRoles = u.roles.filter((r) => !partyRoleSet.has(r));
    const mergedRoles = Array.from(/* @__PURE__ */ new Set([...nonPartyRoles, ...nextPartyRoles]));
    return {
      ...u,
      isPartyMember: isActiveParty,
      roles: mergedRoles.length > 0 ? mergedRoles : ["staff_member"]
    };
  });
}
function runSafePartyMigrationOnStartup() {
  const data = schoolDb.data;
  const legacyPlaceholderNames = /* @__PURE__ */ new Set([
    "Nguy\u1EC5n Trung L\u1EADp",
    "Tr\u1EA7n Th\u1ECB B\xEDch H\u1EA1nh",
    "L\xEA Th\u1ECB Thu H\xE0",
    "Ph\u1EA1m V\u0103n H\xF9ng",
    "Ng\xF4 Th\u1ECB Ph\u01B0\u01A1ng",
    "V\xF5 Th\u1ECB M\u1EF9 Linh",
    "Phan Thanh S\u01A1n",
    "\u0110\u1EB7ng Th\u1ECB Ng\u1ECDc \xC1nh",
    "B\xF9i Thanh T\xE2m",
    "Tr\u1EA7n V\u0103n Ki\xEAn"
  ]);
  const realStaffNames = new Set(data.staff.map((s) => s.fullName.trim()));
  const syncRes = syncPartyMembersWithStaff({
    staff: data.staff,
    existingPartyMembers: data.partyMembers || [],
    partyBranches: data.partyBranches || [],
    actorUid: ADMIN_UID
  });
  const committeeHasFakeSeed = legacyPlaceholderNames.has(data.partyCommittee?.secretaryName || "") && !realStaffNames.has(data.partyCommittee?.secretaryName || "");
  const branchesNeedNormalize = (data.partyBranches || []).some(
    (b) => !b.branchStatus || legacyPlaceholderNames.has(b.secretaryName) && !realStaffNames.has(b.secretaryName)
  );
  const missingHistoryArrays = !Array.isArray(data.partyPositionHistory) || !Array.isArray(data.partyTransferHistory) || !Array.isArray(data.partyChangeEvents);
  if (syncRes.createdCount > 0 || syncRes.migratedLegacyCount > 0 || committeeHasFakeSeed || branchesNeedNormalize || missingHistoryArrays) {
    try {
      createBackupSnapshot({
        type: "pre_restore",
        actor: null,
        note: "Sao l\u01B0u t\u1EF1 \u0111\u1ED9ng tr\u01B0\u1EDBc khi \u0111\u1ED3ng b\u1ED9 chu\u1EA9n h\xF3a Ph\xE2n h\u1EC7 \u0110\u1EA3ng b\u1ED9 v\u1EDBi danh s\xE1ch nh\xE2n s\u1EF1 th\u1EF1c t\u1EBF"
      });
    } catch (err) {
      console.warn("[Pre-migration backup notice]:", err);
    }
    const nextBranches = (data.partyBranches || []).map((b, idx) => {
      const cleanNameOrFallback = (name, fallback) => legacyPlaceholderNames.has(name) && !realStaffNames.has(name) ? fallback : name;
      return {
        ...b,
        code: b.code || `CB-${String(idx + 1).padStart(2, "0")}`,
        secretaryName: cleanNameOrFallback(b.secretaryName, "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh"),
        viceSecretaryName: cleanNameOrFallback(b.viceSecretaryName, "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh"),
        committeeMemberName: cleanNameOrFallback(b.committeeMemberName, "Ch\u01B0a ph\xE2n c\xF4ng"),
        committeeMemberNames: Array.isArray(b.committeeMemberNames) ? b.committeeMemberNames : [],
        committeeMemberStaffIds: Array.isArray(b.committeeMemberStaffIds) ? b.committeeMemberStaffIds : [],
        branchStatus: b.branchStatus || (b.status === "ended" ? "\u0110\xE3 k\u1EBFt th\xFAc" : "\u0110ang ho\u1EA1t \u0111\u1ED9ng")
      };
    });
    const nextCommittee = committeeHasFakeSeed ? {
      ...data.partyCommittee,
      secretaryName: "Ch\u01B0a x\xE1c nh\u1EADn theo quy\u1EBFt \u0111\u1ECBnh",
      secretaryStaffId: void 0,
      viceSecretaryName: "Ch\u01B0a x\xE1c nh\u1EADn theo quy\u1EBFt \u0111\u1ECBnh",
      viceSecretaryStaffId: void 0,
      committeeMembers: [],
      committeeMemberStaffIds: []
    } : {
      ...data.partyCommittee,
      committeeMemberStaffIds: Array.isArray(data.partyCommittee?.committeeMemberStaffIds) ? data.partyCommittee.committeeMemberStaffIds : []
    };
    schoolDb.data = {
      ...data,
      partyCommittee: nextCommittee,
      partyBranches: nextBranches,
      partyMembers: syncRes.partyMembers,
      partyPositionHistory: Array.isArray(data.partyPositionHistory) ? data.partyPositionHistory : [],
      partyTransferHistory: Array.isArray(data.partyTransferHistory) ? data.partyTransferHistory : [],
      partyChangeEvents: Array.isArray(data.partyChangeEvents) ? data.partyChangeEvents : []
    };
    schoolDb.version += 1;
    schoolDb.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    writeJsonAtomic(SCHOOL_DB_FILE, schoolDb);
  }
}
runSafePartyMigrationOnStartup();
var revokedTokens = /* @__PURE__ */ new Set();
var loginAttemptTracker = /* @__PURE__ */ new Map();
var sseSubscribers = /* @__PURE__ */ new Set();
function broadcastSyncEvent(payload) {
  const message = `event: state_updated
data: ${JSON.stringify(payload)}

`;
  for (const sub of sseSubscribers) {
    try {
      sub.res.write(message);
    } catch {
      sseSubscribers.delete(sub);
    }
  }
}
function makeServerId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
}
function hashSecret(password, salt) {
  const usedSalt = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, usedSalt, 64).toString("hex");
  return { salt: usedSalt, hash: derived };
}
function verifySecret(password, salt, expectedHash) {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
function ensureSuperAdminCredentialBootstrapped() {
  const existing = authStore.credentials[ADMIN_UID];
  if (!existing) {
    const hashed = hashSecret(DEFAULT_ADMIN_PASSWORD2);
    authStore.credentials[ADMIN_UID] = {
      salt: hashed.salt,
      hash: hashed.hash,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      isDefaultPassword: true,
      mustChangePassword: false,
      twoFactorEnabled: false
    };
    writeJsonAtomic(AUTH_CRED_FILE, authStore);
  } else if (existing.mustChangePassword) {
    existing.mustChangePassword = false;
    if (verifySecret(DEFAULT_ADMIN_PASSWORD2, existing.salt, existing.hash)) {
      existing.isDefaultPassword = true;
    }
    writeJsonAtomic(AUTH_CRED_FILE, authStore);
  }
}
ensureSuperAdminCredentialBootstrapped();
function verifyUserPassword(user, candidatePassword) {
  const cleanCandidate = candidatePassword.trim();
  const stored = authStore.credentials[user.uid];
  if (stored?.salt && stored?.hash) {
    return verifySecret(cleanCandidate, stored.salt, stored.hash);
  }
  const defaultPw = isAdminAccount(user) ? DEFAULT_ADMIN_PASSWORD2 : DEFAULT_STAFF_PASSWORD2;
  const candidateBuf = Buffer.from(cleanCandidate, "utf8");
  const expectedBuf = Buffer.from(defaultPw, "utf8");
  if (candidateBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(candidateBuf, expectedBuf);
}
function signSessionToken(payload) {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}
function verifySessionToken(token) {
  if (!token || revokedTokens.has(token)) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(body).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!decoded.uid || typeof decoded.exp !== "number" || decoded.exp < Date.now()) {
      return null;
    }
    if (decoded.sid && sessionsStore.revokedSessionIds?.[decoded.sid]) {
      return null;
    }
    if (!IS_VERCEL && decoded.sid && !sessionsStore.sessions[decoded.sid]) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
function getBearerToken(req) {
  const header = req.headers.authorization;
  if (header && typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  const queryTok = req.query.token;
  if (typeof queryTok === "string" && queryTok.trim()) {
    return queryTok.trim();
  }
  return null;
}
function resolveAuthenticatedSession(req) {
  const token = getBearerToken(req);
  if (!token) return null;
  const verified = verifySessionToken(token);
  if (!verified) return null;
  const user = schoolDb.data.users.find((u) => u.uid === verified.uid && u.status !== "inactive") || null;
  if (!user) return null;
  if (verified.sid && sessionsStore.sessions[verified.sid]) {
    sessionsStore.sessions[verified.sid].lastActiveAt = (/* @__PURE__ */ new Date()).toISOString();
  }
  return { user, sid: verified.sid };
}
function resolveAuthenticatedUser(req) {
  return resolveAuthenticatedSession(req)?.user || null;
}
function findAccountByIdentifier(identifier) {
  return findLoginAccount(schoolDb.data.users, identifier);
}
function serializeAuthUser(user) {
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
    twoFactorEnabled: Boolean(cred?.twoFactorEnabled && cred?.twoFactorSecret)
  };
}
function ensureNewUsersInGeneralAnnouncements(data) {
  const allActiveUsers = data.users.filter((u) => u.status !== "inactive");
  const allUids = allActiveUsers.map((u) => u.uid);
  const partyUids = allActiveUsers.filter((u) => resolvePermissions(u).canAccessParty).map((u) => u.uid);
  const updatedAnnouncements = data.announcements.map((ann) => {
    if (ann.status !== "published") return ann;
    if (ann.category === "party") {
      if (ann.targetScope.toLowerCase().includes("to\xE0n th\u1EC3")) {
        const merged = Array.from(/* @__PURE__ */ new Set([...ann.recipientUserIds, ...partyUids]));
        return merged.length === ann.recipientUserIds.length ? ann : { ...ann, recipientUserIds: merged };
      }
      return ann;
    }
    if (ann.targetScope.toLowerCase().includes("to\xE0n th\u1EC3")) {
      const merged = Array.from(/* @__PURE__ */ new Set([...ann.recipientUserIds, ...allUids]));
      return merged.length === ann.recipientUserIds.length ? ann : { ...ann, recipientUserIds: merged };
    }
    return ann;
  });
  return {
    ...data,
    announcements: updatedAnnouncements
  };
}
function persistSchoolDb(nextState, meta) {
  const nextVersion = schoolDb.version + 1;
  const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  schoolDb = {
    version: nextVersion,
    updatedAt,
    data: nextState
  };
  writeJsonAtomic(SCHOOL_DB_FILE, schoolDb);
  broadcastSyncEvent({
    version: nextVersion,
    updatedAt,
    sourceClientId: meta?.clientId,
    actorName: meta?.actorName
  });
  return { version: nextVersion, updatedAt };
}
function detectValidImageFormat(buf, fileName, mimeType) {
  if (buf.length < 12) return null;
  const isJpeg = buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
  const isPng = buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71;
  const isWebp = buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP";
  if (isPng) return { ext: ".png", mime: "image/png" };
  if (isJpeg) return { ext: ".jpg", mime: "image/jpeg" };
  if (isWebp) return { ext: ".webp", mime: "image/webp" };
  const ext = path3.extname(fileName || "").toLowerCase();
  const safeMime = (mimeType || "").toLowerCase();
  if ((ext === ".jpg" || ext === ".jpeg" || ext === ".png" || ext === ".webp") && safeMime.startsWith("image/")) {
    return null;
  }
  return null;
}
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
function createExpressApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "75mb" }));
  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    if (req.method === "OPTIONS") {
      res.setHeader("Allow", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Client-Id");
      return res.status(204).end();
    }
    return next();
  });
  if (isCloudBlobEnabled()) {
    app.use("/api", async (req, res, next) => {
      try {
        const mustForceHydrate = req.method !== "GET" || req.path === "/auth/me";
        await hydrateCloudStateIfStale(mustForceHydrate);
      } catch (err) {
        console.warn("[CloudHydrate] warning:", err instanceof Error ? err.message : err);
      }
      if (IS_VERCEL && req.method !== "GET" && req.method !== "HEAD") {
        const origJson = res.json.bind(res);
        res.json = ((body) => {
          void flushCloudWrites().finally(() => {
            origJson(body);
          });
          return res;
        });
      }
      next();
    });
  }
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "EDU-HOAI-NHON",
      runtime: IS_VERCEL ? "vercel-serverless" : "node-express",
      cloudStorage: isCloudBlobEnabled(),
      dbVersion: schoolDb.version,
      dbUpdatedAt: schoolDb.updatedAt,
      aiReady: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY")
    });
  });
  app.get("/api/auth/status", (_req, res) => {
    res.json({
      envPasscodeConfigured: true,
      adminClaimed: true,
      accounts: schoolDb.data.users.filter((u) => u.status !== "inactive").map((u) => {
        const perms = resolvePermissions(u);
        const cred = authStore.credentials[u.uid];
        return {
          uid: u.uid,
          username: isAdminAccount(u) ? ADMIN_USERNAME : u.email.trim().toLowerCase(),
          email: u.email,
          fullName: u.fullName,
          roleGroup: perms.roleGroupLabel,
          hasCustomPassword: Boolean(cred && !cred.isDefaultPassword && !cred.mustChangePassword)
        };
      })
    });
  });
  app.post("/api/auth/login", (req, res) => {
    const ip = String(req.headers["x-forwarded-for"] || req.ip || "local").split(",")[0].trim();
    const userAgent = String(req.headers["user-agent"] || "Unknown").slice(0, 140);
    const now = Date.now();
    const record = loginAttemptTracker.get(ip);
    if (record && record.resetAt > now && record.count >= 25) {
      return res.status(429).json({
        error: "Qu\xE1 nhi\u1EC1u l\u1EA7n \u0111\u0103ng nh\u1EADp sai. Vui l\xF2ng th\u1EED l\u1EA1i sau \xEDt ph\xFAt."
      });
    }
    const { username, password, totpCode, recoveryCode } = req.body ?? {};
    if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password.trim()) {
      return res.status(400).json({
        error: "Vui l\xF2ng nh\u1EADp \u0111\u1EA7y \u0111\u1EE7 T\xEAn \u0111\u0103ng nh\u1EADp (admin ho\u1EB7c email nh\xE2n s\u1EF1) v\xE0 M\u1EADt kh\u1EA9u."
      });
    }
    const account = findAccountByIdentifier(username.trim().toLowerCase());
    if (account && account.status === "inactive") {
      const linkedStaff = account.staffId ? schoolDb.data.staff.find((s) => s.id === account.staffId) : void 0;
      const reasonMsg = account.lockedReason || (linkedStaff && (linkedStaff.workStatus === "Ngh\u1EC9 h\u01B0u" || linkedStaff.workStatus === "Chuy\u1EC3n c\xF4ng t\xE1c") ? `Nh\xE2n s\u1EF1 \u0111\xE3 ${linkedStaff.workStatus.toLowerCase()}, t\xE0i kho\u1EA3n \u0111\xE3 b\u1ECB v\xF4 hi\u1EC7u h\xF3a.` : "T\xE0i kho\u1EA3n n\xE0y \u0111ang b\u1ECB kh\xF3a b\u1EDFi Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng. Vui l\xF2ng li\xEAn h\u1EC7 SUPER ADMIN.");
      appendServerAuditLog({
        actor: account,
        action: "\u0110\u0103ng nh\u1EADp t\xE0i kho\u1EA3n b\u1ECB kh\xF3a",
        actionType: "auth_login_failed",
        module: "X\xE1c th\u1EF1c & T\xE0i kho\u1EA3n",
        targetType: "account",
        targetId: account.uid,
        targetLabel: isAdminAccount(account) ? ADMIN_USERNAME : account.email,
        result: "failed",
        ipAddress: ip,
        userAgent,
        detail: `T\u1EEB ch\u1ED1i \u0111\u0103ng nh\u1EADp v\xEC t\xE0i kho\u1EA3n "${account.fullName}" \u0111ang b\u1ECB kh\xF3a (${reasonMsg}).`
      });
      return res.status(403).json({
        error: reasonMsg
      });
    }
    const passwordValid = Boolean(account && verifyUserPassword(account, password));
    if (!account || !passwordValid) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      loginAttemptTracker.set(ip, { count: nextCount, resetAt: now + 5 * 60 * 1e3 });
      appendServerAuditLog({
        actor: account || null,
        actorFallbackUsername: username.trim(),
        action: "\u0110\u0103ng nh\u1EADp th\u1EA5t b\u1EA1i",
        actionType: "auth_login_failed",
        module: "X\xE1c th\u1EF1c & T\xE0i kho\u1EA3n",
        targetType: "account",
        targetLabel: username.trim(),
        result: "failed",
        ipAddress: ip,
        userAgent,
        detail: `\u0110\u0103ng nh\u1EADp kh\xF4ng th\xE0nh c\xF4ng cho t\xE0i kho\u1EA3n "${username.trim()}" (l\u1EA7n sai th\u1EE9 ${nextCount}).`
      });
      return res.status(401).json({
        error: "T\xEAn \u0111\u0103ng nh\u1EADp ho\u1EB7c m\u1EADt kh\u1EA9u ch\u01B0a ch\xEDnh x\xE1c."
      });
    }
    const cred = authStore.credentials[account.uid];
    if (cred?.twoFactorEnabled && cred?.twoFactorSecret) {
      const hasTotp = typeof totpCode === "string" && totpCode.trim().length > 0;
      const hasRecovery = typeof recoveryCode === "string" && recoveryCode.trim().length > 0;
      if (!hasTotp && !hasRecovery) {
        return res.status(200).json({
          ok: false,
          requires2FA: true,
          message: "T\xE0i kho\u1EA3n \u0111\xE3 b\u1EADt x\xE1c th\u1EF1c hai l\u1EDBp (2FA). Vui l\xF2ng nh\u1EADp m\xE3 6 s\u1ED1 ho\u1EB7c m\xE3 kh\xF4i ph\u1EE5c."
        });
      }
      let secondFactorOk = false;
      if (hasTotp && verifyTotpCode(cred.twoFactorSecret, totpCode)) {
        secondFactorOk = true;
      } else if (hasRecovery && Array.isArray(cred.recoveryCodeHashes)) {
        const cleanRec = recoveryCode.trim().toUpperCase();
        const matchedIdx = cred.recoveryCodeHashes.findIndex(
          (rc) => verifySecret(cleanRec, rc.salt, rc.hash)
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
          action: "X\xE1c th\u1EF1c 2FA th\u1EA5t b\u1EA1i",
          actionType: "auth_2fa_failed",
          module: "X\xE1c th\u1EF1c & T\xE0i kho\u1EA3n",
          targetType: "account",
          targetId: account.uid,
          targetLabel: isAdminAccount(account) ? ADMIN_USERNAME : account.email,
          result: "failed",
          ipAddress: ip,
          userAgent,
          detail: `M\xE3 2FA / m\xE3 kh\xF4i ph\u1EE5c kh\xF4ng h\u1EE3p l\u1EC7 cho t\xE0i kho\u1EA3n ${account.fullName}.`
        });
        return res.status(401).json({
          error: "M\xE3 x\xE1c th\u1EF1c 2FA (6 s\u1ED1) ho\u1EB7c m\xE3 kh\xF4i ph\u1EE5c kh\xF4ng ch\xEDnh x\xE1c.",
          requires2FA: true
        });
      }
    }
    const priorFailedCount = record && record.resetAt > now ? record.count : 0;
    const isNewLocation = Boolean(
      cred?.lastKnownIp && cred.lastKnownIp !== ip && ip !== "::1" && ip !== "127.0.0.1"
    );
    const suspiciousWarning = priorFailedCount >= 3 ? `C\u1EA3nh b\xE1o b\u1EA3o m\u1EADt: C\xF3 ${priorFailedCount} l\u1EA7n th\u1EED \u0111\u0103ng nh\u1EADp sai tr\u01B0\u1EDBc khi \u0111\u0103ng nh\u1EADp th\xE0nh c\xF4ng.` : isNewLocation ? `C\u1EA3nh b\xE1o b\u1EA3o m\u1EADt: Ph\xE1t hi\u1EC7n \u0111\u0103ng nh\u1EADp t\u1EEB \u0111\u1ECBa ch\u1EC9 m\u1EA1ng m\u1EDBi (${ip}).` : void 0;
    loginAttemptTracker.delete(ip);
    const sid = makeServerId("ses");
    const exp = now + SESSION_TTL_MS;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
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
      exp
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
      exp
    });
    appendServerAuditLog({
      actor: account,
      action: suspiciousWarning ? "\u0110\u0103ng nh\u1EADp h\u1EC7 th\u1ED1ng (C\u1EA3nh b\xE1o b\u1EA5t th\u01B0\u1EDDng)" : "\u0110\u0103ng nh\u1EADp h\u1EC7 th\u1ED1ng",
      actionType: "auth_login",
      module: "X\xE1c th\u1EF1c & T\xE0i kho\u1EA3n",
      targetType: "account",
      targetId: account.uid,
      targetLabel: resolvedUsername,
      sessionId: sid,
      ipAddress: ip,
      userAgent,
      detail: `${account.fullName} \u0111\u0103ng nh\u1EADp th\xE0nh c\xF4ng (Phi\xEAn: ${sid}).${suspiciousWarning ? ` ${suspiciousWarning}` : ""}`
    });
    return res.json({
      ok: true,
      token,
      sessionId: sid,
      suspiciousWarning,
      user: serializeAuthUser(account)
    });
  });
  app.all("/api/auth/login", (_req, res) => {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({
      error: "Ph\u01B0\u01A1ng th\u1EE9c HTTP kh\xF4ng h\u1EE3p l\u1EC7. Vui l\xF2ng g\u1EEDi y\xEAu c\u1EA7u POST /api/auth/login."
    });
  });
  app.get("/api/auth/me", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) {
      return res.status(401).json({ error: "Phi\xEAn \u0111\u0103ng nh\u1EADp kh\xF4ng h\u1EE3p l\u1EC7 ho\u1EB7c \u0111\xE3 h\u1EBFt h\u1EA1n." });
    }
    return res.json({
      ok: true,
      sessionId: sess.sid,
      user: serializeAuthUser(sess.user)
    });
  });
  app.post("/api/auth/logout", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    const token = getBearerToken(req);
    if (token) {
      revokedTokens.add(token);
    }
    if (sess?.sid) {
      delete sessionsStore.sessions[sess.sid];
      if (!sessionsStore.revokedSessionIds) sessionsStore.revokedSessionIds = {};
      sessionsStore.revokedSessionIds[sess.sid] = (/* @__PURE__ */ new Date()).toISOString();
      saveSessionsStore();
    }
    if (sess?.user) {
      appendServerAuditLog({
        actor: sess.user,
        action: "\u0110\u0103ng xu\u1EA5t h\u1EC7 th\u1ED1ng",
        actionType: "auth_logout",
        module: "X\xE1c th\u1EF1c & T\xE0i kho\u1EA3n",
        targetType: "account",
        targetId: sess.user.uid,
        targetLabel: sess.user.fullName,
        sessionId: sess.sid,
        detail: `${sess.user.fullName} \u0111\xE3 \u0111\u0103ng xu\u1EA5t kh\u1ECFi phi\xEAn l\xE0m vi\u1EC7c.`
      });
    }
    return res.json({ ok: true });
  });
  app.post("/api/auth/refresh", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) {
      return res.status(401).json({ error: "Phi\xEAn \u0111\u0103ng nh\u1EADp \u0111\xE3 h\u1EBFt h\u1EA1n. Vui l\xF2ng \u0111\u0103ng nh\u1EADp l\u1EA1i." });
    }
    const sid = sess.sid || makeServerId("ses");
    const exp = Date.now() + SESSION_TTL_MS;
    const resolvedUsername = isAdminAccount(sess.user) ? ADMIN_USERNAME : sess.user.email.trim().toLowerCase();
    const ip = String(req.headers["x-forwarded-for"] || req.ip || "local").split(",")[0].trim();
    const userAgent = String(req.headers["user-agent"] || "Unknown").slice(0, 140);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    sessionsStore.sessions[sid] = {
      sid,
      uid: sess.user.uid,
      username: resolvedUsername,
      fullName: sess.user.fullName,
      ipAddress: ip,
      userAgent,
      createdAt: sessionsStore.sessions[sid]?.createdAt || nowIso,
      lastActiveAt: nowIso,
      exp
    };
    saveSessionsStore();
    const token = signSessionToken({
      sid,
      uid: sess.user.uid,
      username: resolvedUsername,
      roles: sess.user.roles,
      exp
    });
    return res.json({
      ok: true,
      token,
      sessionId: sid,
      user: serializeAuthUser(sess.user)
    });
  });
  app.post("/api/auth/google-exchange", async (req, res) => {
    const { idToken } = req.body ?? {};
    if (typeof idToken !== "string" || !idToken.trim()) {
      return res.status(400).json({ error: "Thi\u1EBFu m\xE3 x\xE1c th\u1EF1c Google (idToken)." });
    }
    try {
      const firebaseConfigPath = path3.resolve(__dirname, "firebase-applet-config.json");
      let apiKey = process.env.FIREBASE_WEB_API_KEY?.trim() || "";
      if (!apiKey && fs2.existsSync(firebaseConfigPath)) {
        const cfg = JSON.parse(fs2.readFileSync(firebaseConfigPath, "utf8"));
        apiKey = cfg.apiKey || "";
      }
      if (!apiKey) {
        return res.status(503).json({ error: "M\xE1y ch\u1EE7 ch\u01B0a c\u1EA5u h\xECnh x\xE1c th\u1EF1c Google Firebase." });
      }
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: idToken.trim() })
        }
      );
      if (!lookupRes.ok) {
        return res.status(401).json({ error: "M\xE3 x\xE1c th\u1EF1c Google kh\xF4ng h\u1EE3p l\u1EC7 ho\u1EB7c \u0111\xE3 h\u1EBFt h\u1EA1n." });
      }
      const lookupJson = await lookupRes.json();
      const gUser = lookupJson.users?.[0];
      const verifiedEmail = (gUser?.email || "").trim().toLowerCase();
      if (!verifiedEmail || !gUser?.emailVerified) {
        return res.status(401).json({ error: "Email Google ch\u01B0a \u0111\u01B0\u1EE3c x\xE1c minh." });
      }
      const account = findAccountByIdentifier(verifiedEmail);
      if (!account) {
        return res.status(403).json({
          error: `Email Google "${verifiedEmail}" ch\u01B0a \u0111\u01B0\u1EE3c li\xEAn k\u1EBFt v\u1EDBi h\u1ED3 s\u01A1 nh\xE2n s\u1EF1 ch\xEDnh th\u1EE9c. Vui l\xF2ng li\xEAn h\u1EC7 Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng \u0111\u1EC3 li\xEAn k\u1EBFt t\xE0i kho\u1EA3n.`
        });
      }
      if (account.status === "inactive") {
        return res.status(403).json({
          error: account.lockedReason || "T\xE0i kho\u1EA3n n\xE0y \u0111ang b\u1ECB kh\xF3a b\u1EDFi Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng."
        });
      }
      const ip = String(req.headers["x-forwarded-for"] || req.ip || "local").split(",")[0].trim();
      const userAgent = String(req.headers["user-agent"] || "Unknown").slice(0, 140);
      const sid = makeServerId("ses");
      const exp = Date.now() + SESSION_TTL_MS;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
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
        exp
      };
      saveSessionsStore();
      const token = signSessionToken({
        sid,
        uid: account.uid,
        username: resolvedUsername,
        roles: account.roles,
        exp
      });
      appendServerAuditLog({
        actor: account,
        action: "\u0110\u0103ng nh\u1EADp qua Google (\u0111\u1ED3ng b\u1ED9 phi\xEAn m\xE1y ch\u1EE7)",
        actionType: "auth_login",
        module: "X\xE1c th\u1EF1c & T\xE0i kho\u1EA3n",
        targetType: "account",
        targetId: account.uid,
        targetLabel: verifiedEmail,
        sessionId: sid,
        ipAddress: ip,
        userAgent,
        detail: `${account.fullName} \u0111\u0103ng nh\u1EADp Google (${verifiedEmail}) v\xE0 \u0111\u1ED3ng b\u1ED9 phi\xEAn m\xE1y ch\u1EE7 ${sid}.`
      });
      return res.json({
        ok: true,
        token,
        sessionId: sid,
        user: serializeAuthUser(account)
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i x\xE1c th\u1EF1c Google";
      return res.status(502).json({ error: `Kh\xF4ng th\u1EC3 x\xE1c minh t\xE0i kho\u1EA3n Google: ${msg}` });
    }
  });
  app.get("/api/auth/sessions", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const isSuperAdmin = isAdminAccount(sess.user);
    const now = Date.now();
    const list = [];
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
          isCurrent: sid === sess.sid
        });
      }
    }
    list.sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
    return res.json({ ok: true, sessions: list });
  });
  app.post("/api/auth/sessions/:sid/revoke", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const targetSid = String(req.params.sid || "").trim();
    const target = sessionsStore.sessions[targetSid];
    if (!target) return res.status(404).json({ error: "Phi\xEAn \u0111\u0103ng nh\u1EADp kh\xF4ng t\u1ED3n t\u1EA1i ho\u1EB7c \u0111\xE3 k\u1EBFt th\xFAc." });
    const isSuperAdmin = isAdminAccount(sess.user);
    if (!isSuperAdmin && target.uid !== sess.user.uid) {
      return res.status(403).json({ error: "B\u1EA1n ch\u1EC9 c\xF3 quy\u1EC1n thu h\u1ED3i phi\xEAn \u0111\u0103ng nh\u1EADp c\u1EE7a ch\xEDnh m\xECnh." });
    }
    delete sessionsStore.sessions[targetSid];
    if (!sessionsStore.revokedSessionIds) sessionsStore.revokedSessionIds = {};
    sessionsStore.revokedSessionIds[targetSid] = (/* @__PURE__ */ new Date()).toISOString();
    saveSessionsStore();
    appendServerAuditLog({
      actor: sess.user,
      action: "Thu h\u1ED3i phi\xEAn \u0111\u0103ng nh\u1EADp",
      actionType: "auth_session_revoke",
      module: "X\xE1c th\u1EF1c & T\xE0i kho\u1EA3n",
      targetType: "session",
      targetId: targetSid,
      targetLabel: target.username,
      sessionId: sess.sid,
      detail: `Thu h\u1ED3i ngay phi\xEAn ${targetSid} c\u1EE7a t\xE0i kho\u1EA3n ${target.fullName} (${target.ipAddress}).`
    });
    return res.json({ ok: true, revokedSid: targetSid });
  });
  app.post("/api/auth/2fa/setup", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const secret = generateBase32Secret(20);
    const existing = authStore.credentials[sess.user.uid];
    if (existing) {
      existing.pendingTwoFactorSecret = secret;
    } else {
      const hashed = hashSecret(
        isAdminAccount(sess.user) ? DEFAULT_ADMIN_PASSWORD2 : DEFAULT_STAFF_PASSWORD2
      );
      authStore.credentials[sess.user.uid] = {
        salt: hashed.salt,
        hash: hashed.hash,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        pendingTwoFactorSecret: secret
      };
    }
    writeJsonAtomic(AUTH_CRED_FILE, authStore);
    const accountLabel = encodeURIComponent(
      isAdminAccount(sess.user) ? "admin@thhoainhon" : sess.user.email
    );
    const otpauthUrl = `otpauth://totp/EDU-HOAI-NHON:${accountLabel}?secret=${secret}&issuer=EDU-HOAI-NHON&digits=6&period=30`;
    return res.json({ ok: true, secret, otpauthUrl });
  });
  app.post("/api/auth/2fa/verify-enable", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const code = String(req.body?.code || "").trim();
    const cred = authStore.credentials[sess.user.uid];
    if (!cred?.pendingTwoFactorSecret) {
      return res.status(400).json({ error: "Ch\u01B0a kh\u1EDFi t\u1EA1o m\xE3 b\xED m\u1EADt 2FA. Vui l\xF2ng nh\u1EA5n B\u1EAFt \u0111\u1EA7u thi\u1EBFt l\u1EADp." });
    }
    if (!verifyTotpCode(cred.pendingTwoFactorSecret, code)) {
      return res.status(400).json({ error: "M\xE3 x\xE1c th\u1EF1c 6 s\u1ED1 ch\u01B0a ch\xEDnh x\xE1c ho\u1EB7c \u0111\xE3 h\u1EBFt h\u1EA1n." });
    }
    const recoveryCodes = Array.from(
      { length: 6 },
      () => `${crypto.randomBytes(2).toString("hex")}-${crypto.randomBytes(2).toString("hex")}`.toUpperCase()
    );
    cred.twoFactorSecret = cred.pendingTwoFactorSecret;
    cred.pendingTwoFactorSecret = void 0;
    cred.twoFactorEnabled = true;
    cred.recoveryCodeHashes = recoveryCodes.map((c) => hashSecret(c));
    writeJsonAtomic(AUTH_CRED_FILE, authStore);
    appendServerAuditLog({
      actor: sess.user,
      action: "K\xEDch ho\u1EA1t x\xE1c th\u1EF1c 2 l\u1EDBp (2FA)",
      actionType: "auth_2fa_enable",
      module: "X\xE1c th\u1EF1c & T\xE0i kho\u1EA3n",
      targetType: "account",
      targetId: sess.user.uid,
      targetLabel: isAdminAccount(sess.user) ? ADMIN_USERNAME : sess.user.email,
      sessionId: sess.sid,
      detail: `${sess.user.fullName} \u0111\xE3 b\u1EADt b\u1EA3o m\u1EADt x\xE1c th\u1EF1c 2 l\u1EDBp (TOTP 2FA).`
    });
    return res.json({ ok: true, recoveryCodes, user: serializeAuthUser(sess.user) });
  });
  app.post("/api/auth/2fa/disable", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const currentPassword = String(req.body?.currentPassword || "").trim();
    if (!verifyUserPassword(sess.user, currentPassword)) {
      return res.status(400).json({ error: "M\u1EADt kh\u1EA9u hi\u1EC7n t\u1EA1i ch\u01B0a ch\xEDnh x\xE1c." });
    }
    const cred = authStore.credentials[sess.user.uid];
    if (cred) {
      cred.twoFactorEnabled = false;
      cred.twoFactorSecret = void 0;
      cred.pendingTwoFactorSecret = void 0;
      cred.recoveryCodeHashes = void 0;
      writeJsonAtomic(AUTH_CRED_FILE, authStore);
    }
    appendServerAuditLog({
      actor: sess.user,
      action: "T\u1EAFt x\xE1c th\u1EF1c 2 l\u1EDBp (2FA)",
      actionType: "auth_2fa_disable",
      module: "X\xE1c th\u1EF1c & T\xE0i kho\u1EA3n",
      targetType: "account",
      targetId: sess.user.uid,
      targetLabel: isAdminAccount(sess.user) ? ADMIN_USERNAME : sess.user.email,
      sessionId: sess.sid,
      detail: `${sess.user.fullName} \u0111\xE3 t\u1EAFt x\xE1c th\u1EF1c 2 l\u1EDBp (2FA).`
    });
    return res.json({ ok: true, user: serializeAuthUser(sess.user) });
  });
  app.post("/api/auth/change-password", (req, res) => {
    const account = resolveAuthenticatedUser(req);
    if (!account) {
      return res.status(401).json({
        error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp t\xE0i kho\u1EA3n tr\u01B0\u1EDBc khi thay \u0111\u1ED5i m\u1EADt kh\u1EA9u."
      });
    }
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return res.status(400).json({
        error: "Vui l\xF2ng nh\u1EADp \u0111\u1EA7y \u0111\u1EE7 m\u1EADt kh\u1EA9u hi\u1EC7n t\u1EA1i v\xE0 m\u1EADt kh\u1EA9u m\u1EDBi."
      });
    }
    const cleanCurrent = currentPassword.trim();
    const cleanNew = newPassword.trim();
    if (!verifyUserPassword(account, cleanCurrent)) {
      return res.status(400).json({
        error: "M\u1EADt kh\u1EA9u hi\u1EC7n t\u1EA1i ch\u01B0a ch\xEDnh x\xE1c."
      });
    }
    if (cleanNew.length < 6 || cleanNew.length > 100) {
      return res.status(400).json({
        error: "M\u1EADt kh\u1EA9u m\u1EDBi ph\u1EA3i c\xF3 \u0111\u1ED9 d\xE0i t\u1EEB 6 \u0111\u1EBFn 100 k\xFD t\u1EF1."
      });
    }
    if (cleanNew === cleanCurrent) {
      return res.status(400).json({
        error: "M\u1EADt kh\u1EA9u m\u1EDBi ph\u1EA3i kh\xE1c m\u1EADt kh\u1EA9u hi\u1EC7n t\u1EA1i."
      });
    }
    const hashed = hashSecret(cleanNew);
    const existingCred = authStore.credentials[account.uid];
    authStore.credentials[account.uid] = {
      ...existingCred,
      salt: hashed.salt,
      hash: hashed.hash,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      isDefaultPassword: false,
      mustChangePassword: false
    };
    writeJsonAtomic(AUTH_CRED_FILE, authStore);
    appendServerAuditLog({
      actor: account,
      action: "\u0110\u1ED5i m\u1EADt kh\u1EA9u t\xE0i kho\u1EA3n",
      actionType: "auth_change_password",
      module: "X\xE1c th\u1EF1c & T\xE0i kho\u1EA3n",
      targetType: "account",
      targetId: account.uid,
      targetLabel: isAdminAccount(account) ? ADMIN_USERNAME : account.email,
      detail: `${account.fullName} t\u1EF1 thay \u0111\u1ED5i m\u1EADt kh\u1EA9u \u0111\u0103ng nh\u1EADp th\xE0nh c\xF4ng.`
    });
    return res.json({
      ok: true,
      message: "\u0110\xE3 thay \u0111\u1ED5i m\u1EADt kh\u1EA9u th\xE0nh c\xF4ng! M\u1EADt kh\u1EA9u m\u1EDBi \u0111\xE3 \u0111\u01B0\u1EE3c l\u01B0u tr\u1EF1c tuy\u1EBFn."
    });
  });
  app.post("/api/auth/set-password", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor || !isAdminAccount(actor)) {
      return res.status(403).json({
        error: "Ch\u1EC9 t\xE0i kho\u1EA3n Qu\u1EA3n tr\u1ECB nh\xE0 tr\u01B0\u1EDDng (admin) m\u1EDBi c\xF3 quy\u1EC1n \u0111\u1EB7t l\u1EA1i m\u1EADt kh\u1EA9u."
      });
    }
    const { targetUid, targetUsername, newPassword, resetToDefault, resetAllToDefault } = req.body ?? {};
    if (resetAllToDefault === true) {
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const existingAdminCred = authStore.credentials[ADMIN_UID];
      const adminHashed = hashSecret(DEFAULT_ADMIN_PASSWORD2);
      authStore.credentials = {
        [ADMIN_UID]: {
          ...existingAdminCred || {},
          salt: adminHashed.salt,
          hash: adminHashed.hash,
          updatedAt: nowIso,
          isDefaultPassword: true,
          mustChangePassword: false
        }
      };
      writeJsonAtomic(AUTH_CRED_FILE, authStore);
      appendServerAuditLog({
        actor,
        action: "\u0110\u1EB7t l\u1EA1i m\u1EADt kh\u1EA9u m\u1EB7c \u0111\u1ECBnh to\xE0n h\u1EC7 th\u1ED1ng",
        actionType: "auth_reset_password",
        module: "Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng",
        targetType: "account",
        targetId: "ALL",
        targetLabel: "To\xE0n b\u1ED9 t\xE0i kho\u1EA3n",
        detail: `SUPER ADMIN kh\xF4i ph\u1EE5c m\u1EADt kh\u1EA9u m\u1EB7c \u0111\u1ECBnh (${DEFAULT_STAFF_PASSWORD2}) cho t\u1EA5t c\u1EA3 ${schoolDb.data.users.length} t\xE0i kho\u1EA3n.`
      });
      return res.json({
        ok: true,
        message: `\u0110\xE3 \u0111\u1EB7t l\u1EA1i m\u1EADt kh\u1EA9u m\u1EB7c \u0111\u1ECBnh (${DEFAULT_STAFF_PASSWORD2}) cho t\u1EA5t c\u1EA3 t\xE0i kho\u1EA3n.`
      });
    }
    const target = typeof targetUid === "string" && schoolDb.data.users.find((u) => u.uid === targetUid) || typeof targetUsername === "string" && findAccountByIdentifier(targetUsername) || void 0;
    if (!target) {
      return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y t\xE0i kho\u1EA3n c\u1EA7n \u0111\u1EB7t l\u1EA1i m\u1EADt kh\u1EA9u." });
    }
    if (resetToDefault === true) {
      if (isAdminAccount(target) && target.uid === ADMIN_UID) {
        const existingAdminCred = authStore.credentials[ADMIN_UID];
        const hashed2 = hashSecret(DEFAULT_ADMIN_PASSWORD2);
        authStore.credentials[ADMIN_UID] = {
          ...existingAdminCred || {},
          salt: hashed2.salt,
          hash: hashed2.hash,
          updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
          isDefaultPassword: true,
          mustChangePassword: false
        };
      } else {
        delete authStore.credentials[target.uid];
      }
      writeJsonAtomic(AUTH_CRED_FILE, authStore);
      const label2 = isAdminAccount(target) ? ADMIN_USERNAME : target.email;
      appendServerAuditLog({
        actor,
        action: "Kh\xF4i ph\u1EE5c m\u1EADt kh\u1EA9u m\u1EB7c \u0111\u1ECBnh",
        actionType: "auth_reset_password",
        module: "Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng",
        targetType: "account",
        targetId: target.uid,
        targetLabel: label2,
        detail: `Qu\u1EA3n tr\u1ECB vi\xEAn kh\xF4i ph\u1EE5c m\u1EADt kh\u1EA9u m\u1EB7c \u0111\u1ECBnh (${DEFAULT_STAFF_PASSWORD2}) cho t\xE0i kho\u1EA3n ${target.fullName} (${label2}).`
      });
      return res.json({
        ok: true,
        message: `\u0110\xE3 kh\xF4i ph\u1EE5c m\u1EADt kh\u1EA9u m\u1EB7c \u0111\u1ECBnh (${DEFAULT_STAFF_PASSWORD2}) cho t\xE0i kho\u1EA3n ${label2}.`
      });
    }
    if (typeof newPassword !== "string" || newPassword.trim().length < 6 || newPassword.length > 100) {
      return res.status(400).json({
        error: "M\u1EADt kh\u1EA9u m\u1EDBi ph\u1EA3i c\xF3 \u0111\u1ED9 d\xE0i t\u1EEB 6 \u0111\u1EBFn 100 k\xFD t\u1EF1."
      });
    }
    const hashed = hashSecret(newPassword.trim());
    const existingTargetCred = authStore.credentials[target.uid];
    authStore.credentials[target.uid] = {
      ...existingTargetCred || {},
      salt: hashed.salt,
      hash: hashed.hash,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      isDefaultPassword: false,
      mustChangePassword: false
    };
    writeJsonAtomic(AUTH_CRED_FILE, authStore);
    const label = isAdminAccount(target) ? ADMIN_USERNAME : target.email;
    return res.json({
      ok: true,
      message: `\u0110\xE3 c\u1EADp nh\u1EADt m\u1EADt kh\u1EA9u m\u1EDBi cho t\xE0i kho\u1EA3n ${label}.`
    });
  });
  app.post("/api/uploads/document", async (req, res) => {
    try {
      const actor = resolveAuthenticatedUser(req);
      if (!actor) {
        return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 t\u1EA3i t\u1EC7p c\xF4ng v\u0103n l\xEAn h\u1EC7 th\u1ED1ng." });
      }
      const perms = resolvePermissions(actor);
      const partyPerms = resolvePartyPermissions(
        actor,
        schoolDb.data.partyMembers || [],
        schoolDb.data.partyBranches || []
      );
      const isPartyAttachment = req.body?.category === "party";
      const canUploadPartyFile = isPartyAttachment && (partyPerms.canManageAllBranches || partyPerms.managedBranchIds.length > 0);
      if (!perms.canPushDispatch && !perms.canPublishAnnouncement && !canUploadPartyFile) {
        return res.status(403).json({
          error: "T\xE0i kho\u1EA3n c\u1EE7a b\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n t\u1EA3i t\u1EC7p \u0111\xEDnh k\xE8m l\xEAn h\u1EC7 th\u1ED1ng."
        });
      }
      const { fileName, mimeType, fileBase64, category } = req.body ?? {};
      if (typeof fileName !== "string" || !fileName.trim() || typeof fileBase64 !== "string" || !fileBase64.trim()) {
        return res.status(400).json({ error: "Vui l\xF2ng ch\u1ECDn t\u1EC7p c\xF4ng v\u0103n h\u1EE3p l\u1EC7 \u0111\u1EC3 t\u1EA3i l\xEAn." });
      }
      const safeOriginalName = path3.basename(fileName.trim()).replace(/[\r\n\0]/g, "");
      const ext = path3.extname(safeOriginalName).toLowerCase();
      if (ext && !ALLOWED_DOCUMENT_EXTS.has(ext)) {
        return res.status(400).json({
          error: `\u0110\u1ECBnh d\u1EA1ng t\u1EC7p "${ext}" kh\xF4ng \u0111\u01B0\u1EE3c h\u1ED7 tr\u1EE3. H\u1ED7 tr\u1EE3: PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, JPG, PNG, ZIP, RAR v\xE0 t\xE0i li\u1EC7u v\u0103n ph\xF2ng th\xF4ng d\u1EE5ng.`
        });
      }
      const cleanBase64 = fileBase64.includes(",") ? fileBase64.split(",")[1] : fileBase64;
      const buf = Buffer.from(cleanBase64, "base64");
      if (buf.length === 0) {
        return res.status(400).json({ error: "T\u1EC7p t\u1EA3i l\xEAn b\u1ECB tr\u1ED1ng (0 byte)." });
      }
      if (buf.length > MAX_DOCUMENT_BYTES) {
        return res.status(413).json({
          error: "Dung l\u01B0\u1EE3ng t\u1EC7p v\u01B0\u1EE3t qu\xE1 gi\u1EDBi h\u1EA1n t\u1ED1i \u0111a 20MB cho ph\xE9p."
        });
      }
      const fileId = makeServerId("docfile");
      const safeExt = ext && /^[.][a-z0-9]{1,8}$/.test(ext) ? ext : ".bin";
      const storedName = `${fileId}${safeExt}`;
      ensureDataDirs();
      fs2.writeFileSync(path3.join(DOC_UPLOADS_DIR, storedName), buf);
      if (isCloudBlobEnabled()) {
        queueCloudTask(
          writeCloudBuffer(`uploads/documents/${storedName}`, buf, String(mimeType || "application/octet-stream"))
        );
      }
      let extractedFiles;
      if (safeExt === ".zip" || safeExt === ".rar") {
        try {
          const inspection = await extractDocumentContent(buf, safeOriginalName, String(mimeType || ""));
          if (inspection.archiveEntries) {
            extractedFiles = inspection.archiveEntries.map((e) => e.name);
          }
        } catch {
        }
      }
      const uploadedAt = (/* @__PURE__ */ new Date()).toISOString();
      const resolvedCategory = category === "school" || category === "professional" || category === "party" || category === "union" || category === "directive" ? category : "pending";
      const meta = {
        id: fileId,
        kind: "document",
        storedName,
        originalName: safeOriginalName,
        mimeType: String(mimeType || "application/octet-stream"),
        sizeBytes: buf.length,
        category: resolvedCategory,
        uploadedBy: actor.uid,
        uploadedAt,
        extractedFiles
      };
      filesIndex.files[fileId] = meta;
      writeJsonAtomic(FILES_INDEX_FILE, filesIndex);
      const attachment = {
        id: fileId,
        fileName: safeOriginalName,
        mimeType: meta.mimeType,
        sizeBytes: buf.length,
        url: `/api/files/documents/${fileId}`,
        uploadedAt,
        extractedFiles
      };
      return res.json({
        ok: true,
        attachment
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i kh\xF4ng x\xE1c \u0111\u1ECBnh khi t\u1EA3i t\u1EC7p c\xF4ng v\u0103n.";
      return res.status(500).json({ error: msg });
    }
  });
  app.get("/api/files/documents/:fileId", async (req, res) => {
    try {
      const fileId = String(req.params.fileId || "").trim();
      if (!/^[a-zA-Z0-9_-]{4,80}$/.test(fileId)) {
        return res.status(400).json({ error: "M\xE3 t\u1EC7p kh\xF4ng h\u1EE3p l\u1EC7." });
      }
      const meta = filesIndex.files[fileId];
      if (!meta || meta.kind !== "document") {
        return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y t\u1EC7p c\xF4ng v\u0103n \u0111\xEDnh k\xE8m." });
      }
      const actor = resolveAuthenticatedUser(req);
      const linkedAnn = meta.announcementId ? schoolDb.data.announcements.find((a) => a.id === meta.announcementId) : schoolDb.data.announcements.find((a) => a.attachment?.id === fileId);
      const effectiveCategory = linkedAnn?.category || meta.category;
      if (effectiveCategory === "party") {
        if (!actor || !resolvePermissions(actor).canAccessParty) {
          return res.status(403).json({
            error: "T\u1EC7p c\xF4ng v\u0103n \u0110\u1EA3ng b\u1ED9 \u0111\u01B0\u1EE3c b\u1EA3o m\u1EADt ri\xEAng. Ch\u1EC9 \u0110\u1EA3ng vi\xEAn \u0111\u01B0\u1EE3c ph\xE2n quy\u1EC1n m\u1EDBi c\xF3 quy\u1EC1n xem/t\u1EA3i."
          });
        }
      } else if (meta.category === "pending" && (!actor || actor.uid !== meta.uploadedBy && !isAdminAccount(actor))) {
        return res.status(403).json({ error: "T\u1EC7p ch\u01B0a \u0111\u01B0\u1EE3c c\xF4ng b\u1ED1." });
      } else if (!actor) {
        return res.status(401).json({
          error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp t\xE0i kho\u1EA3n nh\xE0 tr\u01B0\u1EDDng \u0111\u1EC3 xem ho\u1EB7c t\u1EA3i t\u1EC7p c\xF4ng v\u0103n \u0111\xEDnh k\xE8m."
        });
      }
      const fullPath = path3.join(DOC_UPLOADS_DIR, path3.basename(meta.storedName));
      await ensureLocalFileFromCloud(fullPath, `uploads/documents/${path3.basename(meta.storedName)}`);
      if (!fs2.existsSync(fullPath)) {
        return res.status(404).json({ error: "T\u1EC7p c\xF4ng v\u0103n kh\xF4ng c\xF2n t\u1ED3n t\u1EA1i tr\xEAn m\xE1y ch\u1EE7 l\u01B0u tr\u1EEF." });
      }
      const isPreview = req.query.preview === "1";
      const dispositionType = isPreview ? "inline" : "attachment";
      const encodedName = encodeURIComponent(meta.originalName);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Type", meta.mimeType || "application/octet-stream");
      res.setHeader(
        "Content-Disposition",
        `${dispositionType}; filename="${meta.originalName.replace(/["\\\r\n]/g, "_")}"; filename*=UTF-8''${encodedName}`
      );
      return res.sendFile(fullPath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i khi t\u1EA3i t\u1EC7p c\xF4ng v\u0103n.";
      return res.status(500).json({ error: msg });
    }
  });
  app.post("/api/ai/analyze-document", async (req, res) => {
    try {
      const actor = resolveAuthenticatedUser(req);
      if (!actor) {
        return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 s\u1EED d\u1EE5ng AI ph\xE2n t\xEDch c\xF4ng v\u0103n." });
      }
      const perms = resolvePermissions(actor);
      if (!perms.canPushDispatch && !perms.canPublishAnnouncement) {
        return res.status(403).json({
          error: "Ch\u1EC9 l\xE3nh \u0111\u1EA1o nh\xE0 tr\u01B0\u1EDDng, T\u1ED5 tr\u01B0\u1EDFng chuy\xEAn m\xF4n ho\u1EB7c C\u1EA5p \u1EE7y m\u1EDBi c\xF3 quy\u1EC1n d\xF9ng ch\u1EE9c n\u0103ng \u0111\u1EA9y c\xF4ng v\u0103n."
        });
      }
      const { fileId, fileName, mimeType, fileBase64, rawText, selectedCategory } = req.body ?? {};
      const validSelectedCat = selectedCategory === "school" || selectedCategory === "professional" || selectedCategory === "party" || selectedCategory === "union" || selectedCategory === "directive" ? selectedCategory : void 0;
      if (validSelectedCat && !perms.canPublishCategory(validSelectedCat)) {
        return res.status(403).json({
          error: "T\xE0i kho\u1EA3n c\u1EE7a b\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n ph\xE2n t\xEDch/\u0111\u0103ng c\xF4ng v\u0103n cho l\u0129nh v\u1EF1c \u0111\xE3 ch\u1ECDn."
        });
      }
      const hasText = typeof rawText === "string" && rawText.trim().length > 0;
      let fileBuf = null;
      let resolvedFileName = typeof fileName === "string" ? fileName : "";
      let resolvedMime = typeof mimeType === "string" ? mimeType : "";
      if (typeof fileId === "string" && fileId.trim()) {
        const stored = filesIndex.files[fileId.trim()];
        if (!stored || stored.kind !== "document") {
          return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y t\u1EC7p \u0111\xE3 t\u1EA3i l\xEAn \u0111\u1EC3 ph\xE2n t\xEDch." });
        }
        if (stored.category === "pending" && stored.uploadedBy !== actor.uid && !perms.canManageUsers) {
          return res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n truy c\u1EADp t\u1EC7p t\u1EA1m c\u1EE7a ng\u01B0\u1EDDi d\xF9ng kh\xE1c." });
        }
        const fullPath = path3.join(DOC_UPLOADS_DIR, path3.basename(stored.storedName));
        if (!fs2.existsSync(fullPath)) {
          return res.status(404).json({ error: "T\u1EC7p \u0111\xEDnh k\xE8m kh\xF4ng t\u1ED3n t\u1EA1i tr\xEAn m\xE1y ch\u1EE7." });
        }
        fileBuf = fs2.readFileSync(fullPath);
        resolvedFileName = stored.originalName;
        resolvedMime = stored.mimeType;
      } else if (typeof fileBase64 === "string" && fileBase64.trim().length > 0) {
        const cleanBase64 = fileBase64.includes(",") ? fileBase64.split(",")[1] : fileBase64;
        fileBuf = Buffer.from(cleanBase64, "base64");
      }
      if (!hasText && !fileBuf) {
        return res.status(400).json({
          error: "Vui l\xF2ng \u0111\xEDnh k\xE8m t\u1EC7p c\xF4ng v\u0103n ho\u1EB7c nh\u1EADp n\u1ED9i dung v\u0103n b\u1EA3n \u0111\u1EC3 AI ph\xE2n t\xEDch."
        });
      }
      let extractedTextFromFile = "";
      let multimodalBlock = null;
      let archiveEntries;
      if (fileBuf) {
        const extraction = await extractDocumentContent(fileBuf, resolvedFileName, resolvedMime);
        if (!extraction.ok) {
          return res.status(400).json({
            error: extraction.error || "Kh\xF4ng th\u1EC3 tr\xEDch xu\u1EA5t n\u1ED9i dung t\u1EEB t\u1EC7p \u0111\xE3 t\u1EA3i l\xEAn.",
            archiveEntries: extraction.archiveEntries
          });
        }
        extractedTextFromFile = extraction.extractedText;
        multimodalBlock = extraction.multimodalBlock;
        archiveEntries = extraction.archiveEntries;
      }
      const combinedText = [
        hasText ? rawText.trim() : "",
        extractedTextFromFile ? `[N\u1ED8I DUNG TR\xCDCH XU\u1EA4T T\u1EEA T\u1EC6P ${resolvedFileName || ""}]:
${extractedTextFromFile}` : ""
      ].filter(Boolean).join("\n\n").slice(0, 18e3);
      const ai = getGeminiClient();
      if (ai) {
        const categoryContext = validSelectedCat ? `L\u0129nh v\u1EF1c ng\u01B0\u1EDDi d\xF9ng \u0111\xE3 ch\u1ECDn: "${validSelectedCat}" (school=Nh\xE0 tr\u01B0\u1EDDng, professional=Chuy\xEAn m\xF4n, party=\u0110\u1EA3ng, directive=V\u0103n b\u1EA3n c\u1EA5p tr\xEAn).` : "";
        const promptText = `B\u1EA1n l\xE0 tr\u1EE3 l\xFD v\u0103n th\u01B0 v\xE0 qu\u1EA3n tr\u1ECB gi\xE1o d\u1EE5c c\u1EE7a Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n (Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n, T\u1EC9nh Gia Lai).
${categoryContext}
H\xE3y \u0111\u1ECDc k\u1EF9 t\xE0i li\u1EC7u c\xF4ng v\u0103n \u0111\u01B0\u1EE3c cung c\u1EA5p.

QUY T\u1EAEC B\u1EAET BU\u1ED8C (TUY\u1EC6T \u0110\u1ED0I TU\xC2N TH\u1EE6):
- KH\xD4NG thay \u0111\u1ED5i n\u1ED9i dung g\u1ED1c.
- TUY\u1EC6T \u0110\u1ED0I KH\xD4NG t\u1EF1 suy di\u1EC5n, b\u1ECBa \u0111\u1EB7t nhi\u1EC7m v\u1EE5, th\u1EDDi h\u1EA1n, s\u1ED1 c\xF4ng v\u0103n ho\u1EB7c ng\u01B0\u1EDDi th\u1EF1c hi\u1EC7n n\u1EBFu c\xF4ng v\u0103n kh\xF4ng n\xEAu r\xF5.
- N\u1EBFu m\u1ED9t tr\u01B0\u1EDDng th\xF4ng tin kh\xF4ng c\xF3 trong c\xF4ng v\u0103n, PH\u1EA2I \u0111\u1EC3 chu\u1ED7i r\u1ED7ng "" (\u0111\u1ED1i v\u1EDBi documentNumber, issuedDate, issuingAgency, deadline) ho\u1EB7c ghi r\xF5 "Ch\u01B0a c\xF3 th\xF4ng tin trong c\xF4ng v\u0103n".

Tr\xEDch xu\u1EA5t ch\xEDnh x\xE1c c\xE1c tr\u01B0\u1EDDng sau b\u1EB1ng ti\u1EBFng Vi\u1EC7t chu\u1EA9n h\xE0nh ch\xEDnh:
1. title: T\xEAn/ti\xEAu \u0111\u1EC1 c\xF4ng v\u0103n ng\u1EAFn g\u1ECDn, r\xF5 r\xE0ng \u0111\xFAng theo t\xE0i li\u1EC7u.
2. documentNumber: S\u1ED1 hi\u1EC7u c\xF4ng v\u0103n (n\u1EBFu kh\xF4ng c\xF3 trong t\xE0i li\u1EC7u \u0111\u1EC3 "").
3. issuedDate: Ng\xE0y ban h\xE0nh \u0111\u1ECBnh d\u1EA1ng YYYY-MM-DD (n\u1EBFu kh\xF4ng c\xF3 \u0111\u1EC3 "").
4. issuingAgency: C\u01A1 quan / \u0111\u01A1n v\u1ECB ban h\xE0nh (n\u1EBFu kh\xF4ng c\xF3 \u0111\u1EC3 "").
5. mainContent: N\u1ED9i dung ch\xEDnh \u0111\u1EA7y \u0111\u1EE7, trung th\u1EF1c v\u1EDBi c\xF4ng v\u0103n g\u1ED1c.
6. actionRequirements: Nh\u1EEFng nhi\u1EC7m v\u1EE5 c\u1EE5 th\u1EC3 c\u1EA7n th\u1EF1c hi\u1EC7n n\xEAu trong c\xF4ng v\u0103n (n\u1EBFu kh\xF4ng c\xF3 ghi "Ch\u01B0a c\xF3 th\xF4ng tin trong c\xF4ng v\u0103n").
7. targetAudience: Ng\u01B0\u1EDDi ho\u1EB7c b\u1ED9 ph\u1EADn ch\u1ECBu tr\xE1ch nhi\u1EC7m n\xEAu trong c\xF4ng v\u0103n (n\u1EBFu kh\xF4ng c\xF3 ghi "Ch\u01B0a c\xF3 th\xF4ng tin trong c\xF4ng v\u0103n").
8. deadline: Th\u1EDDi h\u1EA1n ho\xE0n th\xE0nh \u0111\u1ECBnh d\u1EA1ng YYYY-MM-DD n\u1EBFu c\xF4ng v\u0103n n\xEAu r\xF5 ng\xE0y (n\u1EBFu kh\xF4ng c\xF3 \u0111\u1EC3 "").
9. importantNotes: L\u01B0u \xFD quan tr\u1ECDng n\xEAu trong c\xF4ng v\u0103n (n\u1EBFu kh\xF4ng c\xF3 ghi "Ch\u01B0a c\xF3 th\xF4ng tin trong c\xF4ng v\u0103n").
10. suggestedCategory: Ph\xE2n lo\u1EA1i v\xE0o \u0111\xFAng 1 trong 5 gi\xE1 tr\u1ECB: "school", "professional", "party", "directive", ho\u1EB7c "manual_required".
11. summary: Tr\xEDch y\u1EBFu n\u1ED9i dung ng\u1EAFn g\u1ECDn 2\u20134 c\xE2u \u0111\xFAng tr\u1ECDng t\xE2m c\xF4ng v\u0103n.
12. priority: M\u1EE9c \u0111\u1ED9 \u01B0u ti\xEAn ("Kh\u1EA9n", "Cao", ho\u1EB7c "B\xECnh th\u01B0\u1EDDng").
13. classificationReason: L\xFD do ng\u1EAFn g\u1ECDn \u0111\u1EC1 xu\u1EA5t ph\xE2n lo\u1EA1i \u0111\u1EC3 ng\u01B0\u1EDDi \u0111\u0103ng ki\u1EC3m duy\u1EC7t.

${combinedText ? `N\u1ED8I DUNG T\xC0I LI\u1EC6U:
${combinedText}` : "H\xE3y \u0111\u1ECDc tr\u1EF1c ti\u1EBFp t\u1EC7p \u0111\xEDnh k\xE8m."}`;
        const inputPayload = multimodalBlock ? [multimodalBlock, { type: "text", text: promptText }] : promptText;
        try {
          const interaction = await ai.interactions.create({
            model: "gemini-helium",
            input: inputPayload,
            store: false,
            generation_config: { thinking_level: "low" },
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  documentNumber: { type: "string" },
                  issuedDate: { type: "string" },
                  issuingAgency: { type: "string" },
                  mainContent: { type: "string" },
                  actionRequirements: { type: "string" },
                  targetAudience: { type: "string" },
                  deadline: { type: "string" },
                  importantNotes: { type: "string" },
                  suggestedCategory: {
                    type: "string",
                    enum: ["professional", "party", "school", "union", "directive", "manual_required"]
                  },
                  summary: { type: "string" },
                  priority: { type: "string", enum: ["Kh\u1EA9n", "Cao", "B\xECnh th\u01B0\u1EDDng"] },
                  classificationReason: { type: "string" }
                },
                required: [
                  "title",
                  "documentNumber",
                  "issuedDate",
                  "issuingAgency",
                  "mainContent",
                  "actionRequirements",
                  "targetAudience",
                  "deadline",
                  "importantNotes",
                  "suggestedCategory",
                  "summary",
                  "priority",
                  "classificationReason"
                ]
              }
            }
          });
          const rawOutput = interaction.output_text?.trim();
          if (rawOutput) {
            const parsed = JSON.parse(rawOutput);
            const structuredNotification = formatStructuredNotification({
              summary: parsed.summary,
              actionRequirements: parsed.actionRequirements,
              targetAudience: parsed.targetAudience,
              deadline: parsed.deadline ? parsed.deadline.split("-").reverse().join("/") : "",
              importantNotes: parsed.importantNotes
            });
            return res.json({
              analysis: {
                ...parsed,
                structuredNotification,
                analysisMode: "gemini",
                archiveEntries
              },
              extractedOriginalText: combinedText || parsed.mainContent || ""
            });
          }
        } catch (geminiErr) {
          console.warn("[Gemini AI fallback notice]:", geminiErr instanceof Error ? geminiErr.message : geminiErr);
        }
      }
      if (!combinedText && multimodalBlock) {
        const baseTitle = resolvedFileName ? path3.basename(resolvedFileName, path3.extname(resolvedFileName)).replace(/[_-]+/g, " ") : "C\xF4ng v\u0103n \u0111\xEDnh k\xE8m";
        const emptyStructured = formatStructuredNotification({
          summary: "",
          actionRequirements: "",
          targetAudience: "",
          deadline: "",
          importantNotes: ""
        });
        return res.json({
          analysis: {
            title: baseTitle,
            documentNumber: "",
            issuedDate: "",
            issuingAgency: "",
            mainContent: "",
            actionRequirements: "",
            targetAudience: "",
            deadline: "",
            importantNotes: "",
            structuredNotification: emptyStructured,
            suggestedCategory: validSelectedCat || "manual_required",
            summary: "",
            priority: "B\xECnh th\u01B0\u1EDDng",
            classificationReason: "T\u1EC7p l\xE0 PDF/H\xECnh \u1EA3nh c\u1EA7n GEMINI_API_KEY tr\xEAn m\xE1y ch\u1EE7 \u0111\u1EC3 OCR t\u1EF1 \u0111\u1ED9ng. T\u1EC7p \u0111\xE3 \u0111\u01B0\u1EE3c \u0111\xEDnh k\xE8m an to\xE0n \u2014 vui l\xF2ng nh\u1EADp/ch\u1EC9nh s\u1EEDa n\u1ED9i dung th\xF4ng b\xE1o b\xEAn d\u01B0\u1EDBi.",
            analysisMode: "local_extractor",
            archiveEntries
          },
          extractedOriginalText: "",
          notice: "M\xE1y ch\u1EE7 ch\u01B0a c\u1EA5u h\xECnh GEMINI_API_KEY \u0111\u1EC3 \u0111\u1ECDc tr\u1EF1c ti\u1EBFp PDF/h\xECnh \u1EA3nh. T\u1EC7p g\u1ED1c \u0111\xE3 \u0111\u01B0\u1EE3c l\u01B0u an to\xE0n, b\u1EA1n c\xF3 th\u1EC3 nh\u1EADp ho\u1EB7c ch\u1EC9nh s\u1EEDa n\u1ED9i dung th\xF4ng b\xE1o th\u1EE7 c\xF4ng tr\u01B0\u1EDBc khi \u0111\u0103ng."
        });
      }
      const localAnalysis = analyzeDocumentLocally({
        text: combinedText,
        fileName: resolvedFileName,
        selectedCategory: validSelectedCat,
        archiveEntries
      });
      return res.json({
        analysis: localAnalysis,
        extractedOriginalText: combinedText,
        notice: ai ? "\u0110\xE3 chuy\u1EC3n sang b\u1ED9 tr\xEDch xu\u1EA5t v\u0103n b\u1EA3n n\u1ED9i b\u1ED9 do Gemini AI t\u1EA1m th\u1EDDi kh\xF4ng ph\u1EA3n h\u1ED3i. Vui l\xF2ng ki\u1EC3m tra v\xE0 ch\u1EC9nh s\u1EEDa n\u1ED9i dung tr\u01B0\u1EDBc khi \u0111\u0103ng." : "\u0110\xE3 t\u1EF1 \u0111\u1ED9ng tr\xEDch xu\u1EA5t c\u1EA5u tr\xFAc t\u1EEB n\u1ED9i dung t\u1EC7p b\u1EB1ng b\u1ED9 \u0111\u1ECDc n\u1ED9i b\u1ED9 (ch\u01B0a c\u1EA5u h\xECnh GEMINI_API_KEY). B\u1EA1n c\xF3 th\u1EC3 ch\u1EC9nh s\u1EEDa tr\u01B0\u1EDBc khi c\xF4ng b\u1ED1."
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i kh\xF4ng x\xE1c \u0111\u1ECBnh khi ph\xE2n t\xEDch c\xF4ng v\u0103n.";
      console.error("[AI Analyze Document Error]:", msg);
      return res.status(500).json({ error: `Kh\xF4ng th\u1EC3 ph\xE2n t\xEDch c\xF4ng v\u0103n: ${msg}` });
    }
  });
  app.post("/api/announcements/publish", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) {
      return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 \u0111\u0103ng c\xF4ng v\u0103n / th\xF4ng b\xE1o." });
    }
    const perms = resolvePermissions(actor);
    if (!perms.canPushDispatch && !perms.canPublishAnnouncement) {
      return res.status(403).json({
        error: "T\xE0i kho\u1EA3n c\u1EE7a b\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n \u0111\u0103ng c\xF4ng v\u0103n / th\xF4ng b\xE1o."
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
      clientId
    } = req.body ?? {};
    const VALID_CATEGORIES = [
      "school",
      "professional",
      "party",
      "union",
      "directive"
    ];
    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({
        error: "Vui l\xF2ng ch\u1ECDn \u0111\xFAng 01 l\u0129nh v\u1EF1c ph\xE2n lo\u1EA1i h\u1EE3p l\u1EC7 (Nh\xE0 tr\u01B0\u1EDDng, Chuy\xEAn m\xF4n, \u0110\u1EA3ng, C\xF4ng \u0111o\xE0n/\u0110o\xE0n th\u1EC3 ho\u1EB7c V\u0103n b\u1EA3n c\u1EA5p tr\xEAn)."
      });
    }
    const validCategory = category;
    if (!perms.canPublishCategory(validCategory)) {
      return res.status(403).json({
        error: "T\xE0i kho\u1EA3n c\u1EE7a b\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n \u0111\u0103ng c\xF4ng v\u0103n v\xE0o l\u0129nh v\u1EF1c n\xE0y."
      });
    }
    const extraCats = Array.isArray(additionalCategories) ? Array.from(
      new Set(
        additionalCategories.filter(
          (c) => VALID_CATEGORIES.includes(c) && c !== validCategory && perms.canPublishCategory(c)
        )
      )
    ) : [];
    const needsApproval = Boolean(submitForApproval) || !perms.canApproveAnnouncement;
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ error: "Vui l\xF2ng nh\u1EADp T\xEAn c\xF4ng v\u0103n / Ti\xEAu \u0111\u1EC1 th\xF4ng b\xE1o." });
    }
    if (typeof summary !== "string" && typeof content !== "string") {
      return res.status(400).json({ error: "Vui l\xF2ng nh\u1EADp n\u1ED9i dung th\xF4ng b\xE1o." });
    }
    const cleanIdemKey = typeof idempotencyKey === "string" && idempotencyKey.trim() ? idempotencyKey.trim() : "";
    if (cleanIdemKey) {
      const existingDup = schoolDb.data.announcements.find((a) => a.idempotencyKey === cleanIdemKey);
      if (existingDup) {
        return res.json({
          ok: true,
          duplicate: true,
          announcement: existingDup,
          version: schoolDb.version,
          updatedAt: schoolDb.updatedAt,
          data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
        });
      }
    }
    const activeUsers = schoolDb.data.users.filter((u) => u.status !== "inactive");
    const requestedIds = Array.isArray(recipientUserIds) ? Array.from(new Set(recipientUserIds.filter((id) => typeof id === "string"))) : [];
    const validRecipients = activeUsers.filter((u) => {
      if (!requestedIds.includes(u.uid)) return false;
      if (category === "party") {
        return resolvePermissions(u).canAccessParty;
      }
      return true;
    });
    if (validRecipients.length === 0) {
      return res.status(400).json({
        error: category === "party" ? "Vui l\xF2ng ch\u1ECDn \xEDt nh\u1EA5t 01 \u0110\u1EA3ng vi\xEAn nh\u1EADn th\xF4ng b\xE1o \u0110\u1EA3ng." : "Vui l\xF2ng ch\u1ECDn \xEDt nh\u1EA5t 01 nh\xE2n s\u1EF1 th\u1EF1c hi\u1EC7n / nh\u1EADn th\xF4ng b\xE1o."
      });
    }
    const totalEligible = category === "party" ? activeUsers.filter((u) => resolvePermissions(u).canAccessParty).length : activeUsers.length;
    const targetScope = validRecipients.length >= totalEligible ? category === "party" ? `To\xE0n th\u1EC3 \u0110\u1EA3ng vi\xEAn (${validRecipients.length} ng\u01B0\u1EDDi)` : `To\xE0n th\u1EC3 CBGVNV (${validRecipients.length} ng\u01B0\u1EDDi)` : `Ph\xE2n c\xF4ng c\u1EE5 th\u1EC3 (${validRecipients.length} ng\u01B0\u1EDDi)`;
    let attachment;
    const annId = makeServerId("ann");
    if (typeof attachmentId === "string" && attachmentId.trim()) {
      const stored = filesIndex.files[attachmentId.trim()];
      if (stored && stored.kind === "document") {
        if (stored.uploadedBy !== actor.uid && !perms.canManageUsers) {
          return res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n \u0111\xEDnh k\xE8m t\u1EC7p do ng\u01B0\u1EDDi kh\xE1c t\u1EA3i l\xEAn." });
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
          extractedFiles: stored.extractedFiles
        };
      }
    }
    const prefixMap = {
      professional: "TB-CM",
      party: "TB-DB",
      school: "TB-NT",
      union: "TB-CD",
      directive: "VB-CT"
    };
    const code = `${prefixMap[validCategory]}-${(/* @__PURE__ */ new Date()).getFullYear()}-${String(
      schoolDb.data.announcements.length + 1
    ).padStart(2, "0")}`;
    const createdAt = (/* @__PURE__ */ new Date()).toISOString();
    const cleanTitle = title.trim();
    const cleanSummary = (typeof summary === "string" ? summary.trim() : "") || cleanTitle;
    const cleanContent = typeof content === "string" && content.trim() || cleanSummary;
    const cleanPriority = priority === "Kh\u1EA9n" || priority === "Cao" || priority === "B\xECnh th\u01B0\u1EDDng" ? priority : "Cao";
    const currentSy = typeof schoolYear === "string" && schoolYear.trim() || schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label || "2026-2027";
    const assigneeNames = validRecipients.map((u) => u.fullName);
    const newAnnouncement = {
      id: annId,
      code,
      category: validCategory,
      additionalCategories: extraCats.length > 0 ? extraCats : void 0,
      title: cleanTitle,
      summary: cleanSummary,
      content: cleanContent,
      documentNumber: typeof documentNumber === "string" && documentNumber.trim() ? documentNumber.trim() : void 0,
      issuedDate: typeof issuedDate === "string" && issuedDate.trim() ? issuedDate.trim() : createdAt.slice(0, 10),
      issuingAgency: typeof issuingAgency === "string" && issuingAgency.trim() ? issuingAgency.trim() : actor.department || "Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n",
      actionRequirements: typeof actionRequirements === "string" && actionRequirements.trim() ? actionRequirements.trim() : void 0,
      importantNotes: typeof importantNotes === "string" && importantNotes.trim() ? importantNotes.trim() : void 0,
      targetScope,
      recipientUserIds: validRecipients.map((u) => u.uid),
      assigneeNames,
      priority: cleanPriority,
      confirmDeadline: typeof confirmDeadline === "string" && confirmDeadline.trim() ? confirmDeadline.trim() : void 0,
      version: 1,
      versions: [
        {
          version: 1,
          title: cleanTitle,
          summary: cleanSummary,
          content: cleanContent,
          updatedBy: actor.fullName,
          updatedAt: createdAt,
          changeNote: needsApproval ? "G\u1EEDi tr\xECnh duy\u1EC7t ph\xE1t h\xE0nh" : "Ph\xE1t h\xE0nh l\u1EA7n \u0111\u1EA7u"
        }
      ],
      authorName: actor.fullName,
      authorDepartment: actor.department,
      sourceFileName: attachment?.fileName || (typeof sourceFileName === "string" ? sourceFileName.trim() || void 0 : void 0),
      sourceUrl: typeof sourceUrl === "string" && sourceUrl.trim().startsWith("https://") ? sourceUrl.trim() : void 0,
      attachment,
      distributionHistory: [
        {
          id: makeServerId("dist"),
          action: "published",
          actorUid: actor.uid,
          actorName: actor.fullName,
          category: validCategory,
          recipientCount: validRecipients.length,
          recipientNames: assigneeNames,
          timestamp: createdAt,
          note: needsApproval ? "\u0110\xE3 g\u1EEDi ch\u1EDD ng\u01B0\u1EDDi c\xF3 th\u1EA9m quy\u1EC1n ph\xEA duy\u1EC7t" : `Ph\xE2n ph\u1ED1i v\xE0o ${[validCategory, ...extraCats].map(
            (c) => c === "school" ? "Nh\xE0 tr\u01B0\u1EDDng" : c === "professional" ? "Chuy\xEAn m\xF4n" : c === "party" ? "\u0110\u1EA3ng" : c === "union" ? "C\xF4ng \u0111o\xE0n/\u0110o\xE0n th\u1EC3" : "V\u0103n b\u1EA3n c\u1EA5p tr\xEAn"
          ).join(", ")}`
        }
      ],
      idempotencyKey: cleanIdemKey || void 0,
      approvalStatus: needsApproval ? "pending_approval" : "approved",
      approvedBy: needsApproval ? void 0 : actor.fullName,
      approvedByUid: needsApproval ? void 0 : actor.uid,
      approvedAt: needsApproval ? void 0 : createdAt,
      status: needsApproval ? "pending_approval" : "published",
      schoolYear: currentSy,
      schoolId: SCHOOL_ID,
      createdBy: actor.uid,
      createdAt
    };
    let nextTasks = schoolDb.data.tasks;
    if (createTask !== false) {
      const domainScope = category === "party" ? "party" : category === "professional" ? "professional" : "school";
      const displayAssignee = validRecipients.length >= totalEligible ? category === "party" ? "To\xE0n th\u1EC3 \u0110\u1EA3ng vi\xEAn" : "To\xE0n th\u1EC3 CBGVNV" : assigneeNames.length <= 3 ? assigneeNames.join(", ") : `${assigneeNames.slice(0, 3).join(", ")} (+${assigneeNames.length - 3} ng\u01B0\u1EDDi)`;
      const autoTask = {
        id: makeServerId("tsk"),
        title: cleanTitle,
        description: cleanSummary,
        assigneeName: displayAssignee,
        assigneeDepartment: validRecipients.length === 1 ? validRecipients[0].department : actor.department || "Ban gi\xE1m hi\u1EC7u",
        targetType: validRecipients.length === 1 ? "C\xE1 nh\xE2n" : category === "professional" ? "T\u1ED5 chuy\xEAn m\xF4n" : "Ban gi\xE1m hi\u1EC7u",
        domainScope,
        dueDate: newAnnouncement.confirmDeadline || new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10),
        progress: 0,
        taskStatus: "M\u1EDBi giao",
        linkedAnnouncementId: annId,
        linkedDocumentNumber: newAnnouncement.documentNumber,
        comments: [],
        schoolYear: currentSy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: actor.uid,
        createdAt
      };
      nextTasks = [autoTask, ...schoolDb.data.tasks];
    }
    const auditItem = appendServerAuditLog({
      actor,
      action: needsApproval ? "Tr\xECnh duy\u1EC7t c\xF4ng v\u0103n / th\xF4ng b\xE1o" : "Ph\xE1t h\xE0nh th\xF4ng b\xE1o & Ph\xE2n ph\u1ED1i",
      actionType: needsApproval ? "announcement_submit_approval" : "announcement_publish",
      module: "Trung t\xE2m th\xF4ng b\xE1o",
      targetType: "announcement",
      targetId: annId,
      targetLabel: `${code} - ${cleanTitle}`,
      afterSummary: `Tr\u1EA1ng th\xE1i: ${newAnnouncement.status} \xB7 B\u1ED9 ph\u1EADn: ${[validCategory, ...extraCats].join(", ")}`,
      detail: `${needsApproval ? "Tr\xECnh duy\u1EC7t" : "Ph\xE1t h\xE0nh"} ${code} (${[validCategory, ...extraCats].join(", ")}) t\u1EDBi ${validRecipients.length} nh\xE2n s\u1EF1${attachment ? ` \xB7 T\u1EC7p: ${attachment.fileName}` : ""}`
    });
    const nextState = {
      ...schoolDb.data,
      announcements: [newAnnouncement, ...schoolDb.data.announcements],
      tasks: nextTasks,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      announcement: newAnnouncement,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
    });
  });
  app.post("/api/announcements/:id/approve", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.canApproveAnnouncement) {
      return res.status(403).json({ error: "T\xE0i kho\u1EA3n c\u1EE7a b\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n duy\u1EC7t v\u0103n b\u1EA3n / th\xF4ng b\xE1o." });
    }
    const annId = String(req.params.id || "");
    const idx = schoolDb.data.announcements.findIndex((a) => a.id === annId);
    if (idx < 0) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y v\u0103n b\u1EA3n / th\xF4ng b\xE1o." });
    const existing = schoolDb.data.announcements[idx];
    if (existing.category === "party" && !perms.canManageParty) {
      return res.status(403).json({ error: "Ch\u1EC9 C\u1EA5p \u1EE7y / Ban gi\xE1m hi\u1EC7u \u0111\u01B0\u1EE3c ph\xE2n quy\u1EC1n \u0110\u1EA3ng m\u1EDBi c\xF3 quy\u1EC1n duy\u1EC7t v\u0103n b\u1EA3n \u0110\u1EA3ng." });
    }
    const { decision, rejectionReason, additionalCategories, clientId } = req.body ?? {};
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const VALID_CATS = ["school", "professional", "party", "union", "directive"];
    const extraCats = Array.isArray(additionalCategories) ? Array.from(
      new Set(
        additionalCategories.filter(
          (c) => VALID_CATS.includes(c) && c !== existing.category && perms.canPublishCategory(c)
        )
      )
    ) : existing.additionalCategories || [];
    const isReject = decision === "reject";
    const updatedAnn = isReject ? {
      ...existing,
      status: "rejected",
      approvalStatus: "rejected",
      rejectionReason: typeof rejectionReason === "string" && rejectionReason.trim() ? rejectionReason.trim() : "C\u1EA7n ch\u1EC9nh s\u1EEDa l\u1EA1i n\u1ED9i dung",
      updatedAt: nowIso
    } : {
      ...existing,
      additionalCategories: extraCats.length > 0 ? extraCats : void 0,
      status: "published",
      approvalStatus: "approved",
      approvedBy: actor.fullName,
      approvedByUid: actor.uid,
      approvedAt: nowIso,
      updatedAt: nowIso
    };
    const auditItem = appendServerAuditLog({
      actor,
      action: isReject ? "T\u1EEB ch\u1ED1i duy\u1EC7t v\u0103n b\u1EA3n" : "Duy\u1EC7t & Ph\xE1t h\xE0nh v\u0103n b\u1EA3n",
      actionType: isReject ? "announcement_reject" : "announcement_approve",
      module: "Trung t\xE2m th\xF4ng b\xE1o",
      targetType: "announcement",
      targetId: existing.id,
      targetLabel: `${existing.code} - ${existing.title}`,
      beforeSummary: `Tr\u1EA1ng th\xE1i: ${existing.status}`,
      afterSummary: `Tr\u1EA1ng th\xE1i: ${updatedAnn.status}${isReject ? ` \xB7 L\xFD do: ${updatedAnn.rejectionReason}` : ""}`,
      detail: isReject ? `T\u1EEB ch\u1ED1i duy\u1EC7t ${existing.code}: ${updatedAnn.rejectionReason}` : `Ph\xEA duy\u1EC7t v\xE0 ph\xE1t h\xE0nh ${existing.code} v\xE0o ${[updatedAnn.category, ...updatedAnn.additionalCategories || []].join(", ")}.`
    });
    const nextAnnouncements = schoolDb.data.announcements.map((a, i) => i === idx ? updatedAnn : a);
    const nextState = {
      ...schoolDb.data,
      announcements: nextAnnouncements,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      announcement: updatedAnn,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
    });
  });
  app.post("/api/announcements/:id/recall", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.isLeadership && !perms.canApproveAnnouncement) {
      return res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n thu h\u1ED3i th\xF4ng b\xE1o." });
    }
    const annId = String(req.params.id || "");
    const existing = schoolDb.data.announcements.find((a) => a.id === annId);
    if (!existing) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y th\xF4ng b\xE1o." });
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const updatedAnn = {
      ...existing,
      status: "recalled",
      approvalStatus: "recalled",
      recalledBy: actor.fullName,
      recalledAt: nowIso,
      updatedAt: nowIso
    };
    const auditItem = appendServerAuditLog({
      actor,
      action: "Thu h\u1ED3i th\xF4ng b\xE1o",
      actionType: "announcement_recall",
      module: "Trung t\xE2m th\xF4ng b\xE1o",
      targetType: "announcement",
      targetId: existing.id,
      targetLabel: `${existing.code} - ${existing.title}`,
      beforeSummary: `Tr\u1EA1ng th\xE1i: ${existing.status}`,
      afterSummary: "Tr\u1EA1ng th\xE1i: recalled (\u0110\xE3 thu h\u1ED3i)",
      detail: `${actor.fullName} \u0111\xE3 thu h\u1ED3i th\xF4ng b\xE1o ${existing.code}.`
    });
    const nextState = {
      ...schoolDb.data,
      announcements: schoolDb.data.announcements.map((a) => a.id === annId ? updatedAnn : a),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      announcement: updatedAnn,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
    });
  });
  app.delete("/api/announcements/:id", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.canDeleteRecords) {
      return res.status(403).json({ error: "Ch\u1EC9 Ban gi\xE1m hi\u1EC7u / Qu\u1EA3n tr\u1ECB vi\xEAn m\u1EDBi c\xF3 quy\u1EC1n x\xF3a v\u0103n b\u1EA3n." });
    }
    const annId = String(req.params.id || "");
    const existing = schoolDb.data.announcements.find((a) => a.id === annId);
    if (!existing) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y v\u0103n b\u1EA3n c\u1EA7n x\xF3a." });
    const auditItem = appendServerAuditLog({
      actor,
      action: "X\xF3a v\u0103n b\u1EA3n / th\xF4ng b\xE1o",
      actionType: "announcement_delete",
      module: "Trung t\xE2m th\xF4ng b\xE1o",
      targetType: "announcement",
      targetId: existing.id,
      targetLabel: `${existing.code} - ${existing.title}`,
      beforeSummary: `Tr\u1EA1ng th\xE1i: ${existing.status}`,
      afterSummary: "Tr\u1EA1ng th\xE1i: archived (\u0110\xE3 x\xF3a l\u01B0u tr\u1EEF)",
      detail: `${actor.fullName} chuy\u1EC3n l\u01B0u tr\u1EEF / x\xF3a v\u0103n b\u1EA3n ${existing.code}.`
    });
    const nextState = {
      ...schoolDb.data,
      announcements: schoolDb.data.announcements.map(
        (a) => a.id === annId ? { ...a, status: "archived", updatedAt: (/* @__PURE__ */ new Date()).toISOString() } : a
      ),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
    });
  });
  app.post("/api/announcements/:id/read", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 ghi nh\u1EADn \u0111\xE3 \u0111\u1ECDc." });
    const perms = resolvePermissions(actor);
    const annId = String(req.params.id || "");
    const ann = schoolDb.data.announcements.find((a) => a.id === annId && a.status === "published");
    if (!ann) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y th\xF4ng b\xE1o \u0111ang ph\xE1t h\xE0nh." });
    if (ann.category === "party" && !perms.canAccessParty) {
      return res.status(403).json({ error: "Kh\xF4ng c\xF3 quy\u1EC1n truy c\u1EADp th\xF4ng b\xE1o \u0110\u1EA3ng." });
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
        data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
      });
    }
    const receipt = {
      id: `${ann.id}_v${ann.version}_${actor.uid}`.replace(/[^a-zA-Z0-9_-]/g, "_"),
      announcementId: ann.id,
      announcementVersion: ann.version,
      userId: actor.uid,
      fullName: actor.fullName,
      department: actor.department,
      confirmedAt: (/* @__PURE__ */ new Date()).toISOString(),
      schoolId: SCHOOL_ID
    };
    const auditItem = appendServerAuditLog({
      actor,
      action: "\u0110\xE1nh d\u1EA5u \u0111\xE3 \u0111\u1ECDc th\xF4ng b\xE1o",
      actionType: "announcement_read",
      module: "Trung t\xE2m th\xF4ng b\xE1o",
      targetType: "announcement",
      targetId: ann.id,
      targetLabel: `${ann.code} (v${ann.version})`,
      detail: `${actor.fullName} \u0111\xE3 m\u1EDF v\xE0 x\xE1c nh\u1EADn \u0111\u1ECDc th\xF4ng b\xE1o ${ann.code} (phi\xEAn b\u1EA3n v${ann.version}).`
    });
    const nextState = {
      ...schoolDb.data,
      readReceipts: [receipt, ...schoolDb.data.readReceipts],
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof req.body?.clientId === "string" ? req.body.clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      receipt,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
    });
  });
  app.post("/api/campuses/initialize-structure", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.isLeadership && !perms.isAdmin) {
      return res.status(403).json({ error: "Ch\u1EC9 Qu\u1EA3n tr\u1ECB vi\xEAn / Ban gi\xE1m hi\u1EC7u m\u1EDBi c\xF3 quy\u1EC1n kh\u1EDFi t\u1EA1o c\u1EA5u tr\xFAc \u0111i\u1EC3m tr\u01B0\u1EDDng & l\u1EDBp." });
    }
    const currentSy = schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label || "2026-2027";
    const result = initializeOfficialCampusesAndClasses({
      existingCampuses: schoolDb.data.campuses,
      existingClasses: schoolDb.data.classes,
      schoolYear: currentSy,
      actorUid: actor.uid
    });
    const auditItem = appendServerAuditLog({
      actor,
      action: "Kh\u1EDFi t\u1EA1o c\u1EA5u tr\xFAc \u0110i\u1EC3m tr\u01B0\u1EDDng & L\u1EDBp h\u1ECDc",
      actionType: "structure_init",
      module: "\u0110i\u1EC3m tr\u01B0\u1EDDng & L\u1EDBp h\u1ECDc",
      targetType: "classes",
      detail: `Kh\u1EDFi t\u1EA1o ki\u1EC3m tra tr\xF9ng: th\xEAm m\u1EDBi ${result.addedCampuses} \u0111i\u1EC3m tr\u01B0\u1EDDng, ${result.addedClasses} l\u1EDBp (b\u1ECF qua ${result.skippedClasses} l\u1EDBp \u0111\xE3 t\u1ED3n t\u1EA1i).`
    });
    const nextState = {
      ...schoolDb.data,
      campuses: result.campuses,
      classes: result.classes,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      addedCampuses: result.addedCampuses,
      addedClasses: result.addedClasses,
      skippedClasses: result.skippedClasses,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
    });
  });
  app.post("/api/students/sync-external", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.isLeadership && !perms.isAdmin) {
      return res.status(403).json({ error: "Ch\u1EC9 Ban gi\xE1m hi\u1EC7u / Qu\u1EA3n tr\u1ECB vi\xEAn m\u1EDBi c\xF3 quy\u1EC1n \u0111\u1ED3ng b\u1ED9 h\u1ECDc sinh t\u1EEB h\u1EC7 th\u1ED1ng ngo\xE0i." });
    }
    const { students: incomingList, sourceName } = req.body ?? {};
    if (!Array.isArray(incomingList) || incomingList.length === 0) {
      return res.status(400).json({ error: "Danh s\xE1ch h\u1ECDc sinh \u0111\u1ED3ng b\u1ED9 t\u1EEB h\u1EC7 th\u1ED1ng ngo\xE0i b\u1ECB tr\u1ED1ng ho\u1EB7c kh\xF4ng h\u1EE3p l\u1EC7." });
    }
    const currentSy = schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label || "2026-2027";
    const classByName = new Map(
      schoolDb.data.classes.filter((c) => c.status !== "archived" && c.status !== "deleted").map((c) => [c.name.trim().toUpperCase(), c])
    );
    const nextStudents = [...schoolDb.data.students];
    let added = 0;
    let skipped = 0;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    for (const raw of incomingList) {
      if (!raw || typeof raw !== "object") {
        skipped++;
        continue;
      }
      const fullName = String(raw.fullName || "").trim();
      const studentCode = String(raw.studentCode || "").trim().toUpperCase();
      const classNameRaw = String(raw.className || "").trim().toUpperCase();
      const targetClass = classByName.get(classNameRaw) || schoolDb.data.classes[0];
      if (!fullName || !studentCode || !targetClass) {
        skipped++;
        continue;
      }
      const dob = String(raw.dob || "2019-01-01").trim();
      const dup = findDuplicateStudent(
        { studentCode, fullName, dob, className: targetClass.name },
        nextStudents.filter((s) => s.status !== "deleted")
      );
      if (dup) {
        skipped++;
        continue;
      }
      const creds = generateStudentCredentials(studentCode, dob);
      const created = {
        id: makeServerId("hs"),
        studentCode,
        fullName,
        dob,
        gender: raw.gender === "N\u1EEF" ? "N\u1EEF" : "Nam",
        ethnicity: String(raw.ethnicity || "Kinh").trim(),
        address: String(raw.address || "Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n, T\u1EC9nh Gia Lai").trim(),
        parentName: String(raw.parentName || "").trim(),
        parentPhone: String(raw.parentPhone || "").trim(),
        classId: targetClass.id,
        className: targetClass.name,
        grade: targetClass.grade,
        campusId: targetClass.campusId,
        campusName: targetClass.campusName,
        schoolYear: currentSy,
        studyStatus: "\u0110ang h\u1ECDc",
        isDisability: Boolean(raw.isDisability),
        isPolicyStudent: Boolean(raw.isPolicyStudent),
        policyNote: raw.policyNote ? String(raw.policyNote).trim() : void 0,
        accountUsername: creds.accountUsername,
        accountPassword: creds.accountPassword,
        transferHistory: [],
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: actor.uid,
        createdAt: nowIso
      };
      nextStudents.unshift(created);
      added++;
    }
    const auditItem = appendServerAuditLog({
      actor,
      action: "\u0110\u1ED3ng b\u1ED9 h\u1ECDc sinh t\u1EEB Database/API ngo\xE0i",
      actionType: "student_external_sync",
      module: "H\u1ECDc sinh",
      targetType: "student",
      detail: `\u0110\u1ED3ng b\u1ED9 t\u1EEB ${String(sourceName || "API ngo\xE0i")}: th\xEAm m\u1EDBi ${added} h\u1ECDc sinh, b\u1ECF qua ${skipped} tr\xF9ng/kh\xF4ng h\u1EE3p l\u1EC7.`
    });
    const nextState = {
      ...schoolDb.data,
      students: nextStudents,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      added,
      skipped,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
    });
  });
  app.post("/api/equipment-reports", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 g\u1EEDi b\xE1o c\xE1o thi\u1EBFt b\u1ECB h\u01B0 h\u1ECFng." });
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
      clientId
    } = req.body ?? {};
    if (typeof equipmentName !== "string" || !equipmentName.trim()) {
      return res.status(400).json({ error: "Vui l\xF2ng nh\u1EADp T\xEAn thi\u1EBFt b\u1ECB h\u01B0 h\u1ECFng." });
    }
    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({ error: "Vui l\xF2ng m\xF4 t\u1EA3 t\xECnh tr\u1EA1ng h\u01B0 h\u1ECFng c\u1EE7a thi\u1EBFt b\u1ECB." });
    }
    const campus = schoolDb.data.campuses.find((c) => c.id === campusId) || schoolDb.data.campuses[0];
    if (!campus) return res.status(400).json({ error: "Kh\xF4ng t\xECm th\u1EA5y \u0111i\u1EC3m tr\u01B0\u1EDDng h\u1EE3p l\u1EC7." });
    let evidenceImageUrl;
    let cleanEvidenceName;
    if (typeof evidenceBase64 === "string" && evidenceBase64.trim()) {
      const cleanBase64 = evidenceBase64.includes(",") ? evidenceBase64.split(",")[1] : evidenceBase64;
      const buf = Buffer.from(cleanBase64, "base64");
      if (buf.length > 0 && buf.length <= MAX_IMAGE_BYTES) {
        const validFmt = detectValidImageFormat(buf, String(evidenceFileName || "evidence.jpg"), String(evidenceMimeType || ""));
        if (!validFmt) {
          return res.status(400).json({ error: "H\xECnh \u1EA3nh minh ch\u1EE9ng ch\u1EC9 h\u1ED7 tr\u1EE3 \u0111\u1ECBnh d\u1EA1ng JPG, PNG ho\u1EB7c WEBP." });
        }
        const imgId = makeServerId("evd");
        const storedName = `${imgId}${validFmt.ext}`;
        ensureDataDirs();
        fs2.writeFileSync(path3.join(GALLERY_UPLOADS_DIR, storedName), buf);
        filesIndex.files[imgId] = {
          id: imgId,
          kind: "gallery",
          storedName,
          originalName: path3.basename(String(evidenceFileName || storedName)),
          mimeType: validFmt.mime,
          sizeBytes: buf.length,
          category: "Nh\xE0 tr\u01B0\u1EDDng",
          uploadedBy: actor.uid,
          uploadedAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        writeJsonAtomic(FILES_INDEX_FILE, filesIndex);
        evidenceImageUrl = `/api/files/gallery/${imgId}`;
        cleanEvidenceName = filesIndex.files[imgId].originalName;
      }
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const currentSy = schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label || "2026-2027";
    const existingReports = schoolDb.data.equipmentReports || [];
    const reportCode = `BH-${(/* @__PURE__ */ new Date()).getFullYear()}-${String(existingReports.length + 1).padStart(3, "0")}`;
    const validPriority = priority === "Kh\u1EA9n" || priority === "Cao" || priority === "B\xECnh th\u01B0\u1EDDng" ? priority : "Cao";
    const report = {
      id: makeServerId("eqr"),
      reportCode,
      equipmentName: equipmentName.trim(),
      campusId: campus.id,
      campusName: campus.name,
      roomOrClass: String(roomOrClass || "Ch\u01B0a ghi ph\xF2ng").trim(),
      description: description.trim(),
      evidenceImageUrl,
      evidenceFileName: cleanEvidenceName,
      reportedDate: typeof reportedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(reportedDate.trim()) ? reportedDate.trim() : nowIso.slice(0, 10),
      priority: validPriority,
      reportStatus: "M\u1EDBi b\xE1o h\u1ECFng",
      reportedByUid: actor.uid,
      reportedByName: actor.fullName,
      assignedDepartment: "T\u1ED5 V\u0103n ph\xF2ng & Ban gi\xE1m hi\u1EC7u",
      notifiedRoles: ["Admin", "Ban gi\xE1m hi\u1EC7u", "V\u0103n th\u01B0 / Thi\u1EBFt b\u1ECB"],
      statusHistory: [
        {
          id: makeServerId("eqh"),
          status: "M\u1EDBi b\xE1o h\u1ECFng",
          updatedByUid: actor.uid,
          updatedByName: actor.fullName,
          updatedAt: nowIso,
          note: "G\u1EEDi b\xE1o c\xE1o thi\u1EBFt b\u1ECB h\u01B0 h\u1ECFng v\xE0 t\u1EF1 \u0111\u1ED9ng th\xF4ng b\xE1o b\u1ED9 ph\u1EADn ph\u1EE5 tr\xE1ch & BGH"
        }
      ],
      schoolYear: currentSy,
      schoolId: SCHOOL_ID,
      status: "active",
      createdBy: actor.uid,
      createdAt: nowIso
    };
    const auditItem = appendServerAuditLog({
      actor,
      action: "B\xE1o c\xE1o thi\u1EBFt b\u1ECB h\u01B0 h\u1ECFng",
      actionType: "equipment_report_create",
      module: "C\u01A1 s\u1EDF v\u1EADt ch\u1EA5t",
      targetType: "equipment_report",
      targetId: report.id,
      targetLabel: `${reportCode} - ${report.equipmentName}`,
      afterSummary: `M\u1EDBi b\xE1o h\u1ECFng \xB7 ${campus.name} \xB7 ${report.roomOrClass} \xB7 \u01AFu ti\xEAn: ${validPriority}`,
      detail: `${actor.fullName} b\xE1o h\u1ECFng "${report.equipmentName}" t\u1EA1i ${campus.name} (${report.roomOrClass}).`
    });
    const nextState = {
      ...schoolDb.data,
      equipmentReports: [report, ...existingReports],
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      report,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
    });
  });
  app.patch("/api/equipment-reports/:id/status", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.canManageAssets && !perms.isLeadership) {
      return res.status(403).json({
        error: "Ch\u1EC9 Ban gi\xE1m hi\u1EC7u, Qu\u1EA3n tr\u1ECB vi\xEAn ho\u1EB7c b\u1ED9 ph\u1EADn ph\u1EE5 tr\xE1ch CSVC m\u1EDBi c\xF3 quy\u1EC1n c\u1EADp nh\u1EADt tr\u1EA1ng th\xE1i s\u1EEDa ch\u1EEFa."
      });
    }
    const reportId = String(req.params.id || "");
    const existingReports = schoolDb.data.equipmentReports || [];
    const target = existingReports.find((r) => r.id === reportId);
    if (!target) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y phi\u1EBFu b\xE1o h\u1ECFng thi\u1EBFt b\u1ECB." });
    const { reportStatus, note, clientId } = req.body ?? {};
    if (!EQUIPMENT_REPORT_STATUSES.includes(reportStatus)) {
      return res.status(400).json({ error: "Tr\u1EA1ng th\xE1i s\u1EEDa ch\u1EEFa kh\xF4ng h\u1EE3p l\u1EC7." });
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const nextStatus = reportStatus;
    const updatedReport = {
      ...target,
      reportStatus: nextStatus,
      updatedAt: nowIso,
      statusHistory: [
        ...target.statusHistory || [],
        {
          id: makeServerId("eqh"),
          status: nextStatus,
          updatedByUid: actor.uid,
          updatedByName: actor.fullName,
          updatedAt: nowIso,
          note: typeof note === "string" && note.trim() ? note.trim() : void 0
        }
      ]
    };
    const auditItem = appendServerAuditLog({
      actor,
      action: "C\u1EADp nh\u1EADt t\xECnh tr\u1EA1ng s\u1EEDa ch\u1EEFa thi\u1EBFt b\u1ECB",
      actionType: "equipment_report_status",
      module: "C\u01A1 s\u1EDF v\u1EADt ch\u1EA5t",
      targetType: "equipment_report",
      targetId: target.id,
      targetLabel: `${target.reportCode} - ${target.equipmentName}`,
      beforeSummary: `Tr\u1EA1ng th\xE1i c\u0169: ${target.reportStatus}`,
      afterSummary: `Tr\u1EA1ng th\xE1i m\u1EDBi: ${nextStatus}`,
      detail: `${actor.fullName} chuy\u1EC3n phi\u1EBFu ${target.reportCode} (${target.equipmentName}) t\u1EEB "${target.reportStatus}" sang "${nextStatus}"${note ? ` \u2014 ${note}` : ""}.`
    });
    const nextState = {
      ...schoolDb.data,
      equipmentReports: existingReports.map((r) => r.id === reportId ? updatedReport : r),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      report: updatedReport,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
    });
  });
  app.get("/api/audit-logs", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 xem l\u1ECBch s\u1EED ho\u1EA1t \u0111\u1ED9ng." });
    const perms = resolvePermissions(actor);
    if (!perms.canViewAuditLogs) {
      return res.status(403).json({
        error: "T\xE0i kho\u1EA3n c\u1EE7a b\u1EA1n kh\xF4ng \u0111\u01B0\u1EE3c c\u1EA5p quy\u1EC1n xem L\u1ECBch s\u1EED ho\u1EA1t \u0111\u1ED9ng to\xE0n tr\u01B0\u1EDDng."
      });
    }
    const diskLogs = loadImmutableAuditLogs();
    const seen = new Set(diskLogs.map((l) => l.id));
    const allLogs = [
      ...diskLogs,
      ...(schoolDb.data.auditLogs || []).filter((l) => !seen.has(l.id))
    ];
    const actorFilter = String(req.query.actor || "").trim().toLowerCase();
    const deptFilter = String(req.query.department || "").trim().toLowerCase();
    const typeFilter = String(req.query.actionType || "").trim().toLowerCase();
    const search = String(req.query.search || "").trim().toLowerCase();
    const dateFrom = String(req.query.dateFrom || "").trim();
    const dateTo = String(req.query.dateTo || "").trim();
    const filtered = allLogs.filter((log) => {
      if (!perms.isLeadership && !perms.isAdmin) {
        const sameDept = (log.department || "").toLowerCase() === actor.department.toLowerCase();
        if (!sameDept && log.actorUid !== actor.uid) return false;
      }
      if (actorFilter && !`${log.actorName} ${log.actorUsername || ""} ${log.actorEmail}`.toLowerCase().includes(actorFilter)) {
        return false;
      }
      if (deptFilter && deptFilter !== "all" && (log.department || "").toLowerCase() !== deptFilter) {
        return false;
      }
      if (typeFilter && typeFilter !== "all" && (log.actionType || log.action).toLowerCase() !== typeFilter) {
        return false;
      }
      if (dateFrom && log.createdAt.slice(0, 10) < dateFrom) return false;
      if (dateTo && log.createdAt.slice(0, 10) > dateTo) return false;
      if (search) {
        const hay = `${log.action} ${log.module} ${log.actorName} ${log.targetLabel || ""} ${log.detail}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
    const integrity = verifyAuditLogChain();
    return res.json({
      ok: true,
      total: filtered.length,
      integrity,
      logs: filtered.slice(0, 500)
    });
  });
  app.post("/api/audit-logs/export-recorded", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(sess.user);
    if (!perms.canExportAuditLogs) {
      return res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n xu\u1EA5t b\xE1o c\xE1o nh\u1EADt k\xFD ho\u1EA1t \u0111\u1ED9ng." });
    }
    const rowCount = Number(req.body?.rowCount || 0);
    appendServerAuditLog({
      actor: sess.user,
      action: "Xu\u1EA5t b\xE1o c\xE1o Nh\u1EADt k\xFD ho\u1EA1t \u0111\u1ED9ng to\xE0n tr\u01B0\u1EDDng",
      actionType: "audit_export",
      module: "Nh\u1EADt k\xFD ho\u1EA1t \u0111\u1ED9ng",
      targetType: "audit_logs",
      targetLabel: `Excel (${rowCount} b\u1EA3n ghi)`,
      sessionId: sess.sid,
      detail: `${sess.user.fullName} xu\u1EA5t b\xE1o c\xE1o Excel g\u1ED3m ${rowCount} b\u1EA3n ghi l\u1ECBch s\u1EED ho\u1EA1t \u0111\u1ED9ng to\xE0n tr\u01B0\u1EDDng.`
    });
    return res.json({ ok: true });
  });
  app.post("/api/admin/users/:uid/status", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    if (!resolvePermissions(sess.user).canManageUsers) {
      return res.status(403).json({ error: "Ch\u1EC9 SUPER ADMIN m\u1EDBi c\xF3 quy\u1EC1n kh\xF3a/m\u1EDF kh\xF3a t\xE0i kho\u1EA3n." });
    }
    const targetUid = String(req.params.uid || "").trim();
    const nextStatus = req.body?.status === "inactive" ? "inactive" : "active";
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    const guard = validateSuperAdminProtection({
      users: schoolDb.data.users,
      targetUid,
      nextStatus
    });
    if (!guard.ok) return res.status(400).json({ error: guard.error });
    const target = schoolDb.data.users.find((u) => u.uid === targetUid);
    const prevStatus = target.status;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const nextUsers = schoolDb.data.users.map(
      (u) => u.uid === targetUid ? {
        ...u,
        status: nextStatus,
        lockedReason: nextStatus === "inactive" ? reason || "Kh\xF3a b\u1EDFi SUPER ADMIN" : void 0,
        lockedAt: nextStatus === "inactive" ? nowIso : void 0
      } : u
    );
    if (nextStatus === "inactive") {
      revokeUserSessions(targetUid);
    }
    appendServerAuditLog({
      actor: sess.user,
      action: nextStatus === "inactive" ? "Kh\xF3a t\xE0i kho\u1EA3n ng\u01B0\u1EDDi d\xF9ng" : "M\u1EDF kh\xF3a t\xE0i kho\u1EA3n ng\u01B0\u1EDDi d\xF9ng",
      actionType: nextStatus === "inactive" ? "account_lock" : "account_unlock",
      module: "Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng",
      targetType: "account",
      targetId: target.uid,
      targetLabel: isAdminAccount(target) ? ADMIN_USERNAME : target.email,
      beforeSummary: `Tr\u1EA1ng th\xE1i: ${prevStatus}`,
      afterSummary: `Tr\u1EA1ng th\xE1i: ${nextStatus}${reason ? ` (${reason})` : ""}`,
      sessionId: sess.sid,
      detail: `${sess.user.fullName} ${nextStatus === "inactive" ? "kh\xF3a v\xE0 thu h\u1ED3i to\xE0n b\u1ED9 phi\xEAn c\u1EE7a" : "m\u1EDF kh\xF3a"} t\xE0i kho\u1EA3n ${target.fullName}.`
    });
    const { version, updatedAt } = persistSchoolDb(
      { ...schoolDb.data, users: nextUsers, auditLogs: schoolDb.data.auditLogs },
      { clientId: typeof req.body?.clientId === "string" ? req.body.clientId : void 0, actorName: sess.user.fullName }
    );
    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopePartyDataForUser({
        state: schoolDb.data,
        user: sess.user,
        canAccessParty: resolvePermissions(sess.user).canAccessParty
      })
    });
  });
  app.put("/api/admin/users/:uid/permissions", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    if (!resolvePermissions(sess.user).canManageUsers) {
      return res.status(403).json({ error: "Ch\u1EC9 SUPER ADMIN m\u1EDBi c\xF3 quy\u1EC1n c\u1EA5p ho\u1EB7c thu h\u1ED3i quy\u1EC1n h\u1EA1n t\xE0i kho\u1EA3n." });
    }
    const targetUid = String(req.params.uid || "").trim();
    const { roles, customPermissions, isPartyMember, clientId } = req.body ?? {};
    if (!Array.isArray(roles) || roles.length === 0) {
      return res.status(400).json({ error: "Vui l\xF2ng ch\u1ECDn \xEDt nh\u1EA5t 01 vai tr\xF2 cho t\xE0i kho\u1EA3n." });
    }
    const cleanRoles = Array.from(new Set(roles.filter((r) => typeof r === "string")));
    const guard = validateSuperAdminProtection({
      users: schoolDb.data.users,
      targetUid,
      nextRoles: cleanRoles
    });
    if (!guard.ok) return res.status(400).json({ error: guard.error });
    const target = schoolDb.data.users.find((u) => u.uid === targetUid);
    const prevRolesStr = target.roles.join(", ");
    const nextRolesStr = cleanRoles.join(", ");
    const cleanMatrix = customPermissions && typeof customPermissions === "object" ? customPermissions : target.customPermissions;
    const nextUsers = schoolDb.data.users.map(
      (u) => u.uid === targetUid ? {
        ...u,
        roles: cleanRoles,
        customPermissions: cleanMatrix,
        isPartyMember: typeof isPartyMember === "boolean" ? isPartyMember : u.isPartyMember
      } : u
    );
    appendServerAuditLog({
      actor: sess.user,
      action: "C\u1EA5p / \u0111i\u1EC1u ch\u1EC9nh quy\u1EC1n chi ti\u1EBFt t\xE0i kho\u1EA3n",
      actionType: "role_permissions_update",
      module: "Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng",
      targetType: "account",
      targetId: target.uid,
      targetLabel: target.fullName,
      beforeSummary: `Vai tr\xF2: ${prevRolesStr} | \u0110\u1EA3ng vi\xEAn: ${target.isPartyMember ? "C\xF3" : "Kh\xF4ng"}`,
      afterSummary: `Vai tr\xF2: ${nextRolesStr} | \u0110\u1EA3ng vi\xEAn: ${(typeof isPartyMember === "boolean" ? isPartyMember : target.isPartyMember) ? "C\xF3" : "Kh\xF4ng"}`,
      sessionId: sess.sid,
      detail: `${sess.user.fullName} c\u1EADp nh\u1EADt ph\xE2n quy\u1EC1n chi ti\u1EBFt cho ${target.fullName}.`
    });
    const { version, updatedAt } = persistSchoolDb(
      { ...schoolDb.data, users: nextUsers, auditLogs: schoolDb.data.auditLogs },
      { clientId: typeof clientId === "string" ? clientId : void 0, actorName: sess.user.fullName }
    );
    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopePartyDataForUser({
        state: schoolDb.data,
        user: sess.user,
        canAccessParty: resolvePermissions(sess.user).canAccessParty
      })
    });
  });
  app.get("/api/admin/system-status", (req, res) => {
    const sess = resolveAuthenticatedSession(req);
    if (!sess) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    if (!resolvePermissions(sess.user).canManageUsers) {
      return res.status(403).json({ error: "Ch\u1EC9 SUPER ADMIN m\u1EDBi c\xF3 quy\u1EC1n ki\u1EC3m tra tr\u1EA1ng th\xE1i h\u1EC7 th\u1ED1ng." });
    }
    const now = Date.now();
    const activeSessionsCount = Object.values(sessionsStore.sessions).filter((s) => s.exp > now).length;
    const lastBackupMs = backupsIndex.lastBackupAt ? new Date(backupsIndex.lastBackupAt).getTime() : 0;
    const backupOverdue = !lastBackupMs || now - lastBackupMs > 26 * 60 * 60 * 1e3;
    const auditChain = verifyAuditLogChain();
    const adminCred = authStore.credentials[ADMIN_UID];
    return res.json({
      ok: true,
      dbVersion: schoolDb.version,
      dbUpdatedAt: schoolDb.updatedAt,
      activeSessionsCount,
      sseClientsCount: sseSubscribers.size,
      totalUsers: schoolDb.data.users.length,
      lockedUsersCount: schoolDb.data.users.filter((u) => u.status === "inactive").length,
      totalStaff: schoolDb.data.staff.length,
      totalPartyMembers: (schoolDb.data.partyMembers || []).filter((m) => m.isActivePartyMember !== false).length,
      backupSnapshotsCount: backupsIndex.snapshots.length,
      lastBackupAt: backupsIndex.lastBackupAt,
      lastBackupStatus: backupsIndex.lastBackupStatus,
      backupOverdue,
      auditChain,
      superAdminMustChangePassword: Boolean(adminCred?.mustChangePassword),
      superAdminTwoFactorEnabled: Boolean(adminCred?.twoFactorEnabled)
    });
  });
  app.get("/api/backups", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.canManageBackups) {
      return res.status(403).json({
        error: "Ch\u1EC9 Qu\u1EA3n tr\u1ECB vi\xEAn / Hi\u1EC7u tr\u01B0\u1EDFng m\u1EDBi c\xF3 quy\u1EC1n qu\u1EA3n l\xFD sao l\u01B0u & ph\u1EE5c h\u1ED3i."
      });
    }
    return res.json({
      ok: true,
      retentionDays: backupsIndex.retentionDays,
      autoDailyEnabled: backupsIndex.autoDailyEnabled,
      lastBackupAt: backupsIndex.lastBackupAt,
      lastBackupStatus: backupsIndex.lastBackupStatus,
      snapshots: backupsIndex.snapshots
    });
  });
  app.post("/api/backups/create", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.canManageBackups) {
      return res.status(403).json({ error: "Ch\u1EC9 Qu\u1EA3n tr\u1ECB vi\xEAn / Hi\u1EC7u tr\u01B0\u1EDFng m\u1EDBi \u0111\u01B0\u1EE3c t\u1EA1o b\u1EA3n sao l\u01B0u." });
    }
    try {
      const note = typeof req.body?.note === "string" ? req.body.note.trim() : void 0;
      const snapshot = createBackupSnapshot({ type: "manual", actor, note });
      return res.json({
        ok: true,
        snapshot,
        retentionDays: backupsIndex.retentionDays,
        autoDailyEnabled: backupsIndex.autoDailyEnabled,
        lastBackupAt: backupsIndex.lastBackupAt,
        lastBackupStatus: backupsIndex.lastBackupStatus,
        snapshots: backupsIndex.snapshots
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i kh\xF4ng x\xE1c \u0111\u1ECBnh khi t\u1EA1o b\u1EA3n sao l\u01B0u.";
      return res.status(500).json({ error: msg });
    }
  });
  app.post("/api/backups/settings", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.canManageBackups) {
      return res.status(403).json({ error: "Ch\u1EC9 Qu\u1EA3n tr\u1ECB vi\xEAn / Hi\u1EC7u tr\u01B0\u1EDFng m\u1EDBi \u0111\u01B0\u1EE3c c\u1EA5u h\xECnh sao l\u01B0u." });
    }
    const { retentionDays, autoDailyEnabled } = req.body ?? {};
    const prevSummary = `L\u01B0u gi\u1EEF ${backupsIndex.retentionDays} ng\xE0y \xB7 T\u1EF1 \u0111\u1ED9ng h\u1EB1ng ng\xE0y: ${backupsIndex.autoDailyEnabled}`;
    if (typeof retentionDays === "number" && retentionDays >= 1 && retentionDays <= 365) {
      backupsIndex.retentionDays = Math.round(retentionDays);
    }
    if (typeof autoDailyEnabled === "boolean") {
      backupsIndex.autoDailyEnabled = autoDailyEnabled;
    }
    pruneExpiredBackups();
    writeJsonAtomic(BACKUPS_INDEX_FILE, backupsIndex);
    appendServerAuditLog({
      actor,
      action: "C\u1EADp nh\u1EADt ch\xEDnh s\xE1ch sao l\u01B0u",
      actionType: "backup_settings",
      module: "Sao l\u01B0u & Ph\u1EE5c h\u1ED3i",
      beforeSummary: prevSummary,
      afterSummary: `L\u01B0u gi\u1EEF ${backupsIndex.retentionDays} ng\xE0y \xB7 T\u1EF1 \u0111\u1ED9ng h\u1EB1ng ng\xE0y: ${backupsIndex.autoDailyEnabled}`,
      detail: `C\u1EADp nh\u1EADt ch\xEDnh s\xE1ch l\u01B0u gi\u1EEF b\u1EA3n sao l\u01B0u th\xE0nh ${backupsIndex.retentionDays} ng\xE0y (t\u1EF1 \u0111\u1ED9ng h\u1EB1ng ng\xE0y: ${backupsIndex.autoDailyEnabled ? "B\u1EADt" : "T\u1EAFt"}).`
    });
    return res.json({
      ok: true,
      retentionDays: backupsIndex.retentionDays,
      autoDailyEnabled: backupsIndex.autoDailyEnabled,
      snapshots: backupsIndex.snapshots
    });
  });
  app.post("/api/backups/:id/preview", async (req, res) => {
    try {
      const actor = resolveAuthenticatedUser(req);
      if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
      const perms = resolvePermissions(actor);
      if (!perms.canManageBackups) {
        return res.status(403).json({ error: "Ch\u1EC9 Qu\u1EA3n tr\u1ECB vi\xEAn / Hi\u1EC7u tr\u01B0\u1EDFng m\u1EDBi c\xF3 quy\u1EC1n ki\u1EC3m tra b\u1EA3n sao l\u01B0u." });
      }
      const backupId = path3.basename(String(req.params.id || ""));
      const snap = backupsIndex.snapshots.find((s) => s.id === backupId);
      if (!snap) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y phi\xEAn b\u1EA3n sao l\u01B0u." });
      const dbBackupPath = path3.join(BACKUPS_DIR, backupId, "school-db.backup.json");
      await ensureLocalFileFromCloud(dbBackupPath, `backups/${backupId}/school-db.backup.json`);
      if (!fs2.existsSync(dbBackupPath)) {
        return res.status(404).json({ error: "T\u1EC7p sao l\u01B0u kh\xF4ng c\xF2n t\u1ED3n t\u1EA1i tr\xEAn ph\xE2n v\xF9ng l\u01B0u tr\u1EEF." });
      }
      const raw = fs2.readFileSync(dbBackupPath, "utf8");
      const actualChecksum = crypto.createHash("sha256").update(raw, "utf8").digest("hex");
      const integrityValid = actualChecksum === snap.checksumSha256;
      const parsed = JSON.parse(raw);
      return res.json({
        ok: true,
        integrityValid,
        snapshot: snap,
        currentCounts: {
          campuses: schoolDb.data.campuses.length,
          classes: schoolDb.data.classes.length,
          students: schoolDb.data.students.filter((s) => s.status !== "deleted").length,
          staff: schoolDb.data.staff.length,
          announcements: schoolDb.data.announcements.length,
          equipmentReports: (schoolDb.data.equipmentReports || []).length,
          auditLogs: schoolDb.data.auditLogs.length
        },
        backupCounts: {
          campuses: parsed.data.campuses.length,
          classes: parsed.data.classes.length,
          students: parsed.data.students.filter((s) => s.status !== "deleted").length,
          staff: parsed.data.staff.length,
          announcements: parsed.data.announcements.length,
          equipmentReports: (parsed.data.equipmentReports || []).length,
          auditLogs: parsed.data.auditLogs.length
        },
        attachmentsRecoverable: snap.attachmentsCount
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i ki\u1EC3m tra b\u1EA3n sao l\u01B0u.";
      return res.status(500).json({ error: msg });
    }
  });
  app.post("/api/backups/:id/restore", async (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.canManageBackups) {
      return res.status(403).json({ error: "Ch\u1EC9 Qu\u1EA3n tr\u1ECB vi\xEAn / Hi\u1EC7u tr\u01B0\u1EDFng m\u1EDBi c\xF3 quy\u1EC1n ph\u1EE5c h\u1ED3i d\u1EEF li\u1EC7u." });
    }
    if (req.body?.confirmed !== true) {
      return res.status(400).json({ error: "Y\xEAu c\u1EA7u x\xE1c nh\u1EADn r\xF5 r\xE0ng tr\u01B0\u1EDBc khi th\u1EF1c hi\u1EC7n ph\u1EE5c h\u1ED3i d\u1EEF li\u1EC7u Production." });
    }
    const backupId = path3.basename(String(req.params.id || ""));
    const snap = backupsIndex.snapshots.find((s) => s.id === backupId);
    if (!snap) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y phi\xEAn b\u1EA3n sao l\u01B0u \u0111\u1EC3 ph\u1EE5c h\u1ED3i." });
    const snapDir = path3.join(BACKUPS_DIR, backupId);
    const dbBackupPath = path3.join(snapDir, "school-db.backup.json");
    try {
      await ensureLocalFileFromCloud(dbBackupPath, `backups/${backupId}/school-db.backup.json`);
      await ensureLocalFileFromCloud(
        path3.join(snapDir, "files-index.backup.json"),
        `backups/${backupId}/files-index.backup.json`
      );
    } catch {
    }
    if (!fs2.existsSync(dbBackupPath)) {
      return res.status(404).json({ error: "T\u1EC7p sao l\u01B0u b\u1ECB thi\u1EBFu tr\xEAn h\u1EC7 th\u1ED1ng l\u01B0u tr\u1EEF \u0111\u1ED9c l\u1EADp." });
    }
    const raw = fs2.readFileSync(dbBackupPath, "utf8");
    const actualChecksum = crypto.createHash("sha256").update(raw, "utf8").digest("hex");
    if (actualChecksum !== snap.checksumSha256) {
      return res.status(400).json({ error: "Ki\u1EC3m tra to\xE0n v\u1EB9n SHA-256 th\u1EA5t b\u1EA1i! B\u1EA3n sao l\u01B0u c\xF3 d\u1EA5u hi\u1EC7u b\u1ECB h\u1ECFng." });
    }
    const safetySnap = createBackupSnapshot({
      type: "pre_restore",
      actor,
      note: `B\u1EA3n d\u1EF1 ph\xF2ng an to\xE0n t\u1EF1 \u0111\u1ED9ng tr\u01B0\u1EDBc khi ph\u1EE5c h\u1ED3i v\u1EC1 ${backupId}`
    });
    try {
      const parsed = JSON.parse(raw);
      const requestedScopes = Array.isArray(req.body?.restoreScopes) && req.body.restoreScopes.length > 0 ? req.body.restoreScopes : ["all"];
      const restoreAll = requestedScopes.includes("all");
      const hasScope = (s) => restoreAll || requestedScopes.includes(s);
      let restoredDocs = 0;
      let restoredGallery = 0;
      if (restoreAll || hasScope("announcements_docs") || hasScope("party")) {
        const filesIndexBackup = path3.join(snapDir, "files-index.backup.json");
        if (fs2.existsSync(filesIndexBackup)) {
          const parsedIdx = JSON.parse(fs2.readFileSync(filesIndexBackup, "utf8"));
          if (parsedIdx?.files) {
            filesIndex.files = { ...filesIndex.files, ...parsedIdx.files };
            writeJsonAtomic(FILES_INDEX_FILE, filesIndex);
          }
        }
        restoredDocs = copyDirRecursiveSync(path3.join(snapDir, "uploads", "documents"), DOC_UPLOADS_DIR);
        restoredGallery = copyDirRecursiveSync(path3.join(snapDir, "uploads", "gallery"), GALLERY_UPLOADS_DIR);
      }
      const scopeSummary = restoreAll ? "To\xE0n b\u1ED9 h\u1EC7 th\u1ED1ng" : requestedScopes.join(", ");
      const auditItem = appendServerAuditLog({
        actor,
        action: "Ph\u1EE5c h\u1ED3i d\u1EEF li\u1EC7u t\u1EEB b\u1EA3n sao l\u01B0u",
        actionType: "backup_restore",
        module: "Sao l\u01B0u & Ph\u1EE5c h\u1ED3i",
        targetType: "backup",
        targetId: backupId,
        targetLabel: backupId,
        beforeSummary: `B\u1EA3n d\u1EF1 ph\xF2ng an to\xE0n \u0111\xE3 t\u1EA1o: ${safetySnap.id}`,
        afterSummary: `Ph\u1EE5c h\u1ED3i (${scopeSummary}) m\u1ED1c ${snap.createdAt} (${restoredDocs + restoredGallery} t\u1EC7p \u0111\xEDnh k\xE8m)`,
        detail: `${actor.fullName} ph\u1EE5c h\u1ED3i d\u1EEF li\u1EC7u [${scopeSummary}] t\u1EEB b\u1EA3n sao l\u01B0u ${backupId}. B\u1EA3n quay l\u1EA1i an to\xE0n: ${safetySnap.id}.`
      });
      const preservedLogs = loadImmutableAuditLogs().slice(0, 500);
      const cur = schoolDb.data;
      const bak = parsed.data;
      const restoredState = restoreAll ? {
        ...bak,
        equipmentReports: Array.isArray(bak.equipmentReports) ? bak.equipmentReports : [],
        auditLogs: preservedLogs.length > 0 ? preservedLogs : [auditItem, ...bak.auditLogs || []]
      } : {
        ...cur,
        ...hasScope("staff_users") ? { staff: bak.staff, users: bak.users, teams: bak.teams } : {},
        ...hasScope("party") ? {
          partyCommittee: bak.partyCommittee,
          partyBranches: bak.partyBranches,
          partyMembers: bak.partyMembers,
          partyMeetings: bak.partyMeetings,
          partyPositionHistory: bak.partyPositionHistory || [],
          partyTransferHistory: bak.partyTransferHistory || [],
          partyChangeEvents: bak.partyChangeEvents || []
        } : {},
        ...hasScope("students_classes") ? {
          campuses: bak.campuses,
          classes: bak.classes,
          students: bak.students,
          studentWeeklyRecords: bak.studentWeeklyRecords
        } : {},
        ...hasScope("announcements_docs") ? {
          announcements: bak.announcements,
          readReceipts: bak.readReceipts,
          reminders: bak.reminders,
          documents: bak.documents,
          schedules: bak.schedules,
          tasks: bak.tasks
        } : {},
        ...hasScope("assets_equipment") ? {
          assets: bak.assets,
          equipmentReports: Array.isArray(bak.equipmentReports) ? bak.equipmentReports : [],
          activityPhotos: bak.activityPhotos
        } : {},
        auditLogs: preservedLogs.length > 0 ? preservedLogs : [auditItem, ...cur.auditLogs || []]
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
          canAccessParty: perms.canAccessParty
        })
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i ph\u1EE5c h\u1ED3i d\u1EEF li\u1EC7u.";
      return res.status(500).json({
        error: `Ph\u1EE5c h\u1ED3i th\u1EA5t b\u1EA1i (${msg}). D\u1EEF li\u1EC7u g\u1ED1c \u0111\u01B0\u1EE3c b\u1EA3o v\u1EC7 t\u1EA1i b\u1EA3n d\u1EF1 ph\xF2ng ${safetySnap.id}.`
      });
    }
  });
  app.get("/api/backups/:id/download", async (req, res) => {
    try {
      const actor = resolveAuthenticatedUser(req);
      if (!actor || !resolvePermissions(actor).canManageBackups) {
        return res.status(403).json({ error: "Kh\xF4ng c\xF3 quy\u1EC1n t\u1EA3i b\u1EA3n sao l\u01B0u." });
      }
      const backupId = path3.basename(String(req.params.id || ""));
      const dbBackupPath = path3.join(BACKUPS_DIR, backupId, "school-db.backup.json");
      await ensureLocalFileFromCloud(dbBackupPath, `backups/${backupId}/school-db.backup.json`);
      if (!fs2.existsSync(dbBackupPath)) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y b\u1EA3n sao l\u01B0u." });
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="EDU_HOAINHON_${backupId}.json"`);
      return res.sendFile(dbBackupPath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i t\u1EA3i b\u1EA3n sao l\u01B0u.";
      return res.status(500).json({ error: msg });
    }
  });
  app.delete("/api/backups/:id", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor || !resolvePermissions(actor).isAdmin) {
      return res.status(403).json({ error: "Ch\u1EC9 Qu\u1EA3n tr\u1ECB vi\xEAn h\u1EC7 th\u1ED1ng m\u1EDBi c\xF3 quy\u1EC1n x\xF3a b\u1EA3n sao l\u01B0u c\u0169." });
    }
    if (backupsIndex.snapshots.length <= 1) {
      return res.status(400).json({ error: "Kh\xF4ng th\u1EC3 x\xF3a b\u1EA3n sao l\u01B0u duy nh\u1EA5t c\xF2n l\u1EA1i \u0111\u1EC3 \u0111\u1EA3m b\u1EA3o an to\xE0n d\u1EEF li\u1EC7u." });
    }
    const backupId = path3.basename(String(req.params.id || ""));
    const exists = backupsIndex.snapshots.some((s) => s.id === backupId);
    if (!exists) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y b\u1EA3n sao l\u01B0u." });
    backupsIndex.snapshots = backupsIndex.snapshots.filter((s) => s.id !== backupId);
    const snapDir = path3.join(BACKUPS_DIR, backupId);
    if (fs2.existsSync(snapDir)) {
      fs2.rmSync(snapDir, { recursive: true, force: true });
    }
    writeJsonAtomic(BACKUPS_INDEX_FILE, backupsIndex);
    appendServerAuditLog({
      actor,
      action: "X\xF3a b\u1EA3n sao l\u01B0u c\u0169",
      actionType: "backup_delete",
      module: "Sao l\u01B0u & Ph\u1EE5c h\u1ED3i",
      targetType: "backup",
      targetId: backupId,
      targetLabel: backupId,
      detail: `${actor.fullName} x\xF3a b\u1EA3n sao l\u01B0u ${backupId}.`
    });
    return res.json({ ok: true, snapshots: backupsIndex.snapshots });
  });
  app.post("/api/uploads/images", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) {
      return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 \u0111\u0103ng h\xECnh \u1EA3nh ho\u1EA1t \u0111\u1ED9ng." });
    }
    const perms = resolvePermissions(actor);
    if (!perms.canManageGallery) {
      return res.status(403).json({
        error: "T\xE0i kho\u1EA3n c\u1EE7a b\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n \u0111\u0103ng h\xECnh \u1EA3nh ho\u1EA1t \u0111\u1ED9ng."
      });
    }
    const { category, eventDate, schoolYear, images, clientId } = req.body ?? {};
    if (category !== "Nh\xE0 tr\u01B0\u1EDDng" && category !== "Chuy\xEAn m\xF4n" && category !== "\u0110\u1EA3ng b\u1ED9") {
      return res.status(400).json({
        error: "Vui l\xF2ng ch\u1ECDn \u0111\xFAng 01 m\u1EE5c ph\xE2n lo\u1EA1i h\xECnh \u1EA3nh: Nh\xE0 tr\u01B0\u1EDDng, Chuy\xEAn m\xF4n ho\u1EB7c \u0110\u1EA3ng b\u1ED9."
      });
    }
    if (!perms.canManageGalleryCategory(category)) {
      return res.status(403).json({
        error: `T\xE0i kho\u1EA3n c\u1EE7a b\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n \u0111\u0103ng h\xECnh \u1EA3nh v\xE0o m\u1EE5c "${category}".`
      });
    }
    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ error: "Vui l\xF2ng ch\u1ECDn \xEDt nh\u1EA5t 01 t\u1EC7p h\xECnh \u1EA3nh (JPG, JPEG, PNG, WEBP)." });
    }
    if (images.length > MAX_IMAGES_PER_BATCH) {
      return res.status(400).json({
        error: `M\u1ED7i l\u1EA7n ch\u1EC9 h\u1ED7 tr\u1EE3 t\u1EA3i t\u1ED1i \u0111a ${MAX_IMAGES_PER_BATCH} h\xECnh \u1EA3nh.`
      });
    }
    const cleanEventDate = typeof eventDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(eventDate.trim()) ? eventDate.trim() : (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const currentSy = typeof schoolYear === "string" && schoolYear.trim() || schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label || "2026-2027";
    const createdPhotos = [];
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    ensureDataDirs();
    for (let i = 0; i < images.length; i++) {
      const item = images[i];
      if (!item || typeof item.fileBase64 !== "string" || !item.fileBase64.trim()) {
        return res.status(400).json({ error: `H\xECnh \u1EA3nh th\u1EE9 ${i + 1} kh\xF4ng h\u1EE3p l\u1EC7.` });
      }
      const cleanBase64 = item.fileBase64.includes(",") ? item.fileBase64.split(",")[1] : item.fileBase64;
      const buf = Buffer.from(cleanBase64, "base64");
      if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) {
        return res.status(413).json({
          error: `H\xECnh \u1EA3nh "${item.fileName || `#${i + 1}`}" v\u01B0\u1EE3t qu\xE1 dung l\u01B0\u1EE3ng t\u1ED1i \u0111a 10MB ho\u1EB7c b\u1ECB l\u1ED7i.`
        });
      }
      const validFmt = detectValidImageFormat(buf, String(item.fileName || ""), String(item.mimeType || ""));
      if (!validFmt) {
        return res.status(400).json({
          error: `T\u1EC7p "${item.fileName || `#${i + 1}`}" kh\xF4ng ph\u1EA3i \u0111\u1ECBnh d\u1EA1ng \u1EA3nh h\u1EE3p l\u1EC7 (ch\u1EC9 ch\u1EA5p nh\u1EADn JPG, JPEG, PNG, WEBP).`
        });
      }
      const imageId = makeServerId("img");
      const storedName = `${imageId}${validFmt.ext}`;
      fs2.writeFileSync(path3.join(GALLERY_UPLOADS_DIR, storedName), buf);
      if (isCloudBlobEnabled()) {
        queueCloudTask(writeCloudBuffer(`uploads/gallery/${storedName}`, buf, validFmt.mime));
      }
      filesIndex.files[imageId] = {
        id: imageId,
        kind: "gallery",
        storedName,
        originalName: path3.basename(String(item.fileName || storedName)),
        mimeType: validFmt.mime,
        sizeBytes: buf.length,
        category,
        uploadedBy: actor.uid,
        uploadedAt: nowIso
      };
      const fallbackTitle = item.fileName ? path3.basename(item.fileName, path3.extname(item.fileName)).replace(/[_-]+/g, " ") : `H\xECnh \u1EA3nh ${category} ${cleanEventDate}`;
      createdPhotos.push({
        id: makeServerId("pho"),
        title: typeof item.title === "string" && item.title.trim() || fallbackTitle,
        category,
        imageUrl: `/api/files/gallery/${imageId}`,
        description: typeof item.description === "string" ? item.description.trim() : "",
        eventDate: cleanEventDate,
        views: 1,
        uploadedByName: actor.fullName,
        schoolYear: currentSy,
        schoolId: SCHOOL_ID,
        status: "active",
        createdBy: actor.uid,
        createdAt: nowIso
      });
    }
    writeJsonAtomic(FILES_INDEX_FILE, filesIndex);
    const auditItem = {
      id: makeServerId("log"),
      action: "\u0110\u0103ng h\xECnh \u1EA3nh ho\u1EA1t \u0111\u1ED9ng",
      module: "H\xECnh \u1EA3nh ho\u1EA1t \u0111\u1ED9ng",
      actorName: actor.fullName,
      actorEmail: actor.email,
      detail: `\u0110\u0103ng ${createdPhotos.length} h\xECnh \u1EA3nh v\xE0o ri\xEAng m\u1EE5c "${category}"`,
      createdAt: nowIso,
      schoolId: SCHOOL_ID,
      status: "active",
      createdBy: actor.uid
    };
    const nextState = {
      ...schoolDb.data,
      activityPhotos: [...createdPhotos, ...schoolDb.data.activityPhotos],
      auditLogs: [auditItem, ...schoolDb.data.auditLogs].slice(0, 200)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      photos: createdPhotos,
      version,
      updatedAt,
      data: scopeSchoolStateForAccess(schoolDb.data, perms.canAccessParty)
    });
  });
  app.get("/api/files/gallery/:imageId", async (req, res) => {
    try {
      const imageId = String(req.params.imageId || "").trim();
      if (!/^[a-zA-Z0-9_-]{4,80}$/.test(imageId)) {
        return res.status(400).json({ error: "M\xE3 h\xECnh \u1EA3nh kh\xF4ng h\u1EE3p l\u1EC7." });
      }
      const meta = filesIndex.files[imageId];
      if (!meta || meta.kind !== "gallery") {
        return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y h\xECnh \u1EA3nh." });
      }
      if (meta.category === "\u0110\u1EA3ng b\u1ED9") {
        const actor = resolveAuthenticatedUser(req);
        if (!actor || !resolvePermissions(actor).canAccessParty) {
          return res.status(403).json({
            error: "H\xECnh \u1EA3nh thu\u1ED9c m\u1EE5c \u0110\u1EA3ng b\u1ED9 ch\u1EC9 hi\u1EC3n th\u1ECB v\u1EDBi t\xE0i kho\u1EA3n \u0110\u1EA3ng vi\xEAn \u0111\u01B0\u1EE3c ph\xE2n quy\u1EC1n."
          });
        }
      }
      const fullPath = path3.join(GALLERY_UPLOADS_DIR, path3.basename(meta.storedName));
      await ensureLocalFileFromCloud(fullPath, `uploads/gallery/${path3.basename(meta.storedName)}`);
      if (!fs2.existsSync(fullPath)) {
        return res.status(404).json({ error: "H\xECnh \u1EA3nh kh\xF4ng t\u1ED3n t\u1EA1i tr\xEAn m\xE1y ch\u1EE7." });
      }
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.setHeader("Content-Type", meta.mimeType || "image/jpeg");
      return res.sendFile(fullPath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i khi t\u1EA3i h\xECnh \u1EA3nh.";
      return res.status(500).json({ error: msg });
    }
  });
  const resolvePartyAttachmentFromId = (attachmentId, note) => {
    if (typeof attachmentId !== "string" || !attachmentId.trim()) return void 0;
    const stored = filesIndex.files[attachmentId.trim()];
    if (!stored || stored.kind !== "document") return void 0;
    stored.category = "party";
    writeJsonAtomic(FILES_INDEX_FILE, filesIndex);
    return {
      id: stored.id,
      fileName: stored.originalName,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      url: `/api/files/documents/${stored.id}`,
      uploadedAt: stored.uploadedAt,
      note: note?.trim() || void 0
    };
  };
  app.post("/api/party/staff-status", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canChangePartyStatus && !perms.isAdmin) {
      return res.status(403).json({
        error: "Ch\u1EC9 B\xED th\u01B0 / Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9 ho\u1EB7c Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng m\u1EDBi c\xF3 quy\u1EC1n thay \u0111\u1ED5i t\xECnh tr\u1EA1ng \u0110\u1EA3ng vi\xEAn."
      });
    }
    const { staffId, isPartyMember, branchId, reason, clientId } = req.body ?? {};
    if (typeof staffId !== "string" || !staffId.trim() || typeof isPartyMember !== "boolean") {
      return res.status(400).json({ error: "Thi\u1EBFu m\xE3 nh\xE2n s\u1EF1 ho\u1EB7c t\xECnh tr\u1EA1ng \u0110\u1EA3ng vi\xEAn h\u1EE3p l\u1EC7." });
    }
    const staffItem = schoolDb.data.staff.find((s) => s.id === staffId.trim());
    if (!staffItem) {
      return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y h\u1ED3 s\u01A1 gi\xE1o vi\xEAn / nh\xE2n vi\xEAn t\u01B0\u01A1ng \u1EE9ng." });
    }
    const cleanReason = typeof reason === "string" ? reason.trim() : "";
    const existingMember = (schoolDb.data.partyMembers || []).find((m) => m.staffId === staffItem.id);
    if (!isPartyMember && existingMember && !cleanReason) {
      return res.status(400).json({
        error: "Vui l\xF2ng nh\u1EADp l\xFD do thay \u0111\u1ED5i t\xECnh tr\u1EA1ng \u0110\u1EA3ng vi\xEAn (h\u1ED3 s\u01A1 v\xE0 l\u1ECBch s\u1EED \u0110\u1EA3ng c\u0169 s\u1EBD \u0111\u01B0\u1EE3c b\u1EA3o to\xE0n)."
      });
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const activeBranches = (schoolDb.data.partyBranches || []).filter(
      (b) => b.branchStatus !== "\u0110\xE3 k\u1EBFt th\xFAc" && b.status !== "ended"
    );
    const targetBranch = typeof branchId === "string" && activeBranches.find((b) => b.id === branchId) || activeBranches[0] || schoolDb.data.partyBranches[0];
    const nextStaff = schoolDb.data.staff.map(
      (s) => s.id === staffItem.id ? { ...s, isPartyMember } : s
    );
    let nextPartyMembers = [...schoolDb.data.partyMembers || []];
    let targetMember;
    if (isPartyMember) {
      if (existingMember) {
        targetMember = {
          ...existingMember,
          fullName: staffItem.fullName,
          dob: staffItem.dob || existingMember.dob,
          isActivePartyMember: true,
          partyStatus: "\u0110ang sinh ho\u1EA1t",
          status: "\u0110ang sinh ho\u1EA1t",
          statusChangeReason: cleanReason || existingMember.statusChangeReason,
          branchId: targetBranch && !existingMember.branchId ? targetBranch.id : existingMember.branchId,
          branchName: targetBranch && !existingMember.branchName ? targetBranch.name : existingMember.branchName,
          updatedAt: nowIso,
          updatedBy: actor.fullName
        };
        nextPartyMembers = nextPartyMembers.map((m) => m.id === existingMember.id ? targetMember : m);
      } else {
        targetMember = {
          id: `pm-${staffItem.id}`,
          recordCode: `DV-${String(nextPartyMembers.length + 1).padStart(3, "0")}`,
          staffId: staffItem.id,
          fullName: staffItem.fullName,
          dob: staffItem.dob || "",
          joinPartyDate: "",
          officialDate: "",
          branchId: targetBranch?.id || "pb-1",
          branchName: targetBranch?.name || "Chi b\u1ED9 tr\u1EF1c thu\u1ED9c 1",
          partyPosition: "\u0110\u1EA3ng vi\xEAn",
          partyPositions: ["\u0110\u1EA3ng vi\xEAn"],
          qualification: staffItem.qualification || "",
          memberType: "Ch\xEDnh th\u1EE9c",
          transferHistory: "\u0110\u01B0a v\xE0o danh s\xE1ch \u0110\u1EA3ng b\u1ED9 t\u1EEB h\u1ED3 s\u01A1 nh\xE2n s\u1EF1",
          cccdMasked: "Ch\u01B0a c\u1EADp nh\u1EADt",
          hasCccd: false,
          attachments: [],
          partyStatus: "\u0110ang sinh ho\u1EA1t",
          isActivePartyMember: true,
          partyScope: PARTY_SCOPE,
          schoolId: SCHOOL_ID,
          status: "\u0110ang sinh ho\u1EA1t",
          createdBy: actor.uid,
          updatedAt: nowIso,
          updatedBy: actor.fullName
        };
        nextPartyMembers = [targetMember, ...nextPartyMembers];
      }
    } else if (existingMember) {
      targetMember = {
        ...existingMember,
        isActivePartyMember: false,
        partyStatus: "Ng\u1EEBng sinh ho\u1EA1t \u0110\u1EA3ng",
        status: "Ng\u1EEBng sinh ho\u1EA1t \u0110\u1EA3ng",
        statusChangeReason: cleanReason,
        updatedAt: nowIso,
        updatedBy: actor.fullName
      };
      nextPartyMembers = nextPartyMembers.map((m) => m.id === existingMember.id ? targetMember : m);
    }
    const changeEvent = {
      id: makeServerId("pev"),
      eventType: "Thay \u0111\u1ED5i t\xECnh tr\u1EA1ng \u0110\u1EA3ng",
      partyMemberId: targetMember?.id,
      staffId: staffItem.id,
      memberName: staffItem.fullName,
      branchId: targetMember?.branchId,
      branchName: targetMember?.branchName,
      eventDate: nowIso.slice(0, 10),
      summary: isPartyMember ? `X\xE1c nh\u1EADn l\xE0 \u0110\u1EA3ng vi\xEAn & li\xEAn k\u1EBFt h\u1ED3 s\u01A1 nh\xE2n s\u1EF1 (${staffItem.staffCode})${cleanReason ? ` \u2014 ${cleanReason}` : ""}` : `Chuy\u1EC3n sang Kh\xF4ng ph\u1EA3i \u0111\u1EA3ng vi\xEAn (b\u1EA3o to\xE0n l\u1ECBch s\u1EED \u0110\u1EA3ng). L\xFD do: ${cleanReason}`,
      beforeData: staffItem.isPartyMember ? "\u0110\u1EA3ng vi\xEAn" : "Kh\xF4ng ph\u1EA3i \u0111\u1EA3ng vi\xEAn",
      afterData: isPartyMember ? "\u0110\u1EA3ng vi\xEAn" : "Kh\xF4ng ph\u1EA3i \u0111\u1EA3ng vi\xEAn",
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID
    };
    const currentSy = schoolDb.data.schoolYears.find((y) => y.isCurrent)?.label || "2026-2027";
    let nextUsers = syncUsersWithStaff(schoolDb.data.users, nextStaff, currentSy);
    nextUsers = syncUserPartyRolesFromMember(
      nextUsers,
      staffItem.id,
      targetMember ? normalizePartyPositions(targetMember) : ["\u0110\u1EA3ng vi\xEAn"],
      isPartyMember
    );
    appendServerAuditLog({
      actor,
      action: isPartyMember ? "Li\xEAn k\u1EBFt \u0110\u1EA3ng vi\xEAn t\u1EEB h\u1ED3 s\u01A1 nh\xE2n s\u1EF1" : "C\u1EADp nh\u1EADt ng\u1EEBng sinh ho\u1EA1t \u0110\u1EA3ng",
      actionType: "party_status_change",
      module: "\u0110\u1EA3ng b\u1ED9",
      targetType: "party_member",
      targetId: targetMember?.id || staffItem.id,
      targetLabel: staffItem.fullName,
      beforeSummary: staffItem.isPartyMember ? "\u0110\u1EA3ng vi\xEAn" : "Kh\xF4ng ph\u1EA3i \u0111\u1EA3ng vi\xEAn",
      afterSummary: isPartyMember ? "\u0110\u1EA3ng vi\xEAn" : `Kh\xF4ng ph\u1EA3i \u0111\u1EA3ng vi\xEAn (L\xFD do: ${cleanReason})`,
      detail: changeEvent.summary
    });
    const nextState = {
      ...schoolDb.data,
      staff: nextStaff,
      users: nextUsers,
      partyMembers: nextPartyMembers,
      partyChangeEvents: [changeEvent, ...schoolDb.data.partyChangeEvents || []],
      auditLogs: schoolDb.data.auditLogs
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: perms.canAccessParty })
    });
  });
  app.put("/api/party/committee", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canManagePartyStructure) {
      return res.status(403).json({
        error: "Ch\u1EC9 B\xED th\u01B0 / Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9 ho\u1EB7c Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng m\u1EDBi c\xF3 quy\u1EC1n ki\u1EC7n to\xE0n c\u01A1 c\u1EA5u \u0110\u1EA3ng b\u1ED9."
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
      clientId
    } = req.body ?? {};
    const activeMembers = (schoolDb.data.partyMembers || []).filter((m) => m.isActivePartyMember !== false);
    const findActiveByStaff = (sid) => typeof sid === "string" && sid.trim() ? activeMembers.find((m) => m.staffId === sid.trim()) : void 0;
    if (secretaryStaffId && !findActiveByStaff(secretaryStaffId)) {
      return res.status(400).json({
        error: "Ch\u1EC9 ng\u01B0\u1EDDi \u0111\xE3 \u0111\u01B0\u1EE3c x\xE1c nh\u1EADn l\xE0 \u0110\u1EA3ng vi\xEAn \u0111ang sinh ho\u1EA1t m\u1EDBi \u0111\u01B0\u1EE3c ph\xE2n c\xF4ng l\xE0m B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9."
      });
    }
    if (viceSecretaryStaffId && !findActiveByStaff(viceSecretaryStaffId)) {
      return res.status(400).json({
        error: "Ch\u1EC9 ng\u01B0\u1EDDi \u0111\xE3 \u0111\u01B0\u1EE3c x\xE1c nh\u1EADn l\xE0 \u0110\u1EA3ng vi\xEAn \u0111ang sinh ho\u1EA1t m\u1EDBi \u0111\u01B0\u1EE3c ph\xE2n c\xF4ng l\xE0m Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9."
      });
    }
    const reqCommitteeIds = Array.isArray(committeeMemberStaffIds) ? Array.from(new Set(committeeMemberStaffIds.filter((x) => typeof x === "string" && x.trim().length > 0))) : [];
    for (const cid of reqCommitteeIds) {
      if (!findActiveByStaff(cid)) {
        return res.status(400).json({
          error: "Ch\u1EC9 ng\u01B0\u1EDDi \u0111\xE3 \u0111\u01B0\u1EE3c x\xE1c nh\u1EADn l\xE0 \u0110\u1EA3ng vi\xEAn m\u1EDBi \u0111\u01B0\u1EE3c ph\xE2n c\xF4ng l\xE0m \u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9."
        });
      }
    }
    if (partyPerms.partyRoleLevel !== "admin_or_secretary" && actor.staffId && secretaryStaffId === actor.staffId) {
      return res.status(403).json({ error: "Kh\xF4ng \u0111\u01B0\u1EE3c ph\xE9p t\u1EF1 n\xE2ng quy\u1EC1n l\xE0m B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9." });
    }
    const prevComm = schoolDb.data.partyCommittee;
    const secMember = findActiveByStaff(secretaryStaffId);
    const viceMember = findActiveByStaff(viceSecretaryStaffId);
    const commMembers = reqCommitteeIds.map((sid) => findActiveByStaff(sid)).filter((m) => Boolean(m));
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const effDate = typeof decisionDate === "string" && decisionDate.trim() ? decisionDate.trim() : nowIso.slice(0, 10);
    const attachment = resolvePartyAttachmentFromId(attachmentId, "Quy\u1EBFt \u0111\u1ECBnh ki\u1EC7n to\xE0n \u0110\u1EA3ng b\u1ED9");
    const newPosHistory = [];
    const newEvents = [];
    if ((prevComm.secretaryStaffId || "") !== (secMember?.staffId || "")) {
      newPosHistory.push({
        id: makeServerId("pph"),
        scopeLevel: "\u0110\u1EA3ng b\u1ED9",
        previousStaffId: prevComm.secretaryStaffId,
        previousHolderName: prevComm.secretaryName || "Ch\u01B0a ph\xE2n c\xF4ng",
        previousPosition: "B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9",
        newStaffId: secMember?.staffId,
        newHolderName: secMember?.fullName || "Ch\u01B0a x\xE1c nh\u1EADn theo quy\u1EBFt \u0111\u1ECBnh",
        newPosition: "B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9",
        startDate: effDate,
        endDate: prevComm.secretaryStaffId ? effDate : void 0,
        decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || void 0 : void 0,
        decisionDate: effDate,
        attachment,
        note: typeof note === "string" ? note.trim() || void 0 : void 0,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID
      });
    }
    if ((prevComm.viceSecretaryStaffId || "") !== (viceMember?.staffId || "")) {
      newPosHistory.push({
        id: makeServerId("pph"),
        scopeLevel: "\u0110\u1EA3ng b\u1ED9",
        previousStaffId: prevComm.viceSecretaryStaffId,
        previousHolderName: prevComm.viceSecretaryName || "Ch\u01B0a ph\xE2n c\xF4ng",
        previousPosition: "Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9",
        newStaffId: viceMember?.staffId,
        newHolderName: viceMember?.fullName || "Ch\u01B0a x\xE1c nh\u1EADn theo quy\u1EBFt \u0111\u1ECBnh",
        newPosition: "Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9",
        startDate: effDate,
        endDate: prevComm.viceSecretaryStaffId ? effDate : void 0,
        decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || void 0 : void 0,
        decisionDate: effDate,
        attachment,
        note: typeof note === "string" ? note.trim() || void 0 : void 0,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID
      });
    }
    const prevCommSet = new Set(prevComm.committeeMemberStaffIds || []);
    const nextCommSet = new Set(reqCommitteeIds);
    const addedComm = commMembers.filter((m) => m.staffId && !prevCommSet.has(m.staffId));
    for (const added of addedComm) {
      newPosHistory.push({
        id: makeServerId("pph"),
        scopeLevel: "\u0110\u1EA3ng b\u1ED9",
        previousHolderName: "B\u1ED5 sung m\u1EDBi",
        previousPosition: "\u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9",
        newStaffId: added.staffId,
        newHolderName: added.fullName,
        newPosition: "\u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9",
        startDate: effDate,
        decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || void 0 : void 0,
        decisionDate: effDate,
        attachment,
        note: typeof note === "string" ? note.trim() || void 0 : void 0,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID
      });
    }
    let nextUsers = schoolDb.data.users;
    const nextPartyMembers = (schoolDb.data.partyMembers || []).map((m) => {
      if (!m.staffId || m.isActivePartyMember === false) return m;
      const nonCommittee = normalizePartyPositions(m).filter(
        (p) => p !== "B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9" && p !== "Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9" && p !== "\u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9" && p !== "\u0110\u1EA3ng vi\xEAn"
      );
      const nextPositions = [];
      if (secMember?.staffId === m.staffId) nextPositions.push("B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9");
      if (viceMember?.staffId === m.staffId) nextPositions.push("Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9");
      if (nextCommSet.has(m.staffId)) nextPositions.push("\u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9");
      nextPositions.push(...nonCommittee);
      if (nextPositions.length === 0) nextPositions.push("\u0110\u1EA3ng vi\xEAn");
      const deduped = Array.from(new Set(nextPositions));
      const changed = formatPartyPositionsLabel(deduped) !== formatPartyPositionsLabel(normalizePartyPositions(m));
      if (changed) {
        nextUsers = syncUserPartyRolesFromMember(nextUsers, m.staffId, deduped, true);
        return {
          ...m,
          partyPositions: deduped,
          partyPosition: formatPartyPositionsLabel(deduped),
          updatedAt: nowIso,
          updatedBy: actor.fullName
        };
      }
      return m;
    });
    const nextCommittee = {
      ...prevComm,
      name: typeof name === "string" && name.trim() ? name.trim() : prevComm.name,
      term: typeof term === "string" && term.trim() ? term.trim() : prevComm.term,
      workProgram: typeof workProgram === "string" ? workProgram.trim() : prevComm.workProgram,
      secretaryStaffId: secMember?.staffId,
      secretaryName: secMember?.fullName || "Ch\u01B0a x\xE1c nh\u1EADn theo quy\u1EBFt \u0111\u1ECBnh",
      viceSecretaryStaffId: viceMember?.staffId,
      viceSecretaryName: viceMember?.fullName || "Ch\u01B0a x\xE1c nh\u1EADn theo quy\u1EBFt \u0111\u1ECBnh",
      committeeMemberStaffIds: commMembers.map((m) => m.staffId).filter(Boolean),
      committeeMembers: commMembers.map((m) => m.fullName),
      decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || prevComm.decisionNumber : prevComm.decisionNumber,
      decisionDate: effDate,
      updatedAt: nowIso,
      updatedBy: actor.fullName
    };
    newEvents.push({
      id: makeServerId("pev"),
      eventType: "Thay \u0111\u1ED5i ch\u1EE9c v\u1EE5",
      memberName: nextCommittee.name,
      eventDate: effDate,
      summary: `Ki\u1EC7n to\xE0n Ban ch\u1EA5p h\xE0nh \u0110\u1EA3ng b\u1ED9${decisionNumber ? ` (Q\u0110 s\u1ED1 ${decisionNumber})` : ""}: B\xED th\u01B0: ${nextCommittee.secretaryName}; Ph\xF3 B\xED th\u01B0: ${nextCommittee.viceSecretaryName}; \u1EE6y vi\xEAn: ${nextCommittee.committeeMembers.join(", ") || "Ch\u01B0a ph\xE2n c\xF4ng"}`,
      beforeData: `B\xED th\u01B0: ${prevComm.secretaryName} | Ph\xF3 BT: ${prevComm.viceSecretaryName}`,
      afterData: `B\xED th\u01B0: ${nextCommittee.secretaryName} | Ph\xF3 BT: ${nextCommittee.viceSecretaryName}`,
      decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || void 0 : void 0,
      attachment,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID
    });
    appendServerAuditLog({
      actor,
      action: "Ki\u1EC7n to\xE0n c\u01A1 c\u1EA5u \u0110\u1EA3ng b\u1ED9",
      actionType: "party_committee_update",
      module: "\u0110\u1EA3ng b\u1ED9",
      targetType: "party_committee",
      targetId: nextCommittee.id,
      targetLabel: nextCommittee.name,
      beforeSummary: `B\xED th\u01B0: ${prevComm.secretaryName}, Ph\xF3 BT: ${prevComm.viceSecretaryName}`,
      afterSummary: `B\xED th\u01B0: ${nextCommittee.secretaryName}, Ph\xF3 BT: ${nextCommittee.viceSecretaryName}`,
      detail: newEvents[0].summary
    });
    const nextState = {
      ...schoolDb.data,
      users: nextUsers,
      partyCommittee: nextCommittee,
      partyMembers: nextPartyMembers,
      partyPositionHistory: [...newPosHistory, ...schoolDb.data.partyPositionHistory || []],
      partyChangeEvents: [...newEvents, ...schoolDb.data.partyChangeEvents || []],
      auditLogs: schoolDb.data.auditLogs
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true })
    });
  });
  app.post("/api/party/branches", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canManagePartyStructure) {
      return res.status(403).json({ error: "Ch\u1EC9 B\xED th\u01B0 / Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9 m\u1EDBi c\xF3 quy\u1EC1n th\xE0nh l\u1EADp Chi b\u1ED9 m\u1EDBi." });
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
      clientId
    } = req.body ?? {};
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ error: "Vui l\xF2ng nh\u1EADp t\xEAn Chi b\u1ED9 tr\u1EF1c thu\u1ED9c." });
    }
    const activeMembers = (schoolDb.data.partyMembers || []).filter((m) => m.isActivePartyMember !== false);
    const byStaff = (sid) => typeof sid === "string" && sid.trim() ? activeMembers.find((m) => m.staffId === sid.trim()) : void 0;
    if (secretaryStaffId && !byStaff(secretaryStaffId)) {
      return res.status(400).json({ error: "B\xED th\u01B0 Chi b\u1ED9 ph\u1EA3i l\xE0 \u0110\u1EA3ng vi\xEAn \u0111\xE3 \u0111\u01B0\u1EE3c x\xE1c nh\u1EADn." });
    }
    if (viceSecretaryStaffId && !byStaff(viceSecretaryStaffId)) {
      return res.status(400).json({ error: "Ph\xF3 B\xED th\u01B0 Chi b\u1ED9 ph\u1EA3i l\xE0 \u0110\u1EA3ng vi\xEAn \u0111\xE3 \u0111\u01B0\u1EE3c x\xE1c nh\u1EADn." });
    }
    const sec = byStaff(secretaryStaffId);
    const vice = byStaff(viceSecretaryStaffId);
    const commList = (Array.isArray(committeeMemberStaffIds) ? committeeMemberStaffIds : []).map((sid) => typeof sid === "string" ? byStaff(sid) : void 0).filter((m) => Boolean(m));
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const newBranch = {
      id: makeServerId("pb"),
      code: typeof code === "string" && code.trim() ? code.trim() : `CB-${String((schoolDb.data.partyBranches || []).length + 1).padStart(2, "0")}`,
      name: name.trim(),
      secretaryStaffId: sec?.staffId,
      secretaryName: sec?.fullName || "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh",
      viceSecretaryStaffId: vice?.staffId,
      viceSecretaryName: vice?.fullName || "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh",
      committeeMemberName: commList.map((m) => m.fullName).join(", ") || "Ch\u01B0a ph\xE2n c\xF4ng",
      committeeMemberNames: commList.map((m) => m.fullName),
      committeeMemberStaffIds: commList.map((m) => m.staffId).filter(Boolean),
      meetingSchedule: typeof meetingSchedule === "string" && meetingSchedule.trim() ? meetingSchedule.trim() : "Ng\xE0y 03 h\xE0ng th\xE1ng",
      establishedDate: typeof establishedDate === "string" && establishedDate.trim() ? establishedDate.trim() : nowIso.slice(0, 10),
      branchStatus: "\u0110ang ho\u1EA1t \u0111\u1ED9ng",
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      status: "active",
      createdBy: actor.uid,
      updatedAt: nowIso,
      updatedBy: actor.fullName
    };
    const event = {
      id: makeServerId("pev"),
      eventType: "C\u01A1 c\u1EA5u Chi b\u1ED9",
      memberName: newBranch.name,
      branchId: newBranch.id,
      branchName: newBranch.name,
      eventDate: newBranch.establishedDate || nowIso.slice(0, 10),
      summary: `Th\xE0nh l\u1EADp Chi b\u1ED9 m\u1EDBi: ${newBranch.name} (${newBranch.code})${decisionNumber ? ` \u2014 Q\u0110 s\u1ED1 ${decisionNumber}` : ""}`,
      afterData: `B\xED th\u01B0: ${newBranch.secretaryName} | Ph\xF3 BT: ${newBranch.viceSecretaryName}`,
      decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || void 0 : void 0,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID
    };
    appendServerAuditLog({
      actor,
      action: "Th\xE0nh l\u1EADp Chi b\u1ED9 m\u1EDBi",
      actionType: "party_branch_create",
      module: "\u0110\u1EA3ng b\u1ED9",
      targetType: "party_branch",
      targetId: newBranch.id,
      targetLabel: newBranch.name,
      detail: event.summary
    });
    const nextState = {
      ...schoolDb.data,
      partyBranches: [...schoolDb.data.partyBranches || [], newBranch],
      partyChangeEvents: [event, ...schoolDb.data.partyChangeEvents || []],
      auditLogs: schoolDb.data.auditLogs
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      branch: newBranch,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true })
    });
  });
  app.put("/api/party/branches/:id", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const branchId = String(req.params.id || "").trim();
    const existing = (schoolDb.data.partyBranches || []).find((b) => b.id === branchId);
    if (!existing) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y Chi b\u1ED9." });
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canEditBranch(branchId)) {
      return res.status(403).json({
        error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n ch\u1EC9nh s\u1EEDa c\u01A1 c\u1EA5u ho\u1EB7c nh\xE2n s\u1EF1 c\u1EA5p \u1EE7y c\u1EE7a Chi b\u1ED9 n\xE0y."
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
      clientId
    } = req.body ?? {};
    if (!partyPerms.canManagePartyStructure && (branchStatus === "\u0110\xE3 k\u1EBFt th\xFAc" || typeof secretaryStaffId === "string" && secretaryStaffId !== (existing.secretaryStaffId || ""))) {
      return res.status(403).json({
        error: "Ch\u1EC9 B\xED th\u01B0 / Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9 m\u1EDBi c\xF3 quy\u1EC1n k\u1EBFt th\xFAc ho\u1EA1t \u0111\u1ED9ng Chi b\u1ED9 ho\u1EB7c thay \u0111\u1ED5i B\xED th\u01B0 Chi b\u1ED9."
      });
    }
    const activeMembers = (schoolDb.data.partyMembers || []).filter((m) => m.isActivePartyMember !== false);
    const byStaff = (sid) => typeof sid === "string" && sid.trim() ? activeMembers.find((m) => m.staffId === sid.trim()) : void 0;
    if (secretaryStaffId && !byStaff(secretaryStaffId)) {
      return res.status(400).json({ error: "B\xED th\u01B0 Chi b\u1ED9 ph\u1EA3i l\xE0 \u0110\u1EA3ng vi\xEAn \u0111ang sinh ho\u1EA1t." });
    }
    if (viceSecretaryStaffId && !byStaff(viceSecretaryStaffId)) {
      return res.status(400).json({ error: "Ph\xF3 B\xED th\u01B0 Chi b\u1ED9 ph\u1EA3i l\xE0 \u0110\u1EA3ng vi\xEAn \u0111ang sinh ho\u1EA1t." });
    }
    const nextSec = secretaryStaffId !== void 0 ? byStaff(secretaryStaffId) : byStaff(existing.secretaryStaffId);
    const nextVice = viceSecretaryStaffId !== void 0 ? byStaff(viceSecretaryStaffId) : byStaff(existing.viceSecretaryStaffId);
    const nextCommIds = Array.isArray(committeeMemberStaffIds) ? Array.from(new Set(committeeMemberStaffIds.filter((x) => typeof x === "string" && x.trim().length > 0))) : existing.committeeMemberStaffIds || [];
    const nextCommMembers = nextCommIds.map((sid) => byStaff(sid)).filter((m) => Boolean(m));
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const effDate = typeof decisionDate === "string" && decisionDate.trim() ? decisionDate.trim() : nowIso.slice(0, 10);
    const attachment = resolvePartyAttachmentFromId(attachmentId, `Quy\u1EBFt \u0111\u1ECBnh Chi b\u1ED9 ${existing.name}`);
    const updatedBranch = {
      ...existing,
      code: typeof code === "string" && code.trim() ? code.trim() : existing.code,
      name: typeof name === "string" && name.trim() ? name.trim() : existing.name,
      meetingSchedule: typeof meetingSchedule === "string" && meetingSchedule.trim() ? meetingSchedule.trim() : existing.meetingSchedule,
      secretaryStaffId: nextSec?.staffId,
      secretaryName: nextSec?.fullName || "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh",
      viceSecretaryStaffId: nextVice?.staffId,
      viceSecretaryName: nextVice?.fullName || "Ch\u01B0a ki\u1EC7n to\xE0n theo quy\u1EBFt \u0111\u1ECBnh",
      committeeMemberStaffIds: nextCommMembers.map((m) => m.staffId).filter(Boolean),
      committeeMemberNames: nextCommMembers.map((m) => m.fullName),
      committeeMemberName: nextCommMembers.map((m) => m.fullName).join(", ") || "Ch\u01B0a ph\xE2n c\xF4ng",
      branchStatus: branchStatus === "\u0110\xE3 k\u1EBFt th\xFAc" || branchStatus === "\u0110ang ho\u1EA1t \u0111\u1ED9ng" ? branchStatus : existing.branchStatus || "\u0110ang ho\u1EA1t \u0111\u1ED9ng",
      status: branchStatus === "\u0110\xE3 k\u1EBFt th\xFAc" ? "ended" : "active",
      endedDate: branchStatus === "\u0110\xE3 k\u1EBFt th\xFAc" ? typeof endedDate === "string" && endedDate.trim() ? endedDate.trim() : nowIso.slice(0, 10) : void 0,
      endReason: branchStatus === "\u0110\xE3 k\u1EBFt th\xFAc" ? String(endReason || "").trim() || "K\u1EBFt th\xFAc theo quy\u1EBFt \u0111\u1ECBnh" : void 0,
      updatedAt: nowIso,
      updatedBy: actor.fullName
    };
    const posHistory = [];
    if ((existing.secretaryStaffId || "") !== (updatedBranch.secretaryStaffId || "")) {
      posHistory.push({
        id: makeServerId("pph"),
        scopeLevel: "Chi b\u1ED9",
        branchId: updatedBranch.id,
        branchName: updatedBranch.name,
        previousStaffId: existing.secretaryStaffId,
        previousHolderName: existing.secretaryName,
        previousPosition: "B\xED th\u01B0 Chi b\u1ED9",
        newStaffId: updatedBranch.secretaryStaffId,
        newHolderName: updatedBranch.secretaryName,
        newPosition: "B\xED th\u01B0 Chi b\u1ED9",
        startDate: effDate,
        endDate: existing.secretaryStaffId ? effDate : void 0,
        decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || void 0 : void 0,
        decisionDate: effDate,
        attachment,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID
      });
    }
    if ((existing.viceSecretaryStaffId || "") !== (updatedBranch.viceSecretaryStaffId || "")) {
      posHistory.push({
        id: makeServerId("pph"),
        scopeLevel: "Chi b\u1ED9",
        branchId: updatedBranch.id,
        branchName: updatedBranch.name,
        previousStaffId: existing.viceSecretaryStaffId,
        previousHolderName: existing.viceSecretaryName,
        previousPosition: "Ph\xF3 B\xED th\u01B0 Chi b\u1ED9",
        newStaffId: updatedBranch.viceSecretaryStaffId,
        newHolderName: updatedBranch.viceSecretaryName,
        newPosition: "Ph\xF3 B\xED th\u01B0 Chi b\u1ED9",
        startDate: effDate,
        endDate: existing.viceSecretaryStaffId ? effDate : void 0,
        decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || void 0 : void 0,
        decisionDate: effDate,
        attachment,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID
      });
    }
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
          (p) => p === "B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9" || p === "Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9" || p === "\u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9"
        );
        const branchRoles = [];
        if (updatedBranch.secretaryStaffId === m.staffId) branchRoles.push("B\xED th\u01B0 Chi b\u1ED9");
        if (updatedBranch.viceSecretaryStaffId === m.staffId) branchRoles.push("Ph\xF3 B\xED th\u01B0 Chi b\u1ED9");
        if (nextCommStaffSet.has(m.staffId)) branchRoles.push("\u1EE6y vi\xEAn Chi b\u1ED9");
        const combined = Array.from(/* @__PURE__ */ new Set([...committeeRoles, ...branchRoles]));
        if (combined.length === 0) combined.push("\u0110\u1EA3ng vi\xEAn");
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
    const event = {
      id: makeServerId("pev"),
      eventType: "C\u01A1 c\u1EA5u Chi b\u1ED9",
      memberName: updatedBranch.name,
      branchId: updatedBranch.id,
      branchName: updatedBranch.name,
      eventDate: effDate,
      summary: updatedBranch.branchStatus === "\u0110\xE3 k\u1EBFt th\xFAc" ? `K\u1EBFt th\xFAc ho\u1EA1t \u0111\u1ED9ng ${updatedBranch.name} (L\xFD do: ${updatedBranch.endReason})` : `C\u1EADp nh\u1EADt ${updatedBranch.name} \u2014 B\xED th\u01B0: ${updatedBranch.secretaryName}, Ph\xF3 BT: ${updatedBranch.viceSecretaryName}`,
      beforeData: `${existing.name} (${existing.branchStatus || "\u0110ang ho\u1EA1t \u0111\u1ED9ng"}) | BT: ${existing.secretaryName}`,
      afterData: `${updatedBranch.name} (${updatedBranch.branchStatus}) | BT: ${updatedBranch.secretaryName}`,
      decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || void 0 : void 0,
      attachment,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID
    };
    appendServerAuditLog({
      actor,
      action: updatedBranch.branchStatus === "\u0110\xE3 k\u1EBFt th\xFAc" ? "K\u1EBFt th\xFAc ho\u1EA1t \u0111\u1ED9ng Chi b\u1ED9" : "C\u1EADp nh\u1EADt Chi b\u1ED9",
      actionType: "party_branch_update",
      module: "\u0110\u1EA3ng b\u1ED9",
      targetType: "party_branch",
      targetId: updatedBranch.id,
      targetLabel: updatedBranch.name,
      beforeSummary: event.beforeData,
      afterSummary: event.afterData,
      detail: event.summary
    });
    const nextState = {
      ...schoolDb.data,
      users: nextUsers,
      partyBranches: schoolDb.data.partyBranches.map((b) => b.id === branchId ? updatedBranch : b),
      partyMembers: nextMembers,
      partyPositionHistory: [...posHistory, ...schoolDb.data.partyPositionHistory || []],
      partyChangeEvents: [event, ...schoolDb.data.partyChangeEvents || []],
      auditLogs: schoolDb.data.auditLogs
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      branch: updatedBranch,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true })
    });
  });
  app.put("/api/party/members/:id", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const memberId = String(req.params.id || "").trim();
    const existing = (schoolDb.data.partyMembers || []).find((m) => m.id === memberId);
    if (!existing) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y h\u1ED3 s\u01A1 \u0110\u1EA3ng vi\xEAn." });
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canEditMember(existing)) {
      return res.status(403).json({
        error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n ch\u1EC9nh s\u1EEDa h\u1ED3 s\u01A1 \u0110\u1EA3ng vi\xEAn thu\u1ED9c Chi b\u1ED9 n\xE0y."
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
      clientId
    } = req.body ?? {};
    let nextCccdEncrypted = existing.cccdEncrypted;
    let nextCccdMasked = existing.cccdMasked || "Ch\u01B0a c\u1EADp nh\u1EADt";
    let nextHasCccd = Boolean(existing.hasCccd || existing.cccdEncrypted);
    if (typeof cccdPlain === "string") {
      const check = validateCccd(cccdPlain);
      if (!check.ok) return res.status(400).json({ error: check.error });
      if (check.normalized) {
        nextCccdEncrypted = encryptCccd(check.normalized);
        nextCccdMasked = maskCccd(check.normalized);
        nextHasCccd = true;
      }
    }
    const prevPositions = normalizePartyPositions(existing);
    let nextPositions = prevPositions;
    if (Array.isArray(partyPositions)) {
      const validPos = Array.from(
        new Set(
          partyPositions.filter(
            (p) => typeof p === "string" && PARTY_POSITION_CATALOG.includes(p)
          )
        )
      );
      nextPositions = validPos.length > 0 ? validPos : ["\u0110\u1EA3ng vi\xEAn"];
      const positionsChanged = formatPartyPositionsLabel(nextPositions) !== formatPartyPositionsLabel(prevPositions);
      if (positionsChanged) {
        const includesCommitteeRole = nextPositions.some(
          (p) => p === "B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9" || p === "Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9" || p === "\u1EE6y vi\xEAn \u0110\u1EA3ng b\u1ED9"
        );
        if (includesCommitteeRole && !partyPerms.canAssignCommitteePositions) {
          return res.status(403).json({
            error: "Ch\u1EC9 B\xED th\u01B0 / Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9 m\u1EDBi \u0111\u01B0\u1EE3c ph\xE2n c\xF4ng ch\u1EE9c v\u1EE5 c\u1EA5p \u0110\u1EA3ng b\u1ED9."
          });
        }
        if (!partyPerms.canAssignBranchPositions(existing.branchId)) {
          return res.status(403).json({
            error: "T\xE0i kho\u1EA3n c\u1EE7a b\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n thay \u0111\u1ED5i ch\u1EE9c v\u1EE5 \u0110\u1EA3ng."
          });
        }
        if (partyPerms.partyRoleLevel !== "admin_or_secretary" && actor.staffId && existing.staffId === actor.staffId) {
          return res.status(403).json({
            error: "Kh\xF4ng cho ph\xE9p t\u1EF1 n\xE2ng ch\u1EE9c v\u1EE5 ho\u1EB7c t\u1EF1 n\xE2ng quy\u1EC1n \u0110\u1EA3ng c\u1EE7a ch\xEDnh m\xECnh."
          });
        }
      }
    }
    let nextBranchId = existing.branchId;
    let nextBranchName = existing.branchName;
    if (typeof branchId === "string" && branchId.trim() && branchId !== existing.branchId) {
      if (!partyPerms.canManageAllBranches) {
        return res.status(403).json({
          error: "Ch\u1EC9 \u0110\u1EA3ng \u1EE7y m\u1EDBi \u0111\u01B0\u1EE3c chuy\u1EC3n Chi b\u1ED9 tr\u1EF1c ti\u1EBFp. Vui l\xF2ng s\u1EED d\u1EE5ng ch\u1EE9c n\u0103ng Chuy\u1EC3n sinh ho\u1EA1t \u0110\u1EA3ng."
        });
      }
      const targetBr = schoolDb.data.partyBranches.find((b) => b.id === branchId.trim());
      if (!targetBr) return res.status(400).json({ error: "Chi b\u1ED9 \u0111\u01B0\u1EE3c ch\u1ECDn kh\xF4ng t\u1ED3n t\u1EA1i." });
      nextBranchId = targetBr.id;
      nextBranchName = targetBr.name;
    }
    let nextAttachments = [...existing.attachments || []];
    const addedAtt = resolvePartyAttachmentFromId(
      newAttachmentId,
      typeof newAttachmentNote === "string" ? newAttachmentNote : void 0
    );
    if (addedAtt) {
      nextAttachments = [addedAtt, ...nextAttachments];
    }
    if (typeof removeAttachmentId === "string" && removeAttachmentId.trim()) {
      nextAttachments = nextAttachments.filter((a) => a.id !== removeAttachmentId.trim());
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const effDate = typeof decisionDate === "string" && decisionDate.trim() ? decisionDate.trim() : nowIso.slice(0, 10);
    const nextPartyStatus = partyStatus === "\u0110ang sinh ho\u1EA1t" || partyStatus === "Chuy\u1EC3n sinh ho\u1EA1t \u0111i" || partyStatus === "Ngh\u1EC9 h\u01B0u" || partyStatus === "Chuy\u1EC3n c\xF4ng t\xE1c" || partyStatus === "Ng\u1EEBng sinh ho\u1EA1t \u0110\u1EA3ng" || partyStatus === "T\u1EA1m ng\u01B0ng" ? partyStatus : existing.partyStatus || "\u0110ang sinh ho\u1EA1t";
    const updatedMember = {
      ...existing,
      recordCode: typeof recordCode === "string" && recordCode.trim() ? recordCode.trim() : existing.recordCode,
      branchId: nextBranchId,
      branchName: nextBranchName,
      partyPositions: nextPositions,
      partyPosition: formatPartyPositionsLabel(nextPositions),
      joinPartyDate: typeof joinPartyDate === "string" ? joinPartyDate.trim() : existing.joinPartyDate,
      officialDate: typeof officialDate === "string" ? officialDate.trim() : existing.officialDate,
      memberType: memberType === "D\u1EF1 b\u1ECB" || memberType === "Ch\xEDnh th\u1EE9c" ? memberType : existing.memberType,
      qualification: typeof qualification === "string" ? qualification.trim() : existing.qualification,
      transferActivityDate: typeof transferActivityDate === "string" ? transferActivityDate.trim() || void 0 : existing.transferActivityDate,
      partyWorkProcess: typeof partyWorkProcess === "string" ? partyWorkProcess.trim() : existing.partyWorkProcess,
      notes: typeof notes === "string" ? notes.trim() : existing.notes,
      partyCardNumber: typeof partyCardNumber === "string" ? partyCardNumber.trim() || void 0 : existing.partyCardNumber,
      cccdEncrypted: nextCccdEncrypted,
      cccdMasked: nextCccdMasked,
      hasCccd: nextHasCccd,
      attachments: nextAttachments,
      partyStatus: nextPartyStatus,
      status: nextPartyStatus,
      updatedAt: nowIso,
      updatedBy: actor.fullName
    };
    const posHistoryAdded = [];
    const prevPosStr = formatPartyPositionsLabel(prevPositions);
    const nextPosStr = formatPartyPositionsLabel(nextPositions);
    if (prevPosStr !== nextPosStr) {
      posHistoryAdded.push({
        id: makeServerId("pph"),
        scopeLevel: nextPositions.some((p) => p.includes("\u0110\u1EA3ng b\u1ED9")) ? "\u0110\u1EA3ng b\u1ED9" : "Chi b\u1ED9",
        branchId: updatedMember.branchId,
        branchName: updatedMember.branchName,
        previousStaffId: existing.staffId,
        previousHolderName: existing.fullName,
        previousPosition: prevPosStr,
        newStaffId: updatedMember.staffId,
        newHolderName: updatedMember.fullName,
        newPosition: nextPosStr,
        startDate: effDate,
        decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || void 0 : void 0,
        decisionDate: effDate,
        attachment: addedAtt,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: nowIso,
        partyScope: PARTY_SCOPE,
        schoolId: SCHOOL_ID
      });
    }
    const changeEventType = existing.memberType === "D\u1EF1 b\u1ECB" && updatedMember.memberType === "Ch\xEDnh th\u1EE9c" ? "Chuy\u1EC3n ch\xEDnh th\u1EE9c" : prevPosStr !== nextPosStr ? "Thay \u0111\u1ED5i ch\u1EE9c v\u1EE5" : updatedMember.partyStatus === "Ngh\u1EC9 h\u01B0u" || updatedMember.partyStatus === "Chuy\u1EC3n c\xF4ng t\xE1c" ? "Ngh\u1EC9 h\u01B0u / Chuy\u1EC3n c\xF4ng t\xE1c" : "C\u1EADp nh\u1EADt h\u1ED3 s\u01A1";
    const changeEvent = {
      id: makeServerId("pev"),
      eventType: changeEventType,
      partyMemberId: updatedMember.id,
      staffId: updatedMember.staffId,
      memberName: updatedMember.fullName,
      branchId: updatedMember.branchId,
      branchName: updatedMember.branchName,
      eventDate: effDate,
      summary: `${changeEventType} cho \u0111\u1EA3ng vi\xEAn ${updatedMember.fullName} (${updatedMember.branchName})`,
      beforeData: `CV \u0110\u1EA3ng: ${prevPosStr} | Lo\u1EA1i: ${existing.memberType} | TT: ${existing.partyStatus || existing.status} | Chi b\u1ED9: ${existing.branchName}`,
      afterData: `CV \u0110\u1EA3ng: ${nextPosStr} | Lo\u1EA1i: ${updatedMember.memberType} | TT: ${updatedMember.partyStatus} | Chi b\u1ED9: ${updatedMember.branchName}`,
      decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || void 0 : void 0,
      attachment: addedAtt,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID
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
      actionType: "party_member_update",
      module: "\u0110\u1EA3ng b\u1ED9",
      targetType: "party_member",
      targetId: updatedMember.id,
      targetLabel: updatedMember.fullName,
      beforeSummary: changeEvent.beforeData,
      afterSummary: changeEvent.afterData,
      detail: changeEvent.summary
    });
    const nextState = {
      ...schoolDb.data,
      users: nextUsers,
      partyMembers: schoolDb.data.partyMembers.map((m) => m.id === memberId ? updatedMember : m),
      partyPositionHistory: [...posHistoryAdded, ...schoolDb.data.partyPositionHistory || []],
      partyChangeEvents: [changeEvent, ...schoolDb.data.partyChangeEvents || []],
      auditLogs: schoolDb.data.auditLogs
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true })
    });
  });
  app.post("/api/party/members/:id/transfer", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const memberId = String(req.params.id || "").trim();
    const existing = (schoolDb.data.partyMembers || []).find((m) => m.id === memberId);
    if (!existing) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y h\u1ED3 s\u01A1 \u0110\u1EA3ng vi\xEAn." });
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canRecordTransfer || !partyPerms.canEditMember(existing)) {
      return res.status(403).json({
        error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n ghi nh\u1EADn chuy\u1EC3n sinh ho\u1EA1t \u0110\u1EA3ng cho \u0111\u1EA3ng vi\xEAn n\xE0y."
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
      clientId
    } = req.body ?? {};
    const cleanReason = typeof reason === "string" ? reason.trim() : "";
    if (!cleanReason) {
      return res.status(400).json({ error: "Vui l\xF2ng nh\u1EADp l\xFD do chuy\u1EC3n sinh ho\u1EA1t \u0110\u1EA3ng." });
    }
    const isExternal = transferScope === "external";
    let targetBranch;
    let toBranchName = "";
    if (isExternal) {
      toBranchName = typeof externalBranchName === "string" && externalBranchName.trim() ? externalBranchName.trim() : "T\u1ED5 ch\u1EE9c \u0110\u1EA3ng ngo\xE0i nh\xE0 tr\u01B0\u1EDDng";
    } else {
      targetBranch = schoolDb.data.partyBranches.find((b) => b.id === String(toBranchId || ""));
      if (!targetBranch) {
        return res.status(400).json({ error: "Vui l\xF2ng ch\u1ECDn Chi b\u1ED9 chuy\u1EC3n \u0111\u1EBFn h\u1EE3p l\u1EC7." });
      }
      if (targetBranch.id === existing.branchId) {
        return res.status(400).json({ error: "Chi b\u1ED9 chuy\u1EC3n \u0111\u1EBFn ph\u1EA3i kh\xE1c Chi b\u1ED9 hi\u1EC7n t\u1EA1i." });
      }
      toBranchName = targetBranch.name;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const outDate = typeof transferOutDate === "string" && transferOutDate.trim() ? transferOutDate.trim() : nowIso.slice(0, 10);
    const inDate = typeof transferInDate === "string" && transferInDate.trim() ? transferInDate.trim() : void 0;
    const attachment = resolvePartyAttachmentFromId(attachmentId, "H\u1ED3 s\u01A1 chuy\u1EC3n sinh ho\u1EA1t \u0110\u1EA3ng");
    const transferRecord = {
      id: makeServerId("ptr"),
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
      schoolId: SCHOOL_ID
    };
    const updatedMember = {
      ...existing,
      branchId: targetBranch ? targetBranch.id : existing.branchId,
      branchName: targetBranch ? targetBranch.name : existing.branchName,
      transferActivityDate: outDate,
      transferHistory: `Chuy\u1EC3n t\u1EEB ${existing.branchName} \u2192 ${toBranchName} (${outDate}): ${cleanReason}`,
      partyStatus: isExternal ? "Chuy\u1EC3n sinh ho\u1EA1t \u0111i" : existing.partyStatus || "\u0110ang sinh ho\u1EA1t",
      status: isExternal ? "Chuy\u1EC3n sinh ho\u1EA1t \u0111i" : existing.status,
      attachments: attachment ? [attachment, ...existing.attachments || []] : existing.attachments,
      updatedAt: nowIso,
      updatedBy: actor.fullName
    };
    const changeEvent = {
      id: makeServerId("pev"),
      eventType: isExternal ? "Chuy\u1EC3n sinh ho\u1EA1t" : "Thay \u0111\u1ED5i Chi b\u1ED9",
      partyMemberId: existing.id,
      staffId: existing.staffId,
      memberName: existing.fullName,
      branchId: updatedMember.branchId,
      branchName: updatedMember.branchName,
      eventDate: outDate,
      summary: `Chuy\u1EC3n sinh ho\u1EA1t \u0110\u1EA3ng: ${existing.branchName} \u2192 ${toBranchName}. L\xFD do: ${cleanReason}`,
      beforeData: existing.branchName,
      afterData: toBranchName,
      attachment,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID
    };
    appendServerAuditLog({
      actor,
      action: "Chuy\u1EC3n sinh ho\u1EA1t \u0110\u1EA3ng",
      actionType: "party_transfer",
      module: "\u0110\u1EA3ng b\u1ED9",
      targetType: "party_member",
      targetId: existing.id,
      targetLabel: existing.fullName,
      beforeSummary: existing.branchName,
      afterSummary: toBranchName,
      detail: changeEvent.summary
    });
    const nextState = {
      ...schoolDb.data,
      partyMembers: schoolDb.data.partyMembers.map((m) => m.id === memberId ? updatedMember : m),
      partyTransferHistory: [transferRecord, ...schoolDb.data.partyTransferHistory || []],
      partyChangeEvents: [changeEvent, ...schoolDb.data.partyChangeEvents || []],
      auditLogs: schoolDb.data.auditLogs
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      transfer: transferRecord,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true })
    });
  });
  app.post("/api/party/members/:id/events", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const memberId = String(req.params.id || "").trim();
    const existing = (schoolDb.data.partyMembers || []).find((m) => m.id === memberId);
    if (!existing) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y h\u1ED3 s\u01A1 \u0110\u1EA3ng vi\xEAn." });
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canEditMember(existing)) {
      return res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n ghi nh\u1EADn bi\u1EBFn \u0111\u1ED9ng cho \u0111\u1EA3ng vi\xEAn n\xE0y." });
    }
    const { eventType, eventDate, summary, decisionNumber, attachmentId, clientId } = req.body ?? {};
    const cleanSummary = typeof summary === "string" ? summary.trim() : "";
    if (!cleanSummary) {
      return res.status(400).json({ error: "Vui l\xF2ng nh\u1EADp n\u1ED9i dung bi\u1EBFn \u0111\u1ED9ng \u0111\u1EA3ng vi\xEAn." });
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const evDate = typeof eventDate === "string" && eventDate.trim() ? eventDate.trim() : nowIso.slice(0, 10);
    const attachment = resolvePartyAttachmentFromId(attachmentId, `Minh ch\u1EE9ng ${eventType || "bi\u1EBFn \u0111\u1ED9ng"}`);
    const event = {
      id: makeServerId("pev"),
      eventType: eventType || "Kh\xE1c",
      partyMemberId: existing.id,
      staffId: existing.staffId,
      memberName: existing.fullName,
      branchId: existing.branchId,
      branchName: existing.branchName,
      eventDate: evDate,
      summary: cleanSummary,
      decisionNumber: typeof decisionNumber === "string" ? decisionNumber.trim() || void 0 : void 0,
      attachment,
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID
    };
    const updatedMember = attachment ? { ...existing, attachments: [attachment, ...existing.attachments || []], updatedAt: nowIso } : existing;
    appendServerAuditLog({
      actor,
      action: `Ghi nh\u1EADn bi\u1EBFn \u0111\u1ED9ng: ${event.eventType}`,
      actionType: "party_event_create",
      module: "\u0110\u1EA3ng b\u1ED9",
      targetType: "party_member",
      targetId: existing.id,
      targetLabel: existing.fullName,
      detail: cleanSummary
    });
    const nextState = {
      ...schoolDb.data,
      partyMembers: schoolDb.data.partyMembers.map((m) => m.id === memberId ? updatedMember : m),
      partyChangeEvents: [event, ...schoolDb.data.partyChangeEvents || []],
      auditLogs: schoolDb.data.auditLogs
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      event,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true })
    });
  });
  app.post("/api/party/members/:id/reveal-cccd", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const memberId = String(req.params.id || "").trim();
    const member = (schoolDb.data.partyMembers || []).find((m) => m.id === memberId);
    if (!member) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y h\u1ED3 s\u01A1 \u0110\u1EA3ng vi\xEAn." });
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    const isSelf = Boolean(actor.staffId && member.staffId === actor.staffId);
    if (!isSelf && !partyPerms.canViewFullCccd(member.branchId)) {
      return res.status(403).json({
        error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n xem s\u1ED1 \u0111\u1ECBnh danh (CCCD) \u0111\u1EA7y \u0111\u1EE7 c\u1EE7a \u0111\u1EA3ng vi\xEAn n\xE0y."
      });
    }
    const plain = decryptCccd(member.cccdEncrypted);
    appendServerAuditLog({
      actor,
      action: "Tra c\u1EE9u s\u1ED1 \u0111\u1ECBnh danh (CCCD) n\u1ED9i b\u1ED9",
      actionType: "party_cccd_reveal",
      module: "\u0110\u1EA3ng b\u1ED9",
      targetType: "party_member",
      targetId: member.id,
      targetLabel: member.fullName,
      detail: `Xem s\u1ED1 \u0111\u1ECBnh danh \u0111\xE3 m\xE3 h\xF3a c\u1EE7a \u0111\u1EA3ng vi\xEAn ${member.fullName} (${member.recordCode})`
    });
    return res.json({
      ok: true,
      cccd: plain || "",
      masked: member.cccdMasked || "Ch\u01B0a c\u1EADp nh\u1EADt"
    });
  });
  app.post("/api/party/export-cccd-map", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    if (!partyPerms.canExportFullCccd) {
      return res.status(403).json({
        error: "Ch\u1EC9 B\xED th\u01B0 / Ph\xF3 B\xED th\u01B0 \u0110\u1EA3ng b\u1ED9 m\u1EDBi c\xF3 quy\u1EC1n xu\u1EA5t s\u1ED1 \u0111\u1ECBnh danh (CCCD) \u0111\u1EA7y \u0111\u1EE7 trong b\xE1o c\xE1o n\u1ED9i b\u1ED9."
      });
    }
    const memberIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds.filter((x) => typeof x === "string") : [];
    const reportName = typeof req.body?.reportName === "string" ? req.body.reportName.trim() : "B\xE1o c\xE1o \u0110\u1EA3ng b\u1ED9";
    const map = {};
    for (const m of schoolDb.data.partyMembers || []) {
      if (memberIds.length === 0 || memberIds.includes(m.id)) {
        const plain = decryptCccd(m.cccdEncrypted);
        if (plain) map[m.id] = plain;
      }
    }
    appendServerAuditLog({
      actor,
      action: "Xu\u1EA5t b\xE1o c\xE1o \u0110\u1EA3ng b\u1ED9 k\xE8m CCCD \u0111\u1EA7y \u0111\u1EE7",
      actionType: "party_cccd_export",
      module: "\u0110\u1EA3ng b\u1ED9",
      targetType: "party_report",
      targetLabel: reportName,
      detail: `Xu\u1EA5t b\xE1o c\xE1o n\u1ED9i b\u1ED9 "${reportName}" g\u1ED3m ${Object.keys(map).length} m\xE3 \u0111\u1ECBnh danh (CCCD)`
    });
    return res.json({ ok: true, cccdMap: map });
  });
  app.post("/api/party/meetings", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const { branchId, meetingType, title, date, resolutionSummary, evaluationResult, clientId } = req.body ?? {};
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ error: "Vui l\xF2ng nh\u1EADp ti\xEAu \u0111\u1EC1 k\u1EF3 sinh ho\u1EA1t / ngh\u1ECB quy\u1EBFt." });
    }
    const partyPerms = resolvePartyPermissions(
      actor,
      schoolDb.data.partyMembers || [],
      schoolDb.data.partyBranches || []
    );
    const targetBranch = schoolDb.data.partyBranches.find((b) => b.id === String(branchId || "")) || schoolDb.data.partyBranches[0];
    if (!targetBranch || !partyPerms.canAddMeeting(targetBranch.id)) {
      return res.status(403).json({
        error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n th\xEAm bi\xEAn b\u1EA3n sinh ho\u1EA1t / ngh\u1ECB quy\u1EBFt cho Chi b\u1ED9 n\xE0y."
      });
    }
    const meeting = {
      id: makeServerId("pmt"),
      branchId: targetBranch.id,
      branchName: targetBranch.name,
      meetingType: meetingType || "Sinh ho\u1EA1t \u0111\u1ECBnh k\u1EF3",
      title: title.trim(),
      date: typeof date === "string" && date.trim() ? date.trim() : (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
      resolutionSummary: typeof resolutionSummary === "string" ? resolutionSummary.trim() : "",
      evaluationResult: typeof evaluationResult === "string" && evaluationResult.trim() ? evaluationResult.trim() : "\u0110\xE3 ban h\xE0nh v\xE0 l\u01B0u tr\u1EEF b\u1EA3o m\u1EADt",
      partyScope: PARTY_SCOPE,
      schoolId: SCHOOL_ID,
      status: "Ho\xE0n th\xE0nh",
      createdBy: actor.uid
    };
    appendServerAuditLog({
      actor,
      action: "L\u01B0u sinh ho\u1EA1t & ngh\u1ECB quy\u1EBFt \u0110\u1EA3ng",
      actionType: "party_meeting_create",
      module: "\u0110\u1EA3ng b\u1ED9",
      targetType: "party_meeting",
      targetId: meeting.id,
      targetLabel: meeting.title,
      detail: `${meeting.meetingType} (${meeting.branchName}): ${meeting.title}`
    });
    const nextState = {
      ...schoolDb.data,
      partyMeetings: [meeting, ...schoolDb.data.partyMeetings || []],
      auditLogs: schoolDb.data.auditLogs
    };
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      meeting,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: true })
    });
  });
  app.post("/api/google-sheets/read", async (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 k\u1EBFt n\u1ED1i Google Sheets." });
    const perms = resolvePermissions(actor);
    if (!perms.isAdmin && !perms.isLeadership && !perms.isTeamLeader && !actor.roles.includes("teacher")) {
      return res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n nh\u1EADp d\u1EEF li\u1EC7u t\u1EEB Google Sheets." });
    }
    const { spreadsheetUrlOrId, sheetName, gid, oauthAccessToken } = req.body ?? {};
    const spreadsheetId = extractGoogleSheetId(String(spreadsheetUrlOrId || ""));
    if (!spreadsheetId) {
      return res.status(400).json({
        error: "Li\xEAn k\u1EBFt ho\u1EB7c ID b\u1EA3ng t\xEDnh Google Sheets kh\xF4ng h\u1EE3p l\u1EC7. Vui l\xF2ng d\xE1n URL d\u1EA1ng https://docs.google.com/spreadsheets/d/..."
      });
    }
    const cleanSheetName = typeof sheetName === "string" ? sheetName.trim() : "";
    const cleanGid = typeof gid === "string" && /^\d+$/.test(gid.trim()) ? gid.trim() : "";
    const apiKey = process.env.GOOGLE_SHEETS_API_KEY?.trim() || "";
    const bearerOAuth = typeof oauthAccessToken === "string" ? oauthAccessToken.trim() : "";
    try {
      let sheetTabs = [];
      let selectedTab = cleanSheetName;
      let headers = [];
      let rows = [];
      let sourceMode = "shared_csv_export";
      if (bearerOAuth || apiKey) {
        const metaParams = bearerOAuth ? "" : `?key=${encodeURIComponent(apiKey)}`;
        const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}${metaParams}${metaParams ? "&" : "?"}fields=properties.title,sheets.properties`;
        const metaHeaders = {};
        if (bearerOAuth) metaHeaders.Authorization = `Bearer ${bearerOAuth}`;
        const metaRes = await fetch(metaUrl, { headers: metaHeaders });
        if (metaRes.ok) {
          const metaJson = await metaRes.json();
          sheetTabs = (metaJson.sheets || []).map((s) => s.properties?.title || "").filter(Boolean);
          if (!selectedTab && sheetTabs.length > 0) {
            selectedTab = sheetTabs[0];
          }
          const range = selectedTab ? `'${selectedTab.replace(/'/g, "''")}'!A1:Z5000` : "A1:Z5000";
          const valUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}${bearerOAuth ? "" : `?key=${encodeURIComponent(apiKey)}`}`;
          const valRes = await fetch(valUrl, { headers: metaHeaders });
          if (valRes.ok) {
            const valJson = await valRes.json();
            const matrix = Array.isArray(valJson.values) ? valJson.values : [];
            if (matrix.length > 0) {
              headers = matrix[0].map((h, idx) => String(h || "").trim() || `C\u1ED9t ${idx + 1}`);
              for (let r = 1; r < matrix.length; r++) {
                const line = matrix[r] || [];
                if (!line.some((c) => String(c || "").trim())) continue;
                const obj = {};
                headers.forEach((h, idx) => {
                  obj[h] = String(line[idx] ?? "").trim();
                });
                rows.push(obj);
              }
              sourceMode = "google_sheets_api_v4";
            }
          }
        }
      }
      if (headers.length === 0) {
        const csvParams = new URLSearchParams({ tqx: "out:csv" });
        if (cleanSheetName) csvParams.set("sheet", cleanSheetName);
        else if (cleanGid) csvParams.set("gid", cleanGid);
        const csvUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/gviz/tq?${csvParams.toString()}`;
        const csvRes = await fetch(csvUrl, {
          headers: { "User-Agent": "EDU-HoaiNhon-Server/1.0" }
        });
        if (!csvRes.ok) {
          return res.status(400).json({
            error: `Kh\xF4ng th\u1EC3 \u0111\u1ECDc Google Sheets (HTTP ${csvRes.status}). H\xE3y \u0111\u1EA3m b\u1EA3o b\u1EA3ng t\xEDnh \u0111\xE3 b\u1EADt chia s\u1EBB "B\u1EA5t k\u1EF3 ai c\xF3 \u0111\u01B0\u1EDDng li\xEAn k\u1EBFt \u0111\u1EC1u c\xF3 th\u1EC3 xem" ho\u1EB7c nh\u1EADp m\xE3 OAuth Google h\u1EE3p l\u1EC7.`
          });
        }
        const contentType = csvRes.headers.get("content-type") || "";
        const csvText = await csvRes.text();
        if (contentType.includes("text/html") || csvText.trim().startsWith("<!DOCTYPE") || csvText.trim().startsWith("<html")) {
          return res.status(403).json({
            error: 'Google Sheets n\xE0y \u0111ang \u1EDF ch\u1EBF \u0111\u1ED9 ri\xEAng t\u01B0. Vui l\xF2ng b\u1EADt quy\u1EC1n xem "B\u1EA5t k\u1EF3 ai c\xF3 li\xEAn k\u1EBFt" ho\u1EB7c cung c\u1EA5p Google OAuth Access Token / c\u1EA5u h\xECnh GOOGLE_SHEETS_API_KEY tr\xEAn m\xE1y ch\u1EE7.'
          });
        }
        const parsed = parseCsvToRecords(csvText);
        headers = parsed.headers;
        rows = parsed.rows;
        sourceMode = "shared_csv_export";
      }
      if (headers.length === 0) {
        return res.status(400).json({ error: "Trang t\xEDnh Google Sheets tr\u1ED1ng ho\u1EB7c kh\xF4ng c\xF3 d\xF2ng ti\xEAu \u0111\u1EC1 h\u1EE3p l\u1EC7." });
      }
      appendServerAuditLog({
        actor,
        action: "\u0110\u1ECDc d\u1EEF li\u1EC7u ngu\u1ED3n Google Sheets (nh\u1EADp c\xF3 ki\u1EC3m so\xE1t)",
        actionType: "google_sheets_read",
        module: "Nh\u1EADp d\u1EEF li\u1EC7u Google Sheets",
        targetType: "google_sheet",
        targetId: spreadsheetId,
        targetLabel: selectedTab || cleanGid || "Trang t\xEDnh m\u1EB7c \u0111\u1ECBnh",
        detail: `${actor.fullName} \u0111\u1ECDc tr\u01B0\u1EDBc ${rows.length} d\xF2ng t\u1EEB Google Sheets (${spreadsheetId}, ch\u1EBF \u0111\u1ED9 ${sourceMode}). Ch\u01B0a ghi v\xE0o CSDL.`
      });
      return res.json({
        ok: true,
        spreadsheetId,
        sheetName: selectedTab || cleanSheetName || "M\u1EB7c \u0111\u1ECBnh",
        sheetTabs,
        sourceMode,
        headers,
        rows,
        totalRows: rows.length
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i k\u1EBFt n\u1ED1i Google Sheets";
      return res.status(502).json({ error: `Kh\xF4ng th\u1EC3 k\u1EBFt n\u1ED1i Google Sheets: ${msg}` });
    }
  });
  app.put("/api/homeroom/classes/:id", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.isAdmin && !perms.isLeadership) {
      return res.status(403).json({ error: "Ch\u1EC9 Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng v\xE0 Ban gi\xE1m hi\u1EC7u m\u1EDBi \u0111\u01B0\u1EE3c ph\xE2n c\xF4ng gi\xE1o vi\xEAn ch\u1EE7 nhi\u1EC7m." });
    }
    const classId = String(req.params.id || "");
    const cls = schoolDb.data.classes.find((c) => c.id === classId);
    if (!cls) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y l\u1EDBp h\u1ECDc." });
    const { staffId, declaredStudentCount, homeroomNote, schoolYear } = req.body ?? {};
    const targetStaff = typeof staffId === "string" && staffId.trim() ? schoolDb.data.staff.find((s) => s.id === staffId.trim()) : void 0;
    if (staffId && !targetStaff) {
      return res.status(400).json({ error: "Gi\xE1o vi\xEAn \u0111\u01B0\u1EE3c ch\u1ECDn kh\xF4ng thu\u1ED9c danh s\xE1ch nh\xE2n s\u1EF1 ch\xEDnh th\u1EE9c." });
    }
    const targetUser = targetStaff ? schoolDb.data.users.find((u) => u.staffId === targetStaff.id) : void 0;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const prevTeacherId = cls.homeroomTeacherId;
    const prevTeacherName = cls.homeroomTeacherName || "Ch\u01B0a ph\xE2n c\xF4ng";
    const nextTeacherId = targetStaff ? targetStaff.id : "";
    const nextTeacherUserId = targetUser?.uid;
    const nextTeacherName = targetStaff ? targetStaff.fullName : "Ch\u01B0a ph\xE2n c\xF4ng";
    const nextCount = typeof declaredStudentCount === "number" && Number.isFinite(declaredStudentCount) && declaredStudentCount >= 0 ? Math.round(declaredStudentCount) : cls.declaredStudentCount;
    const nextNote = typeof homeroomNote === "string" ? homeroomNote.trim() : cls.homeroomNote;
    const updatedClass = {
      ...cls,
      homeroomTeacherId: nextTeacherId,
      homeroomTeacherUserId: nextTeacherUserId,
      homeroomTeacherName: nextTeacherName,
      declaredStudentCount: nextCount,
      homeroomNote: nextNote,
      homeroomUpdatedAt: nowIso,
      schoolYear: typeof schoolYear === "string" && schoolYear.trim() ? schoolYear.trim() : cls.schoolYear
    };
    const historyEntry = {
      id: makeServerId("hrh"),
      schoolYear: updatedClass.schoolYear,
      classId: updatedClass.id,
      className: updatedClass.name,
      grade: updatedClass.grade,
      previousTeacherId: prevTeacherId || void 0,
      previousTeacherName: prevTeacherName,
      newTeacherId: nextTeacherId,
      newTeacherCode: targetStaff?.staffCode,
      newTeacherName: nextTeacherName,
      studentCount: nextCount,
      note: nextNote,
      source: "manual",
      performedByUid: actor.uid,
      performedByName: actor.fullName,
      performedAt: nowIso,
      schoolId: SCHOOL_ID
    };
    const updatedStaff = schoolDb.data.staff.map((s) => {
      if (s.id === nextTeacherId) return { ...s, homeroomClass: updatedClass.name, updatedAt: nowIso };
      if (prevTeacherId && s.id === prevTeacherId && s.homeroomClass === cls.name) {
        return { ...s, homeroomClass: void 0, updatedAt: nowIso };
      }
      return s;
    });
    const auditItem = appendServerAuditLog({
      actor,
      action: `C\u1EADp nh\u1EADt ph\xE2n c\xF4ng GVCN l\u1EDBp ${updatedClass.name}`,
      actionType: "homeroom_update",
      module: "Ph\xE2n c\xF4ng Ch\u1EE7 nhi\u1EC7m",
      targetType: "class",
      targetId: updatedClass.id,
      targetLabel: `${updatedClass.name} (${updatedClass.schoolYear})`,
      beforeSummary: `GVCN: ${prevTeacherName}, S\u0129 s\u1ED1: ${cls.declaredStudentCount ?? cls.capacity}`,
      afterSummary: `GVCN: ${nextTeacherName}, S\u0129 s\u1ED1: ${nextCount ?? updatedClass.capacity}`,
      detail: `${actor.fullName} ph\xE2n c\xF4ng ${nextTeacherName} l\xE0m GVCN l\u1EDBp ${updatedClass.name} n\u0103m h\u1ECDc ${updatedClass.schoolYear}.`
    });
    const nextState = {
      ...schoolDb.data,
      classes: schoolDb.data.classes.map((c) => c.id === classId ? updatedClass : c),
      staff: updatedStaff,
      homeroomHistory: [historyEntry, ...schoolDb.data.homeroomHistory || []],
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      updatedClass,
      historyEntry,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: perms.canAccessParty })
    });
  });
  app.post("/api/homeroom/import", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.isAdmin && !perms.isLeadership) {
      return res.status(403).json({ error: "Ch\u1EC9 Qu\u1EA3n tr\u1ECB h\u1EC7 th\u1ED1ng v\xE0 Ban gi\xE1m hi\u1EC7u m\u1EDBi \u0111\u01B0\u1EE3c nh\u1EADp ph\xE2n c\xF4ng ch\u1EE7 nhi\u1EC7m." });
    }
    const { rows, source = "excel", duplicatePolicy = "update", defaultSchoolYear = "2026-2027" } = req.body ?? {};
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: "Kh\xF4ng c\xF3 d\u1EEF li\u1EC7u ph\xE2n c\xF4ng h\u1EE3p l\u1EC7 \u0111\u1EC3 nh\u1EADp." });
    }
    const safeSource = source === "google_sheets" ? "google_sheets" : "excel";
    const policy = duplicatePolicy === "skip" ? "skip" : "update";
    const safetyBackup = createBackupSnapshot({
      type: "pre_restore",
      actor,
      note: `Sao l\u01B0u an to\xE0n t\u1EF1 \u0111\u1ED9ng tr\u01B0\u1EDBc khi nh\u1EADp ph\xE2n c\xF4ng GVCN (${safeSource}, ${rows.length} d\xF2ng)`
    });
    const prevSnapshot = structuredClone(schoolDb.data);
    try {
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const nextClasses = [...prevSnapshot.classes];
      const nextStaff = [...prevSnapshot.staff];
      const nextHistory = [...prevSnapshot.homeroomHistory || []];
      const defaultCampus = prevSnapshot.campuses.find((c) => c.isMain) || prevSnapshot.campuses[0];
      const staffById = new Map(nextStaff.map((s) => [s.id, s]));
      const staffByCode = /* @__PURE__ */ new Map();
      const staffByName = /* @__PURE__ */ new Map();
      const norm = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase().replace(/\s+/g, " ").trim();
      for (const s of nextStaff) {
        if (s.staffCode) staffByCode.set(s.staffCode.trim().toLowerCase(), s);
        staffByCode.set(s.id.trim().toLowerCase(), s);
        staffByName.set(norm(s.fullName), s);
      }
      const userByStaffId = new Map(prevSnapshot.users.filter((u) => u.staffId).map((u) => [u.staffId, u]));
      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let invalidCount = 0;
      const errors = [];
      for (let idx = 0; idx < rows.length; idx++) {
        const r = rows[idx];
        const className = String(r.className || "").trim().toUpperCase();
        const schoolYear = String(r.schoolYear || defaultSchoolYear).trim() || defaultSchoolYear;
        const teacherCode = String(r.teacherCode || "").trim();
        const teacherName = String(r.teacherName || "").trim();
        const matchedStaffId = String(r.matchedStaffId || "").trim();
        const note = String(r.note || "").trim();
        const rawCount = r.studentCount;
        const studentCount = typeof rawCount === "number" && Number.isFinite(rawCount) && rawCount >= 0 ? Math.round(rawCount) : void 0;
        const gradeNum = Number(r.grade || className.match(/[1-5]/)?.[0] || 1);
        const grade = gradeNum >= 1 && gradeNum <= 5 ? gradeNum : 1;
        if (!className) {
          invalidCount++;
          errors.push(`D\xF2ng ${idx + 1}: Thi\u1EBFu t\xEAn l\u1EDBp.`);
          continue;
        }
        const matchedStaff = (matchedStaffId ? staffById.get(matchedStaffId) : void 0) || (teacherCode ? staffByCode.get(teacherCode.toLowerCase()) : void 0) || (teacherName ? staffByName.get(norm(teacherName)) : void 0);
        if (!matchedStaff) {
          invalidCount++;
          errors.push(`D\xF2ng ${idx + 1} (${className}): Kh\xF4ng t\xECm th\u1EA5y gi\xE1o vi\xEAn "${teacherName || teacherCode}" trong danh s\xE1ch nh\xE2n s\u1EF1 ch\xEDnh th\u1EE9c.`);
          continue;
        }
        const matchedUser = userByStaffId.get(matchedStaff.id);
        const existingIdx = nextClasses.findIndex(
          (c) => c.name.trim().toLowerCase() === className.toLowerCase() && c.schoolYear.trim() === schoolYear
        );
        const fallbackIdx = existingIdx >= 0 ? existingIdx : nextClasses.findIndex((c) => c.name.trim().toLowerCase() === className.toLowerCase());
        if (fallbackIdx >= 0) {
          const existing = nextClasses[fallbackIdx];
          if (policy === "skip" && existing.homeroomTeacherId) {
            skippedCount++;
            continue;
          }
          const unchanged = existing.homeroomTeacherId === matchedStaff.id && (studentCount === void 0 || (existing.declaredStudentCount ?? existing.capacity) === studentCount) && (!note || note === (existing.homeroomNote || ""));
          if (unchanged) {
            skippedCount++;
            continue;
          }
          const prevTeacherId = existing.homeroomTeacherId;
          const prevTeacherName = existing.homeroomTeacherName || "Ch\u01B0a ph\xE2n c\xF4ng";
          nextClasses[fallbackIdx] = {
            ...existing,
            homeroomTeacherId: matchedStaff.id,
            homeroomTeacherUserId: matchedUser?.uid,
            homeroomTeacherName: matchedStaff.fullName,
            declaredStudentCount: studentCount ?? existing.declaredStudentCount,
            homeroomNote: note || existing.homeroomNote,
            homeroomUpdatedAt: nowIso
          };
          nextHistory.unshift({
            id: makeServerId("hrh"),
            schoolYear,
            classId: existing.id,
            className: existing.name,
            grade: existing.grade,
            previousTeacherId: prevTeacherId || void 0,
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
            schoolId: SCHOOL_ID
          });
          matchedStaff.homeroomClass = existing.name;
          updatedCount++;
        } else {
          const newClassId = makeServerId("cl");
          const newClass = {
            id: newClassId,
            name: className,
            grade,
            campusId: defaultCampus?.id || "cp-main",
            campusName: defaultCampus?.name || "\u0110i\u1EC3m tr\u01B0\u1EDDng ch\xEDnh",
            homeroomTeacherId: matchedStaff.id,
            homeroomTeacherUserId: matchedUser?.uid,
            homeroomTeacherName: matchedStaff.fullName,
            declaredStudentCount: studentCount,
            homeroomNote: note || void 0,
            homeroomUpdatedAt: nowIso,
            schoolYear,
            capacity: studentCount || 35,
            schoolId: SCHOOL_ID,
            status: "active",
            createdBy: actor.uid
          };
          nextClasses.push(newClass);
          nextHistory.unshift({
            id: makeServerId("hrh"),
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
            schoolId: SCHOOL_ID
          });
          matchedStaff.homeroomClass = className;
          createdCount++;
        }
      }
      const auditItem = appendServerAuditLog({
        actor,
        action: `Nh\u1EADp ph\xE2n c\xF4ng GVCN t\u1EEB ${safeSource === "google_sheets" ? "Google Sheets" : "Excel"}`,
        actionType: "homeroom_import",
        module: "Ph\xE2n c\xF4ng Ch\u1EE7 nhi\u1EC7m",
        targetType: "homeroom_batch",
        targetId: safetyBackup.id,
        targetLabel: `${rows.length} d\xF2ng (${defaultSchoolYear})`,
        afterSummary: `T\u1EA1o m\u1EDBi: ${createdCount}, C\u1EADp nh\u1EADt: ${updatedCount}, B\u1ECF qua: ${skippedCount}, L\u1ED7i: ${invalidCount}`,
        detail: `${actor.fullName} x\xE1c nh\u1EADn nh\u1EADp ph\xE2n c\xF4ng GVCN (ch\u1EBF \u0111\u1ED9 ${policy}, sao l\u01B0u an to\xE0n ${safetyBackup.id}): th\xEAm ${createdCount}, c\u1EADp nh\u1EADt ${updatedCount}, b\u1ECF qua ${skippedCount}.`
      });
      const nextState = {
        ...prevSnapshot,
        classes: nextClasses,
        staff: nextStaff,
        homeroomHistory: nextHistory.slice(0, 1e3),
        auditLogs: [auditItem, ...prevSnapshot.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
      };
      const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
      return res.json({
        ok: true,
        summary: { createdCount, updatedCount, skippedCount, invalidCount, errors: errors.slice(0, 20) },
        safetyBackupId: safetyBackup.id,
        version,
        updatedAt,
        data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: perms.canAccessParty })
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i giao d\u1ECBch nh\u1EADp ph\xE2n c\xF4ng GVCN";
      return res.status(500).json({ error: `\u0110\xE3 rollback giao d\u1ECBch do l\u1ED7i: ${msg}` });
    }
  });
  app.post("/api/students/import", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    const isAdminOrLeader = perms.isAdmin || perms.isLeadership;
    const {
      rows,
      source = "excel",
      duplicatePolicy = "skip",
      allowClassTransfer = false,
      defaultSchoolYear = "2026-2027"
    } = req.body ?? {};
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: "Kh\xF4ng c\xF3 d\u1EEF li\u1EC7u h\u1ECDc sinh h\u1EE3p l\u1EC7 \u0111\u1EC3 nh\u1EADp." });
    }
    const safeSource = source === "google_sheets" ? "google_sheets" : "excel";
    const policy = duplicatePolicy === "update" ? "update" : "skip";
    const confirmTransfer = allowClassTransfer === true;
    const safetyBackup = createBackupSnapshot({
      type: "pre_restore",
      actor,
      note: `Sao l\u01B0u an to\xE0n t\u1EF1 \u0111\u1ED9ng tr\u01B0\u1EDBc khi nh\u1EADp danh s\xE1ch h\u1ECDc sinh (${safeSource}, ${rows.length} d\xF2ng)`
    });
    const prevSnapshot = structuredClone(schoolDb.data);
    try {
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const nextStudents = [...prevSnapshot.students];
      const classByName = new Map(prevSnapshot.classes.map((c) => [c.name.trim().toLowerCase(), c]));
      const norm = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase().replace(/\s+/g, " ").trim();
      const existingByCode = /* @__PURE__ */ new Map();
      const existingByIdentity = /* @__PURE__ */ new Map();
      nextStudents.forEach((s, idx) => {
        if (s.status === "deleted") return;
        if (s.studentCode) existingByCode.set(s.studentCode.trim().toLowerCase(), idx);
        if (s.fullName && s.dob) existingByIdentity.set(`${norm(s.fullName)}__${s.dob.trim()}`, idx);
      });
      let addedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let transferredCount = 0;
      let invalidCount = 0;
      const errors = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const fullName = String(r.fullName || "").trim();
        const className = String(r.className || "").trim().toUpperCase();
        const rawCode = String(r.studentCode || "").trim();
        const dob = String(r.dob || "2019-09-01").trim();
        const gender = String(r.gender || "").toLowerCase().includes("n\u1EEF") ? "N\u1EEF" : "Nam";
        const parentName = String(r.parentName || "").trim();
        const parentPhone = String(r.parentPhone || "").trim();
        const address = String(r.address || "").trim();
        const schoolYear = String(r.schoolYear || defaultSchoolYear).trim() || defaultSchoolYear;
        const note = String(r.note || "").trim();
        if (!fullName || !className) {
          invalidCount++;
          errors.push(`D\xF2ng ${i + 1}: Thi\u1EBFu h\u1ECD t\xEAn ho\u1EB7c t\xEAn l\u1EDBp.`);
          continue;
        }
        const targetClass = classByName.get(className.toLowerCase());
        if (!targetClass) {
          invalidCount++;
          errors.push(`D\xF2ng ${i + 1} (${fullName}): L\u1EDBp "${className}" kh\xF4ng t\u1ED3n t\u1EA1i.`);
          continue;
        }
        if (!isAdminOrLeader) {
          const isOwnClass = targetClass.homeroomTeacherUserId === actor.uid || actor.staffId && targetClass.homeroomTeacherId === actor.staffId;
          if (!isOwnClass || targetClass.isLocked) {
            invalidCount++;
            errors.push(`D\xF2ng ${i + 1} (${fullName}): B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n nh\u1EADp h\u1ECDc sinh cho l\u1EDBp ${targetClass.name}.`);
            continue;
          }
        }
        const codeKey = rawCode.toLowerCase();
        const idKey = `${norm(fullName)}__${dob}`;
        const existingIdx = (codeKey && existingByCode.has(codeKey) ? existingByCode.get(codeKey) : -1) >= 0 ? existingByCode.get(codeKey) : existingByIdentity.has(idKey) ? existingByIdentity.get(idKey) : -1;
        if (existingIdx >= 0) {
          if (policy === "skip") {
            skippedCount++;
            continue;
          }
          const existing = nextStudents[existingIdx];
          const classChanged = existing.classId !== targetClass.id;
          const nextHistory = [...existing.transferHistory || []];
          let nextClassId = existing.classId;
          let nextClassName = existing.className;
          let nextGrade = existing.grade;
          let nextCampusId = existing.campusId;
          let nextCampusName = existing.campusName;
          if (classChanged && confirmTransfer) {
            nextClassId = targetClass.id;
            nextClassName = targetClass.name;
            nextGrade = targetClass.grade;
            nextCampusId = targetClass.campusId;
            nextCampusName = targetClass.campusName;
            transferredCount++;
            nextHistory.unshift({
              id: makeServerId("tr"),
              type: existing.campusId !== targetClass.campusId ? "transfer_campus" : "transfer_class",
              fromClassId: existing.classId,
              fromClassName: existing.className,
              toClassId: targetClass.id,
              toClassName: targetClass.name,
              fromCampusId: existing.campusId,
              fromCampusName: existing.campusName,
              toCampusId: targetClass.campusId,
              toCampusName: targetClass.campusName,
              reason: `Chuy\u1EC3n l\u1EDBp c\xF3 x\xE1c nh\u1EADn khi nh\u1EADp ${safeSource === "google_sheets" ? "Google Sheets" : "Excel"}`,
              performedBy: actor.fullName,
              performedByUid: actor.uid,
              performedAt: nowIso
            });
          }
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
            updatedAt: nowIso
          };
          updatedCount++;
        } else {
          const generatedCode = rawCode || `HN${schoolYear.slice(2, 4)}${String(nextStudents.length + 1).padStart(4, "0")}`;
          const creds = generateStudentCredentials(generatedCode, dob);
          const newStudent = {
            id: makeServerId("hs"),
            studentCode: generatedCode,
            fullName,
            dob,
            gender,
            ethnicity: "Kinh",
            address: address || "Ph\u01B0\u1EDDng Ho\xE0i Nh\u01A1n, T\u1EC9nh Gia Lai",
            parentName: parentName || "Ch\u01B0a c\u1EADp nh\u1EADt",
            parentPhone: parentPhone || "",
            classId: targetClass.id,
            className: targetClass.name,
            grade: targetClass.grade,
            campusId: targetClass.campusId,
            campusName: targetClass.campusName,
            schoolYear,
            studyStatus: "\u0110ang h\u1ECDc",
            isDisability: false,
            isPolicyStudent: false,
            note: note || void 0,
            accountUsername: creds.accountUsername,
            accountPassword: creds.accountPassword,
            transferHistory: [],
            schoolId: SCHOOL_ID,
            status: "active",
            createdBy: actor.uid,
            createdAt: nowIso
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
        action: `Nh\u1EADp danh s\xE1ch h\u1ECDc sinh t\u1EEB ${safeSource === "google_sheets" ? "Google Sheets" : "Excel"}`,
        actionType: "students_import",
        module: "Qu\u1EA3n l\xFD H\u1ECDc sinh",
        targetType: "students_batch",
        targetId: safetyBackup.id,
        targetLabel: `${rows.length} d\xF2ng (${defaultSchoolYear})`,
        afterSummary: `Th\xEAm m\u1EDBi: ${addedCount}, C\u1EADp nh\u1EADt: ${updatedCount}, Chuy\u1EC3n l\u1EDBp: ${transferredCount}, B\u1ECF qua: ${skippedCount}, L\u1ED7i: ${invalidCount}`,
        detail: `${actor.fullName} nh\u1EADp danh s\xE1ch h\u1ECDc sinh (ch\u1EBF \u0111\u1ED9 ${policy}, cho ph\xE9p chuy\u1EC3n l\u1EDBp=${confirmTransfer}, sao l\u01B0u an to\xE0n ${safetyBackup.id}, tuy\u1EC7t \u0111\u1ED1i kh\xF4ng x\xF3a HS v\u1EAFng m\u1EB7t).`
      });
      const nextState = {
        ...prevSnapshot,
        students: nextStudents,
        auditLogs: [auditItem, ...prevSnapshot.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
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
          errors: errors.slice(0, 20)
        },
        safetyBackupId: safetyBackup.id,
        version,
        updatedAt,
        data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: perms.canAccessParty })
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i giao d\u1ECBch nh\u1EADp h\u1ECDc sinh";
      return res.status(500).json({ error: `\u0110\xE3 rollback to\xE0n b\u1ED9 giao d\u1ECBch do l\u1ED7i: ${msg}` });
    }
  });
  const BLOCKED_EXECUTABLE_EXTS = /* @__PURE__ */ new Set([
    ".exe",
    ".msi",
    ".bat",
    ".cmd",
    ".sh",
    ".ps1",
    ".vbs",
    ".js",
    ".mjs",
    ".cjs",
    ".html",
    ".htm",
    ".svg",
    ".php",
    ".jsp",
    ".asp",
    ".aspx",
    ".dll",
    ".scr",
    ".com",
    ".jar"
  ]);
  const ALLOWED_LEARNING_MATERIAL_EXTS = /* @__PURE__ */ new Set([
    ".doc",
    ".docx",
    ".xls",
    ".xlsx",
    ".ppt",
    ".pptx",
    ".pdf",
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".mp4",
    ".mov",
    ".mp3",
    ".wav",
    ".zip",
    ".rar",
    ".7z",
    ".txt",
    ".csv"
  ]);
  function validateLearningMaterialBuffer(buf, fileName, mimeType) {
    const ext = path3.extname(fileName || "").toLowerCase();
    if (!ext || BLOCKED_EXECUTABLE_EXTS.has(ext)) {
      return {
        ok: false,
        error: `T\u1EC7p "${fileName}" thu\u1ED9c \u0111\u1ECBnh d\u1EA1ng th\u1EF1c thi/nguy hi\u1EC3m b\u1ECB ch\u1EB7n v\xEC l\xFD do b\u1EA3o m\u1EADt.`
      };
    }
    if (!ALLOWED_LEARNING_MATERIAL_EXTS.has(ext)) {
      return {
        ok: false,
        error: `\u0110\u1ECBnh d\u1EA1ng "${ext}" ch\u01B0a n\u1EB1m trong danh s\xE1ch h\u1ECDc li\u1EC7u \u0111\u01B0\u1EE3c ph\xE9p (.doc, .docx, .xls, .xlsx, .ppt, .pptx, .pdf, .jpg, .png, .webp, .mp4, .mov, .mp3, .wav, .zip, .rar, .7z, .txt, .csv).`
      };
    }
    if (buf.length === 0) return { ok: false, error: "T\u1EC7p t\u1EA3i l\xEAn b\u1ECB r\u1ED7ng (0 byte)." };
    if (buf.length > MAX_LEARNING_MATERIAL_BYTES) {
      return {
        ok: false,
        error: `Dung l\u01B0\u1EE3ng t\u1EC7p v\u01B0\u1EE3t gi\u1EDBi h\u1EA1n t\u1ED1i \u0111a ${Math.round(MAX_LEARNING_MATERIAL_BYTES / (1024 * 1024))} MB.`
      };
    }
    const head4 = buf.subarray(0, 4);
    const isMZ = buf.length >= 2 && buf[0] === 77 && buf[1] === 90;
    const isELF = head4.length === 4 && head4[0] === 127 && head4[1] === 69 && head4[2] === 76 && head4[3] === 70;
    const isShebang = buf.length >= 2 && buf[0] === 35 && buf[1] === 33;
    if (isMZ || isELF || isShebang) {
      return {
        ok: false,
        error: "Ph\xE1t hi\u1EC7n t\u1EC7p th\u1EF1c thi b\u1ECB gi\u1EA3 m\u1EA1o ph\u1EA7n m\u1EDF r\u1ED9ng. H\u1EC7 th\u1ED1ng \u0111\xE3 ch\u1EB7n t\u1EA3i l\xEAn."
      };
    }
    const isPdf = buf.subarray(0, 5).toString("ascii") === "%PDF-";
    const isZip = buf.length >= 4 && buf[0] === 80 && buf[1] === 75 && (buf[2] === 3 || buf[2] === 5 || buf[2] === 7);
    const isOle2 = buf.length >= 8 && buf[0] === 208 && buf[1] === 207 && buf[2] === 17 && buf[3] === 224;
    const isJpeg = buf.length >= 3 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
    const isPng = buf.length >= 4 && buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71;
    const isWebp = buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP";
    const isRar = buf.length >= 6 && buf.toString("ascii", 0, 4) === "Rar!";
    const is7z = buf.length >= 6 && buf[0] === 55 && buf[1] === 122 && buf[2] === 188 && buf[3] === 175;
    const isWav = buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WAVE";
    const isMp3 = buf.length >= 3 && (buf.toString("ascii", 0, 3) === "ID3" || buf[0] === 255 && (buf[1] & 224) === 224);
    const isMp4OrMov = buf.length >= 8 && (buf.toString("ascii", 4, 8) === "ftyp" || buf.toString("ascii", 4, 8) === "moov" || buf.toString("ascii", 4, 8) === "wide");
    if (ext === ".pdf" && !isPdf) return { ok: false, error: "N\u1ED9i dung t\u1EC7p kh\xF4ng kh\u1EDBp ch\u1EEF k\xFD PDF h\u1EE3p l\u1EC7." };
    if ((ext === ".docx" || ext === ".xlsx" || ext === ".pptx" || ext === ".zip") && !isZip) {
      return { ok: false, error: `N\u1ED9i dung t\u1EC7p kh\xF4ng kh\u1EDBp ch\u1EEF k\xFD \u0111\u1ECBnh d\u1EA1ng ${ext.toUpperCase()} h\u1EE3p l\u1EC7.` };
    }
    if ((ext === ".doc" || ext === ".xls" || ext === ".ppt") && !isOle2 && !isZip) {
      return { ok: false, error: `N\u1ED9i dung t\u1EC7p kh\xF4ng kh\u1EDBp \u0111\u1ECBnh d\u1EA1ng Office ${ext.toUpperCase()} h\u1EE3p l\u1EC7.` };
    }
    if ((ext === ".jpg" || ext === ".jpeg") && !isJpeg) return { ok: false, error: "T\u1EC7p \u1EA3nh JPEG kh\xF4ng h\u1EE3p l\u1EC7." };
    if (ext === ".png" && !isPng) return { ok: false, error: "T\u1EC7p \u1EA3nh PNG kh\xF4ng h\u1EE3p l\u1EC7." };
    if (ext === ".webp" && !isWebp) return { ok: false, error: "T\u1EC7p \u1EA3nh WEBP kh\xF4ng h\u1EE3p l\u1EC7." };
    if (ext === ".rar" && !isRar) return { ok: false, error: "T\u1EC7p n\xE9n RAR kh\xF4ng h\u1EE3p l\u1EC7." };
    if (ext === ".7z" && !is7z) return { ok: false, error: "T\u1EC7p n\xE9n 7Z kh\xF4ng h\u1EE3p l\u1EC7." };
    if (ext === ".wav" && !isWav) return { ok: false, error: "T\u1EC7p \xE2m thanh WAV kh\xF4ng h\u1EE3p l\u1EC7." };
    if (ext === ".mp3" && !isMp3) return { ok: false, error: "T\u1EC7p \xE2m thanh MP3 kh\xF4ng h\u1EE3p l\u1EC7." };
    if ((ext === ".mp4" || ext === ".mov") && !isMp4OrMov) return { ok: false, error: "T\u1EC7p video MP4/MOV kh\xF4ng h\u1EE3p l\u1EC7." };
    const mimeByExt = {
      ".pdf": "application/pdf",
      ".doc": "application/msword",
      ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ".xls": "application/vnd.ms-excel",
      ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ".ppt": "application/vnd.ms-powerpoint",
      ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
      ".mp4": "video/mp4",
      ".mov": "video/quicktime",
      ".mp3": "audio/mpeg",
      ".wav": "audio/wav",
      ".zip": "application/zip",
      ".rar": "application/vnd.rar",
      ".7z": "application/x-7z-compressed",
      ".txt": "text/plain; charset=utf-8",
      ".csv": "text/csv; charset=utf-8"
    };
    return {
      ok: true,
      ext,
      safeMime: mimeByExt[ext] || mimeType || "application/octet-stream"
    };
  }
  function computeLearningStorageStats() {
    const all = schoolDb.data.learningMaterials || [];
    const active = all.filter((m) => m.status === "active");
    const archived = all.filter((m) => m.status === "archived");
    const usedBytes = all.reduce((sum, m) => sum + (Number(m.sizeBytes) || 0), 0);
    const usagePercent = Math.min(100, Math.round(usedBytes / LEARNING_MATERIALS_QUOTA_BYTES * 1e3) / 10);
    return {
      storageBackend: "Local Disk Storage (data/uploads/learning-materials/) \u2013 L\u01B0u metadata trong CSDL, KH\xD4NG l\u01B0u Base64",
      usedBytes,
      quotaBytes: LEARNING_MATERIALS_QUOTA_BYTES,
      remainingBytes: Math.max(0, LEARNING_MATERIALS_QUOTA_BYTES - usedBytes),
      maxFileBytes: MAX_LEARNING_MATERIAL_BYTES,
      usagePercent,
      nearLimitWarning: usagePercent >= 80,
      activeCount: active.length,
      archivedCount: archived.length
    };
  }
  app.get("/api/learning-materials", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 truy c\u1EADp Kho h\u1ECDc li\u1EC7u n\u1ED9i b\u1ED9." });
    const perms = resolvePermissions(actor);
    const includeArchived = String(req.query.includeArchived || "") === "1";
    const all = schoolDb.data.learningMaterials || [];
    const visible = all.filter((m) => {
      if (m.status === "archived" && !includeArchived) return false;
      return canUserAccessLearningMaterial(actor, m, perms);
    });
    const categories = Array.isArray(schoolDb.data.learningMaterialCategories) && schoolDb.data.learningMaterialCategories.length > 0 ? schoolDb.data.learningMaterialCategories : DEFAULT_LEARNING_MATERIAL_CATEGORIES;
    return res.json({
      ok: true,
      materials: visible,
      categories,
      storage: computeLearningStorageStats()
    });
  });
  app.post("/api/learning-materials/categories", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.isAdmin && !perms.isPrincipal) {
      return res.status(403).json({ error: "Ch\u1EC9 Qu\u1EA3n tr\u1ECB vi\xEAn v\xE0 Hi\u1EC7u tr\u01B0\u1EDFng \u0111\u01B0\u1EE3c \u0111i\u1EC1u ch\u1EC9nh danh m\u1EE5c h\u1ECDc li\u1EC7u." });
    }
    const { categories } = req.body ?? {};
    if (!Array.isArray(categories) || categories.length === 0) {
      return res.status(400).json({ error: "Danh m\u1EE5c h\u1ECDc li\u1EC7u kh\xF4ng \u0111\u01B0\u1EE3c r\u1ED7ng." });
    }
    const cleaned = Array.from(
      new Set(categories.map((c) => String(c || "").trim()).filter(Boolean))
    );
    const auditItem = appendServerAuditLog({
      actor,
      action: "C\u1EADp nh\u1EADt danh m\u1EE5c Kho h\u1ECDc li\u1EC7u n\u1ED9i b\u1ED9",
      actionType: "learning_categories_update",
      module: "Kho h\u1ECDc li\u1EC7u n\u1ED9i b\u1ED9",
      targetType: "categories",
      afterSummary: `${cleaned.length} danh m\u1EE5c`,
      detail: `${actor.fullName} c\u1EADp nh\u1EADt danh m\u1EE5c h\u1ECDc li\u1EC7u (${cleaned.length} m\u1EE5c).`
    });
    const nextState = {
      ...schoolDb.data,
      learningMaterialCategories: cleaned,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({ ok: true, categories: cleaned, version, updatedAt });
  });
  app.post("/api/learning-materials/upload", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 \u0111\u0103ng t\u1EA3i h\u1ECDc li\u1EC7u." });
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
      allowDuplicate
    } = req.body ?? {};
    if (!title || typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ error: "Vui l\xF2ng nh\u1EADp t\xEAn t\xE0i li\u1EC7u h\u1ECDc li\u1EC7u." });
    }
    if (!fileName || typeof fileName !== "string" || !fileBase64 || typeof fileBase64 !== "string") {
      return res.status(400).json({ error: "Vui l\xF2ng ch\u1ECDn t\u1EC7p h\u1ECDc li\u1EC7u h\u1EE3p l\u1EC7 \u0111\u1EC3 t\u1EA3i l\xEAn." });
    }
    const safeFileName = path3.basename(fileName.trim()).replace(/[\r\n\0]/g, "");
    const cleanB64 = fileBase64.includes(",") ? fileBase64.split(",")[1] : fileBase64;
    const buf = Buffer.from(cleanB64, "base64");
    const check = validateLearningMaterialBuffer(buf, safeFileName, String(mimeType || ""));
    if (check.ok === false) {
      return res.status(400).json({ error: check.error });
    }
    const storageStats = computeLearningStorageStats();
    if (storageStats.usedBytes + buf.length > LEARNING_MATERIALS_QUOTA_BYTES) {
      return res.status(413).json({
        error: "Kho h\u1ECDc li\u1EC7u s\u1EAFp v\u01B0\u1EE3t h\u1EA1n m\u1EE9c dung l\u01B0\u1EE3ng cho ph\xE9p. H\u1EC7 th\u1ED1ng kh\xF4ng t\u1EF1 \u0111\u1ED9ng x\xF3a t\xE0i li\u1EC7u c\u0169 \u2014 vui l\xF2ng li\xEAn h\u1EC7 Qu\u1EA3n tr\u1ECB vi\xEAn \u0111\u1EC3 d\u1ECDn d\u1EB9p ho\u1EB7c m\u1EDF r\u1ED9ng dung l\u01B0\u1EE3ng."
      });
    }
    const checksumSha256 = crypto.createHash("sha256").update(buf).digest("hex");
    const existingDup = (schoolDb.data.learningMaterials || []).find(
      (m) => m.status === "active" && m.checksumSha256 === checksumSha256
    );
    if (existingDup && allowDuplicate !== true) {
      return res.status(409).json({
        error: `T\u1EC7p tr\xF9ng n\u1ED9i dung v\u1EDBi h\u1ECDc li\u1EC7u \u0111\xE3 t\u1ED3n t\u1EA1i: "${existingDup.title}" (${existingDup.fileName}, \u0111\u0103ng b\u1EDFi ${existingDup.uploadedByName}).`,
        duplicateOf: { id: existingDup.id, title: existingDup.title, fileName: existingDup.fileName }
      });
    }
    const matId = makeServerId("mat");
    const storageKey = `${matId}-v1${check.ext}`;
    ensureDataDirs();
    fs2.writeFileSync(path3.join(LEARNING_MATERIALS_UPLOADS_DIR, storageKey), buf);
    if (isCloudBlobEnabled()) {
      queueCloudTask(writeCloudBuffer(`uploads/learning-materials/${storageKey}`, buf, check.safeMime));
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const resolvedScope = accessScope === "leadership_only" && (perms.isAdmin || perms.isLeadership) ? "leadership_only" : accessScope === "team_only" ? "team_only" : accessScope === "professional_all" ? "professional_all" : "school_all";
    const item = {
      id: matId,
      title: title.trim(),
      description: String(description || "").trim(),
      category: String(category || DEFAULT_LEARNING_MATERIAL_CATEGORIES[0]).trim(),
      subject: String(subject || "T\u1ED5ng h\u1EE3p").trim(),
      grade: String(grade || "To\xE0n tr\u01B0\u1EDDng").trim(),
      schoolYear: String(schoolYear || "2026-2027").trim(),
      teamName: String(teamName || actor.department || "").trim() || void 0,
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
          note: "\u0110\u0103ng t\u1EA3i phi\xEAn b\u1EA3n \u0111\u1EA7u ti\xEAn"
        }
      ],
      downloadCount: 0,
      status: "active",
      schoolId: SCHOOL_ID
    };
    const auditItem = appendServerAuditLog({
      actor,
      action: `\u0110\u0103ng t\u1EA3i h\u1ECDc li\u1EC7u "${item.title}"`,
      actionType: "learning_material_upload",
      module: "Kho h\u1ECDc li\u1EC7u n\u1ED9i b\u1ED9",
      targetType: "learning_material",
      targetId: item.id,
      targetLabel: `${item.title} (${item.fileName})`,
      afterSummary: `Danh m\u1EE5c: ${item.category}, Kh\u1ED1i: ${item.grade}, Dung l\u01B0\u1EE3ng: ${item.sizeBytes} bytes`,
      detail: `${actor.fullName} \u0111\u0103ng t\u1EA3i h\u1ECDc li\u1EC7u "${item.title}" (${item.fileName}, l\u01B0u t\u1EA1i ${storageKey}).`
    });
    const nextState = {
      ...schoolDb.data,
      learningMaterials: [item, ...schoolDb.data.learningMaterials || []],
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.status(201).json({
      ok: true,
      material: item,
      storage: computeLearningStorageStats(),
      version,
      updatedAt
    });
  });
  app.put("/api/learning-materials/:id", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    const matId = String(req.params.id || "");
    const existing = (schoolDb.data.learningMaterials || []).find((m) => m.id === matId);
    if (!existing) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y h\u1ECDc li\u1EC7u." });
    if (!canUserManageLearningMaterial(actor, existing, perms)) {
      return res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n ch\u1EC9nh s\u1EEDa ho\u1EB7c thay th\u1EBF h\u1ECDc li\u1EC7u c\u1EE7a ng\u01B0\u1EDDi kh\xE1c." });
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
      changeNote
    } = req.body ?? {};
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    let updated = {
      ...existing,
      title: typeof title === "string" && title.trim() ? title.trim() : existing.title,
      description: typeof description === "string" ? description.trim() : existing.description,
      category: typeof category === "string" && category.trim() ? category.trim() : existing.category,
      subject: typeof subject === "string" && subject.trim() ? subject.trim() : existing.subject,
      grade: typeof grade === "string" && grade.trim() ? grade.trim() : existing.grade,
      schoolYear: typeof schoolYear === "string" && schoolYear.trim() ? schoolYear.trim() : existing.schoolYear,
      teamName: typeof teamName === "string" ? teamName.trim() || void 0 : existing.teamName,
      accessScope: accessScope === "school_all" || accessScope === "professional_all" || accessScope === "team_only" || accessScope === "leadership_only" && (perms.isAdmin || perms.isLeadership) ? accessScope : existing.accessScope,
      updatedAt: nowIso
    };
    if (typeof fileName === "string" && fileName.trim() && typeof fileBase64 === "string" && fileBase64.trim()) {
      const safeFileName = path3.basename(fileName.trim()).replace(/[\r\n\0]/g, "");
      const cleanB64 = fileBase64.includes(",") ? fileBase64.split(",")[1] : fileBase64;
      const buf = Buffer.from(cleanB64, "base64");
      const check = validateLearningMaterialBuffer(buf, safeFileName, String(mimeType || ""));
      if (check.ok === false) return res.status(400).json({ error: check.error });
      const nextVer = (existing.version || 1) + 1;
      const newStorageKey = `${existing.id}-v${nextVer}${check.ext}`;
      ensureDataDirs();
      fs2.writeFileSync(path3.join(LEARNING_MATERIALS_UPLOADS_DIR, newStorageKey), buf);
      if (isCloudBlobEnabled()) {
        queueCloudTask(
          writeCloudBuffer(`uploads/learning-materials/${newStorageKey}`, buf, check.safeMime)
        );
      }
      const checksumSha256 = crypto.createHash("sha256").update(buf).digest("hex");
      const verRecord = {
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
        note: String(changeNote || `C\u1EADp nh\u1EADt t\u1EC7p phi\xEAn b\u1EA3n v${nextVer}`).trim()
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
        history: [verRecord, ...existing.history || []]
      };
    }
    const auditItem = appendServerAuditLog({
      actor,
      action: `C\u1EADp nh\u1EADt h\u1ECDc li\u1EC7u "${updated.title}"`,
      actionType: "learning_material_update",
      module: "Kho h\u1ECDc li\u1EC7u n\u1ED9i b\u1ED9",
      targetType: "learning_material",
      targetId: updated.id,
      targetLabel: updated.title,
      beforeSummary: `${existing.title} (v${existing.version}, ${existing.fileName})`,
      afterSummary: `${updated.title} (v${updated.version}, ${updated.fileName})`,
      detail: `${actor.fullName} c\u1EADp nh\u1EADt h\u1ECDc li\u1EC7u "${updated.title}" (phi\xEAn b\u1EA3n v${updated.version}).`
    });
    const nextState = {
      ...schoolDb.data,
      learningMaterials: (schoolDb.data.learningMaterials || []).map((m) => m.id === matId ? updated : m),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      material: updated,
      storage: computeLearningStorageStats(),
      version,
      updatedAt
    });
  });
  app.delete("/api/learning-materials/:id", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    const matId = String(req.params.id || "");
    const existing = (schoolDb.data.learningMaterials || []).find((m) => m.id === matId);
    if (!existing) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y h\u1ECDc li\u1EC7u." });
    if (!canUserManageLearningMaterial(actor, existing, perms)) {
      return res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n x\xF3a h\u1ECDc li\u1EC7u c\u1EE7a ng\u01B0\u1EDDi kh\xE1c." });
    }
    const reason = String(req.body?.reason || "Chuy\u1EC3n v\xE0o th\xF9ng r\xE1c l\u01B0u tr\u1EEF t\u1EA1m").trim();
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const archived = {
      ...existing,
      status: "archived",
      deletedAt: nowIso,
      deletedByUid: actor.uid,
      deletedByName: actor.fullName,
      deleteReason: reason
    };
    const auditItem = appendServerAuditLog({
      actor,
      action: `X\xF3a t\u1EA1m (L\u01B0u tr\u1EEF) h\u1ECDc li\u1EC7u "${existing.title}"`,
      actionType: "learning_material_delete",
      module: "Kho h\u1ECDc li\u1EC7u n\u1ED9i b\u1ED9",
      targetType: "learning_material",
      targetId: existing.id,
      targetLabel: existing.title,
      beforeSummary: "status: active",
      afterSummary: `status: archived (${reason})`,
      detail: `${actor.fullName} chuy\u1EC3n h\u1ECDc li\u1EC7u "${existing.title}" v\xE0o th\xF9ng r\xE1c c\xF3 th\u1EC3 kh\xF4i ph\u1EE5c.`
    });
    const nextState = {
      ...schoolDb.data,
      learningMaterials: (schoolDb.data.learningMaterials || []).map((m) => m.id === matId ? archived : m),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({ ok: true, material: archived, storage: computeLearningStorageStats(), version, updatedAt });
  });
  app.post("/api/learning-materials/:id/restore", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    const matId = String(req.params.id || "");
    const existing = (schoolDb.data.learningMaterials || []).find((m) => m.id === matId);
    if (!existing) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y h\u1ECDc li\u1EC7u." });
    if (!canUserManageLearningMaterial(actor, existing, perms)) {
      return res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n ph\u1EE5c h\u1ED3i h\u1ECDc li\u1EC7u n\xE0y." });
    }
    const restored = {
      ...existing,
      status: "active",
      deletedAt: void 0,
      deletedByUid: void 0,
      deletedByName: void 0,
      deleteReason: void 0,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const auditItem = appendServerAuditLog({
      actor,
      action: `Ph\u1EE5c h\u1ED3i h\u1ECDc li\u1EC7u "${existing.title}"`,
      actionType: "learning_material_restore",
      module: "Kho h\u1ECDc li\u1EC7u n\u1ED9i b\u1ED9",
      targetType: "learning_material",
      targetId: existing.id,
      targetLabel: existing.title,
      beforeSummary: "status: archived",
      afterSummary: "status: active",
      detail: `${actor.fullName} \u0111\xE3 ph\u1EE5c h\u1ED3i h\u1ECDc li\u1EC7u "${existing.title}" t\u1EEB th\xF9ng r\xE1c.`
    });
    const nextState = {
      ...schoolDb.data,
      learningMaterials: (schoolDb.data.learningMaterials || []).map((m) => m.id === matId ? restored : m),
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({ ok: true, material: restored, storage: computeLearningStorageStats(), version, updatedAt });
  });
  const handleLearningMaterialStream = async (req, res, mode) => {
    try {
      const actor = resolveAuthenticatedUser(req);
      if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 truy c\u1EADp h\u1ECDc li\u1EC7u n\u1ED9i b\u1ED9." });
      const perms = resolvePermissions(actor);
      const matId = String(req.params.id || "");
      const item = (schoolDb.data.learningMaterials || []).find((m) => m.id === matId);
      if (!item) return res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y h\u1ECDc li\u1EC7u." });
      if (!canUserAccessLearningMaterial(actor, item, perms)) {
        return res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n truy c\u1EADp h\u1ECDc li\u1EC7u n\u1ED9i b\u1ED9 n\xE0y." });
      }
      const safeStorageKey = path3.basename(item.storageKey);
      const diskPath = path3.join(LEARNING_MATERIALS_UPLOADS_DIR, safeStorageKey);
      await ensureLocalFileFromCloud(diskPath, `uploads/learning-materials/${safeStorageKey}`);
      if (!fs2.existsSync(diskPath)) {
        return res.status(404).json({ error: "T\u1EC7p v\u1EADt l\xFD kh\xF4ng t\u1ED3n t\u1EA1i tr\xEAn kho l\u01B0u tr\u1EEF." });
      }
      if (mode === "download") {
        item.downloadCount = (item.downloadCount || 0) + 1;
        writeJsonAtomic(SCHOOL_DB_FILE, schoolDb);
      }
      const inlineSafe = mode === "preview" && [".pdf", ".jpg", ".jpeg", ".png", ".webp", ".mp4", ".mov", ".mp3", ".wav", ".txt"].includes(item.ext);
      const encodedName = encodeURIComponent(item.fileName);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Type", item.mimeType || "application/octet-stream");
      res.setHeader(
        "Content-Disposition",
        `${inlineSafe ? "inline" : "attachment"}; filename*=UTF-8''${encodedName}`
      );
      return fs2.createReadStream(diskPath).pipe(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i khi truy xu\u1EA5t t\u1EC7p h\u1ECDc li\u1EC7u.";
      return res.status(500).json({ error: msg });
    }
  };
  app.get(
    "/api/learning-materials/:id/download",
    (req, res) => handleLearningMaterialStream(req, res, "download")
  );
  app.get(
    "/api/learning-materials/:id/preview",
    (req, res) => handleLearningMaterialStream(req, res, "preview")
  );
  const OFFICIAL_STAFF_IDS = new Set(OFFICIAL_STAFF_2026_2027.map((s) => s.id));
  const OFFICIAL_STAFF_EMAILS = new Set(
    OFFICIAL_STAFF_2026_2027.map((s) => (s.email || "").trim().toLowerCase()).filter(Boolean)
  );
  app.get("/api/admin/demo-audit", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.canManageUsers) {
      return res.status(403).json({ error: "Ch\u1EC9 SUPER ADMIN m\u1EDBi c\xF3 quy\u1EC1n r\xE0 so\xE1t v\xE0 ph\xE2n lo\u1EA1i t\xE0i kho\u1EA3n demo." });
    }
    const report = classifyDemoAndOfficialAccounts({
      users: schoolDb.data.users,
      staff: schoolDb.data.staff,
      officialStaffIds: OFFICIAL_STAFF_IDS,
      officialStaffEmails: OFFICIAL_STAFF_EMAILS,
      state: schoolDb.data
    });
    return res.json({
      ok: true,
      officialRegistryCount: OFFICIAL_STAFF_2026_2027.length,
      ...report
    });
  });
  app.post("/api/admin/demo-audit/deactivate", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) return res.status(401).json({ error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
    const perms = resolvePermissions(actor);
    if (!perms.canManageUsers) {
      return res.status(403).json({ error: "Ch\u1EC9 SUPER ADMIN m\u1EDBi c\xF3 quy\u1EC1n v\xF4 hi\u1EC7u h\xF3a t\xE0i kho\u1EA3n demo." });
    }
    const { uids, reason } = req.body ?? {};
    if (!Array.isArray(uids) || uids.length === 0) {
      return res.status(400).json({ error: "Vui l\xF2ng ch\u1ECDn \xEDt nh\u1EA5t m\u1ED9t t\xE0i kho\u1EA3n demo c\u1EA7n v\xF4 hi\u1EC7u h\xF3a." });
    }
    const report = classifyDemoAndOfficialAccounts({
      users: schoolDb.data.users,
      staff: schoolDb.data.staff,
      officialStaffIds: OFFICIAL_STAFF_IDS,
      officialStaffEmails: OFFICIAL_STAFF_EMAILS,
      state: schoolDb.data
    });
    const byUid = new Map(report.items.map((i) => [i.uid, i]));
    for (const uid of uids) {
      const info = byUid.get(uid);
      if (!info) return res.status(404).json({ error: `Kh\xF4ng t\xECm th\u1EA5y t\xE0i kho\u1EA3n "${uid}".` });
      if (info.classification === "official") {
        return res.status(400).json({
          error: `T\u1EEB ch\u1ED1i thao t\xE1c: "${info.fullName}" l\xE0 nh\xE2n s\u1EF1 ch\xEDnh th\u1EE9c (${info.staffId}), tuy\u1EC7t \u0111\u1ED1i kh\xF4ng \u0111\u01B0\u1EE3c v\xF4 hi\u1EC7u h\xF3a theo di\u1EC7n demo.`
        });
      }
      const saGuard = validateSuperAdminProtection({
        users: schoolDb.data.users,
        targetUid: uid,
        nextStatus: "inactive"
      });
      if (!saGuard.ok) return res.status(400).json({ error: saGuard.error });
    }
    const safetyBackup = createBackupSnapshot({
      type: "pre_restore",
      actor,
      note: `Sao l\u01B0u t\u1EF1 \u0111\u1ED9ng tr\u01B0\u1EDBc khi v\xF4 hi\u1EC7u h\xF3a ${uids.length} t\xE0i kho\u1EA3n demo`
    });
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const targetSet = new Set(uids);
    let revokedSessions = 0;
    const deactivatedNames = [];
    const nextUsers = schoolDb.data.users.map((u) => {
      if (!targetSet.has(u.uid)) return u;
      deactivatedNames.push(`${u.fullName} (${u.email || u.uid})`);
      const userSessCount = Object.values(sessionsStore.sessions).filter((s) => s.uid === u.uid).length;
      revokeUserSessions(u.uid);
      revokedSessions += userSessCount;
      return {
        ...u,
        status: "inactive",
        lockedReason: String(reason || "V\xF4 hi\u1EC7u h\xF3a t\xE0i kho\u1EA3n demo (gi\u1EEF nguy\xEAn to\xE0n b\u1ED9 l\u1ECBch s\u1EED ho\u1EA1t \u0111\u1ED9ng)").trim(),
        lockedAt: nowIso
      };
    });
    const auditItem = appendServerAuditLog({
      actor,
      action: `V\xF4 hi\u1EC7u h\xF3a ${deactivatedNames.length} t\xE0i kho\u1EA3n demo (b\u1EA3o to\xE0n l\u1ECBch s\u1EED)`,
      actionType: "demo_accounts_deactivate",
      module: "Qu\u1EA3n tr\u1ECB Nh\xE2n s\u1EF1 & T\xE0i kho\u1EA3n",
      targetType: "users_batch",
      targetId: safetyBackup.id,
      targetLabel: deactivatedNames.join(", ").slice(0, 180),
      afterSummary: `V\xF4 hi\u1EC7u h\xF3a m\u1EC1m: ${deactivatedNames.length}, Thu h\u1ED3i phi\xEAn: ${revokedSessions}, Sao l\u01B0u: ${safetyBackup.id}`,
      detail: `${actor.fullName} \u0111\xE3 v\xF4 hi\u1EC7u h\xF3a m\u1EC1m ${deactivatedNames.length} t\xE0i kho\u1EA3n demo v\xE0 thu h\u1ED3i ${revokedSessions} phi\xEAn \u0111\u0103ng nh\u1EADp; to\xE0n b\u1ED9 l\u1ECBch s\u1EED v\u0103n b\u1EA3n & ho\u1EA1t \u0111\u1ED9ng \u0111\u01B0\u1EE3c gi\u1EEF nguy\xEAn.`
    });
    const nextState = {
      ...schoolDb.data,
      users: nextUsers,
      auditLogs: [auditItem, ...schoolDb.data.auditLogs.filter((l) => l.id !== auditItem.id)].slice(0, 500)
    };
    const { version, updatedAt } = persistSchoolDb(nextState, { actorName: actor.fullName });
    return res.json({
      ok: true,
      deactivatedCount: deactivatedNames.length,
      revokedSessions,
      safetyBackupId: safetyBackup.id,
      version,
      updatedAt,
      data: scopePartyDataForUser({ state: schoolDb.data, user: actor, canAccessParty: perms.canAccessParty })
    });
  });
  app.get("/api/state", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    const perms = actor ? resolvePermissions(actor) : null;
    const canAccessParty = perms ? perms.canAccessParty : false;
    let scopedData = scopePartyDataForUser({
      state: schoolDb.data,
      user: actor,
      canAccessParty
    });
    if (!actor) {
      scopedData = {
        ...scopedData,
        learningMaterials: [],
        homeroomHistory: [],
        students: scopedData.students.filter((s) => s.status !== "archived" && s.status !== "deleted").map((s) => ({
          ...s,
          studentCode: "",
          fullName: "",
          dob: "",
          address: "",
          parentName: "",
          parentPhone: "",
          accountUsername: "",
          accountPassword: "",
          transferHistory: []
        })),
        studentWeeklyRecords: [],
        staff: scopedData.staff.map((st) => ({
          ...st,
          dob: "",
          phone: "",
          email: ""
        })),
        users: scopedData.users.map((u) => ({
          ...u,
          email: "",
          username: ""
        })),
        auditLogs: []
      };
    } else if (perms) {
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
        studentWeeklyRecords: perms.isAdmin || perms.isLeadership ? scopedData.studentWeeklyRecords : scopedData.studentWeeklyRecords.filter((r) => allowedClassIds.has(r.classId)),
        learningMaterials: (scopedData.learningMaterials || []).filter(
          (m) => canUserAccessLearningMaterial(actor, m, perms)
        ),
        learningMaterialCategories: Array.isArray(scopedData.learningMaterialCategories) && scopedData.learningMaterialCategories.length > 0 ? scopedData.learningMaterialCategories : DEFAULT_LEARNING_MATERIAL_CATEGORIES,
        auditLogs: perms.canViewAuditLogs ? scopedData.auditLogs : []
      };
    }
    return res.json({
      ok: true,
      version: schoolDb.version,
      updatedAt: schoolDb.updatedAt,
      data: scopedData
    });
  });
  app.post("/api/state/sync", (req, res) => {
    const actor = resolveAuthenticatedUser(req);
    if (!actor) {
      return res.status(401).json({
        error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 l\u01B0u v\xE0 \u0111\u1ED3ng b\u1ED9 d\u1EEF li\u1EC7u l\xEAn m\xE1y ch\u1EE7."
      });
    }
    const { data: incomingData, clientId, baseVersion } = req.body ?? {};
    if (!incomingData || typeof incomingData !== "object") {
      return res.status(400).json({ error: "D\u1EEF li\u1EC7u \u0111\u1ED3ng b\u1ED9 kh\xF4ng h\u1EE3p l\u1EC7." });
    }
    const conflictMerged = typeof baseVersion === "number" && baseVersion > 0 && baseVersion < schoolDb.version;
    const perms = resolvePermissions(actor);
    const prev = schoolDb.data;
    const patch = incomingData;
    const canModifyAnnouncements = perms.canPublishAnnouncement || perms.canPushDispatch || perms.canDeleteRecords;
    const canModifyGallery = perms.canManageGallery || perms.canDeleteRecords;
    const canModifyStaffOrUsers = perms.isLeadership || perms.canManageUsers;
    const canModifyDocuments = perms.canPublishAnnouncement || perms.canPushDispatch || perms.isLeadership || perms.canManageUsers;
    const canModifyReminders = perms.canViewAllReadStats || perms.canPublishAnnouncement;
    let mergedAnnouncements = canModifyAnnouncements && Array.isArray(patch.announcements) ? patch.announcements : prev.announcements;
    let mergedPhotos = prev.activityPhotos;
    if (Array.isArray(patch.activityPhotos)) {
      if (canModifyGallery) {
        mergedPhotos = patch.activityPhotos;
      } else {
        const viewMap = new Map(patch.activityPhotos.map((p) => [p.id, p.views]));
        mergedPhotos = prev.activityPhotos.map((p) => {
          const nextViews = viewMap.get(p.id);
          return typeof nextViews === "number" && nextViews > p.views ? { ...p, views: nextViews } : p;
        });
      }
    }
    let mergedSchedules = Array.isArray(patch.schedules) ? patch.schedules : prev.schedules;
    let mergedTasks = Array.isArray(patch.tasks) ? patch.tasks : prev.tasks;
    if (!perms.canAccessParty) {
      const serverPartyAnns = prev.announcements.filter((a) => a.category === "party");
      mergedAnnouncements = [
        ...mergedAnnouncements.filter((a) => a.category !== "party"),
        ...serverPartyAnns
      ];
      const serverPartyPhotos = prev.activityPhotos.filter((p) => p.category === "\u0110\u1EA3ng b\u1ED9");
      mergedPhotos = [
        ...mergedPhotos.filter((p) => p.category !== "\u0110\u1EA3ng b\u1ED9"),
        ...serverPartyPhotos
      ];
      const serverPartySchedules = prev.schedules.filter(
        (s) => s.isPartyOnly || s.scheduleType === "L\u1ECBch sinh ho\u1EA1t \u0110\u1EA3ng"
      );
      mergedSchedules = [
        ...mergedSchedules.filter((s) => !s.isPartyOnly && s.scheduleType !== "L\u1ECBch sinh ho\u1EA1t \u0110\u1EA3ng"),
        ...serverPartySchedules
      ];
      const serverPartyTasks = prev.tasks.filter((t) => resolveTaskDomainScope(t) === "party");
      mergedTasks = [
        ...mergedTasks.filter((t) => resolveTaskDomainScope(t) !== "party"),
        ...serverPartyTasks
      ];
    }
    const mergedStaff = canModifyStaffOrUsers && Array.isArray(patch.staff) ? patch.staff : prev.staff;
    const rawUsers = canModifyStaffOrUsers && Array.isArray(patch.users) ? patch.users : prev.users;
    const mergedSchoolYears = canModifyStaffOrUsers && Array.isArray(patch.schoolYears) ? patch.schoolYears : prev.schoolYears;
    const mergedDocuments = canModifyDocuments && Array.isArray(patch.documents) ? patch.documents : prev.documents;
    const mergedReminders = canModifyReminders && Array.isArray(patch.reminders) ? patch.reminders : prev.reminders;
    const currentSy = mergedSchoolYears.find((y) => y.isCurrent)?.label || "2026-2027";
    const syncedUsers = syncUsersWithStaff(rawUsers, mergedStaff, currentSy);
    const receiptMap = /* @__PURE__ */ new Map();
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
    const existingAuditIds = new Set((prev.auditLogs || []).map((l) => l.id));
    if (Array.isArray(patch.auditLogs)) {
      const brandNew = patch.auditLogs.filter((l) => l?.id && !existingAuditIds.has(l.id)).slice(0, 10);
      for (const clientLog of brandNew.reverse()) {
        appendServerAuditLog({
          actor,
          action: clientLog.action || "C\u1EADp nh\u1EADt d\u1EEF li\u1EC7u",
          actionType: clientLog.actionType || "state_change",
          module: clientLog.module || "H\u1EC7 th\u1ED1ng",
          department: clientLog.department || actor.department,
          targetType: clientLog.targetType,
          targetId: clientLog.targetId,
          targetLabel: clientLog.targetLabel,
          beforeSummary: clientLog.beforeSummary,
          afterSummary: clientLog.afterSummary,
          detail: clientLog.detail || clientLog.action || "C\u1EADp nh\u1EADt d\u1EEF li\u1EC7u h\u1EC7 th\u1ED1ng"
        });
      }
    }
    const mergedEquipmentReports = Array.isArray(patch.equipmentReports) ? patch.equipmentReports : prev.equipmentReports || [];
    const partyPerms = resolvePartyPermissions(actor, prev.partyMembers || [], prev.partyBranches || []);
    const canSyncPartyCollections = partyPerms.canManageAllBranches;
    const prevCccdById = new Map((prev.partyMembers || []).map((m) => [m.id, m.cccdEncrypted]));
    let syncedPartyMembers = canSyncPartyCollections && Array.isArray(patch.partyMembers) ? patch.partyMembers.map((m) => ({
      ...m,
      cccdEncrypted: prevCccdById.get(m.id)
    })) : prev.partyMembers;
    const syncedPartyRes = syncPartyMembersWithStaff({
      staff: mergedStaff,
      existingPartyMembers: syncedPartyMembers,
      partyBranches: canSyncPartyCollections && Array.isArray(patch.partyBranches) ? patch.partyBranches : prev.partyBranches,
      actorUid: actor.uid
    });
    syncedPartyMembers = syncedPartyRes.partyMembers;
    let nextState = {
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
      partyCommittee: canSyncPartyCollections && patch.partyCommittee ? patch.partyCommittee : prev.partyCommittee,
      partyBranches: canSyncPartyCollections && Array.isArray(patch.partyBranches) ? patch.partyBranches : prev.partyBranches,
      partyMembers: syncedPartyMembers,
      partyMeetings: perms.canAccessParty && Array.isArray(patch.partyMeetings) ? patch.partyMeetings : prev.partyMeetings,
      partyPositionHistory: prev.partyPositionHistory || [],
      partyTransferHistory: prev.partyTransferHistory || [],
      partyChangeEvents: prev.partyChangeEvents || [],
      homeroomHistory: prev.homeroomHistory || [],
      learningMaterials: prev.learningMaterials || [],
      learningMaterialCategories: prev.learningMaterialCategories || DEFAULT_LEARNING_MATERIAL_CATEGORIES
    };
    nextState = ensureNewUsersInGeneralAnnouncements(nextState);
    const { version, updatedAt } = persistSchoolDb(nextState, {
      clientId: typeof clientId === "string" ? clientId : void 0,
      actorName: actor.fullName
    });
    return res.json({
      ok: true,
      version,
      updatedAt,
      conflictMerged,
      data: scopePartyDataForUser({
        state: schoolDb.data,
        user: actor,
        canAccessParty: perms.canAccessParty
      })
    });
  });
  app.get("/api/events", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    if (IS_VERCEL) {
      res.write(
        `retry: 45000
event: connected
data: ${JSON.stringify({
          mode: "serverless",
          version: schoolDb.version,
          updatedAt: schoolDb.updatedAt
        })}

`
      );
      return res.end();
    }
    const sub = {
      id: crypto.randomBytes(8).toString("hex"),
      res
    };
    sseSubscribers.add(sub);
    res.write(
      `event: connected
data: ${JSON.stringify({
        mode: "realtime",
        version: schoolDb.version,
        updatedAt: schoolDb.updatedAt
      })}

`
    );
    const keepAlive = setInterval(() => {
      try {
        res.write(": keep-alive\n\n");
      } catch {
        clearInterval(keepAlive);
        sseSubscribers.delete(sub);
      }
    }, 25e3);
    req.on("close", () => {
      clearInterval(keepAlive);
      sseSubscribers.delete(sub);
    });
  });
  app.post("/api/ai/enhance-prompt", async (req, res) => {
    try {
      const { category, topic, objective, audience, grade, subject, duration, style, requirements } = req.body ?? {};
      if (!topic || typeof topic !== "string" || !topic.trim()) {
        return res.status(400).json({ error: "Vui l\xF2ng nh\u1EADp ch\u1EE7 \u0111\u1EC1 tr\u01B0\u1EDBc khi t\u1EA1o l\u1EC7nh AI." });
      }
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Ch\u01B0a c\u1EA5u h\xECnh GEMINI_API_KEY tr\xEAn m\xE1y ch\u1EE7. B\u1EA1n v\u1EABn c\xF3 th\u1EC3 s\u1EED d\u1EE5ng ch\u1EBF \u0111\u1ED9 t\u1EA1o Prompt theo m\u1EABu chu\u1EA9n."
        });
      }
      const instruction = `B\u1EA1n l\xE0 chuy\xEAn gia thi\u1EBFt k\u1EBF Prompt AI cho gi\xE1o d\u1EE5c ti\u1EC3u h\u1ECDc theo Ch\u01B0\u01A1ng tr\xECnh GDPT 2018 t\u1EA1i Tr\u01B0\u1EDDng Ti\u1EC3u h\u1ECDc Ho\xE0i Nh\u01A1n.
H\xE3y vi\u1EBFt m\u1ED9t c\xE2u l\u1EC7nh (Prompt) ti\u1EBFng Vi\u1EC7t chuy\xEAn nghi\u1EC7p, r\xF5 r\xE0ng, c\xF3 c\u1EA5u tr\xFAc (Vai tr\xF2, B\u1ED1i c\u1EA3nh, Nhi\u1EC7m v\u1EE5, Y\xEAu c\u1EA7u chi ti\u1EBFt, \u0110\u1ECBnh d\u1EA1ng \u0111\u1EA7u ra) d\u1EF1a tr\xEAn th\xF4ng tin sau \u0111\u1EC3 gi\xE1o vi\xEAn sao ch\xE9p tr\u1EF1c ti\u1EBFp sang ChatGPT, Gemini, Claude, Canva ho\u1EB7c Gamma:
- Danh m\u1EE5c: ${String(category || "Gi\xE1o \xE1n")}
- Ch\u1EE7 \u0111\u1EC1: ${String(topic)}
- M\u1EE5c ti\xEAu: ${String(objective || "\u0110\u1EA1t chu\u1EA9n n\u0103ng l\u1EF1c, ph\u1EA9m ch\u1EA5t Ch\u01B0\u01A1ng tr\xECnh GDPT 2018")}
- \u0110\u1ED1i t\u01B0\u1EE3ng: ${String(audience || "H\u1ECDc sinh ti\u1EC3u h\u1ECDc")}
- Kh\u1ED1i l\u1EDBp: ${String(grade || "To\xE0n tr\u01B0\u1EDDng")}
- M\xF4n h\u1ECDc / L\u0129nh v\u1EF1c: ${String(subject || "T\u1ED5ng h\u1EE3p")}
- Th\u1EDDi l\u01B0\u1EE3ng: ${String(duration || "35 ph\xFAt / 1 ti\u1EBFt")}
- Phong c\xE1ch: ${String(style || "Khoa h\u1ECDc, s\u01B0 ph\u1EA1m, d\u1EC5 hi\u1EC3u")}
- Y\xEAu c\u1EA7u b\u1ED5 sung: ${String(requirements || "Kh\xF4ng c\xF3")}

Ch\u1EC9 tr\u1EA3 v\u1EC1 n\u1ED9i dung c\xE2u l\u1EC7nh Prompt ho\xE0n ch\u1EC9nh b\u1EB1ng ti\u1EBFng Vi\u1EC7t, kh\xF4ng k\xE8m l\u1EDDi gi\u1EA3i th\xEDch th\u1EEBa.`;
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: instruction,
        store: false,
        generation_config: { thinking_level: "low" }
      });
      const promptResult = interaction.output_text?.trim();
      if (!promptResult) {
        return res.status(502).json({ error: "Gemini AI kh\xF4ng tr\u1EA3 v\u1EC1 n\u1ED9i dung Prompt." });
      }
      return res.json({ prompt: promptResult });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "L\u1ED7i kh\xF4ng x\xE1c \u0111\u1ECBnh";
      console.error("[AI Enhance Prompt Error]:", msg);
      return res.status(500).json({ error: `Kh\xF4ng th\u1EC3 t\u1ED1i \u01B0u Prompt b\u1EB1ng Gemini AI: ${msg}` });
    }
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "\u0110\u01B0\u1EDDng d\u1EABn API kh\xF4ng t\u1ED3n t\u1EA1i." });
  });
  app.use(
    (err, req, res, next) => {
      if (req.path.startsWith("/api")) {
        if (err?.type === "entity.too.large" || err?.status === 413) {
          return res.status(413).json({
            error: "D\u1EEF li\u1EC7u t\u1EA3i l\xEAn v\u01B0\u1EE3t qu\xE1 dung l\u01B0\u1EE3ng t\u1ED1i \u0111a cho ph\xE9p (50MB)."
          });
        }
        if (err?.status === 400) {
          return res.status(400).json({ error: "\u0110\u1ECBnh d\u1EA1ng d\u1EEF li\u1EC7u JSON g\u1EEDi l\xEAn kh\xF4ng h\u1EE3p l\u1EC7." });
        }
        return res.status(err?.status || 500).json({
          error: err?.message || "L\u1ED7i x\u1EED l\xFD m\xE1y ch\u1EE7 n\u1ED9i b\u1ED9."
        });
      }
      return next(err);
    }
  );
  return app;
}
var cachedServerlessApp = null;
async function getServerlessHandler() {
  if (!cachedServerlessApp) {
    cachedServerlessApp = createExpressApp();
  }
  await hydrateCloudStateIfStale(false);
  return cachedServerlessApp;
}
async function startServer() {
  const app = createExpressApp();
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path3.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path3.join(distPath, "index.html"));
    });
  }
  ensureDailyAutoBackup();
  setInterval(() => {
    ensureDailyAutoBackup();
  }, 6 * 60 * 60 * 1e3);
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`EDU \u2013 HO\xC0I NH\u01A0N server running on http://0.0.0.0:${PORT}`);
  });
}
if (!IS_VERCEL) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}

// src/server/vercelEntry.ts
async function handler(req, res) {
  const expressHandler = await getServerlessHandler();
  return expressHandler(req, res);
}
export {
  handler as default
};
