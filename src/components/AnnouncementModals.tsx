import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  CheckCircle2,
  FileText,
  Sparkles,
  Upload,
  ExternalLink,
  Download,
  Printer,
  BellRing,
  History,
  AlertTriangle,
  Search,
  Edit3,
  Loader2,
  Paperclip,
  Trash2,
  RefreshCw,
  Eye,
  Users,
  CheckSquare,
  Square,
  FolderArchive,
  Send,
  Calendar,
  Building2,
} from 'lucide-react';
import type {
  AiDocumentAnalysisResult,
  Announcement,
  AnnouncementAttachment,
  AnnouncementCategory,
  ArchiveEntrySummary,
  PriorityLevel,
} from '../types/school';
import { useSchool } from '../context/SchoolContext';
import {
  computeAnnouncementReadStats,
  formatFileSize,
  formatStructuredNotification,
  isSafeExternalUrl,
  PARTY_ROLES,
} from '../utils/schoolLogic';
import { exportRowsToExcel, printOfficialSchoolReport } from '../utils/exportUtils';

export const CATEGORY_META: Record<
  AnnouncementCategory,
  { label: string; shortLabel: string; color: string; bg: string; border: string; bar: string }
> = {
  professional: {
    label: 'THÔNG BÁO CHUYÊN MÔN',
    shortLabel: 'Chuyên môn',
    color: 'text-blue-800',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    bar: 'bg-blue-600',
  },
  party: {
    label: 'THÔNG BÁO ĐẢNG',
    shortLabel: 'Đảng bộ',
    color: 'text-rose-800',
    bg: 'bg-rose-50',
    border: 'border-rose-200',
    bar: 'bg-rose-600',
  },
  school: {
    label: 'THÔNG BÁO NHÀ TRƯỜNG',
    shortLabel: 'Nhà trường',
    color: 'text-emerald-800',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    bar: 'bg-emerald-600',
  },
  union: {
    label: 'CÔNG ĐOÀN / ĐOÀN THỂ',
    shortLabel: 'Công đoàn/Đoàn thể',
    color: 'text-purple-800',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    bar: 'bg-purple-600',
  },
  directive: {
    label: 'VĂN BẢN CẤP TRÊN',
    shortLabel: 'Văn bản cấp trên',
    color: 'text-amber-800',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    bar: 'bg-amber-500',
  },
};

export function AnnouncementDetailModal({
  announcement,
  onClose,
  onOpenStats,
}: {
  announcement: Announcement;
  onClose: () => void;
  onOpenStats: (ann: Announcement, tab: 'read' | 'unread') => void;
}) {
  const {
    currentUser,
    permissions,
    data,
    getProtectedFileUrl,
    confirmReadAnnouncement,
    markAnnouncementReadOnOpen,
    approveAnnouncement,
    recallAnnouncement,
    deleteAnnouncement,
    updateAnnouncementVersion,
  } = useSchool();
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);

  // Section IX: Automatically mark read for the authenticated recipient when opening announcement content
  useEffect(() => {
    if (currentUser && announcement.status === 'published' && announcement.recipientUserIds.includes(currentUser.uid)) {
      void markAnnouncementReadOnOpen(announcement.id);
    }
  }, [announcement.id, announcement.status, announcement.recipientUserIds, currentUser, markAnnouncementReadOnOpen]);
  const [showVersionEdit, setShowVersionEdit] = useState(false);
  const [editTitle, setEditTitle] = useState(announcement.title);
  const [editSummary, setEditSummary] = useState(announcement.summary);
  const [editContent, setEditContent] = useState(announcement.content);
  const [changeNote, setChangeNote] = useState('');

  const stats = useMemo(
    () => computeAnnouncementReadStats(announcement, data.users, data.readReceipts),
    [announcement, data.users, data.readReceipts]
  );

  const myReceipt = useMemo(
    () =>
      data.readReceipts.find(
        (r) =>
          r.announcementId === announcement.id &&
          r.announcementVersion === announcement.version &&
          r.userId === currentUser?.uid
      ),
    [data.readReceipts, announcement.id, announcement.version, currentUser?.uid]
  );

  const isRecipient = Boolean(currentUser && announcement.recipientUserIds.includes(currentUser.uid));
  const canEdit = permissions.canPublishCategory(announcement.category);
  const meta = CATEGORY_META[announcement.category];

  const handleConfirmRead = async () => {
    setSubmitting(true);
    try {
      await confirmReadAnnouncement(announcement.id, checked);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublishNewVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim() || !editContent.trim()) return;
    await updateAnnouncementVersion(announcement.id, {
      title: editTitle.trim(),
      summary: editSummary.trim(),
      content: editContent.trim(),
      changeNote: changeNote.trim() || 'Cập nhật nội dung quan trọng',
    });
    setShowVersionEdit(false);
    setChecked(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ann-modal-title"
    >
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className={`font-bold ${meta.color}`}>{meta.label}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num font-semibold text-slate-700">{announcement.code}</span>
              <span aria-hidden="true">·</span>
              <span>Phiên bản v{announcement.version}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-semibold ${
                  announcement.priority === 'Khẩn'
                    ? 'text-rose-700'
                    : announcement.priority === 'Cao'
                      ? 'text-amber-700'
                      : 'text-slate-600'
                }`}
              >
                Ưu tiên: {announcement.priority}
              </span>
            </div>
            <h2 id="ann-modal-title" className="mt-1.5 text-lg font-bold text-slate-900 leading-snug">
              {announcement.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết thông báo"
            className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Approval / Recall / Delete Governance Bar (Section VIII & IX) */}
          {(announcement.status === 'pending_approval' || announcement.status === 'rejected' || announcement.status === 'recalled' || permissions.canApproveAnnouncement) && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-indigo-900">Trạng thái phê duyệt & phát hành: </span>
                  <span className="font-extrabold uppercase text-blue-800">
                    {announcement.status === 'pending_approval'
                      ? 'Chờ phê duyệt'
                      : announcement.status === 'rejected'
                        ? 'Đã từ chối duyệt'
                        : announcement.status === 'recalled'
                          ? 'Đã thu hồi'
                          : 'Đã phê duyệt & phát hành'}
                  </span>
                  {announcement.approvedBy && (
                    <span className="text-slate-600"> · Người duyệt: <strong>{announcement.approvedBy}</strong></span>
                  )}
                  {announcement.rejectionReason && (
                    <p className="text-rose-700 font-semibold mt-1">Lý do từ chối: {announcement.rejectionReason}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {announcement.status === 'pending_approval' && permissions.canApproveAnnouncement && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          await approveAnnouncement(announcement.id, 'approve');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                      >
                        Duyệt & Phát hành
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowRejectBox((v) => !v)}
                        className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-300 text-rose-700 font-bold hover:bg-rose-100 cursor-pointer"
                      >
                        Từ chối duyệt
                      </button>
                    </>
                  )}
                  {announcement.status === 'published' && (permissions.isLeadership || permissions.canApproveAnnouncement) && (
                    <button
                      type="button"
                      onClick={async () => {
                        await recallAnnouncement(announcement.id);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 font-bold hover:bg-amber-100 cursor-pointer"
                    >
                      Thu hồi thông báo
                    </button>
                  )}
                  {permissions.canDeleteRecords && announcement.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteAnnouncement(announcement.id);
                        onClose();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-bold hover:bg-rose-100 cursor-pointer"
                    >
                      Xóa văn bản
                    </button>
                  )}
                </div>
              </div>

              {showRejectBox && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-indigo-200">
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Nhập lý do từ chối duyệt văn bản..."
                    className="flex-1 min-w-[200px] px-3 py-1.5 bg-white border border-rose-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await approveAnnouncement(announcement.id, 'reject', { rejectionReason: rejectReason });
                      setShowRejectBox(false);
                      setRejectReason('');
                    }}
                    className="px-3 py-1.5 bg-rose-600 text-white font-bold rounded-lg cursor-pointer"
                  >
                    Xác nhận từ chối
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Metadata grid */}
          <div className="grid sm:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div>
              <span className="text-slate-500">Người đăng / Bộ phận:</span>{' '}
              <strong className="text-slate-900">
                {announcement.authorName} ({announcement.authorDepartment})
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Thời gian đăng:</span>{' '}
              <strong className="text-slate-900 font-mono-num">
                {new Date(announcement.createdAt).toLocaleString('vi-VN')}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Số văn bản / Cơ quan:</span>{' '}
              <strong className="text-slate-900">
                {announcement.documentNumber || 'Chưa có số hiệu'} — {announcement.issuingAgency || 'Nhà trường'}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Thời hạn thực hiện / xác nhận:</span>{' '}
              <strong className="text-rose-700 font-mono-num">
                {announcement.confirmDeadline
                  ? announcement.confirmDeadline.split('-').reverse().join('/')
                  : 'Chưa quy định thời hạn'}
              </strong>
            </div>
          </div>

          {/* Attached Official File (access-controlled download & preview) */}
          {announcement.attachment && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                  <Paperclip className="w-4 h-4" />
                </div>
                <div className="min-w-0 text-xs">
                  <div className="font-bold text-slate-900 truncate">
                    Tệp công văn đính kèm: {announcement.attachment.fileName}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Dung lượng: <strong>{formatFileSize(announcement.attachment.sizeBytes)}</strong> · Tải lên lúc{' '}
                    {new Date(announcement.attachment.uploadedAt).toLocaleString('vi-VN')}
                  </div>
                  {announcement.attachment.extractedFiles && announcement.attachment.extractedFiles.length > 0 && (
                    <div className="mt-1 text-[11px] text-blue-800">
                      Tệp bên trong gói nén ({announcement.attachment.extractedFiles.length}):{' '}
                      {announcement.attachment.extractedFiles.slice(0, 5).join(', ')}
                      {announcement.attachment.extractedFiles.length > 5 ? '...' : ''}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={getProtectedFileUrl(`${announcement.attachment.url}?preview=1`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-50"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Xem tệp
                </a>
                <a
                  href={getProtectedFileUrl(announcement.attachment.url)}
                  download={announcement.attachment.fileName}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0b6be0] px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải về
                </a>
              </div>
            </div>
          )}

          {/* Assigned Personnel List */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="font-bold text-slate-700 inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-blue-700" />
                Danh sách người cần thực hiện ({stats.totalRecipients} nhân sự)
              </span>
              <span className="text-[11px] text-slate-500">{announcement.targetScope}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(announcement.assigneeNames && announcement.assigneeNames.length > 0
                ? announcement.assigneeNames
                : [...stats.readUsers.map((u) => u.fullName), ...stats.unreadUsers.map((u) => u.fullName)]
              )
                .slice(0, 14)
                .map((name, idx) => (
                  <span
                    key={`${name}-${idx}`}
                    className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700"
                  >
                    {name}
                  </span>
                ))}
              {stats.totalRecipients > 14 && (
                <button
                  type="button"
                  onClick={() => onOpenStats(announcement, 'unread')}
                  className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                >
                  +{stats.totalRecipients - 14} người khác
                </button>
              )}
            </div>
          </div>

          {/* Summary & Action Requirements */}
          <div>
            <h3 className="text-xs font-bold text-slate-500 mb-1.5">Nội dung tóm tắt từ AI / Thông báo</h3>
            <div className="text-sm text-slate-800 whitespace-pre-line leading-relaxed bg-blue-50/50 border border-blue-100 rounded-xl p-3.5">
              {announcement.summary}
            </div>
          </div>

          {announcement.actionRequirements && (
            <div>
              <h3 className="text-xs font-bold text-slate-500 mb-1.5">Nhiệm vụ cần thực hiện</h3>
              <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed bg-amber-50/60 border border-amber-200 rounded-xl p-3.5">
                {announcement.actionRequirements}
              </p>
            </div>
          )}

          {announcement.importantNotes && (
            <div>
              <h3 className="text-xs font-bold text-slate-500 mb-1.5">Lưu ý quan trọng</h3>
              <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed bg-rose-50/60 border border-rose-200 rounded-xl p-3.5">
                {announcement.importantNotes}
              </p>
            </div>
          )}

          {/* Full content */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-xs font-bold text-slate-500">Nội dung đầy đủ thông báo</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowOriginal((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  {showOriginal ? 'Ẩn văn bản gốc' : 'XEM VĂN BẢN GỐC'}
                </button>
                {announcement.sourceUrl && isSafeExternalUrl(announcement.sourceUrl) && (
                  <a
                    href={announcement.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Mở nguồn
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
            <div className="text-sm text-slate-800 whitespace-pre-line leading-relaxed border border-slate-200 rounded-xl p-4 bg-white">
              {announcement.content}
            </div>
            {showOriginal && (
              <div className="mt-2 p-3.5 bg-slate-900 text-slate-100 rounded-xl text-xs space-y-1">
                <div className="font-semibold text-amber-300">
                  Văn bản gốc lưu trữ (nguyên bản không chỉnh sửa):
                </div>
                <div>Tệp đính kèm: {announcement.sourceFileName || `${announcement.code}_ban_goc.pdf`}</div>
                <div>
                  Số hiệu: {announcement.documentNumber || 'Chưa gắn số'} · Cơ quan ban hành:{' '}
                  {announcement.issuingAgency || announcement.authorDepartment}
                </div>
                <div className="pt-1 text-slate-300 whitespace-pre-line">{announcement.content}</div>
              </div>
            )}
          </div>

          {/* Mandatory Read Confirmation Box (Section 2.7) */}
          <div className="border-2 border-blue-200 bg-blue-50/40 rounded-xl p-4">
            <h3 className="text-sm font-bold text-slate-900">
              Xác nhận đã đọc thông báo (Phiên bản v{announcement.version})
            </h3>
            {myReceipt ? (
              <div className="mt-2.5 flex items-center gap-2.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <strong>Bạn đã xác nhận đọc thông báo này</strong> lúc{' '}
                  <span className="font-mono-num">
                    {new Date(myReceipt.confirmedAt).toLocaleString('vi-VN')}
                  </span>{' '}
                  ({myReceipt.fullName} – {myReceipt.department}).
                </div>
              </div>
            ) : isRecipient ? (
              <div className="mt-3 space-y-3">
                <p className="text-xs text-slate-600">
                  Quy tắc: Mở xem thông báo chưa được tính là đã đọc. Vui lòng đọc kỹ toàn bộ nội dung
                  và tự tích xác nhận cho tài khoản <strong>{currentUser?.fullName}</strong>.
                </p>
                <label className="flex items-center gap-3 p-3 bg-white border border-slate-300 rounded-lg cursor-pointer hover:border-blue-500">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => setChecked(e.target.checked)}
                    className="w-5 h-5 accent-blue-800 rounded"
                  />
                  <span className="text-sm font-bold text-slate-900">
                    TÔI ĐÃ ĐỌC THÔNG BÁO NÀY
                  </span>
                </label>
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs text-slate-500">
                    Hệ thống lưu tự động thời gian thực và mã tài khoản xác nhận.
                  </span>
                  <button
                    type="button"
                    disabled={!checked || submitting}
                    onClick={handleConfirmRead}
                    className="px-5 py-2.5 bg-[#123675] hover:bg-[#0d2a5c] disabled:bg-slate-300 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    {submitting ? 'Đang ghi nhận...' : 'Gửi xác nhận đã đọc'}
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-600">
                Tài khoản của bạn đang xem với quyền quản lý/giám sát, không thuộc danh sách nhận bắt buộc.
              </p>
            )}
          </div>

          {/* Live Read Statistics Bar */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Tổng người nhận: <strong className="font-mono-num text-slate-900">{stats.totalRecipients}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onOpenStats(announcement, 'read')}
                  className="text-emerald-700 font-bold hover:underline cursor-pointer"
                >
                  Đã đọc: <span className="font-mono-num">{stats.readCount}</span> ({stats.readPercent}%)
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStats(announcement, 'unread')}
                  className="text-rose-700 font-bold hover:underline cursor-pointer"
                >
                  Chưa đọc: <span className="font-mono-num">{stats.unreadCount}</span> ({stats.unreadPercent}%)
                </button>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setShowVersionEdit((v) => !v)}
                  className="inline-flex items-center gap-1 text-blue-800 font-semibold hover:underline cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Cập nhật phiên bản mới (v{announcement.version + 1})
                </button>
              )}
            </div>
            <div className="mt-2.5 h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full ${meta.bar} transition-all`}
                style={{ width: `${stats.readPercent}%` }}
              />
            </div>

            {/* Distribution history */}
            {announcement.distributionHistory && announcement.distributionHistory.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-100">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5">
                  <Send className="w-3.5 h-3.5" />
                  Nhật ký phân phối công văn
                </div>
                <ul className="space-y-1 text-xs text-slate-500">
                  {announcement.distributionHistory.map((dist) => (
                    <li key={dist.id}>
                      <strong className="text-slate-700">{dist.actorName}</strong> ·{' '}
                      {new Date(dist.timestamp).toLocaleString('vi-VN')} · Gửi tới{' '}
                      <strong>{dist.recipientCount}</strong> nhân sự{dist.note ? ` — ${dist.note}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Version history */}
            {announcement.versions.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-100">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5">
                  <History className="w-3.5 h-3.5" />
                  Lịch sử phiên bản (không xóa lịch sử đọc cũ)
                </div>
                <ul className="space-y-1 text-xs text-slate-500">
                  {announcement.versions.map((ver) => (
                    <li key={ver.version}>
                      <strong className="text-slate-700">v{ver.version}</strong> ·{' '}
                      {new Date(ver.updatedAt).toLocaleString('vi-VN')} · {ver.updatedBy} — {ver.changeNote}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Update version form */}
            {showVersionEdit && (
              <form onSubmit={handlePublishNewVersion} className="mt-4 pt-4 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                  Khi phát hành phiên bản v{announcement.version + 1}, lịch sử đọc phiên bản v{announcement.version} được lưu giữ nguyên vẹn và toàn bộ người nhận sẽ nhận yêu cầu xác nhận lại.
                </div>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  placeholder="Tiêu đề cập nhật"
                  required
                />
                <textarea
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  placeholder="Tóm tắt cập nhật"
                />
                <textarea
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  rows={4}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  placeholder="Nội dung chi tiết phiên bản mới"
                  required
                />
                <input
                  type="text"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  placeholder="Ghi chú lý do điều chỉnh phiên bản mới..."
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowVersionEdit(false)}
                    className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
                  >
                    Phát hành phiên bản v{announcement.version + 1}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReadStatsModal({
  announcement,
  initialTab,
  onClose,
}: {
  announcement: Announcement;
  initialTab: 'read' | 'unread';
  onClose: () => void;
}) {
  const { data, permissions, selectedSchoolYear, sendAnnouncementReminder } = useSchool();
  const [tab, setTab] = useState<'read' | 'unread'>(initialTab);
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [reminderNote, setReminderNote] = useState('');

  const stats = useMemo(
    () => computeAnnouncementReadStats(announcement, data.users, data.readReceipts),
    [announcement, data.users, data.readReceipts]
  );

  const departments = useMemo(
    () => Array.from(new Set(data.users.map((u) => u.department))).sort(),
    [data.users]
  );

  const filteredRead = stats.readUsers.filter(
    (u) =>
      (deptFilter === 'ALL' || u.department === deptFilter) &&
      (!search || u.fullName.toLowerCase().includes(search.toLowerCase()))
  );
  const filteredUnread = stats.unreadUsers.filter(
    (u) =>
      (deptFilter === 'ALL' || u.department === deptFilter) &&
      (!search || u.fullName.toLowerCase().includes(search.toLowerCase()))
  );

  const handleExportExcel = () => {
    if (tab === 'read') {
      exportRowsToExcel(
        filteredRead.map((u, idx) => ({
          STT: idx + 1,
          'Họ và tên': u.fullName,
          'Bộ phận / Tổ': u.department,
          'Chức vụ': u.title,
          'Thời gian xác nhận đọc': new Date(u.confirmedAt).toLocaleString('vi-VN'),
          'Trạng thái': 'Đã đọc',
        })),
        'Da_Doc',
        `Danh_sach_da_doc_${announcement.code}_v${announcement.version}.xlsx`
      );
    } else {
      exportRowsToExcel(
        filteredUnread.map((u, idx) => ({
          STT: idx + 1,
          'Họ và tên': u.fullName,
          'Bộ phận / Tổ': u.department,
          'Chức vụ': u.title,
          'Thời gian gửi': new Date(u.sentAt).toLocaleString('vi-VN'),
          'Trạng thái': 'Chưa đọc',
        })),
        'Chua_Doc',
        `Danh_sach_chua_doc_${announcement.code}_v${announcement.version}.xlsx`
      );
    }
  };

  const handlePrintPdf = () => {
    const isReadTab = tab === 'read';
    printOfficialSchoolReport({
      title: isReadTab
        ? `DANH SÁCH CÁN BỘ, GIÁO VIÊN ĐÃ ĐỌC THÔNG BÁO ${announcement.code}`
        : `DANH SÁCH CÁN BỘ, GIÁO VIÊN CHƯA ĐỌC THÔNG BÁO ${announcement.code}`,
      subtitle: `${announcement.title} (Phiên bản v${announcement.version})`,
      schoolYear: selectedSchoolYear,
      summaryItems: [
        { label: 'Tổng người nhận', value: stats.totalRecipients },
        { label: 'Đã đọc', value: `${stats.readCount} (${stats.readPercent}%)` },
        { label: 'Chưa đọc', value: `${stats.unreadCount} (${stats.unreadPercent}%)` },
      ],
      headers: isReadTab
        ? ['STT', 'Họ tên', 'Bộ phận / Tổ', 'Thời gian đọc', 'Trạng thái']
        : ['STT', 'Họ tên', 'Bộ phận / Tổ', 'Chức vụ', 'Thời gian gửi', 'Trạng thái'],
      rows: isReadTab
        ? filteredRead.map((u, idx) => [
            idx + 1,
            u.fullName,
            u.department,
            new Date(u.confirmedAt).toLocaleString('vi-VN'),
            'Đã xác nhận đọc',
          ])
        : filteredUnread.map((u, idx) => [
            idx + 1,
            u.fullName,
            u.department,
            u.title,
            new Date(u.sentAt).toLocaleString('vi-VN'),
            'Chưa đọc',
          ]),
    });
  };

  const announcementReminders = data.reminders.filter((r) => r.announcementId === announcement.id);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Thống kê người đã đọc và chưa đọc"
    >
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-blue-800">
              {announcement.code} · Phiên bản v{announcement.version}
            </p>
            <h2 className="text-base font-bold text-slate-900">{announcement.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng thống kê"
            className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Strip */}
        <div className="px-6 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('read')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                tab === 'read' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Danh sách Đã đọc ({stats.readCount} – {stats.readPercent}%)
            </button>
            <button
              type="button"
              onClick={() => setTab('unread')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                tab === 'unread' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Danh sách Chưa đọc ({stats.unreadCount} – {stats.unreadPercent}%)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất Excel
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              In / Xuất PDF
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo họ tên..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <select
            aria-label="Lọc theo tổ / bộ phận"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="ALL">Tất cả tổ / bộ phận</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 text-left">
                <th className="py-2.5 pr-3 font-semibold w-12">STT</th>
                <th className="py-2.5 px-3 font-semibold">Họ tên</th>
                <th className="py-2.5 px-3 font-semibold">Bộ phận / Tổ</th>
                {tab === 'unread' && <th className="py-2.5 px-3 font-semibold">Chức vụ</th>}
                <th className="py-2.5 px-3 font-semibold">
                  {tab === 'read' ? 'Thời gian đọc' : 'Thời gian gửi'}
                </th>
                <th className="py-2.5 pl-3 font-semibold">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tab === 'read' ? (
                filteredRead.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Chưa có ai xác nhận đọc theo bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  filteredRead.map((u, idx) => (
                    <tr key={u.userId} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-mono-num text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{u.fullName}</td>
                      <td className="py-2.5 px-3 text-slate-600">{u.department}</td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-700">
                        {new Date(u.confirmedAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="py-2.5 pl-3 font-semibold text-emerald-700">Đã đọc</td>
                    </tr>
                  ))
                )
              ) : filteredUnread.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-emerald-700 font-medium">
                    100% đối tượng nhận đã xác nhận đọc thông báo này.
                  </td>
                </tr>
              ) : (
                filteredUnread.map((u, idx) => (
                  <tr key={u.userId} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-mono-num text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{u.fullName}</td>
                    <td className="py-2.5 px-3 text-slate-600">{u.department}</td>
                    <td className="py-2.5 px-3 text-slate-600">{u.title}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">
                      {new Date(u.sentAt).toLocaleString('vi-VN')}
                    </td>
                    <td className="py-2.5 pl-3 font-semibold text-rose-700">Chưa đọc</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {/* Send Reminder Bar for Leadership/Publishers */}
          {tab === 'unread' && stats.unreadCount > 0 && permissions.canViewAllReadStats && (
            <div className="mt-5 p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <BellRing className="w-4 h-4 text-amber-700" />
                Gửi nhắc nhở nội bộ tới {stats.unreadCount} tài khoản chưa đọc (không nhắc người đã đọc)
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={reminderNote}
                  onChange={(e) => setReminderNote(e.target.value)}
                  placeholder="Nhập ghi chú nhắc nhở (tùy chọn)..."
                  className="flex-1 min-w-[220px] px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    sendAnnouncementReminder(announcement.id, stats.unreadCount, reminderNote);
                    setReminderNote('');
                  }}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Gửi nhắc nhở ngay
                </button>
              </div>
              {announcementReminders.length > 0 && (
                <div className="pt-2 border-t border-amber-200/70 text-[11px] text-amber-900/80 space-y-1">
                  <div className="font-semibold">Lịch sử nhắc nhở:</div>
                  {announcementReminders.map((r) => (
                    <div key={r.id}>
                      · {new Date(r.sentAt).toLocaleString('vi-VN')} — {r.sentBy} nhắc {r.targetCount} người: {r.note}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const ACCEPTED_DOC_TYPES =
  '.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.md,.rtf,.odt,.ods,.odp,.jpg,.jpeg,.png,.webp,.zip,.rar,.7z';

export function PublishAnnouncementModal({
  defaultCategory,
  onClose,
}: {
  defaultCategory?: AnnouncementCategory;
  onClose: () => void;
}) {
  const {
    currentUser,
    permissions,
    authToken,
    data,
    publishDispatchAnnouncement,
    showToast,
  } = useSchool();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [idempotencyKey] = useState(
    () => `disp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  );

  // Determine permitted categories for this account
  const allowedCategories = useMemo<AnnouncementCategory[]>(() => {
    const list: AnnouncementCategory[] = [];
    if (permissions.canPublishCategory('school')) list.push('school');
    if (permissions.canPublishCategory('professional')) list.push('professional');
    if (permissions.canPublishCategory('party')) list.push('party');
    if (permissions.canPublishCategory('union')) list.push('union');
    if (permissions.canPublishCategory('directive')) list.push('directive');
    return list;
  }, [permissions]);

  const initialCat: AnnouncementCategory | '' =
    defaultCategory && allowedCategories.includes(defaultCategory)
      ? defaultCategory
      : allowedCategories[0] || '';

  const defaultAgencyForCategory = (cat: AnnouncementCategory | '') => {
    if (cat === 'party') return 'Đảng ủy Trường Tiểu học Hoài Nhơn';
    if (cat === 'professional') return 'Bộ phận Chuyên môn – Trường TH Hoài Nhơn';
    if (cat === 'union') return 'Công đoàn / Đoàn thể Trường Tiểu học Hoài Nhơn';
    if (cat === 'directive') return 'Sở GD&ĐT Gia Lai';
    return 'Ban giám hiệu Trường Tiểu học Hoài Nhơn';
  };

  // Core dispatch fields
  const [category, setCategory] = useState<AnnouncementCategory | ''>(initialCat);
  const [additionalCategories, setAdditionalCategories] = useState<AnnouncementCategory[]>([]);
  const [submitForApproval, setSubmitForApproval] = useState(!permissions.canApproveAnnouncement);
  const [title, setTitle] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [issuedDate, setIssuedDate] = useState(new Date().toISOString().slice(0, 10));
  const [issuingAgency, setIssuingAgency] = useState(defaultAgencyForCategory(initialCat));
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [actionRequirements, setActionRequirements] = useState('');
  const [importantNotes, setImportantNotes] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('Cao');
  const [confirmDeadline, setConfirmDeadline] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [createTask, setCreateTask] = useState(true);

  // Attachment & upload status
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [fileMime, setFileMime] = useState('');
  const [fileBase64, setFileBase64] = useState('');
  const [uploadState, setUploadState] = useState<'idle' | 'uploading' | 'uploaded' | 'error'>('idle');
  const [uploadError, setUploadError] = useState('');
  const [uploadedAttachment, setUploadedAttachment] = useState<AnnouncementAttachment | null>(null);
  const [archiveEntries, setArchiveEntries] = useState<ArchiveEntrySummary[]>([]);

  // AI analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiNotice, setAiNotice] = useState('');
  const [aiResult, setAiResult] = useState<AiDocumentAnalysisResult | null>(null);

  // Recipient / assignee selection (direct from live database users)
  const eligibleUsers = useMemo(() => {
    const active = data.users.filter((u) => u.status !== 'inactive');
    if (category === 'party') {
      return active.filter((u) => u.isPartyMember || u.roles.some((r) => PARTY_ROLES.includes(r)));
    }
    return active;
  }, [data.users, category]);

  const [selectedUserIds, setSelectedUserIds] = useState<string[]>(() =>
    data.users
      .filter((u) => {
        if (u.status === 'inactive') return false;
        if (initialCat === 'party') {
          return u.isPartyMember || u.roles.some((r) => PARTY_ROLES.includes(r));
        }
        return true;
      })
      .map((u) => u.uid)
  );
  const [staffSearch, setStaffSearch] = useState('');

  // Preview & Anti-duplicate submission state
  const [showPreview, setShowPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Keep selectedUserIds scoped when switching to/from Party
  const handleSelectCategory = (nextCat: AnnouncementCategory) => {
    if (!permissions.canPublishCategory(nextCat)) {
      showToast('error', 'Tài khoản của bạn không có quyền đăng công văn cho lĩnh vực này.');
      return;
    }
    setCategory(nextCat);
    setIssuingAgency(defaultAgencyForCategory(nextCat));
    const nextEligible = data.users.filter((u) => {
      if (u.status === 'inactive') return false;
      if (nextCat === 'party') {
        return u.isPartyMember || u.roles.some((r) => PARTY_ROLES.includes(r));
      }
      return true;
    });
    if (nextCat === 'party') {
      const partyIds = new Set(nextEligible.map((u) => u.uid));
      setSelectedUserIds((prev) => {
        const filtered = prev.filter((id) => partyIds.has(id));
        return filtered.length > 0 ? filtered : nextEligible.map((u) => u.uid);
      });
    } else if (selectedUserIds.length === 0) {
      setSelectedUserIds(nextEligible.map((u) => u.uid));
    }
  };

  const departmentsList = useMemo(() => {
    const set = new Set<string>();
    eligibleUsers.forEach((u) => {
      if (u.department?.trim()) set.add(u.department.trim());
    });
    return Array.from(set);
  }, [eligibleUsers]);

  const filteredEligibleUsers = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return eligibleUsers;
    return eligibleUsers.filter((u) =>
      `${u.fullName} ${u.email} ${u.department} ${u.title}`.toLowerCase().includes(q)
    );
  }, [eligibleUsers, staffSearch]);

  const selectedUsers = useMemo(
    () => eligibleUsers.filter((u) => selectedUserIds.includes(u.uid)),
    [eligibleUsers, selectedUserIds]
  );

  const toggleUser = (uid: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const selectAllUsers = () => {
    setSelectedUserIds(eligibleUsers.map((u) => u.uid));
  };

  const clearAllUsers = () => {
    setSelectedUserIds([]);
  };

  const toggleDepartment = (dept: string) => {
    const deptUids = eligibleUsers
      .filter((u) => u.department.trim().toLowerCase() === dept.trim().toLowerCase())
      .map((u) => u.uid);
    const allSelected = deptUids.every((uid) => selectedUserIds.includes(uid));
    if (allSelected) {
      setSelectedUserIds((prev) => prev.filter((uid) => !deptUids.includes(uid)));
    } else {
      setSelectedUserIds((prev) => Array.from(new Set([...prev, ...deptUids])));
    }
  };

  const runAiAnalysis = async (params?: {
    overrideFileId?: string;
    overrideFileName?: string;
    overrideMime?: string;
    overrideBase64?: string;
  }) => {
    const useFileId = params?.overrideFileId ?? uploadedAttachment?.id;
    const useFileName = params?.overrideFileName ?? fileName;
    const useMime = params?.overrideMime ?? fileMime;
    const useBase64 = params?.overrideBase64 ?? fileBase64;

    if (!rawText.trim() && !useFileId && !useBase64) {
      setAiError('Vui lòng đính kèm tệp công văn hoặc dán nội dung văn bản trước khi phân tích.');
      return;
    }
    if (!authToken) {
      setAiError('Vui lòng đăng nhập tài khoản nhà trường để dùng AI phân tích công văn.');
      return;
    }

    setAnalyzing(true);
    setAiError('');
    setAiNotice('');
    try {
      const res = await fetch('/api/ai/analyze-document', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          fileId: useFileId || undefined,
          fileName: useFileName,
          mimeType: useMime,
          fileBase64: useFileId ? undefined : useBase64,
          rawText,
          selectedCategory: category || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (Array.isArray(json.archiveEntries)) {
          setArchiveEntries(json.archiveEntries);
        }
        setAiError(json.error || 'Không thể phân tích tệp công văn.');
        return;
      }

      const parsed: AiDocumentAnalysisResult = json.analysis;
      setAiResult(parsed);
      if (Array.isArray(parsed.archiveEntries)) {
        setArchiveEntries(parsed.archiveEntries);
      }
      if (json.notice) {
        setAiNotice(String(json.notice));
      }

      if (parsed.title) setTitle(parsed.title);
      setDocumentNumber(parsed.documentNumber || '');
      if (parsed.issuedDate) setIssuedDate(parsed.issuedDate);
      if (parsed.issuingAgency) setIssuingAgency(parsed.issuingAgency);

      const formattedSummary =
        parsed.structuredNotification ||
        formatStructuredNotification({
          summary: parsed.summary,
          actionRequirements: parsed.actionRequirements,
          targetAudience: parsed.targetAudience,
          deadline: parsed.deadline ? parsed.deadline.split('-').reverse().join('/') : '',
          importantNotes: parsed.importantNotes,
        });
      setSummary(formattedSummary);
      setContent(json.extractedOriginalText || parsed.mainContent || rawText || formattedSummary);
      setActionRequirements(parsed.actionRequirements || '');
      setImportantNotes(parsed.importantNotes || '');
      if (parsed.deadline) setConfirmDeadline(parsed.deadline);
      if (parsed.priority) setPriority(parsed.priority);

      if (
        !category &&
        parsed.suggestedCategory &&
        parsed.suggestedCategory !== 'manual_required' &&
        permissions.canPublishCategory(parsed.suggestedCategory)
      ) {
        handleSelectCategory(parsed.suggestedCategory);
      }

      showToast(
        'success',
        parsed.analysisMode === 'gemini'
          ? 'Gemini AI đã phân tích & tạo bản tóm tắt chuẩn. Vui lòng kiểm tra trước khi đăng.'
          : 'Đã trích xuất nội dung công văn & tạo bản tóm tắt. Bạn có thể chỉnh sửa trước khi đăng.'
      );
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Lỗi kết nối máy chủ khi phân tích công văn.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError('');
    setAiError('');
    setAiNotice('');
    setArchiveEntries([]);

    if (file.size === 0) {
      setUploadError('Tệp được chọn đang trống (0 byte).');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setUploadError('Dung lượng tệp vượt quá giới hạn tối đa 20MB cho phép.');
      return;
    }

    setFileName(file.name);
    setFileSize(file.size);
    setFileMime(file.type || '');

    // Auto-detect title from filename if user hasn't typed one yet
    if (!title.trim()) {
      const autoTitle = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim();
      if (autoTitle) setTitle(autoTitle);
    }

    setUploadState('uploading');

    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Không thể đọc tệp từ thiết bị.'));
      reader.readAsDataURL(file);
    }).catch(() => '');

    if (!base64Data) {
      setUploadState('error');
      setUploadError('Không thể đọc dữ liệu tệp từ thiết bị.');
      return;
    }
    setFileBase64(base64Data);

    if (!authToken) {
      setUploadState('uploaded');
      return;
    }

    try {
      const upRes = await fetch('/api/uploads/document', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileBase64: base64Data,
          category: category || undefined,
        }),
      });
      const upJson = await upRes.json();
      if (!upRes.ok) {
        setUploadState('error');
        setUploadError(upJson.error || 'Không thể tải tệp công văn lên máy chủ.');
        return;
      }

      const attachment = upJson.attachment as AnnouncementAttachment;
      setUploadedAttachment(attachment);
      setUploadState('uploaded');

      // Automatically trigger AI content analysis right after file upload
      await runAiAnalysis({
        overrideFileId: attachment.id,
        overrideFileName: attachment.fileName,
        overrideMime: attachment.mimeType,
      });
    } catch {
      setUploadState('error');
      setUploadError('Lỗi kết nối khi tải tệp công văn lên máy chủ.');
    }
  };

  const handleRemoveFile = () => {
    setFileName('');
    setFileSize(0);
    setFileMime('');
    setFileBase64('');
    setUploadedAttachment(null);
    setUploadState('idle');
    setUploadError('');
    setArchiveEntries([]);
    setAiResult(null);
    setAiNotice('');
    setAiError('');
  };

  const handleConfirmPublish = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting) return; // Anti-double-submit guard
    setSubmitError('');

    if (!category) {
      setSubmitError('Vui lòng chọn lĩnh vực phân loại (Nhà trường, Chuyên môn hoặc Đảng).');
      return;
    }
    if (!permissions.canPublishCategory(category)) {
      setSubmitError('Tài khoản của bạn không có quyền đăng công văn vào lĩnh vực này.');
      return;
    }
    if (!title.trim()) {
      setSubmitError('Vui lòng nhập Tên công văn.');
      return;
    }
    if (!summary.trim() && !content.trim()) {
      setSubmitError('Vui lòng nhập Nội dung thông báo tóm tắt hoặc chạy AI phân tích tệp trước khi đăng.');
      return;
    }
    if (selectedUsers.length === 0) {
      setSubmitError('Vui lòng chọn ít nhất 01 người thực hiện / nhận thông báo.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await publishDispatchAnnouncement({
        category,
        additionalCategories: additionalCategories.filter((c) => c !== category),
        submitForApproval,
        title: title.trim(),
        summary: summary.trim() || content.trim().slice(0, 320),
        content: content.trim() || summary.trim(),
        documentNumber: documentNumber.trim() || undefined,
        issuedDate,
        issuingAgency: issuingAgency.trim() || defaultAgencyForCategory(category),
        actionRequirements: actionRequirements.trim() || undefined,
        importantNotes: importantNotes.trim() || undefined,
        recipientUserIds: selectedUsers.map((u) => u.uid),
        priority,
        confirmDeadline: confirmDeadline || undefined,
        attachmentId: uploadedAttachment?.id,
        sourceFileName: uploadedAttachment?.fileName || fileName || undefined,
        sourceUrl: sourceUrl.trim() && isSafeExternalUrl(sourceUrl.trim()) ? sourceUrl.trim() : undefined,
        createTask,
        idempotencyKey,
      });
      if (!res.ok) {
        setSubmitError(res.error || 'Không thể đăng thông báo.');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const primaryDomainCards: {
    id: AnnouncementCategory;
    label: string;
    sub: string;
    activeClass: string;
  }[] = [
    {
      id: 'school',
      label: '1. Nhà trường',
      sub: 'Phân phối vào Thông báo Nhà trường',
      activeClass: 'border-blue-600 bg-blue-50 text-blue-900 ring-2 ring-blue-200',
    },
    {
      id: 'professional',
      label: '2. Chuyên môn',
      sub: 'Phân phối vào Thông báo Chuyên môn',
      activeClass: 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-200',
    },
    {
      id: 'party',
      label: '3. Đảng',
      sub: 'Phân phối riêng vào Thông báo Đảng',
      activeClass: 'border-rose-600 bg-rose-50 text-rose-900 ring-2 ring-rose-200',
    },
    {
      id: 'union',
      label: '4. Công đoàn / Đoàn thể',
      sub: 'Phân phối vào Công đoàn – Đoàn – Đội',
      activeClass: 'border-purple-600 bg-purple-50 text-purple-900 ring-2 ring-purple-200',
    },
  ];

  const categoryLabel =
    category === 'school'
      ? 'Thông báo Nhà trường'
      : category === 'professional'
        ? 'Thông báo Chuyên môn'
        : category === 'party'
          ? 'Thông báo Đảng'
          : category === 'union'
            ? 'Công đoàn / Đoàn thể'
            : category === 'directive'
              ? 'Văn bản cấp trên'
              : 'Chưa chọn';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2 sm:p-4 overflow-y-auto backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Quản trị đẩy công văn và phát hành thông báo"
    >
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[94vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#0b2a6f] via-[#0d49a8] to-[#0b6be0] text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold uppercase tracking-tight">
              Quản trị Đẩy Công văn & Thông báo AI
            </h2>
            <p className="text-[11px] sm:text-xs text-sky-100 mt-0.5">
              Đính kèm tệp đa định dạng (PDF, Word, Excel, PowerPoint, Ảnh, ZIP, RAR) · AI tóm tắt chuẩn · Phân phối đúng lĩnh vực
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ đẩy công văn"
            className="p-1.5 rounded-lg hover:bg-white/15 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body: Preview Mode vs Editor Mode */}
        {showPreview ? (
          <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4 text-xs">
            <div className="rounded-xl border-2 border-blue-200 bg-blue-50/50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-700 px-3 py-1 text-[11px] font-extrabold text-white">
                  <Eye className="w-3.5 h-3.5" />
                  XEM TRƯỚC TRƯỚC KHI CÔNG BỐ
                </span>
                <span className="rounded-full bg-white border border-blue-200 px-3 py-1 font-bold text-blue-900">
                  Phân phối vào: {categoryLabel}
                </span>
              </div>

              <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                {title.trim() || '(Chưa nhập tên công văn)'}
              </h3>

              <div className="grid sm:grid-cols-2 gap-2 bg-white rounded-xl border border-slate-200 p-3 text-[11px]">
                <div>
                  <span className="text-slate-500">Người đăng:</span>{' '}
                  <strong>{currentUser?.fullName}</strong> ({currentUser?.department})
                </div>
                <div>
                  <span className="text-slate-500">Thời gian dự kiến:</span>{' '}
                  <strong>{new Date().toLocaleString('vi-VN')}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Số công văn / Đơn vị:</span>{' '}
                  <strong>{documentNumber || 'Chưa có'}</strong> — {issuingAgency}
                </div>
                <div>
                  <span className="text-slate-500">Thời hạn hoàn thành:</span>{' '}
                  <strong className="text-rose-700">
                    {confirmDeadline ? confirmDeadline.split('-').reverse().join('/') : 'Chưa quy định'}
                  </strong>
                </div>
              </div>

              {uploadedAttachment && (
                <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs">
                  <Paperclip className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="font-bold text-slate-800 truncate">{uploadedAttachment.fileName}</span>
                  <span className="text-slate-500 shrink-0">({formatFileSize(uploadedAttachment.sizeBytes)})</span>
                </div>
              )}

              <div>
                <div className="font-bold text-slate-600 mb-1">Nội dung thông báo tóm tắt:</div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                  {summary.trim() || '(Chưa có nội dung tóm tắt)'}
                </div>
              </div>

              <div>
                <div className="font-bold text-slate-600 mb-1.5">
                  Danh sách người thực hiện / nhận thông báo ({selectedUsers.length} nhân sự):
                </div>
                <div className="flex flex-wrap gap-1.5 bg-white rounded-xl border border-slate-200 p-3 max-h-36 overflow-y-auto">
                  {selectedUsers.map((u) => (
                    <span
                      key={u.uid}
                      className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-800"
                    >
                      {u.fullName} ({u.department})
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {submitError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700">
                {submitError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowPreview(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                ← Quay lại chỉnh sửa
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleConfirmPublish()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0b6be0] hover:bg-blue-700 disabled:opacity-60 text-white font-extrabold cursor-pointer"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {submitting ? 'Đang đăng thông báo...' : 'Xác nhận Đăng thông báo'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirmPublish} className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 text-xs">
            {/* STEP 1: Domain Selection (Nhà trường / Chuyên môn / Đảng) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-extrabold text-slate-800 uppercase flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-blue-700" />
                  1. Chọn lĩnh vực phân loại công văn *
                </label>
                {permissions.canPublishCategory('directive') && (
                  <button
                    type="button"
                    onClick={() => handleSelectCategory('directive')}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border cursor-pointer ${
                      category === 'directive'
                        ? 'border-amber-500 bg-amber-50 text-amber-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    + Công văn chỉ đạo cấp trên
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {primaryDomainCards.map((card) => {
                  const permitted = permissions.canPublishCategory(card.id);
                  if (card.id === 'party' && !permitted) return null;
                  const active = category === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      disabled={!permitted}
                      onClick={() => handleSelectCategory(card.id)}
                      className={`rounded-xl border-2 p-3 text-left transition-all ${
                        !permitted
                          ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                          : active
                            ? `${card.activeClass} cursor-pointer`
                            : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 cursor-pointer'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{card.label}</div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        {permitted ? card.sub : 'Không thuộc quyền đăng của vai trò này'}
                      </div>
                    </button>
                  );
                })}
              </div>
              {/* Multi-department cross-distribution & approval toggle (Section IX) */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-slate-600">Đồng thời phân phối thêm tới bộ phận:</span>
                  {allowedCategories
                    .filter((c) => c !== category)
                    .map((extraCat) => {
                      const checked = additionalCategories.includes(extraCat);
                      return (
                        <button
                          key={extraCat}
                          type="button"
                          onClick={() =>
                            setAdditionalCategories((prev) =>
                              prev.includes(extraCat) ? prev.filter((x) => x !== extraCat) : [...prev, extraCat]
                            )
                          }
                          className={`rounded-full px-2.5 py-0.5 font-bold border cursor-pointer ${
                            checked
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {checked ? '✓ ' : '+ '}
                          {CATEGORY_META[extraCat].shortLabel}
                        </button>
                      );
                    })}
                </div>
                {permissions.canApproveAnnouncement && (
                  <label className="inline-flex items-center gap-1.5 font-semibold text-amber-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={submitForApproval}
                      onChange={(e) => setSubmitForApproval(e.target.checked)}
                      className="accent-amber-600"
                    />
                    Gửi chờ phê duyệt trước khi phát hành
                  </label>
                )}
              </div>
            </div>

            {/* STEP 2: Document Attachment + Automatic AI Extraction */}
            <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-extrabold text-blue-950">
                  <Paperclip className="w-4 h-4 text-blue-700" />
                  2. Đính kèm tệp công văn & AI tự động phân tích
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_DOC_TYPES}
                    onChange={handleFileChange}
                    aria-label="Chọn tệp công văn đính kèm"
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadState === 'uploading'}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-blue-300 text-blue-800 font-bold rounded-lg hover:bg-blue-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {fileName ? 'Thay thế tệp' : 'Chọn tệp công văn (≤ 20MB)'}
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-slate-600">
                Hỗ trợ: <strong>PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, JPG, JPEG, PNG, WEBP, ZIP, RAR</strong> và tài liệu văn phòng thông dụng. Tệp ZIP/RAR sẽ được giải nén an toàn trên máy chủ trước khi AI đọc.
              </p>

              {/* Uploaded File Card */}
              {fileName && (
                <div className="rounded-xl border border-sky-200 bg-white p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                      {fileName.toLowerCase().endsWith('.zip') || fileName.toLowerCase().endsWith('.rar') ? (
                        <FolderArchive className="w-5 h-5" />
                      ) : (
                        <FileText className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{fileName}</div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span>{formatFileSize(fileSize)}</span>
                        <span>·</span>
                        {uploadState === 'uploading' && (
                          <span className="text-blue-700 font-semibold inline-flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" /> Đang tải lên an toàn...
                          </span>
                        )}
                        {uploadState === 'uploaded' && (
                          <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Đã tải lên an toàn
                          </span>
                        )}
                        {uploadState === 'error' && (
                          <span className="text-rose-700 font-bold">Lỗi tải lên</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Thay thế
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveFile}
                      aria-label="Xóa tệp đính kèm"
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Xóa tệp
                    </button>
                  </div>
                </div>
              )}

              {archiveEntries.length > 0 && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-2.5 text-[11px] text-indigo-950 space-y-1">
                  <div className="font-bold">
                    Đã giải nén an toàn {archiveEntries.length} tệp trong gói nén:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {archiveEntries.map((ent, idx) => (
                      <span
                        key={`${ent.name}-${idx}`}
                        className={`rounded px-2 py-0.5 font-semibold ${
                          ent.extracted
                            ? 'bg-emerald-100 text-emerald-800'
                            : ent.supported
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {ent.name} ({formatFileSize(ent.sizeBytes)})
                        {ent.extracted ? ' ✓' : ent.supported ? ' (chưa trích xuất)' : ' (bỏ qua)'}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                rows={2}
                placeholder="Hoặc dán thêm nội dung văn bản vào đây để AI phân tích cùng tệp đính kèm..."
                className="w-full px-3 py-2 text-xs bg-white border border-blue-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-600">
                  AI chỉ tóm tắt theo đúng công văn (không tự suy diễn) và không tự ý phát hành khi chưa duyệt.
                </span>
                <button
                  type="button"
                  disabled={analyzing || uploadState === 'uploading'}
                  onClick={() => runAiAnalysis()}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white font-bold rounded-lg cursor-pointer"
                >
                  {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {analyzing ? 'AI đang phân tích công văn...' : 'AI Phân tích & Tóm tắt công văn'}
                </button>
              </div>

              {(uploadError || aiError) && (
                <div role="alert" className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{uploadError || aiError}</span>
                </div>
              )}

              {aiNotice && (
                <div className="flex items-start gap-2 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>{aiNotice}</span>
                </div>
              )}

              {aiResult && !aiError && (
                <div className="text-[11px] bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 text-emerald-900">
                  <strong>
                    {aiResult.analysisMode === 'gemini' ? 'Gemini AI đã hoàn tất phân tích:' : 'Đã trích xuất nội dung:'}
                  </strong>{' '}
                  {aiResult.classificationReason}
                </div>
              )}
            </div>

            {/* STEP 3: Dispatch Details & Editable AI Summary */}
            <div className="grid sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label htmlFor="disp-title" className="block font-bold text-slate-700 mb-1">
                  Tên công văn / Tiêu đề thông báo *
                </label>
                <input
                  id="disp-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  placeholder="Tự động nhận diện từ tệp hoặc nhập tiêu đề công văn..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="disp-docnum" className="block font-bold text-slate-700 mb-1">
                  Số công văn (nếu có)
                </label>
                <input
                  id="disp-docnum"
                  type="text"
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder="VD: 52/KH-THHN (để trống nếu không có)"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="disp-agency" className="block font-bold text-slate-700 mb-1">
                  Đơn vị ban hành
                </label>
                <input
                  id="disp-agency"
                  type="text"
                  value={issuingAgency}
                  onChange={(e) => setIssuingAgency(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="disp-issued" className="block font-bold text-slate-700 mb-1">
                  Ngày ban hành
                </label>
                <input
                  id="disp-issued"
                  type="date"
                  value={issuedDate}
                  onChange={(e) => setIssuedDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="disp-deadline" className="block font-bold text-slate-700 mb-1">
                    Thời hạn hoàn thành
                  </label>
                  <input
                    id="disp-deadline"
                    type="date"
                    value={confirmDeadline}
                    onChange={(e) => setConfirmDeadline(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="disp-priority" className="block font-bold text-slate-700 mb-1">
                    Mức độ ưu tiên
                  </label>
                  <select
                    id="disp-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Bình thường">Bình thường</option>
                    <option value="Cao">Cao</option>
                    <option value="Khẩn">Khẩn</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="disp-summary" className="font-bold text-slate-700">
                    Nội dung thông báo tóm tắt do AI đề xuất (có thể chỉnh sửa trước khi đăng) *
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSummary(
                        formatStructuredNotification({
                          summary: title,
                          actionRequirements,
                          targetAudience:
                            selectedUsers.length === eligibleUsers.length
                              ? category === 'party'
                                ? 'Toàn thể Đảng viên'
                                : 'Toàn thể CBGVNV'
                              : selectedUsers.map((u) => u.fullName).slice(0, 5).join(', '),
                          deadline: confirmDeadline ? confirmDeadline.split('-').reverse().join('/') : '',
                          importantNotes,
                        })
                      )
                    }
                    className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                  >
                    Chèn mẫu chuẩn 5 mục
                  </button>
                </div>
                <textarea
                  id="disp-summary"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  rows={6}
                  required
                  placeholder={`NỘI DUNG THÔNG BÁO\n- Trích yếu nội dung: ...\n- Những nhiệm vụ cần thực hiện: ...\n- Người hoặc bộ phận chịu trách nhiệm: ...\n- Thời hạn hoàn thành: ...\n- Lưu ý quan trọng: ...`}
                  className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg leading-relaxed focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="disp-content" className="block font-bold text-slate-700 mb-1">
                  Nội dung gốc trích xuất (tùy chọn bổ sung)
                </label>
                <textarea
                  id="disp-content"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={3}
                  placeholder="Nội dung chi tiết văn bản gốc (nếu để trống sẽ sử dụng nội dung thông báo phía trên)..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              {category === 'directive' && (
                <div className="sm:col-span-2">
                  <label htmlFor="disp-url" className="block font-bold text-slate-700 mb-1">
                    Link nguồn văn bản (HTTPS, nếu có)
                  </label>
                  <input
                    id="disp-url"
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="https://gialai.edu.vn/..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              )}
            </div>

            {/* STEP 4: Select Assignees / Recipients directly from database users */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-blue-700" />
                  3. Chọn người thực hiện / nhận thông báo (
                  <span className="text-blue-700">
                    {selectedUsers.length}/{eligibleUsers.length} nhân sự
                  </span>
                  )
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={selectAllUsers}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0b6be0] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-700 cursor-pointer"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    {category === 'party' ? 'Chọn toàn bộ Đảng viên' : 'Chọn toàn bộ nhân sự'}
                  </button>
                  <button
                    type="button"
                    onClick={clearAllUsers}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Bỏ chọn
                  </button>
                </div>
              </div>

              {/* Quick Team / Department Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 mr-1">Chọn theo tổ:</span>
                {departmentsList.map((dept) => {
                  const deptUsers = eligibleUsers.filter(
                    (u) => u.department.trim().toLowerCase() === dept.trim().toLowerCase()
                  );
                  const countSelected = deptUsers.filter((u) => selectedUserIds.includes(u.uid)).length;
                  const allIn = deptUsers.length > 0 && countSelected === deptUsers.length;
                  return (
                    <button
                      key={dept}
                      type="button"
                      onClick={() => toggleDepartment(dept)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold border transition-colors cursor-pointer ${
                        allIn
                          ? 'bg-blue-600 text-white border-blue-600'
                          : countSelected > 0
                            ? 'bg-blue-50 text-blue-800 border-blue-300'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-sky-50'
                      }`}
                    >
                      {dept} ({countSelected}/{deptUsers.length})
                    </button>
                  );
                })}
              </div>

              {/* Search by name / email */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Tìm kiếm nhanh nhân sự theo họ tên, email, chức vụ..."
                  aria-label="Tìm kiếm nhanh nhân sự"
                  className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>

              {/* Individual Staff Checkboxes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto pr-1">
                {filteredEligibleUsers.map((u) => {
                  const checked = selectedUserIds.includes(u.uid);
                  return (
                    <label
                      key={u.uid}
                      className={`flex items-start gap-2 rounded-lg border p-2 cursor-pointer transition-colors ${
                        checked
                          ? 'border-blue-300 bg-blue-50/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleUser(u.uid)}
                        className="mt-0.5 h-3.5 w-3.5 accent-blue-700 shrink-0"
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="font-bold text-slate-900 truncate">{u.fullName}</div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {u.department} · {u.email}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              <label className="flex items-center gap-2 pt-1 text-[11px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createTask}
                  onChange={(e) => setCreateTask(e.target.checked)}
                  className="h-3.5 w-3.5 accent-blue-700"
                />
                Tự động tạo nhiệm vụ thực hiện trong mục Công việc cho đúng nhân sự đã chọn
              </label>
            </div>

            {submitError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700">
                {submitError}
              </div>
            )}

            {/* Footer Actions: Cancel, Preview, Publish */}
            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-700" />
                Phân phối vào: <strong className="text-slate-900">{categoryLabel}</strong> ·{' '}
                <strong className="text-blue-700">{selectedUsers.length}</strong> người nhận
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitError('');
                    setShowPreview(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Xem trước
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadState === 'uploading'}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-extrabold text-white bg-[#123675] hover:bg-[#0d2a5c] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  {submitting ? 'Đang đăng...' : 'Đăng thông báo'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
