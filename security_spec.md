# Security Specification — Royal Strategy Arena Profiles (Firestore)

## 1. Data Invariants
1. **PII Isolation**: Email addresses live strictly in `/users_private/{userId}` and are readable/writable ONLY by `request.auth.uid == userId`. `/profiles/{profileId}` NEVER stores `email`, `phone`, or `address`.
2. **Ownership & Verified Identity**: All profile, handle, learning, session, and friend writes require `request.auth != null && request.auth.token.email_verified == true && request.auth.uid == profileId`.
3. **Immutable Fields**: `uid` and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create/update.
4. **Master Gate Relational Sync**: Subcollections `/profiles/{profileId}/learnings/{id}` and `/profiles/{profileId}/sessions/{id}` require parent profile existence on create (`exists(...)`) and check parent `isPublic == true` via `get(...)` for public reads.
5. **Atomicity Guarantee**: Creating `/handles/{handleId}` requires `existsAfter(/databases/$(database)/documents/profiles/$(request.auth.uid))` so handles cannot be squatted without an accompanying profile.
6. **Bounded Arrays & Strict Schemas**: `masteredSkills` <= 40 strings, `achievements` <= 30 strings, every string field has explicit `.size()` bounds, and every write enforces `hasOnly(...)` to block ghost/shadow fields.
7. **Query Enforcement**: Every `allow list` rule explicitly evaluates `resource.data` (`resource.data.isPublic == true || resource.data.uid == request.auth.uid`).

## 2. The "Dirty Dozen" Payloads (All MUST Return `PERMISSION_DENIED`)
1. **Shadow Field Injection on Profile Create**: `{ ...validProfile, isAdmin: true }` -> rejected by `keys().hasOnly(...)`.
2. **Identity Spoofing on Profile Create**: Writing `/profiles/victimUid` with `uid: "victimUid"` as `attackerUid` -> rejected by `profileId == request.auth.uid`.
3. **PII Blanket Read Attack**: Non-owner calling `get(/users_private/victimUid)` -> rejected by `request.auth.uid == userId`.
4. **Private Profile Scraping**: Non-owner calling `get(/profiles/privateUid)` where `isPublic == false` -> rejected by `existing().isPublic == true`.
5. **Unverified Email Write**: Authenticated user with `email_verified: false` creating `/profiles/{uid}` -> rejected by `isVerifiedUser()`.
6. **Timestamp Forgery**: Profile create with client-supplied `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` -> rejected by `incoming().createdAt == request.time`.
7. **Immutable Field Mutation**: Profile update modifying `uid` or `createdAt` -> rejected by `affectedKeys().hasOnly(...)` and equality invariants.
8. **Resource Poisoning (Oversized Bio/ID)**: Profile with 50KB `bio` or invalid ID `/profiles/bad..id$!` -> rejected by `isValidId()` and `bio.size() <= 220`.
9. **Unbounded Array Attack**: Profile with 41 items in `masteredSkills` or non-string first element `[123]` -> rejected by `size() <= 40` and type check.
10. **Orphaned Subcollection Write**: Creating `/profiles/{uid}/learnings/l1` when `/profiles/{uid}` does not exist -> rejected by `exists(...)`.
11. **Self-Friend / Nonexistent Friend**: Creating `/profiles/{uid}/friends/{uid}` or pointing to a nonexistent `friendUid` -> rejected by `friendUid != profileId && exists(...)`.
12. **Session Tampering**: Updating an existing `/profiles/{uid}/sessions/{sessionId}` -> rejected by `allow update: if false;`.
