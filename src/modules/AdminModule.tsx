import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Settings,
  ShieldCheck,
  Database,
  Download,
  Upload,
  History,
  Building2,
  Calendar,
  CloudUpload,
  Plus,
  RotateCcw,
  Trash2,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  Search,
  Lock,
  Unlock,
  X,
  HardDrive,
  Activity,
  Sliders,
} from 'lucide-react';
import type {
  AuditLog,
  BackupRestoreScope,
  BackupSnapshotMeta,
  PermissionActionKey,
  PermissionModuleKey,
  RoleCode,
  UserPermissionMatrix,
} from '../types/school';
import { useSchool } from '../context/SchoolContext';
import {
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  ROLE_LABELS,
  computeAuditDashboardStats,
} from '../utils/schoolLogic';
import { exportRowsToExcel } from '../utils/exportUtils';

const RESTORE_SCOPE_OPTIONS: { id: BackupRestoreScope; label: string }[] = [
  { id: 'all', label: 'Toàn bộ dữ liệu hệ thống' },
  { id: 'staff_users', label: 'Nhân sự & Tài khoản' },
  { id: 'party', label: 'Đảng bộ, Chi bộ, Đảng viên & Lịch sử Đảng' },
  { id: 'students_classes', label: 'Điểm trường, Lớp học & Học sinh' },
  { id: 'announcements_docs', label: 'Thông báo, Văn bản, Lịch & Nhiệm vụ' },
  { id: 'assets_equipment', label: 'CSVC, Báo hỏng & Thư viện ảnh' },
];

const ALL_ROLES = Object.keys(ROLE_LABELS) as RoleCode[];

interface RestorePreviewState {
  backupId: string;
  integrityValid: boolean;
  snapshot: BackupSnapshotMeta;
  currentCounts: BackupSnapshotMeta['counts'];
  backupCounts: BackupSnapshotMeta['counts'];
  attachmentsRecoverable: number;
}

export function AdminModule() {
  const {
    data,
    permissions,
    firebaseUser,
    authToken,
    syncLabel,
    adminTab: tab,
    setAdminTab: setTab,
    updateUserRoles,
    updateUserPermissionsMatrix,
    setUserAccountStatus,
    fetchSystemStatus,
    recordAuditExport,
    adminResetUserPassword,
    setShowChangePasswordModal,
    updateCampusName,
    addCampus,
    deleteCampus,
    initializeOfficialStructure,
    addSchoolYear,
    syncSeedToFirestore,
    exportBackupJson,
    restoreBackupJson,
    fetchBackupStatus,
    createManualBackup,
    updateBackupSettings,
    previewBackupRestore,
    executeBackupRestore,
    deleteBackupSnapshot,
    fetchServerAuditLogs,
    showToast,
  } = useSchool();

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [draftRoles, setDraftRoles] = useState<RoleCode[]>([]);
  const [draftParty, setDraftParty] = useState(false);
  const [draftMatrix, setDraftMatrix] = useState<UserPermissionMatrix>({});
  const [showMatrixEditor, setShowMatrixEditor] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [resettingUserId, setResettingUserId] = useState<string | null>(null);
  const [lockingUserId, setLockingUserId] = useState<string | null>(null);
  const [systemStatus, setSystemStatus] = useState<{
    dbVersion?: number;
    activeSessionsCount?: number;
    sseClientsCount?: number;
    lockedUsersCount?: number;
    backupOverdue?: boolean;
    auditChain?: { valid: boolean; checkedCount: number; chainedCount: number; brokenAtId?: string };
    superAdminTwoFactorEnabled?: boolean;
  } | null>(null);

  const [campusEdits, setCampusEdits] = useState<Record<string, { name: string; address: string }>>({});
  const [newCampusName, setNewCampusName] = useState('');
  const [newCampusAddr, setNewCampusAddr] = useState('');
  const [campusFormError, setCampusFormError] = useState('');
  const [deletingCampusId, setDeletingCampusId] = useState<string | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState<string>('');

  const [newYearLabel, setNewYearLabel] = useState('2027-2028');
  const [newYearStart, setNewYearStart] = useState('2027-09-05');
  const [newYearEnd, setNewYearEnd] = useState('2028-05-31');

  // Independent Backup & Restore state
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupCreating, setBackupCreating] = useState(false);
  const [backupNote, setBackupNote] = useState('');
  const [backupRetentionDays, setBackupRetentionDays] = useState(30);
  const [backupAutoDaily, setBackupAutoDaily] = useState(true);
  const [backupLastAt, setBackupLastAt] = useState<string | null>(null);
  const [backupLastStatus, setBackupLastStatus] = useState<string>('chưa chạy');
  const [backupSnapshots, setBackupSnapshots] = useState<BackupSnapshotMeta[]>([]);
  const [restorePreview, setRestorePreview] = useState<RestorePreviewState | null>(null);
  const [restoreScopes, setRestoreScopes] = useState<BackupRestoreScope[]>(['all']);
  const [restoreConfirmChecked, setRestoreConfirmChecked] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

  // Immutable School-Wide Audit Log state
  const [serverLogs, setServerLogs] = useState<AuditLog[]>([]);
  const [auditIntegrity, setAuditIntegrity] = useState<{
    valid: boolean;
    checkedCount: number;
    chainedCount: number;
    brokenAtId?: string;
  } | null>(null);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logActorFilter, setLogActorFilter] = useState('');
  const [logRoleFilter, setLogRoleFilter] = useState('');
  const [logDeptFilter, setLogDeptFilter] = useState('ALL');
  const [logActionFilter, setLogActionFilter] = useState('ALL');
  const [logResultFilter, setLogResultFilter] = useState<'ALL' | 'success' | 'failed'>('ALL');
  const [logDateFrom, setLogDateFrom] = useState('');
  const [logDateTo, setLogDateTo] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [selectedLogDetail, setSelectedLogDetail] = useState<AuditLog | null>(null);

  const loadBackups = useCallback(async () => {
    if (!permissions.canManageBackups) return;
    setBackupLoading(true);
    const res = await fetchBackupStatus();
    if (res.ok) {
      setBackupRetentionDays(res.retentionDays);
      setBackupAutoDaily(res.autoDailyEnabled);
      setBackupLastAt(res.lastBackupAt);
      setBackupLastStatus(res.lastBackupStatus);
      setBackupSnapshots(res.snapshots);
    }
    setBackupLoading(false);
  }, [fetchBackupStatus, permissions.canManageBackups]);

  const loadAuditLogs = useCallback(async () => {
    if (!permissions.canViewAuditLogs) return;
    setLogsLoading(true);
    const res = await fetchServerAuditLogs({
      actor: logActorFilter || undefined,
      department: logDeptFilter !== 'ALL' ? logDeptFilter : undefined,
      actionType: logActionFilter !== 'ALL' ? logActionFilter : undefined,
      dateFrom: logDateFrom || undefined,
      dateTo: logDateTo || undefined,
      search: logSearch || undefined,
    });
    if (res.ok) {
      setServerLogs(res.logs);
      if (res.integrity) setAuditIntegrity(res.integrity);
    } else {
      setServerLogs(data.auditLogs);
    }
    setLogsLoading(false);
  }, [
    fetchServerAuditLogs,
    permissions.canViewAuditLogs,
    logActorFilter,
    logDeptFilter,
    logActionFilter,
    logDateFrom,
    logDateTo,
    logSearch,
    data.auditLogs,
  ]);

  useEffect(() => {
    if (permissions.canManageUsers) {
      void fetchSystemStatus().then((res) => {
        if (res.ok) setSystemStatus(res);
      });
    }
  }, [permissions.canManageUsers, fetchSystemStatus, tab]);

  useEffect(() => {
    if (tab === 'backup') {
      void loadBackups();
    }
  }, [tab, loadBackups]);

  useEffect(() => {
    if (tab === 'logs') {
      void loadAuditLogs();
    }
  }, [tab, loadAuditLogs]);

  const displayedLogs = useMemo(() => {
    const base = serverLogs.length > 0 ? serverLogs : data.auditLogs;
    return base.filter((log) => {
      if (logActorFilter.trim()) {
        const q = logActorFilter.trim().toLowerCase();
        const hit =
          log.actorName.toLowerCase().includes(q) ||
          (log.actorUsername || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (logRoleFilter.trim()) {
        if (!(log.actorRole || '').toLowerCase().includes(logRoleFilter.trim().toLowerCase())) {
          return false;
        }
      }
      if (logResultFilter !== 'ALL') {
        const r = log.result === 'failed' ? 'failed' : 'success';
        if (r !== logResultFilter) return false;
      }
      if (logDeptFilter !== 'ALL') {
        const dep = (log.department || log.module || '').toLowerCase();
        if (!dep.includes(logDeptFilter.toLowerCase())) return false;
      }
      if (logActionFilter !== 'ALL') {
        const act = `${log.actionType || ''} ${log.action}`.toLowerCase();
        if (!act.includes(logActionFilter.toLowerCase())) return false;
      }
      if (logDateFrom && log.createdAt.slice(0, 10) < logDateFrom) return false;
      if (logDateTo && log.createdAt.slice(0, 10) > logDateTo) return false;
      if (logSearch.trim()) {
        const q = logSearch.trim().toLowerCase();
        const hay = `${log.action} ${log.detail} ${log.targetLabel || ''} ${log.targetId || ''} ${log.module}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    serverLogs,
    data.auditLogs,
    logActorFilter,
    logRoleFilter,
    logResultFilter,
    logDeptFilter,
    logActionFilter,
    logDateFrom,
    logDateTo,
    logSearch,
  ]);

  const auditStats = useMemo(
    () => computeAuditDashboardStats(serverLogs.length > 0 ? serverLogs : data.auditLogs),
    [serverLogs, data.auditLogs]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter((u) =>
      `${u.fullName} ${u.email} ${u.username || ''} ${u.department} ${u.title}`.toLowerCase().includes(q)
    );
  }, [data.users, userSearch]);

  const toggleMatrixCell = (mod: PermissionModuleKey, act: PermissionActionKey) => {
    setDraftMatrix((prev) => {
      const cur = prev[mod] || [];
      const next = cur.includes(act) ? cur.filter((a) => a !== act) : [...cur, act];
      return { ...prev, [mod]: next };
    });
  };

  const handleExportAuditLogsExcel = () => {
    if (!permissions.canExportAuditLogs) {
      showToast('error', 'Tài khoản của bạn không có quyền xuất báo cáo Excel nhật ký hoạt động.');
      return;
    }
    void recordAuditExport(displayedLogs.length);
    exportRowsToExcel(
      displayedLogs.map((l, idx) => ({
        STT: idx + 1,
        'Thời gian': new Date(l.createdAt).toLocaleString('vi-VN'),
        'Người thực hiện': l.actorName,
        'Tài khoản': l.actorUsername || '',
        'Vai trò': l.actorRole || '',
        'Bộ phận / Phân hệ': l.department || l.module,
        'Hành động': l.action,
        'Loại thao tác': l.actionType || '',
        'Đối tượng dữ liệu': l.targetLabel || l.targetId || '',
        'Kết quả': l.result === 'failed' ? 'Thất bại' : 'Thành công',
        'Trước thay đổi': l.beforeSummary || '',
        'Sau thay đổi': l.afterSummary || '',
        'Chi tiết': l.detail,
      })),
      'Lich_Su_Hoat_Dong',
      `Lich_Su_Hoat_Dong_Toan_Truong_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
    showToast('success', `Đã xuất ${displayedLogs.length} bản ghi lịch sử hoạt động ra Excel.`);
  };

  const handleDownloadBackup = () => {
    const content = exportBackupJson();
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EDU_HOAI_NHON_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', 'Đã tải xuống tệp sao lưu toàn bộ dữ liệu hệ thống (.json).');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = restoreBackupJson(text);
    if (!res.ok) {
      showToast('error', res.error || 'Không thể phục hồi dữ liệu.');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-800" />
            13. Quản trị Hệ thống, Phân quyền Đa vai trò & Sao lưu
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Cấp nhiều vai trò độc lập cho 1 cá nhân · Cấu hình Điểm trường & Năm học · Sao lưu/Phục hồi & Nhật ký
          </p>
        </div>

        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl text-xs">
          {[
            { id: 'rbac', label: 'Tài khoản & Đa vai trò (15 quyền)', icon: ShieldCheck },
            { id: 'campuses', label: 'Điểm trường & Năm học', icon: Building2 },
            { id: 'backup', label: 'Sao lưu & Phục hồi độc lập', icon: Database },
            { id: 'logs', label: `Lịch sử hoạt động toàn trường (${displayedLogs.length})`, icon: History },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 font-semibold rounded-lg cursor-pointer ${
                tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Multi-Role RBAC, Account Lock/Unlock & Granular 9x9 Permissions Matrix */}
      {tab === 'rbac' && (
        <div className="space-y-4">
          {permissions.canManageUsers && systemStatus && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Activity className="w-3.5 h-3.5 text-emerald-600" />
                  Trạng thái CSDL trung tâm
                </div>
                <div className="font-extrabold text-slate-900 mt-1">
                  Trực tuyến · v{systemStatus.dbVersion}
                </div>
                <div className="text-[10px] text-slate-500">
                  {systemStatus.sseClientsCount || 0} thiết bị đồng bộ SSE
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="text-[11px] text-slate-500">Phiên đang hoạt động</div>
                <div className="font-extrabold text-blue-800 text-lg font-mono-num mt-0.5">
                  {systemStatus.activeSessionsCount || 0}
                </div>
                <button
                  type="button"
                  onClick={() => setShowChangePasswordModal(true)}
                  className="text-[10px] font-bold text-blue-700 hover:underline cursor-pointer"
                >
                  Quản lý phiên & 2FA →
                </button>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="text-[11px] text-slate-500">Tài khoản bị khóa</div>
                <div className="font-extrabold text-rose-700 text-lg font-mono-num mt-0.5">
                  {systemStatus.lockedUsersCount || 0}
                </div>
                <div className="text-[10px] text-slate-500">Trên tổng {data.users.length} tài khoản</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="text-[11px] text-slate-500">Chuỗi toàn vẹn Nhật ký</div>
                <div
                  className={`font-extrabold mt-1 ${
                    systemStatus.auditChain?.valid ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {systemStatus.auditChain?.valid ? 'SHA-256 Hợp lệ' : 'Cảnh báo sai lệch'}
                </div>
                <div className="text-[10px] text-slate-500">
                  {systemStatus.auditChain?.checkedCount || 0} bản ghi đã kiểm tra
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="text-[11px] text-slate-500">Bảo vệ SUPER ADMIN</div>
                <div
                  className={`font-extrabold mt-1 ${
                    systemStatus.superAdminTwoFactorEnabled ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  2FA: {systemStatus.superAdminTwoFactorEnabled ? 'Đang bật' : 'Chưa bật'}
                </div>
                <div className="text-[10px] text-slate-500">
                  {systemStatus.backupOverdue ? 'Cảnh báo: Quá hạn sao lưu' : 'Sao lưu định kỳ ổn định'}
                </div>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>
                Quản lý tài khoản, khóa/mở khóa và <strong>phân quyền chi tiết theo từng tài khoản</strong> (chức vụ chuyên môn không tự động cấp quyền quản trị hệ thống).
              </span>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Tìm tài khoản, họ tên, đơn vị..."
                  className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Họ và tên / Tài khoản</th>
                    <th className="py-2.5 px-3 font-semibold">Đơn vị / Trạng thái</th>
                    <th className="py-2.5 px-3 font-semibold">Các vai trò & Quyền chi tiết</th>
                    <th className="py-2.5 px-3 font-semibold">Quyền Đảng bộ</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => {
                    const isEditing = editingUserId === u.uid;
                    const isLocked = u.status === 'inactive';
                    const customCount = Object.values(u.customPermissions || {}).reduce(
                      (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
                      0
                    );
                    return (
                      <tr key={u.uid} className={`hover:bg-slate-50 align-top ${isLocked ? 'bg-rose-50/30' : ''}`}>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <span>{u.fullName}</span>
                            {(u.uid === 'u-admin' || u.username === 'admin' || u.roles.includes('system_admin')) && (
                              <span className="rounded bg-blue-900 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                                SUPER ADMIN · TOÀN QUYỀN
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-blue-700">
                            TK: {u.uid === 'u-admin' || u.username === 'admin' ? 'admin' : u.email}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                          <div>{u.department}</div>
                          <span
                            className={`inline-block mt-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isLocked ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {isLocked ? 'Đang bị khóa' : 'Đang hoạt động'}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          {isEditing ? (
                            <div className="space-y-2.5 py-1">
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                {ALL_ROLES.map((rc) => (
                                  <label key={rc} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={draftRoles.includes(rc)}
                                      onChange={(e) => {
                                        setDraftRoles((prev) =>
                                          e.target.checked ? [...prev, rc] : prev.filter((r) => r !== rc)
                                        );
                                      }}
                                      className="accent-blue-800"
                                    />
                                    {ROLE_LABELS[rc]}
                                  </label>
                                ))}
                              </div>
                              <div>
                                <button
                                  type="button"
                                  onClick={() => setShowMatrixEditor((v) => !v)}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-800 hover:underline cursor-pointer"
                                >
                                  <Sliders className="w-3 h-3" />
                                  {showMatrixEditor
                                    ? 'Ẩn ma trận quyền chi tiết (9 phân hệ × 9 quyền)'
                                    : 'Tùy chỉnh quyền chi tiết theo phân hệ (9×9)'}
                                </button>
                                {showMatrixEditor && (
                                  <div className="mt-2 overflow-x-auto rounded-lg border border-blue-200 bg-blue-50/40 p-2">
                                    <table className="w-full text-[10px] border-collapse">
                                      <thead>
                                        <tr className="border-b border-blue-200 text-slate-600">
                                          <th className="py-1 pr-2 text-left">Phân hệ</th>
                                          {PERMISSION_ACTIONS.map((a) => (
                                            <th key={a.key} className="py-1 px-1 text-center">
                                              {a.label}
                                            </th>
                                          ))}
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-blue-100">
                                        {PERMISSION_MODULES.map((mod) => (
                                          <tr key={mod.key}>
                                            <td className="py-1 pr-2 font-bold text-slate-800 whitespace-nowrap">
                                              {mod.label}
                                            </td>
                                            {PERMISSION_ACTIONS.map((act) => (
                                              <td key={act.key} className="py-1 px-1 text-center">
                                                <input
                                                  type="checkbox"
                                                  aria-label={`${mod.label} - ${act.label}`}
                                                  checked={(draftMatrix[mod.key] || []).includes(act.key)}
                                                  onChange={() => toggleMatrixCell(mod.key, act.key)}
                                                  className="accent-blue-800"
                                                />
                                              </td>
                                            ))}
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="text-slate-700">
                              {u.roles.map((r) => ROLE_LABELS[r]).join(' · ')}
                              {customCount > 0 && (
                                <span className="ml-1.5 rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                                  +{customCount} quyền chi tiết
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {isEditing ? (
                            <label className="flex items-center gap-1.5 font-semibold text-rose-800 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draftParty}
                                onChange={(e) => setDraftParty(e.target.checked)}
                                className="accent-rose-700"
                              />
                              Truy cập Đảng bộ
                            </label>
                          ) : (
                            <span className={u.isPartyMember ? 'font-bold text-rose-700' : 'text-slate-400'}>
                              {u.isPartyMember ? 'Được phép (Đảng viên)' : 'Không truy cập'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {permissions.canManageUsers ? (
                            isEditing ? (
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await updateUserPermissionsMatrix(u.uid, {
                                      roles: draftRoles.length ? draftRoles : ['teacher'],
                                      customPermissions: draftMatrix,
                                      isPartyMember: draftParty,
                                    });
                                    if (res.ok) {
                                      setEditingUserId(null);
                                      setShowMatrixEditor(false);
                                    }
                                  }}
                                  className="px-3 py-1 bg-[#123675] text-white font-semibold rounded-md cursor-pointer"
                                >
                                  Lưu
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingUserId(null);
                                    setShowMatrixEditor(false);
                                  }}
                                  className="px-2.5 py-1 bg-slate-100 text-slate-600 font-semibold rounded-md cursor-pointer"
                                >
                                  Hủy
                                </button>
                              </div>
                            ) : (
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingUserId(u.uid);
                                    setDraftRoles([...u.roles]);
                                    setDraftParty(u.isPartyMember);
                                    setDraftMatrix({ ...(u.customPermissions || {}) });
                                    setShowMatrixEditor(false);
                                  }}
                                  className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold rounded-md cursor-pointer"
                                >
                                  Phân quyền
                                </button>
                                {authToken && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={lockingUserId === u.uid}
                                      onClick={async () => {
                                        setLockingUserId(u.uid);
                                        await setUserAccountStatus(
                                          u.uid,
                                          isLocked ? 'active' : 'inactive',
                                          isLocked ? 'Mở khóa bởi SUPER ADMIN' : 'Khóa bởi SUPER ADMIN'
                                        );
                                        setLockingUserId(null);
                                      }}
                                      title={isLocked ? 'Mở khóa tài khoản' : 'Khóa tài khoản & thu hồi phiên'}
                                      className={`inline-flex items-center gap-1 px-2 py-1 font-semibold rounded-md border cursor-pointer ${
                                        isLocked
                                          ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                                          : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                      }`}
                                    >
                                      {isLocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                                      {isLocked ? 'Mở khóa' : 'Khóa'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={resettingUserId === u.uid}
                                      onClick={async () => {
                                        setResettingUserId(u.uid);
                                        await adminResetUserPassword(u.uid, { resetToDefault: true });
                                        setResettingUserId(null);
                                      }}
                                      title="Khôi phục về mật khẩu mặc định (Hoainhon2026@)"
                                      className="inline-flex items-center gap-1 px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold rounded-md disabled:opacity-50 cursor-pointer"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      Đặt lại MK
                                    </button>
                                  </>
                                )}
                              </div>
                            )
                          ) : (
                            <span className="text-slate-400">Chỉ SUPER ADMIN</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Campuses & School Years */}
      {tab === 'campuses' && (
        <div className="grid lg:grid-cols-2 gap-5 text-xs">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-800" />
                Quản lý Điểm trường ({data.campuses.length} điểm · {data.classes.length} lớp)
              </h2>
              {(permissions.isAdmin || permissions.isLeadership) && (
                <button
                  type="button"
                  onClick={() => initializeOfficialStructure()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 font-semibold rounded-lg cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Khởi tạo chuẩn 3 điểm trường & 54 lớp (chống trùng)
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {data.campuses.map((c) => {
                const draft = campusEdits[c.id] || { name: c.name, address: c.address };
                const clsCount = data.classes.filter((cl) => cl.campusId === c.id).length;
                const stCount = data.students.filter((st) => st.campusId === c.id).length;
                const assetCount = data.assets.filter((as) => as.campusId === c.id).length;
                const hasLinked = clsCount > 0 || stCount > 0 || assetCount > 0;
                const isConfirmingDelete = deletingCampusId === c.id;
                const otherCampuses = data.campuses.filter((oc) => oc.id !== c.id);
                const canDelete = (permissions.isAdmin || permissions.isLeadership) && data.campuses.length > 1;

                return (
                  <div key={c.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-blue-800">{c.code}</span>
                        {c.isMain && (
                          <span className="px-1.5 py-0.5 bg-blue-100 text-blue-800 font-semibold rounded">
                            Điểm chính
                          </span>
                        )}
                      </div>
                      <span className="text-slate-500 font-mono-num">
                        {clsCount} lớp · {stCount} HS · {assetCount} tài sản
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        value={draft.name}
                        onChange={(e) =>
                          setCampusEdits((p) => ({ ...p, [c.id]: { ...draft, name: e.target.value } }))
                        }
                        aria-label={`Tên ${c.name}`}
                        className="flex-1 min-w-[140px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold"
                      />
                      <input
                        value={draft.address}
                        onChange={(e) =>
                          setCampusEdits((p) => ({ ...p, [c.id]: { ...draft, address: e.target.value } }))
                        }
                        aria-label={`Địa chỉ ${c.name}`}
                        className="flex-1 min-w-[150px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await updateCampusName(c.id, draft.name.trim() || c.name, draft.address.trim());
                          if (res.ok) {
                            setCampusEdits((p) => {
                              const next = { ...p };
                              delete next[c.id];
                              return next;
                            });
                          }
                        }}
                        className="px-3 py-1.5 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold rounded-lg cursor-pointer"
                      >
                        Lưu
                      </button>
                      <button
                        type="button"
                        disabled={!canDelete}
                        aria-label={`Xóa ${c.name}`}
                        title={
                          data.campuses.length <= 1
                            ? 'Không thể xóa điểm trường cuối cùng'
                            : `Xóa ${c.name}`
                        }
                        onClick={() => {
                          setDeletingCampusId(c.id);
                          const defaultTarget = otherCampuses.find((oc) => oc.isMain)?.id || otherCampuses[0]?.id || '';
                          setReassignTargetId(defaultTarget);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold rounded-lg disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Xóa
                      </button>
                    </div>

                    {isConfirmingDelete && (
                      <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-2.5">
                        <div className="flex items-start gap-2 text-rose-900">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold">Xác nhận xóa điểm trường “{c.name}”?</p>
                            {hasLinked ? (
                              <p className="text-[11px] text-rose-800 mt-0.5">
                                Điểm trường này hiện đang có {clsCount} lớp, {stCount} học sinh và {assetCount} tài sản. Vui lòng chọn điểm trường tiếp nhận để không mất dữ liệu:
                              </p>
                            ) : (
                              <p className="text-[11px] text-rose-800 mt-0.5">
                                Điểm trường này chưa có lớp, học sinh hay tài sản gắn kèm và có thể xóa ngay.
                              </p>
                            )}
                          </div>
                        </div>

                        {hasLinked && otherCampuses.length > 0 && (
                          <label className="block space-y-1">
                            <span className="text-[11px] font-semibold text-slate-700">
                              Chuyển dữ liệu sang điểm trường:
                            </span>
                            <select
                              aria-label={`Chọn điểm trường nhận dữ liệu khi xóa ${c.name}`}
                              value={reassignTargetId}
                              onChange={(e) => setReassignTargetId(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-white border border-rose-300 rounded-lg text-xs font-semibold text-slate-900"
                            >
                              {otherCampuses.map((oc) => (
                                <option key={oc.id} value={oc.id}>
                                  {oc.name} ({oc.address})
                                </option>
                              ))}
                            </select>
                          </label>
                        )}

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDeletingCampusId(null)}
                            className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold rounded-lg cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await deleteCampus(c.id, reassignTargetId || undefined);
                              if (res.ok) {
                                setDeletingCampusId(null);
                              }
                            }}
                            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-lg cursor-pointer"
                          >
                            Xác nhận xóa
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setCampusFormError('');
                if (!newCampusName.trim()) {
                  setCampusFormError('Vui lòng nhập tên điểm trường mới.');
                  return;
                }
                const nextNum = data.campuses.length + 1;
                const res = await addCampus({
                  code: `DT${nextNum}`,
                  name: newCampusName.trim(),
                  address: newCampusAddr.trim() || 'Phường Hoài Nhơn, Tỉnh Gia Lai',
                  isMain: false,
                });
                if (res.ok) {
                  setNewCampusName('');
                  setNewCampusAddr('');
                } else if (res.error) {
                  setCampusFormError(res.error);
                }
              }}
              className="pt-3 border-t border-slate-200 space-y-2"
            >
              <div className="text-xs font-bold text-slate-800">Thêm điểm trường mới</div>
              <div className="flex flex-wrap gap-2">
                <input
                  value={newCampusName}
                  onChange={(e) => {
                    setNewCampusName(e.target.value);
                    if (campusFormError) setCampusFormError('');
                  }}
                  aria-label="Tên điểm trường mới"
                  placeholder="Tên điểm trường mới (VD: Điểm trường số 4)..."
                  className="flex-1 min-w-[180px] px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  value={newCampusAddr}
                  onChange={(e) => setNewCampusAddr(e.target.value)}
                  aria-label="Địa chỉ điểm trường mới"
                  placeholder="Địa chỉ..."
                  className="flex-1 min-w-[160px] px-3 py-2 border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm điểm trường
                </button>
              </div>
              {campusFormError && (
                <p role="alert" className="text-[11px] font-semibold text-rose-600">
                  {campusFormError}
                </p>
              )}
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-800" />
              Quản lý Năm học (Lưu trữ xuyên suốt, không mất dữ liệu cũ)
            </h2>
            <div className="space-y-2">
              {data.schoolYears.map((sy) => (
                <div key={sy.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                  <div>
                    <div className="font-bold text-slate-900">Năm học {sy.label}</div>
                    <div className="text-[11px] font-mono-num text-slate-500">
                      {sy.startDate} → {sy.endDate}
                    </div>
                  </div>
                  <span className={sy.isCurrent ? 'font-bold text-emerald-700' : 'text-slate-500'}>
                    {sy.isCurrent ? 'Đang áp dụng' : 'Lưu trữ lịch sử'}
                  </span>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newYearLabel.trim()) return;
                await addSchoolYear(newYearLabel.trim(), newYearStart, newYearEnd);
              }}
              className="pt-3 border-t border-slate-200 grid sm:grid-cols-3 gap-2"
            >
              <input value={newYearLabel} onChange={(e) => setNewYearLabel(e.target.value)} placeholder="2027-2028" className="px-3 py-2 border border-slate-300 rounded-lg" />
              <input type="date" value={newYearStart} onChange={(e) => setNewYearStart(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" />
              <input type="date" value={newYearEnd} onChange={(e) => setNewYearEnd(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" />
              <button type="submit" className="sm:col-span-3 py-2 bg-[#123675] text-white font-semibold rounded-lg cursor-pointer">
                Tạo Năm học mới
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: Independent Backup, Restore & Realtime Sync Separation */}
      {tab === 'backup' && (
        <div className="space-y-5 text-xs">
          {/* Independent Server Backup Control Center */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-[#123675]" />
                  Hệ thống Sao lưu & Phục hồi Độc lập (Tách biệt hoàn toàn với Đồng bộ Realtime)
                </h2>
                <p className="text-slate-600 mt-1">
                  Sao lưu lưu trữ bản chụp độc lập tại kho sao lưu máy chủ (gồm toàn bộ Cơ sở dữ liệu + tệp đính kèm Storage + mã kiểm tra toàn vẹn SHA-256), giúp phục hồi ngay cả khi dữ liệu bị xóa nhầm hoặc ghi đè.
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadBackups()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${backupLoading ? 'animate-spin' : ''}`} />
                Làm mới
              </button>
            </div>

            {!permissions.canManageBackups ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                Chỉ Quản trị viên hệ thống và Hiệu trưởng được phép tạo, tải về hoặc phục hồi bản sao lưu độc lập.
              </div>
            ) : (
              <>
                {/* Overdue Backup Warning Banner */}
                {(!backupLastAt ||
                  Date.now() - new Date(backupLastAt).getTime() > 26 * 3600 * 1000 ||
                  backupLastStatus === 'failed') && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        Cảnh báo sao lưu định kỳ: {!backupLastAt ? 'Chưa có bản sao lưu độc lập nào' : backupLastStatus === 'failed' ? 'Bản sao lưu gần nhất bị lỗi' : 'Đã quá 26 giờ chưa có bản sao lưu mới'}
                      </div>
                      <p className="text-[11px] text-amber-900 mt-0.5">
                        Khuyến nghị nhấn <strong>Tạo bản sao lưu độc lập ngay</strong> để bảo vệ toàn bộ dữ liệu nhà trường trước mọi thao tác thay đổi lớn.
                      </p>
                    </div>
                  </div>
                )}

                {/* Status Summary + Manual Backup + Auto Schedule Settings */}
                <div className="grid lg:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="text-[11px] font-bold uppercase text-slate-500">
                      Trạng thái sao lưu gần nhất
                    </div>
                    <div className="font-bold text-slate-900">
                      {backupLastAt ? new Date(backupLastAt).toLocaleString('vi-VN') : 'Chưa có bản sao lưu trên máy chủ'}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          backupLastStatus === 'success'
                            ? 'bg-emerald-100 text-emerald-800'
                            : backupLastStatus === 'failed'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {backupLastStatus === 'success'
                          ? 'Thành công'
                          : backupLastStatus === 'failed'
                            ? 'Thất bại'
                            : backupLastStatus}
                      </span>
                      <span className="text-slate-500">· {backupSnapshots.length} phiên bản đang lưu</span>
                    </div>
                  </div>

                  {/* Manual Backup */}
                  <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2">
                    <div className="text-[11px] font-bold uppercase text-blue-900">
                      Sao lưu thủ công ngay
                    </div>
                    <input
                      type="text"
                      value={backupNote}
                      onChange={(e) => setBackupNote(e.target.value)}
                      placeholder="Ghi chú bản sao lưu (VD: Trước khi nhập điểm HK1)..."
                      className="w-full px-2.5 py-1.5 bg-white border border-blue-200 rounded-lg text-xs"
                    />
                    <button
                      type="button"
                      disabled={backupCreating}
                      onClick={async () => {
                        setBackupCreating(true);
                        const res = await createManualBackup(backupNote.trim() || undefined);
                        if (res.ok) {
                          setBackupNote('');
                          await loadBackups();
                        }
                        setBackupCreating(false);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white font-bold rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <Database className="w-3.5 h-3.5" />
                      {backupCreating ? 'Đang tạo bản sao lưu...' : 'Sao lưu ngay'}
                    </button>
                  </div>

                  {/* Auto Daily & Retention Policy */}
                  <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-2">
                    <div className="text-[11px] font-bold uppercase text-emerald-900">
                      Sao lưu tự động hằng ngày & Thời hạn lưu giữ
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={backupAutoDaily}
                        onChange={(e) => setBackupAutoDaily(e.target.checked)}
                        className="accent-emerald-700"
                      />
                      Bật tự động sao lưu hằng ngày
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-600">Lưu giữ (ngày):</span>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={backupRetentionDays}
                        onChange={(e) => setBackupRetentionDays(Number(e.target.value) || 30)}
                        className="w-20 px-2 py-1 bg-white border border-emerald-300 rounded-lg font-mono-num font-bold"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await updateBackupSettings({
                            retentionDays: backupRetentionDays,
                            autoDailyEnabled: backupAutoDaily,
                          });
                          await loadBackups();
                        }}
                        className="ml-auto px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg cursor-pointer"
                      >
                        Lưu chính sách
                      </button>
                    </div>
                  </div>
                </div>

                {/* Backup Snapshots Table */}
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3">Mã / Loại sao lưu</th>
                        <th className="py-2.5 px-3">Thời điểm</th>
                        <th className="py-2.5 px-3">Phạm vi dữ liệu & Tệp</th>
                        <th className="py-2.5 px-3">Kiểm tra toàn vẹn</th>
                        <th className="py-2.5 px-3 text-right">Phục hồi & Tải về</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {backupSnapshots.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-slate-500">
                            Chưa có phiên bản sao lưu độc lập trên máy chủ. Nhấn <strong>Sao lưu ngay</strong> để tạo bản chụp đầu tiên.
                          </td>
                        </tr>
                      ) : (
                        backupSnapshots.map((snap) => (
                          <tr key={snap.id} className="hover:bg-slate-50 align-top">
                            <td className="py-2.5 px-3">
                              <div className="font-mono-num font-bold text-slate-900">{snap.id}</div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    snap.type === 'auto_daily'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : snap.type === 'pre_restore'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-blue-100 text-blue-800'
                                  }`}
                                >
                                  {snap.type === 'auto_daily'
                                    ? 'Tự động hằng ngày'
                                    : snap.type === 'pre_restore'
                                      ? 'An toàn trước phục hồi'
                                      : 'Thủ công'}
                                </span>
                                <span className="text-[11px] text-slate-500">{snap.createdByName}</span>
                              </div>
                              {snap.note && <div className="text-[11px] text-slate-600 mt-0.5">{snap.note}</div>}
                            </td>
                            <td className="py-2.5 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                              {new Date(snap.createdAt).toLocaleString('vi-VN')}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">
                              <div>
                                {snap.counts.campuses} điểm · {snap.counts.classes} lớp · {snap.counts.students} HS · {snap.counts.staff} NS · {snap.counts.announcements} TB
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {Math.max(1, Math.round(snap.sizeBytes / 1024))} KB · {snap.attachmentsCount} tệp đính kèm
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="font-mono text-[10px] text-slate-600">
                                SHA-256: {snap.checksumSha256.slice(0, 14)}…
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                              <button
                                type="button"
                                onClick={async () => {
                                  const preview = await previewBackupRestore(snap.id);
                                  if (preview.ok && preview.snapshot && preview.currentCounts && preview.backupCounts) {
                                    setRestoreConfirmChecked(false);
                                    setRestorePreview({
                                      backupId: snap.id,
                                      integrityValid: Boolean(preview.integrityValid),
                                      snapshot: preview.snapshot,
                                      currentCounts: preview.currentCounts,
                                      backupCounts: preview.backupCounts,
                                      attachmentsRecoverable: preview.attachmentsRecoverable || 0,
                                    });
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-semibold rounded-md cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                Phục hồi thử & Khôi phục
                              </button>
                              {authToken && (
                                <a
                                  href={`/api/backups/${encodeURIComponent(snap.id)}/download?token=${encodeURIComponent(authToken)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-md"
                                >
                                  <Download className="w-3 h-3" />
                                  Tải
                                </a>
                              )}
                              {permissions.isAdmin && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await deleteBackupSnapshot(snap.id);
                                    if (res.ok) await loadBackups();
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold rounded-md cursor-pointer"
                                  title="Xóa phiên bản sao lưu (chỉ Quản trị viên)"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Local JSON Fallback + Realtime Sync Card */}
          <div className="grid md:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-800" />
                Sao lưu & Phục hồi thủ công ra tệp máy tính (.json)
              </h2>
              <p className="text-slate-600 leading-relaxed">
                Xuất tệp JSON dự phòng độc lập về máy tính quản trị để lưu trữ ngoại tuyến (USB / Google Drive nhà trường).
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold rounded-lg cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Xuất bản sao lưu (.json)
                </button>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-semibold rounded-lg cursor-pointer">
                  <Upload className="w-4 h-4" />
                  Phục hồi từ tệp JSON
                  <input type="file" accept=".json" onChange={handleRestoreFile} className="hidden" />
                </label>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <CloudUpload className="w-4 h-4 text-emerald-700" />
                Đồng bộ Dữ liệu Thời gian thực (Realtime Sync)
              </h2>
              <p className="text-slate-600 leading-relaxed">
                Trạng thái kết nối:{' '}
                <strong className={authToken || firebaseUser ? 'text-emerald-700' : 'text-amber-700'}>
                  {firebaseUser
                    ? `Đã kết nối Firebase Auth (${firebaseUser.email}) & Máy chủ trung tâm`
                    : authToken
                      ? `${syncLabel} — Đẩy realtime qua SSE giữa các thiết bị, tự thử lại khi mất mạng`
                      : 'Đang ở chế độ Xem trước cục bộ (Đăng nhập để đồng bộ máy chủ trung tâm)'}
                </strong>
              </p>
              <button
                type="button"
                onClick={syncSeedToFirestore}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg cursor-pointer"
              >
                <CloudUpload className="w-4 h-4" />
                Đồng bộ ngay với Cơ sở dữ liệu trung tâm
              </button>
            </div>
          </div>

          {/* Staging Dry-Run Preview & Confirmed Restore Modal */}
          {restorePreview && (
            <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
              <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-extrabold text-amber-950">
                      Phục hồi thử (Dry-Run Preview) — {restorePreview.backupId}
                    </h3>
                    <p className="text-[11px] text-amber-800">
                      Thời điểm chụp: {new Date(restorePreview.snapshot.createdAt).toLocaleString('vi-VN')} · Kiểm tra SHA-256:{' '}
                      <strong>{restorePreview.integrityValid ? 'Hợp lệ' : 'LỖI TOÀN VẸN'}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRestorePreview(null)}
                    className="p-1 rounded hover:bg-amber-100 text-amber-900 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-5 space-y-4 text-xs">
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3 text-left">Nhóm dữ liệu</th>
                          <th className="py-2 px-3 text-right">Hiện tại (Production)</th>
                          <th className="py-2 px-3 text-right">Sau khi phục hồi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono-num">
                        {[
                          ['Điểm trường', restorePreview.currentCounts.campuses, restorePreview.backupCounts.campuses],
                          ['Lớp học', restorePreview.currentCounts.classes, restorePreview.backupCounts.classes],
                          ['Học sinh', restorePreview.currentCounts.students, restorePreview.backupCounts.students],
                          ['Nhân sự', restorePreview.currentCounts.staff, restorePreview.backupCounts.staff],
                          ['Thông báo / Văn bản', restorePreview.currentCounts.announcements, restorePreview.backupCounts.announcements],
                          ['Báo hỏng CSVC', restorePreview.currentCounts.equipmentReports, restorePreview.backupCounts.equipmentReports],
                        ].map(([label, curVal, bakVal]) => (
                          <tr key={String(label)}>
                            <td className="py-1.5 px-3 font-sans font-semibold text-slate-800">{label}</td>
                            <td className="py-1.5 px-3 text-right text-slate-600">{curVal}</td>
                            <td className="py-1.5 px-3 text-right font-bold text-[#123675]">{bakVal}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Selective Group Restore Option (Section VIII.8) */}
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="font-bold text-slate-800">
                      Chọn phạm vi khôi phục dữ liệu (Toàn bộ hoặc theo nhóm):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {RESTORE_SCOPE_OPTIONS.map((sc) => {
                        const checked = restoreScopes.includes(sc.id);
                        return (
                          <label
                            key={sc.id}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                              checked
                                ? 'border-blue-600 bg-blue-50 text-blue-900'
                                : 'border-slate-300 bg-white text-slate-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                if (sc.id === 'all') {
                                  setRestoreScopes(['all']);
                                } else {
                                  setRestoreScopes((prev) => {
                                    const withoutAll: BackupRestoreScope[] = prev.filter((x) => x !== 'all');
                                    const next = withoutAll.includes(sc.id)
                                      ? withoutAll.filter((x) => x !== sc.id)
                                      : [...withoutAll, sc.id];
                                    return next.length > 0 ? next : ['all'];
                                  });
                                }
                              }}
                              className="accent-blue-700"
                            />
                            {sc.label}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 space-y-1">
                    <div>
                      <strong>Tệp đính kèm có thể phục hồi:</strong> {restorePreview.attachmentsRecoverable} tệp Storage.
                    </div>
                    <div>
                      <strong>Cơ chế an toàn quay lại (Rollback):</strong> Trước khi ghi đè dữ liệu hiện tại, hệ thống sẽ <strong>tự động tạo 01 bản sao lưu an toàn (pre_restore)</strong> để có thể quay lại ngay nếu cần.
                    </div>
                  </div>

                  <label className="flex items-start gap-2 cursor-pointer p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 font-semibold">
                    <input
                      type="checkbox"
                      checked={restoreConfirmChecked}
                      onChange={(e) => setRestoreConfirmChecked(e.target.checked)}
                      className="mt-0.5 accent-rose-600"
                    />
                    <span>
                      Tôi đã kiểm tra phạm vi phục hồi thử ở trên và xác nhận phục hồi dữ liệu về bản chụp {restorePreview.backupId}.
                    </span>
                  </label>
                </div>
                <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRestorePreview(null)}
                    className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    disabled={!restoreConfirmChecked || !restorePreview.integrityValid || isRestoring}
                    onClick={async () => {
                      setIsRestoring(true);
                      const res = await executeBackupRestore(restorePreview.backupId, restoreScopes);
                      setIsRestoring(false);
                      if (res.ok) {
                        setRestorePreview(null);
                        setRestoreScopes(['all']);
                        await loadBackups();
                      }
                    }}
                    className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg disabled:opacity-40 cursor-pointer"
                  >
                    {isRestoring ? 'Đang phục hồi...' : 'Xác nhận phục hồi chính thức'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: LỊCH SỬ HOẠT ĐỘNG TOÀN TRƯỜNG — Immutable Audit Log */}
      {tab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden space-y-0">
          <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <History className="w-4 h-4 text-[#123675]" />
                  LỊCH SỬ HOẠT ĐỘNG TOÀN TRƯỜNG (AUDIT LOG BẤT BIẾN)
                </h2>
                <p className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-1.5">
                  <Lock className="w-3 h-3 text-emerald-700 shrink-0" />
                  Ghi nhận tự động từ Backend (append-only, chuỗi mã băm SHA-256 chống sửa đổi). Không ai được sửa/xóa nhật ký.
                  {auditIntegrity && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        auditIntegrity.valid
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {auditIntegrity.valid
                        ? `Toàn vẹn SHA-256: Hợp lệ (${auditIntegrity.checkedCount} dòng)`
                        : `Cảnh báo sai lệch chuỗi băm tại ${auditIntegrity.brokenAtId}`}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadAuditLogs()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${logsLoading ? 'animate-spin' : ''}`} />
                  Tải mới nhất
                </button>
                {permissions.canExportAuditLogs && (
                  <button
                    type="button"
                    onClick={handleExportAuditLogsExcel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Xuất báo cáo Excel ({displayedLogs.length})
                  </button>
                )}
              </div>
            </div>

            {!permissions.canViewAuditLogs ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Bạn không có quyền truy cập lịch sử hoạt động toàn trường.
              </div>
            ) : (
              <>
                {/* 6-Card Activity Dashboard KPIs (Section VI.3) */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                  <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                    <div className="text-[10px] text-slate-500">Tổng hoạt động</div>
                    <div className="text-lg font-extrabold font-mono-num text-slate-900">{auditStats.total}</div>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                    <div className="text-[10px] text-slate-500">Hoạt động trong ngày</div>
                    <div className="text-lg font-extrabold font-mono-num text-blue-800">{auditStats.todayCount}</div>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                    <div className="text-[10px] text-slate-500">Đăng nhập TC / Thất bại</div>
                    <div className="text-lg font-extrabold font-mono-num text-emerald-700">
                      {auditStats.loginSuccessCount}{' '}
                      <span className="text-xs text-rose-700">/ {auditStats.loginFailedCount}</span>
                    </div>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                    <div className="text-[10px] text-slate-500">Lượt chỉnh sửa</div>
                    <div className="text-lg font-extrabold font-mono-num text-amber-700">{auditStats.editCount}</div>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                    <div className="text-[10px] text-slate-500">Lượt xóa / thu hồi</div>
                    <div className="text-lg font-extrabold font-mono-num text-rose-700">{auditStats.deleteCount}</div>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                    <div className="text-[10px] text-slate-500">Thao tác quản trị</div>
                    <div className="text-lg font-extrabold font-mono-num text-purple-800">
                      {auditStats.adminActionsCount}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-2 text-xs">
                  <div className="relative lg:col-span-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder="Tìm tên văn bản, đối tượng dữ liệu..."
                      className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <input
                    type="text"
                    value={logActorFilter}
                    onChange={(e) => setLogActorFilter(e.target.value)}
                    placeholder="Người thực hiện..."
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    value={logRoleFilter}
                    onChange={(e) => setLogRoleFilter(e.target.value)}
                    placeholder="Lọc theo vai trò..."
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                  />
                  <select
                    aria-label="Lọc theo bộ phận"
                    value={logDeptFilter}
                    onChange={(e) => setLogDeptFilter(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="ALL">Tất cả phân hệ</option>
                    <option value="Xác thực">Xác thực / Đăng nhập</option>
                    <option value="Thông báo">Thông báo & Văn bản</option>
                    <option value="Đảng bộ">Đảng bộ</option>
                    <option value="Nhân sự">Nhân sự</option>
                    <option value="Lớp">Lớp & Học sinh</option>
                    <option value="Cơ sở vật chất">Cơ sở vật chất</option>
                    <option value="Sao lưu">Sao lưu & Phục hồi</option>
                    <option value="Quản trị">Quản trị & Phân quyền</option>
                  </select>
                  <select
                    aria-label="Lọc theo kết quả"
                    value={logResultFilter}
                    onChange={(e) => setLogResultFilter(e.target.value as 'ALL' | 'success' | 'failed')}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="ALL">Mọi kết quả</option>
                    <option value="success">Thành công</option>
                    <option value="failed">Thất bại</option>
                  </select>
                  <select
                    aria-label="Lọc theo loại thao tác"
                    value={logActionFilter}
                    onChange={(e) => setLogActionFilter(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="ALL">Tất cả thao tác</option>
                    <option value="login">Đăng nhập / Đăng xuất</option>
                    <option value="announcement">Thông báo / Văn bản</option>
                    <option value="party">Đảng bộ / Chi bộ</option>
                    <option value="student">Học sinh / Lớp học</option>
                    <option value="equipment">CSVC / Báo hỏng</option>
                    <option value="backup">Sao lưu / Phục hồi</option>
                    <option value="role">Phân quyền / Khóa TK</option>
                  </select>
                  <div className="flex items-center gap-1">
                    <input
                      type="date"
                      aria-label="Từ ngày"
                      value={logDateFrom}
                      onChange={(e) => setLogDateFrom(e.target.value)}
                      className="w-1/2 px-1.5 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px]"
                    />
                    <input
                      type="date"
                      aria-label="Đến ngày"
                      value={logDateTo}
                      onChange={(e) => setLogDateTo(e.target.value)}
                      className="w-1/2 px-1.5 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px]"
                    />
                  </div>
                </div>
              </>
            )}
          </div>

          {permissions.canViewAuditLogs && (
            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-4">Thời gian</th>
                    <th className="py-2.5 px-3">Người thực hiện / Vai trò</th>
                    <th className="py-2.5 px-3">Bộ phận</th>
                    <th className="py-2.5 px-3">Hành động & Đối tượng</th>
                    <th className="py-2.5 px-3">Kết quả</th>
                    <th className="py-2.5 px-4 text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        Không có bản ghi lịch sử nào phù hợp với bộ lọc hiện tại.
                      </td>
                    </tr>
                  ) : (
                    displayedLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50 align-top">
                        <td className="py-2.5 px-4 font-mono-num text-slate-500 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString('vi-VN')}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{log.actorName}</div>
                          <div className="text-[10px] text-slate-500">
                            {log.actorUsername || ''} {log.actorRole ? `· ${log.actorRole}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-blue-800 font-semibold whitespace-nowrap">
                          {log.department || log.module}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{log.action}</div>
                          <div className="text-[11px] text-slate-600 line-clamp-2">
                            {log.targetLabel ? `[${log.targetLabel}] ` : ''}
                            {log.detail}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              log.result === 'failed'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {log.result === 'failed' ? 'Thất bại' : 'Thành công'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedLogDetail(log)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-800 rounded-md font-semibold cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            Xem
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Audit Log Detail Modal */}
          {selectedLogDetail && (
            <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
              <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-slate-900">Chi tiết thao tác nhật ký</h3>
                  <button
                    type="button"
                    onClick={() => setSelectedLogDetail(null)}
                    className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-5 space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-slate-500">Người thực hiện:</span>
                      <div className="font-bold text-slate-900">{selectedLogDetail.actorName}</div>
                    </div>
                    <div>
                      <span className="text-slate-500">Tài khoản / Vai trò:</span>
                      <div className="font-semibold text-slate-800">
                        {selectedLogDetail.actorUsername || '—'} · {selectedLogDetail.actorRole || '—'}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Thời gian:</span>
                      <div className="font-mono-num text-slate-800">
                        {new Date(selectedLogDetail.createdAt).toLocaleString('vi-VN')}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Kết quả:</span>
                      <div className="font-bold text-emerald-700">
                        {selectedLogDetail.result === 'failed' ? 'Thất bại' : 'Thành công'}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Bộ phận / Phân hệ:</span>
                      <div className="font-semibold text-blue-800">
                        {selectedLogDetail.department || selectedLogDetail.module}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Mã tham chiếu đối tượng:</span>
                      <div className="font-mono-num text-slate-700">
                        {selectedLogDetail.targetId || selectedLogDetail.id}
                      </div>
                    </div>
                    {selectedLogDetail.sessionId && (
                      <div>
                        <span className="text-slate-500">Mã phiên đăng nhập:</span>
                        <div className="font-mono text-[11px] text-slate-700">{selectedLogDetail.sessionId}</div>
                      </div>
                    )}
                    {selectedLogDetail.ipAddress && (
                      <div>
                        <span className="text-slate-500">Địa chỉ IP / Thiết bị:</span>
                        <div className="font-mono text-[11px] text-slate-700 truncate">
                          {selectedLogDetail.ipAddress}
                        </div>
                      </div>
                    )}
                    {selectedLogDetail.entryHash && (
                      <div className="col-span-2">
                        <span className="text-slate-500">Mã băm toàn vẹn (SHA-256):</span>
                        <div className="font-mono text-[10px] text-emerald-800 break-all">
                          {selectedLogDetail.entryHash}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="pt-2 border-t border-slate-100">
                    <span className="text-slate-500">Hành động:</span>
                    <div className="font-bold text-slate-900">{selectedLogDetail.action}</div>
                  </div>
                  <div>
                    <span className="text-slate-500">Chi tiết:</span>
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 mt-1">
                      {selectedLogDetail.detail}
                    </div>
                  </div>
                  {(selectedLogDetail.beforeSummary || selectedLogDetail.afterSummary) && (
                    <div className="grid sm:grid-cols-2 gap-2 pt-1">
                      <div className="p-2.5 bg-amber-50/60 border border-amber-200 rounded-lg">
                        <div className="text-[10px] font-bold text-amber-800 uppercase">Trước thay đổi</div>
                        <div className="text-slate-700 mt-0.5">{selectedLogDetail.beforeSummary || '—'}</div>
                      </div>
                      <div className="p-2.5 bg-emerald-50/60 border border-emerald-200 rounded-lg">
                        <div className="text-[10px] font-bold text-emerald-800 uppercase">Sau thay đổi</div>
                        <div className="text-slate-700 mt-0.5">{selectedLogDetail.afterSummary || '—'}</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
