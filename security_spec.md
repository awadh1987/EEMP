# Security Specification & Payload-First TDD (Phase 0)

## 1. Data Invariants
1. **Strict PII Isolation (`/users/{userId}`)**: A user profile containing email and display name is readable, creatable, and updatable strictly by the verified authenticated user whose `request.auth.uid == userId`. No blanket `list` access is permitted.
2. **Ownership Integrity (`/marketingPlans/{planId}` & `/customProductions/{prodId}`)**: Every document must record `ownerId == request.auth.uid` on creation, `ownerId` and `createdAt` are immutable forever after creation, and `list`/`get`/`update`/`delete` are strictly bounded to `resource.data.ownerId == request.auth.uid`.
3. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **Terminal State Locking**: Once a `MarketingPlan` reaches `status == 'archived'`, it is locked from further client mutations.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
6. **Path & Size Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), every string enforces explicit `.size()` bounds matching `firebase-blueprint.json`, every array enforces `.size() <= 10` plus element type check, and strict `keys().hasAll(...) && keys().hasOnly(...)` blocks shadow fields.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Plan Read/Write**: `request.auth == null` attempting `create` or `list` on `/marketingPlans`.
2. **Unverified Email Write**: `request.auth.token.email_verified == false` attempting to create a `MarketingPlan`.
3. **Cross-User PII Read**: User B attempting `get` on `/users/userA`.
4. **User Directory Enumeration**: Any user attempting `list` on `/users`.
5. **Identity Spoofing on Create**: User A creating `/marketingPlans/plan1` with `ownerId: "userB"`.
6. **Shadow Field Injection**: Creating a `MarketingPlan` with extra field `isAdmin: true`.
7. **Owner Reassignment on Update**: User A updating `ownerId` on their own plan to `"userB"`.
8. **Backdated Timestamp Spoofing**: Creating a `MarketingPlan` with client-forged `createdAt` instead of `request.time`.
9. **Terminal State Violation**: Updating `notes` or `status` on a `MarketingPlan` whose existing `status == "archived"`.
10. **Path ID Poisoning**: Creating `/marketingPlans/../../evil$id!` with disallowed characters or > 128 chars.
11. **Oversized Array / Invalid Element Type**: Creating a `MarketingPlan` with 25 entries in `targetMarkets` or numeric elements `[123]`.
12. **Unscoped Collection Scraping**: User A querying `/marketingPlans` without filtering `where("ownerId", "==", userA.uid)` (rejected by `allow list` evaluating `resource.data.ownerId == request.auth.uid`).
