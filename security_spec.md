# Security Specification: 星屑のアーク：軌道防衛戦

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read, created, updated, or deleted by the authenticated owner whose `request.auth.uid == userId`, with `email_verified == true` for writes.
2. `UserProfile.uid` and `UserProfile.createdAt` are strictly immutable after creation, and `createdAt`/`updatedAt` must equal `request.time`.
3. `LeaderboardEntry` documents at `/leaderboard/{entryId}` contain zero PII (`email` is strictly excluded), require `uid == request.auth.uid` on creation, and are immutable after creation (only owner deletion allowed).
4. Public listing of `/leaderboard` explicitly evaluates `resource.data.isPublic == true` in rules.
5. All document IDs (`userId`, `entryId`) must satisfy `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and all strings/numbers have strict upper and lower bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Profile Read**: Unauthenticated client attempts `get /users/user123` -> `PERMISSION_DENIED`.
2. **Cross-User PII Read**: Signed-in User B attempts `get /users/userA` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Signed-in user with `email_verified: false` attempts `create /users/userA` -> `PERMISSION_DENIED`.
4. **UID Spoofing on Profile**: User A creates `/users/userA` with `uid: "userB"` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: User A creates `/users/userA` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Immutable Timestamp Tampering**: User A updates `/users/userA` attempting to change `createdAt` or `uid` -> `PERMISSION_DENIED`.
7. **Forged Client Timestamp**: User A creates `/leaderboard/run1` with `createdAt: Timestamp(2020-01-01)` instead of `request.time` -> `PERMISSION_DENIED`.
8. **Score Overflow Poisoning**: User A submits `/leaderboard/run1` with `score: 999999999999` or `-50` -> `PERMISSION_DENIED`.
9. **Invalid Weapon Enum Injection**: User A submits `/leaderboard/run1` with `weaponId: "godmode_nuke"` -> `PERMISSION_DENIED`.
10. **PII Leak in Leaderboard**: User A submits `/leaderboard/run1` containing `email: "a@b.com"` -> `PERMISSION_DENIED`.
11. **ID Poisoning**: User A writes `/leaderboard/bad..id..with..1500..chars...` -> `PERMISSION_DENIED`.
12. **Blanket Users List Scrape**: Signed-in User A attempts `list /users` -> `PERMISSION_DENIED`.
