import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  History,
  Paperclip,
  Plus,
  Search,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  PartyAttachment,
  PartyBranch,
  PartyChangeEventType,
  PartyMember,
  PartyMemberStatus,
  PartyPositionTitle,
  StaffMember,
} from '../types/school';
import { useSchool } from '../context/SchoolContext';
import {
  PARTY_POSITION_CATALOG,
  formatFileSize,
  normalizePartyPositions,
  suggestInitialPartyLeadership,
} from '../utils/schoolLogic';

const PARTY_STATUS_OPTIONS: PartyMemberStatus[] = [
  'Đang sinh hoạt',
  'Chuyển sinh hoạt đi',
  'Nghỉ hưu',
  'Chuyển công tác',
  'Ngừng sinh hoạt Đảng',
  'Tạm ngưng',
];

const PARTY_EVENT_TYPES: PartyChangeEventType[] = [
  'Kết nạp Đảng',
  'Chuyển chính thức',
  'Chuyển sinh hoạt',
  'Thay đổi chức vụ',
  'Thay đổi Chi bộ',
  'Nghỉ hưu / Chuyển công tác',
  'Khác',
];

export function PartyMemberDetailModal({
  member,
  linkedStaff,
  onClose,
}: {
  member: PartyMember;
  linkedStaff?: StaffMember;
  onClose: () => void;
}) {
  const {
    currentUser,
    data,
    partyPermissions,
    getProtectedFileUrl,
    updatePartyMemberProfile,
    recordPartyTransfer,
    recordPartyEvent,
    revealPartyMemberCccd,
    uploadPartyAttachment,
  } = useSchool();

  const canEdit = partyPermissions.canEditMember(member);
  const canAssignPositions = partyPermissions.canAssignBranchPositions(member.branchId);
  const canAssignCommittee = partyPermissions.canAssignCommitteePositions;
  const isSelf = Boolean(currentUser?.staffId && member.staffId === currentUser.staffId);
  const canViewFullCccd = isSelf || partyPermissions.canViewFullCccd(member.branchId);

  const [innerTab, setInnerTab] = useState<'profile' | 'transfer' | 'events'>('profile');
  const [busy, setBusy] = useState(false);

  // Profile form state
  const [recordCode, setRecordCode] = useState(member.recordCode || '');
  const [branchId, setBranchId] = useState(member.branchId || '');
  const [partyPositions, setPartyPositions] = useState<PartyPositionTitle[]>(() =>
    normalizePartyPositions(member)
  );
  const [joinPartyDate, setJoinPartyDate] = useState(member.joinPartyDate || '');
  const [officialDate, setOfficialDate] = useState(member.officialDate || '');
  const [memberType, setMemberType] = useState<'Chính thức' | 'Dự bị'>(member.memberType || 'Chính thức');
  const [transferActivityDate, setTransferActivityDate] = useState(member.transferActivityDate || '');
  const [qualification, setQualification] = useState(member.qualification || '');
  const [partyCardNumber, setPartyCardNumber] = useState(member.partyCardNumber || '');
  const [cccdInput, setCccdInput] = useState('');
  const [revealedCccd, setRevealedCccd] = useState<string | null>(null);
  const [revealingCccd, setRevealingCccd] = useState(false);
  const [partyStatus, setPartyStatus] = useState<PartyMemberStatus>(
    member.partyStatus || (member.status as PartyMemberStatus) || 'Đang sinh hoạt'
  );
  const [partyWorkProcess, setPartyWorkProcess] = useState(member.partyWorkProcess || '');
  const [notes, setNotes] = useState(member.notes || '');
  const [decisionNumber, setDecisionNumber] = useState('');
  const [decisionDate, setDecisionDate] = useState(new Date().toISOString().slice(0, 10));
  const [pendingAttachment, setPendingAttachment] = useState<PartyAttachment | null>(null);
  const [attachmentNote, setAttachmentNote] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Transfer form state
  const [transferScope, setTransferScope] = useState<'internal' | 'external'>('internal');
  const activeBranches = useMemo(
    () => (data.partyBranches || []).filter((b) => b.branchStatus !== 'Đã kết thúc' && b.status !== 'ended'),
    [data.partyBranches]
  );
  const [toBranchId, setToBranchId] = useState(
    () => activeBranches.find((b) => b.id !== member.branchId)?.id || ''
  );
  const [externalBranchName, setExternalBranchName] = useState('');
  const [transferOutDate, setTransferOutDate] = useState(new Date().toISOString().slice(0, 10));
  const [transferInDate, setTransferInDate] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferAttachment, setTransferAttachment] = useState<PartyAttachment | null>(null);
  const transferFileRef = useRef<HTMLInputElement | null>(null);

  // Event form state
  const [eventType, setEventType] = useState<PartyChangeEventType>('Chuyển chính thức');
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [eventSummary, setEventSummary] = useState('');
  const [eventDecisionNumber, setEventDecisionNumber] = useState('');
  const [eventAttachment, setEventAttachment] = useState<PartyAttachment | null>(null);
  const eventFileRef = useRef<HTMLInputElement | null>(null);

  const memberEvents = useMemo(
    () =>
      (data.partyChangeEvents || []).filter(
        (ev) => ev.partyMemberId === member.id || (member.staffId && ev.staffId === member.staffId)
      ),
    [data.partyChangeEvents, member.id, member.staffId]
  );

  const memberTransfers = useMemo(
    () =>
      (data.partyTransferHistory || []).filter(
        (tr) => tr.partyMemberId === member.id || (member.staffId && tr.staffId === member.staffId)
      ),
    [data.partyTransferHistory, member.id, member.staffId]
  );

  const memberPosHistory = useMemo(
    () =>
      (data.partyPositionHistory || []).filter(
        (ph) =>
          (member.staffId && (ph.newStaffId === member.staffId || ph.previousStaffId === member.staffId)) ||
          ph.newHolderName === member.fullName ||
          ph.previousHolderName === member.fullName
      ),
    [data.partyPositionHistory, member.staffId, member.fullName]
  );

  const togglePosition = (pos: PartyPositionTitle) => {
    setPartyPositions((prev) => {
      if (pos === 'Đảng viên') {
        return ['Đảng viên'];
      }
      const withoutPlain = prev.filter((p) => p !== 'Đảng viên');
      if (withoutPlain.includes(pos)) {
        const next = withoutPlain.filter((p) => p !== pos);
        return next.length > 0 ? next : ['Đảng viên'];
      }
      return [...withoutPlain, pos];
    });
  };

  const handleRevealCccd = async () => {
    if (revealedCccd !== null) {
      setRevealedCccd(null);
      return;
    }
    setRevealingCccd(true);
    try {
      const res = await revealPartyMemberCccd(member.id);
      if (res.ok) {
        setRevealedCccd(res.cccd || 'Chưa cập nhật');
      }
    } finally {
      setRevealingCccd(false);
    }
  };

  const handleUploadFile = async (
    file: File | undefined,
    setter: (att: PartyAttachment | null) => void
  ) => {
    if (!file) return;
    setUploadingFile(true);
    try {
      const res = await uploadPartyAttachment(file);
      if (res.ok && res.attachment) {
        setter(res.attachment);
      }
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    try {
      const res = await updatePartyMemberProfile(member.id, {
        recordCode: recordCode.trim(),
        branchId: partyPermissions.canManageAllBranches ? branchId : undefined,
        partyPositions: canAssignPositions ? partyPositions : undefined,
        joinPartyDate,
        officialDate,
        memberType,
        qualification,
        transferActivityDate,
        partyWorkProcess,
        notes,
        partyCardNumber,
        cccdPlain: cccdInput.trim() || undefined,
        partyStatus,
        decisionNumber: decisionNumber.trim() || undefined,
        decisionDate,
        newAttachmentId: pendingAttachment?.id,
        newAttachmentNote: attachmentNote.trim() || undefined,
      });
      if (res.ok) {
        setCccdInput('');
        setPendingAttachment(null);
        setAttachmentNote('');
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveAttachment = async (attId: string) => {
    if (!canEdit) return;
    setBusy(true);
    try {
      await updatePartyMemberProfile(member.id, { removeAttachmentId: attId });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferReason.trim()) return;
    setBusy(true);
    try {
      const res = await recordPartyTransfer(member.id, {
        transferScope,
        toBranchId: transferScope === 'internal' ? toBranchId : undefined,
        externalBranchName: transferScope === 'external' ? externalBranchName.trim() : undefined,
        transferOutDate,
        transferInDate: transferInDate || undefined,
        reason: transferReason.trim(),
        attachmentId: transferAttachment?.id,
      });
      if (res.ok) {
        setTransferReason('');
        setTransferAttachment(null);
        setInnerTab('events');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventSummary.trim()) return;
    setBusy(true);
    try {
      const res = await recordPartyEvent(member.id, {
        eventType,
        eventDate,
        summary: eventSummary.trim(),
        decisionNumber: eventDecisionNumber.trim() || undefined,
        attachmentId: eventAttachment?.id,
      });
      if (res.ok) {
        setEventSummary('');
        setEventDecisionNumber('');
        setEventAttachment(null);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2 sm:p-4 overflow-y-auto backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Hồ sơ Đảng viên ${member.fullName}`}
    >
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[93vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden text-xs">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-rose-800 via-rose-700 to-red-700 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-rose-100">
              <span className="font-mono font-bold bg-white/20 px-2 py-0.5 rounded">{member.recordCode}</span>
              <span>{member.branchName}</span>
              <span>·</span>
              <span>{member.memberType}</span>
            </div>
            <h2 className="text-base font-extrabold mt-0.5 truncate">{member.fullName}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hồ sơ Đảng viên"
            className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Linked Staff Info Banner (Zero Duplication & Independent Professional Position) */}
        <div className="px-5 py-3 bg-sky-50/80 border-b border-sky-200 grid sm:grid-cols-3 gap-2 text-[11px] shrink-0">
          <div>
            <span className="text-slate-500">Liên kết hồ sơ nhân sự:</span>{' '}
            <strong className="text-blue-900">
              {linkedStaff ? `${linkedStaff.staffCode} (ID: ${linkedStaff.id})` : 'Hồ sơ độc lập'}
            </strong>
          </div>
          <div>
            <span className="text-slate-500">Chức vụ chuyên môn (độc lập):</span>{' '}
            <strong className="text-slate-900">{linkedStaff?.position || '—'}</strong>
          </div>
          <div>
            <span className="text-slate-500">Ngày sinh / Giới tính:</span>{' '}
            <strong className="text-slate-900">
              {(linkedStaff?.dob || member.dob || '—').split('-').reverse().join('/')} ·{' '}
              {linkedStaff?.gender || '—'}
            </strong>
          </div>
          {linkedStaff && (
            <>
              <div>
                <span className="text-slate-500">Tổ chuyên môn:</span>{' '}
                <strong className="text-slate-800">{linkedStaff.teamName}</strong>
              </div>
              <div>
                <span className="text-slate-500">Điện thoại:</span>{' '}
                <strong className="font-mono text-slate-800">{linkedStaff.phone || '—'}</strong>
              </div>
              <div>
                <span className="text-slate-500">Email:</span>{' '}
                <strong className="text-slate-800">{linkedStaff.email || '—'}</strong>
              </div>
            </>
          )}
        </div>

        {/* Inner Tabs */}
        <div className="px-5 pt-3 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-1 shrink-0">
          {[
            { id: 'profile' as const, label: 'Hồ sơ Đảng viên & Chức vụ Đảng' },
            ...(canEdit && partyPermissions.canRecordTransfer
              ? [{ id: 'transfer' as const, label: 'Chuyển sinh hoạt Đảng' }]
              : []),
            {
              id: 'events' as const,
              label: `Biến động & Lịch sử (${memberEvents.length + memberTransfers.length + memberPosHistory.length})`,
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setInnerTab(t.id)}
              className={`px-3.5 py-2 font-bold rounded-t-lg border-b-2 transition-colors cursor-pointer ${
                innerTab === t.id
                  ? 'border-rose-700 text-rose-800 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1">
          {innerTab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {/* Independent Party Positions Multi-Select */}
              <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-rose-900">
                    Chức vụ Đảng (Độc lập hoàn toàn với chức vụ chuyên môn · Hỗ trợ kiêm nhiệm nhiều cấp)
                  </span>
                  {!canAssignPositions && (
                    <span className="text-[11px] text-slate-500 italic">Chỉ xem (không có quyền đổi chức vụ)</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {PARTY_POSITION_CATALOG.map((pos) => {
                    const checked = partyPositions.includes(pos);
                    const isCommitteeLevel = pos.includes('Đảng bộ');
                    const disabled =
                      !canEdit || !canAssignPositions || (isCommitteeLevel && !canAssignCommittee);
                    return (
                      <label
                        key={pos}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold transition-colors ${
                          checked
                            ? 'border-rose-600 bg-rose-700 text-white'
                            : 'border-slate-300 bg-white text-slate-700'
                        } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:border-rose-400'}`}
                      >
                        <input
                          type="checkbox"
                          disabled={disabled}
                          checked={checked}
                          onChange={() => togglePosition(pos)}
                          className="sr-only"
                        />
                        {pos}
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Encrypted CCCD + Separate Party Card Number */}
              <div className="grid sm:grid-cols-2 gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-800">
                    Số định danh nội bộ (CCCD – mã hóa AES-256)
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 px-3 py-2 rounded-lg bg-white border border-amber-300 font-mono font-bold text-slate-900">
                      {revealedCccd !== null ? revealedCccd : member.cccdMasked || 'Chưa cập nhật'}
                    </div>
                    {canViewFullCccd && member.hasCccd && (
                      <button
                        type="button"
                        disabled={revealingCccd}
                        onClick={handleRevealCccd}
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-amber-400 bg-white text-amber-900 font-bold hover:bg-amber-100 cursor-pointer"
                      >
                        {revealedCccd !== null ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {revealedCccd !== null ? 'Ẩn' : 'Xem'}
                      </button>
                    )}
                  </div>
                  {canEdit && (
                    <input
                      type="text"
                      value={cccdInput}
                      onChange={(e) => setCccdInput(e.target.value)}
                      placeholder="Nhập CCCD mới (9–12 số) để mã hóa cập nhật..."
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-mono"
                    />
                  )}
                  <p className="text-[10px] text-amber-900/80">
                    Lưu ý: CCCD chỉ dùng làm mã định danh liên kết nội bộ, được mã hóa trên máy chủ và che số khi hiển thị. Không coi CCCD là số thẻ Đảng chính thức.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-800">
                    Số thẻ Đảng viên chính thức (trường riêng)
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={partyCardNumber}
                    onChange={(e) => setPartyCardNumber(e.target.value)}
                    placeholder="Nhập số thẻ Đảng chính thức (nếu đã cấp)..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 font-mono"
                  />
                  <label className="block font-bold text-slate-800 pt-1">Mã hồ sơ Đảng viên</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={recordCode}
                    onChange={(e) => setRecordCode(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 font-mono"
                  />
                </div>
              </div>

              {/* Core Party Dates, Branch & Status */}
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Chi bộ đang sinh hoạt</label>
                  <select
                    disabled={!canEdit || !partyPermissions.canManageAllBranches}
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                  >
                    {(data.partyBranches || []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tình trạng Đảng viên</label>
                  <select
                    disabled={!canEdit}
                    value={memberType}
                    onChange={(e) => setMemberType(e.target.value as 'Chính thức' | 'Dự bị')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                  >
                    <option value="Chính thức">Đảng viên chính thức</option>
                    <option value="Dự bị">Đảng viên dự bị</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Trạng thái sinh hoạt</label>
                  <select
                    disabled={!canEdit}
                    value={partyStatus}
                    onChange={(e) => setPartyStatus(e.target.value as PartyMemberStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                  >
                    {PARTY_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Ngày vào Đảng</label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={joinPartyDate}
                    onChange={(e) => setJoinPartyDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Ngày chính thức</label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={officialDate}
                    onChange={(e) => setOfficialDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Ngày chuyển sinh hoạt Đảng</label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={transferActivityDate}
                    onChange={(e) => setTransferActivityDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Trình độ lý luận chính trị</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    placeholder="VD: Sơ cấp / Trung cấp / Cao cấp LLCT"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                  />
                </div>
                {canEdit && (
                  <>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Số quyết định (nếu đổi CV/HS)</label>
                      <input
                        type="text"
                        value={decisionNumber}
                        onChange={(e) => setDecisionNumber(e.target.value)}
                        placeholder="VD: 15-QĐ/ĐU"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Ngày hiệu lực quyết định</label>
                      <input
                        type="date"
                        value={decisionDate}
                        onChange={(e) => setDecisionDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                  </>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Quá trình công tác Đảng</label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={partyWorkProcess}
                  onChange={(e) => setPartyWorkProcess(e.target.value)}
                  placeholder="Ghi nhận quá trình công tác, khen thưởng, kiêm nhiệm công tác Đảng..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ghi chú hồ sơ</label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ghi chú nội bộ..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                />
              </div>

              {/* Attachments */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 inline-flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-rose-700" />
                    Tệp đính kèm quyết định / hồ sơ Đảng ({(member.attachments || []).length})
                  </span>
                  {canEdit && (
                    <div className="flex items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          void handleUploadFile(e.target.files?.[0], setPendingAttachment);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingFile}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-rose-800 font-bold hover:bg-rose-50 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingFile ? 'Đang tải...' : 'Đính kèm quyết định'}
                      </button>
                    </div>
                  )}
                </div>

                {pendingAttachment && (
                  <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-900">
                      Tệp mới sẵn sàng lưu: {pendingAttachment.fileName} ({formatFileSize(pendingAttachment.sizeBytes)})
                    </span>
                    <input
                      type="text"
                      value={attachmentNote}
                      onChange={(e) => setAttachmentNote(e.target.value)}
                      placeholder="Ghi chú tệp (VD: QĐ công nhận chính thức)"
                      className="px-2 py-1 rounded border border-emerald-300 bg-white text-[11px]"
                    />
                  </div>
                )}

                {(member.attachments || []).length > 0 ? (
                  <div className="space-y-1.5">
                    {(member.attachments || []).map((att) => (
                      <div
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 truncate">{att.fileName}</div>
                          <div className="text-[10px] text-slate-500">
                            {formatFileSize(att.sizeBytes)} · {new Date(att.uploadedAt).toLocaleDateString('vi-VN')}
                            {att.note ? ` · ${att.note}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <a
                            href={getProtectedFileUrl(`${att.url}?preview=1`)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded border border-blue-200 bg-blue-50 text-blue-800 font-semibold"
                          >
                            Xem
                          </a>
                          <a
                            href={getProtectedFileUrl(att.url)}
                            download={att.fileName}
                            className="px-2 py-1 rounded bg-blue-700 text-white font-semibold"
                          >
                            <Download className="w-3 h-3 inline mr-1" />
                            Tải
                          </a>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleRemoveAttachment(att.id)}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              aria-label={`Gỡ tệp ${att.fileName}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">Chưa có tệp quyết định / hồ sơ nào được đính kèm.</p>
                )}
              </div>

              {canEdit && (
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-lg border border-slate-300 font-semibold text-slate-700 cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white font-extrabold cursor-pointer"
                  >
                    {busy ? 'Đang lưu...' : 'Lưu hồ sơ Đảng viên'}
                  </button>
                </div>
              )}
            </form>
          )}

          {innerTab === 'transfer' && (
            <form onSubmit={handleSaveTransfer} className="space-y-4">
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-blue-900">
                Ghi nhận chuyển sinh hoạt Đảng giữa các Chi bộ trực thuộc hoặc chuyển đi tổ chức Đảng ngoài nhà trường. Hệ thống tự động lưu lịch sử chuyển sinh hoạt độc lập, không ghi đè dữ liệu cũ.
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Chi bộ hiện tại</label>
                  <input
                    disabled
                    value={member.branchName}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-100 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Hình thức chuyển sinh hoạt</label>
                  <select
                    value={transferScope}
                    onChange={(e) => setTransferScope(e.target.value as 'internal' | 'external')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="internal">Chuyển Chi bộ nội bộ trong Đảng bộ trường</option>
                    <option value="external">Chuyển sinh hoạt ra ngoài Đảng bộ trường</option>
                  </select>
                </div>

                {transferScope === 'internal' ? (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Chi bộ chuyển đến *</label>
                    <select
                      required
                      value={toBranchId}
                      onChange={(e) => setToBranchId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">-- Chọn Chi bộ mới --</option>
                      {activeBranches
                        .filter((b) => b.id !== member.branchId)
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Tổ chức Đảng chuyển đến *</label>
                    <input
                      required
                      value={externalBranchName}
                      onChange={(e) => setExternalBranchName(e.target.value)}
                      placeholder="VD: Đảng bộ Trường Tiểu học Hoài Tân / Đảng ủy Phường..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Ngày chuyển đi *</label>
                    <input
                      type="date"
                      required
                      value={transferOutDate}
                      onChange={(e) => setTransferOutDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Ngày chuyển đến</label>
                    <input
                      type="date"
                      value={transferInDate}
                      onChange={(e) => setTransferInDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Lý do chuyển sinh hoạt *</label>
                <textarea
                  required
                  rows={3}
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="VD: Điều chuyển phân công chuyên môn sang Khối 3 / Chuyển công tác theo QĐ..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <span className="font-semibold text-slate-700">
                  {transferAttachment
                    ? `Đã đính kèm: ${transferAttachment.fileName}`
                    : 'Tệp hồ sơ / giấy giới thiệu sinh hoạt Đảng (tùy chọn)'}
                </span>
                <div>
                  <input
                    ref={transferFileRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      void handleUploadFile(e.target.files?.[0], setTransferAttachment);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => transferFileRef.current?.click()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Chọn tệp hồ sơ
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-extrabold cursor-pointer"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  {busy ? 'Đang lưu...' : 'Xác nhận chuyển sinh hoạt Đảng'}
                </button>
              </div>
            </form>
          )}

          {innerTab === 'events' && (
            <div className="space-y-4">
              {canEdit && (
                <form
                  onSubmit={handleSaveEvent}
                  className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-3"
                >
                  <div className="font-extrabold text-rose-900">Ghi nhận sự kiện biến động đảng viên</div>
                  <div className="grid sm:grid-cols-3 gap-2.5">
                    <select
                      value={eventType}
                      onChange={(e) => setEventType(e.target.value as PartyChangeEventType)}
                      className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      {PARTY_EVENT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                    <input
                      value={eventDecisionNumber}
                      onChange={(e) => setEventDecisionNumber(e.target.value)}
                      placeholder="Số quyết định (tùy chọn)"
                      className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={eventSummary}
                    onChange={(e) => setEventSummary(e.target.value)}
                    placeholder="Nội dung biến động chi tiết (kết nạp, chuyển chính thức, nghỉ hưu, chuyển công tác...)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <input
                        ref={eventFileRef}
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          void handleUploadFile(e.target.files?.[0], setEventAttachment);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => eventFileRef.current?.click()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 cursor-pointer"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        {eventAttachment ? eventAttachment.fileName : 'Đính kèm tài liệu minh chứng'}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Lưu biến động
                    </button>
                  </div>
                </form>
              )}

              {/* Individual Member History Timeline */}
              <div className="space-y-3">
                <h3 className="font-extrabold text-slate-800 flex items-center gap-1.5">
                  <History className="w-4 h-4 text-rose-700" />
                  Lịch sử quá trình công tác, chức vụ & chuyển sinh hoạt của {member.fullName}
                </h3>

                {memberPosHistory.length === 0 && memberTransfers.length === 0 && memberEvents.length === 0 ? (
                  <p className="text-slate-500 italic py-4 text-center">
                    Chưa phát sinh lịch sử biến động nào được ghi nhận cho đảng viên này.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {memberTransfers.map((tr) => (
                      <div key={tr.id} className="rounded-xl border border-blue-200 bg-blue-50/40 p-3">
                        <div className="flex justify-between text-[11px] text-blue-800 font-bold">
                          <span>Chuyển sinh hoạt Đảng</span>
                          <span className="font-mono">{tr.transferOutDate}</span>
                        </div>
                        <div className="mt-1 font-semibold text-slate-900">
                          {tr.fromBranchName} → {tr.toBranchName}
                        </div>
                        <div className="text-slate-600 mt-0.5">
                          Lý do: {tr.reason} · Thực hiện: {tr.performedByName}
                        </div>
                      </div>
                    ))}
                    {memberPosHistory.map((ph) => (
                      <div key={ph.id} className="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                        <div className="flex justify-between text-[11px] text-amber-800 font-bold">
                          <span>Thay đổi chức vụ ({ph.scopeLevel})</span>
                          <span className="font-mono">{ph.startDate}</span>
                        </div>
                        <div className="mt-1 font-semibold text-slate-900">
                          {ph.previousPosition} ({ph.previousHolderName}) → {ph.newPosition} ({ph.newHolderName})
                        </div>
                        <div className="text-slate-600 mt-0.5">
                          {ph.decisionNumber ? `QĐ số: ${ph.decisionNumber} · ` : ''}Cập nhật: {ph.updatedByName}
                        </div>
                      </div>
                    ))}
                    {memberEvents.map((ev) => (
                      <div key={ev.id} className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="flex justify-between text-[11px] text-rose-700 font-bold">
                          <span>{ev.eventType}</span>
                          <span className="font-mono text-slate-500">
                            {ev.eventDate} · {new Date(ev.performedAt).toLocaleString('vi-VN')}
                          </span>
                        </div>
                        <div className="mt-1 text-slate-800 font-semibold">{ev.summary}</div>
                        {(ev.beforeData || ev.afterData) && (
                          <div className="mt-1 text-[11px] text-slate-500">
                            {ev.beforeData && <div>Trước: {ev.beforeData}</div>}
                            {ev.afterData && <div>Sau: {ev.afterData}</div>}
                          </div>
                        )}
                        <div className="mt-1 text-[11px] text-slate-500">
                          Người thực hiện: <strong>{ev.performedByName}</strong>
                          {ev.decisionNumber ? ` · QĐ: ${ev.decisionNumber}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PartyCommitteeEditModal({ onClose }: { onClose: () => void }) {
  const { data, updatePartyCommittee, uploadPartyAttachment } = useSchool();
  const comm = data.partyCommittee;
  const activeMembers = useMemo(
    () => (data.partyMembers || []).filter((m) => m.isActivePartyMember !== false && m.staffId),
    [data.partyMembers]
  );
  const suggestions = useMemo(
    () => suggestInitialPartyLeadership(data.staff, data.partyMembers || []),
    [data.staff, data.partyMembers]
  );

  const [name, setName] = useState(comm.name);
  const [term, setTerm] = useState(comm.term);
  const [workProgram, setWorkProgram] = useState(comm.workProgram);
  const [secretaryStaffId, setSecretaryStaffId] = useState(comm.secretaryStaffId || '');
  const [viceSecretaryStaffId, setViceSecretaryStaffId] = useState(comm.viceSecretaryStaffId || '');
  const [committeeStaffIds, setCommitteeStaffIds] = useState<string[]>(comm.committeeMemberStaffIds || []);
  const [decisionNumber, setDecisionNumber] = useState(comm.decisionNumber || '');
  const [decisionDate, setDecisionDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [attachment, setAttachment] = useState<PartyAttachment | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const toggleCommMember = (sid: string) => {
    setCommitteeStaffIds((prev) =>
      prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await updatePartyCommittee({
        name,
        term,
        workProgram,
        secretaryStaffId: secretaryStaffId || undefined,
        viceSecretaryStaffId: viceSecretaryStaffId || undefined,
        committeeMemberStaffIds: committeeStaffIds,
        decisionNumber: decisionNumber.trim() || undefined,
        decisionDate,
        attachmentId: attachment?.id,
        note: note.trim() || undefined,
      });
      if (res.ok) onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 overflow-y-auto backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Kiện toàn cơ cấu Ban chấp hành Đảng bộ"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden text-xs"
      >
        <div className="px-5 py-4 bg-rose-800 text-white flex items-center justify-between">
          <div className="font-extrabold uppercase flex items-center gap-2">
            <Shield className="w-4 h-4" />
            Kiện toàn cơ cấu Đảng bộ nhà trường
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/20 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Initial Structure Suggestion Notice (Section IV) */}
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-1 text-[11px] text-amber-950">
            <div className="font-extrabold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
              Gợi ý cơ cấu ban đầu (không tự động bổ nhiệm — chỉ người đã xác nhận Đảng viên mới được chọn):
            </div>
            <div>
              · Gợi ý Bí thư Đảng bộ (Hiệu trưởng):{' '}
              <strong>{suggestions.principalStaff?.fullName || 'Chưa có'}</strong>{' '}
              {suggestions.principalStaff && !suggestions.principalIsPartyMember && (
                <span className="text-rose-700 font-semibold">
                  (Chưa xác nhận là Đảng viên trong danh sách nhân sự — cần xác nhận Đảng viên trước nếu có quyết định)
                </span>
              )}
            </div>
            <div>
              · Gợi ý Phó Bí thư Đảng bộ (Phó Hiệu trưởng đã là Đảng viên):{' '}
              <strong>
                {suggestions.eligiblePartyVicePrincipals.map((v) => v.fullName).join(', ') || 'Chưa có'}
              </strong>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Tên Đảng bộ</label>
              <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Nhiệm kỳ</label>
              <input value={term} onChange={(e) => setTerm(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Bí thư Đảng bộ (chọn từ Đảng viên)</label>
              <select
                value={secretaryStaffId}
                onChange={(e) => setSecretaryStaffId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Chưa xác nhận theo quyết định --</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.staffId}>
                    {m.fullName} ({m.branchName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Phó Bí thư Đảng bộ (chọn từ Đảng viên)</label>
              <select
                value={viceSecretaryStaffId}
                onChange={(e) => setViceSecretaryStaffId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Chưa xác nhận theo quyết định --</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.staffId}>
                    {m.fullName} ({m.branchName})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1.5">
              Ủy viên Đảng bộ ({committeeStaffIds.length} đồng chí đã chọn)
            </label>
            <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 p-2.5 grid sm:grid-cols-2 gap-1.5 bg-slate-50">
              {activeMembers.map((m) => {
                const sid = m.staffId!;
                const checked = committeeStaffIds.includes(sid);
                return (
                  <label
                    key={m.id}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                      checked ? 'border-rose-400 bg-rose-50 text-rose-900 font-bold' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCommMember(sid)}
                      className="accent-rose-700"
                    />
                    <span className="truncate">{m.fullName}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Số quyết định kiện toàn</label>
              <input
                value={decisionNumber}
                onChange={(e) => setDecisionNumber(e.target.value)}
                placeholder="VD: 08-QĐ/ĐU"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Ngày quyết định / hiệu lực</label>
              <input
                type="date"
                value={decisionDate}
                onChange={(e) => setDecisionDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Chương trình công tác Đảng bộ</label>
            <textarea
              rows={2}
              value={workProgram}
              onChange={(e) => setWorkProgram(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <span className="text-slate-700 font-semibold">
              {attachment ? `Tệp QĐ: ${attachment.fileName}` : 'Đính kèm tệp quyết định (tùy chọn)'}
            </span>
            <div>
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  const res = await uploadPartyAttachment(f);
                  if (res.ok && res.attachment) setAttachment(res.attachment);
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Chọn tệp QĐ
              </button>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Ghi chú thay đổi (lưu vào lịch sử chức vụ)</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú lý do kiện toàn..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 font-semibold cursor-pointer">
            Hủy
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-extrabold cursor-pointer"
          >
            {busy ? 'Đang lưu...' : 'Xác nhận kiện toàn Đảng bộ'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function PartyBranchEditModal({
  branch,
  onClose,
}: {
  branch?: PartyBranch | null;
  onClose: () => void;
}) {
  const { data, partyPermissions, createPartyBranch, updatePartyBranch, uploadPartyAttachment } = useSchool();
  const isCreate = !branch;
  const activeMembers = useMemo(
    () => (data.partyMembers || []).filter((m) => m.isActivePartyMember !== false && m.staffId),
    [data.partyMembers]
  );

  const [name, setName] = useState(branch?.name || '');
  const [code, setCode] = useState(branch?.code || `CB-${String((data.partyBranches || []).length + 1).padStart(2, '0')}`);
  const [meetingSchedule, setMeetingSchedule] = useState(branch?.meetingSchedule || 'Ngày 03 hàng tháng');
  const [secretaryStaffId, setSecretaryStaffId] = useState(branch?.secretaryStaffId || '');
  const [viceSecretaryStaffId, setViceSecretaryStaffId] = useState(branch?.viceSecretaryStaffId || '');
  const [commStaffIds, setCommStaffIds] = useState<string[]>(branch?.committeeMemberStaffIds || []);
  const [branchStatus, setBranchStatus] = useState<'Đang hoạt động' | 'Đã kết thúc'>(
    branch?.branchStatus || 'Đang hoạt động'
  );
  const [endReason, setEndReason] = useState(branch?.endReason || '');
  const [decisionNumber, setDecisionNumber] = useState('');
  const [decisionDate, setDecisionDate] = useState(new Date().toISOString().slice(0, 10));
  const [attachment, setAttachment] = useState<PartyAttachment | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const res = isCreate
        ? await createPartyBranch({
            name: name.trim(),
            code: code.trim(),
            meetingSchedule: meetingSchedule.trim(),
            establishedDate: decisionDate,
            secretaryStaffId: secretaryStaffId || undefined,
            viceSecretaryStaffId: viceSecretaryStaffId || undefined,
            committeeMemberStaffIds: commStaffIds,
            decisionNumber: decisionNumber.trim() || undefined,
          })
        : await updatePartyBranch(branch!.id, {
            name: name.trim(),
            code: code.trim(),
            meetingSchedule: meetingSchedule.trim(),
            secretaryStaffId: secretaryStaffId || undefined,
            viceSecretaryStaffId: viceSecretaryStaffId || undefined,
            committeeMemberStaffIds: commStaffIds,
            branchStatus,
            endedDate: branchStatus === 'Đã kết thúc' ? decisionDate : undefined,
            endReason: branchStatus === 'Đã kết thúc' ? endReason.trim() : undefined,
            decisionNumber: decisionNumber.trim() || undefined,
            decisionDate,
            attachmentId: attachment?.id,
          });
      if (res.ok) onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 overflow-y-auto backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isCreate ? 'Thành lập Chi bộ trực thuộc mới' : `Cập nhật ${branch?.name}`}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden text-xs"
      >
        <div className="px-5 py-4 bg-rose-800 text-white flex items-center justify-between">
          <div className="font-extrabold uppercase flex items-center gap-2">
            <Building2 className="w-4 h-4" />
            {isCreate ? 'Thành lập Chi bộ trực thuộc mới' : `Quản lý cơ cấu: ${branch?.name}`}
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/20 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3.5 flex-1">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Tên Chi bộ *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Chi bộ trực thuộc 4"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Mã Chi bộ</label>
              <input value={code} onChange={(e) => setCode(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Bí thư Chi bộ (chọn từ Đảng viên)</label>
              <select
                disabled={!isCreate && !partyPermissions.canManagePartyStructure}
                value={secretaryStaffId}
                onChange={(e) => setSecretaryStaffId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="">-- Chưa kiện toàn --</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.staffId}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Phó Bí thư Chi bộ</label>
              <select
                value={viceSecretaryStaffId}
                onChange={(e) => setViceSecretaryStaffId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Chưa kiện toàn --</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.staffId}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Ủy viên Chi bộ ({commStaffIds.length})</label>
            <div className="max-h-32 overflow-y-auto rounded-xl border border-slate-200 p-2 grid sm:grid-cols-2 gap-1.5 bg-slate-50">
              {activeMembers.map((m) => {
                const sid = m.staffId!;
                const checked = commStaffIds.includes(sid);
                return (
                  <label
                    key={m.id}
                    className={`flex items-center gap-2 px-2 py-1 rounded border cursor-pointer ${
                      checked ? 'border-rose-400 bg-rose-50 font-bold text-rose-900' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCommStaffIds((prev) =>
                          prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]
                        )
                      }
                      className="accent-rose-700"
                    />
                    <span className="truncate">{m.fullName}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Lịch sinh hoạt</label>
              <input value={meetingSchedule} onChange={(e) => setMeetingSchedule(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Số quyết định</label>
              <input value={decisionNumber} onChange={(e) => setDecisionNumber(e.target.value)} placeholder="VD: 12-QĐ/ĐU" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Ngày hiệu lực</label>
              <input type="date" value={decisionDate} onChange={(e) => setDecisionDate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>

          {!isCreate && partyPermissions.canManagePartyStructure && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="font-bold text-slate-800">Trạng thái hoạt động Chi bộ</div>
              <select
                value={branchStatus}
                onChange={(e) => setBranchStatus(e.target.value as 'Đang hoạt động' | 'Đã kết thúc')}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Đang hoạt động">Đang hoạt động</option>
                <option value="Đã kết thúc">Kết thúc hoạt động (bảo toàn toàn bộ lịch sử Chi bộ)</option>
              </select>
              {branchStatus === 'Đã kết thúc' && (
                <input
                  required
                  value={endReason}
                  onChange={(e) => setEndReason(e.target.value)}
                  placeholder="Nhập lý do giải thể / sáp nhập / kết thúc hoạt động Chi bộ *"
                  className="w-full px-3 py-2 border border-rose-300 rounded-lg bg-white"
                />
              )}
            </div>
          )}

          {!isCreate && (
            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5 bg-slate-50">
              <span className="text-slate-600">{attachment ? `Tệp QĐ: ${attachment.fileName}` : 'Đính kèm quyết định (tùy chọn)'}</span>
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  const res = await uploadPartyAttachment(f);
                  if (res.ok && res.attachment) setAttachment(res.attachment);
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white font-bold cursor-pointer"
              >
                <Upload className="w-3 h-3 inline mr-1" />
                Tải tệp QĐ
              </button>
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 font-semibold cursor-pointer">
            Hủy
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-extrabold cursor-pointer"
          >
            {busy ? 'Đang lưu...' : isCreate ? 'Thành lập Chi bộ' : 'Lưu thay đổi Chi bộ'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function LinkStaffToPartyModal({ onClose }: { onClose: () => void }) {
  const { data, setStaffPartyStatus } = useSchool();
  const [search, setSearch] = useState('');
  const activeBranches = useMemo(
    () => (data.partyBranches || []).filter((b) => b.branchStatus !== 'Đã kết thúc' && b.status !== 'ended'),
    [data.partyBranches]
  );
  const [branchId, setBranchId] = useState(activeBranches[0]?.id || '');
  const [reason, setReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const nonPartyStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.staff.filter((s) => {
      if (s.isPartyMember) return false;
      if (!q) return true;
      return `${s.fullName} ${s.staffCode} ${s.position} ${s.teamName}`.toLowerCase().includes(q);
    });
  }, [data.staff, search]);

  const handleLink = async (st: StaffMember) => {
    setBusyId(st.id);
    try {
      await setStaffPartyStatus({
        staffId: st.id,
        isPartyMember: true,
        branchId: branchId || undefined,
        reason: reason.trim() || undefined,
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 overflow-y-auto backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Liên kết Đảng viên từ danh sách nhân sự hiện có"
    >
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden text-xs">
        <div className="px-5 py-4 bg-rose-800 text-white flex items-center justify-between">
          <div>
            <div className="font-extrabold uppercase flex items-center gap-2">
              <UserCheck className="w-4 h-4" />
              Đưa giáo viên / nhân viên vào danh sách Đảng bộ
            </div>
            <p className="text-[11px] text-rose-100 mt-0.5">
              Lấy trực tiếp từ 112 hồ sơ nhân sự hiện có · Liên kết bằng ID duy nhất · Không nhập lại dữ liệu
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/20 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 bg-slate-50 grid sm:grid-cols-3 gap-2.5">
          <div className="relative sm:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm nhân sự theo họ tên, mã NS, chức vụ, tổ..."
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 bg-white"
            />
          </div>
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            aria-label="Chọn Chi bộ tiếp nhận"
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
          >
            {activeBranches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ghi chú quyết định kết nạp / xác nhận (tùy chọn)..."
            className="sm:col-span-3 px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
          />
        </div>

        <div className="p-4 overflow-y-auto flex-1 space-y-2">
          {nonPartyStaff.length === 0 ? (
            <div className="text-center py-8 text-slate-500">
              Không tìm thấy nhân sự phù hợp hoặc tất cả nhân sự đã là Đảng viên.
            </div>
          ) : (
            nonPartyStaff.map((st) => (
              <div
                key={st.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 hover:border-rose-300"
              >
                <div>
                  <div className="font-bold text-slate-900">
                    {st.fullName}{' '}
                    <span className="font-mono text-[11px] text-slate-500">({st.staffCode})</span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {st.position} · {st.teamName} · SN: {st.dob}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === st.id}
                  onClick={() => handleLink(st)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white font-bold cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {busyId === st.id ? 'Đang liên kết...' : 'Xác nhận Đảng viên'}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
