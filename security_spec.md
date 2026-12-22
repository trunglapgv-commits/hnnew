# Security Specification – EDU – HOÀI NHƠN

## 1. Data Invariants
1. **Default Deny**: Any unmatched Firestore path is denied for read and write.
2. **Verified Identity**: All writes and sensitive reads require `request.auth != null && request.auth.token.email_verified == true`.
3. **Self-Only Read Receipts**: In `announcement_read_receipts`, `incoming().userId == request.auth.uid` and `incoming().confirmedAt == request.time`. Users can never confirm on behalf of another account, modify timestamps, or delete receipts.
4. **Party Data Isolation**: All `party_*` collections and any `announcements` document with `category == 'party'` strictly require `isPartyMember()` (or `isSystemAdmin()`). Non-Party teachers/staff receive `PERMISSION_DENIED` even if querying Firestore directly.
5. **No Privilege Escalation**: Users cannot write to `admins`, `party_access`, or escalate their own `roles` / `isPartyMember` fields in `users/{uid}`.
6. **Immutable Audit Trail**: `audit_logs` and `announcement_versions` cannot be modified or deleted by regular users.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Student**: `{ ..., "isAdmin": true }` -> blocked by `keys().hasOnly(...)`.
2. **Email Spoofing (Unverified Admin Email)**: `email: "trunglapgv@gmail.com", email_verified: false` -> blocked by `email_verified == true`.
3. **Proxy Read Receipt**: Teacher A creates receipt with `userId: "teacher_B"` -> blocked by `incoming().userId == request.auth.uid`.
4. **Forged Read Timestamp**: Teacher A sends backdated `confirmedAt` != `request.time` -> blocked by `incoming().confirmedAt == request.time`.
5. **Receipt Tampering/Deletion**: Teacher A attempts to `update` or `delete` a read receipt -> blocked by `allow update, delete: if false`.
6. **Non-Party Reading Party Announcement**: Teacher without `party_access` attempts `get` or `list` on `announcements` where `category == 'party'` -> blocked by `isPartyMember()`.
7. **Non-Party Reading Party Members**: Teacher without `party_access` queries `party_members` -> blocked by `isPartyMember()`.
8. **Self-Role Escalation**: Teacher updates `/users/{ownUid}` changing `roles: ["system_admin"]` -> blocked by `affectedKeys().hasOnly(...)` excluding `roles` and `isPartyMember`.
9. **ID Poisoning**: Document ID > 128 chars or containing invalid symbols -> blocked by `isValidId(id)`.
10. **Oversized String Exhaustion**: Announcement title > 300 chars or content > 15,000 chars -> blocked by `.size()` limits.
11. **PII Blanket Read**: Non-leadership user tries `get` on another user's `/users/{otherUid}` -> blocked by `isOwner(userId) || isLeadership()`.
12. **Audit Log Erasure**: Any non-admin tries to `update` or `delete` `/audit_logs/{logId}` -> blocked by immutable rule.
