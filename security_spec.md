# Firestore Security Specification

## Data Invariants
1. Every document under `/users/{userId}` is strictly owned by `request.auth.uid == userId` with a verified Google/Gmail email (`request.auth.token.email_verified == true`).
2. PII (`email`) is isolated in `/users/{userId}/private/{docId}` (`docId == 'account'`) and never exposed to non-owners or `list` queries.
3. Every `/users/{userId}/projects/{projectId}` document enforces `ownerId == request.auth.uid`, valid ID format (`^[a-zA-Z0-9_\-]+$`), bounded strings and arrays (`lines.size() <= 400`, `layers.size() <= 6`), immutable `ownerId` and `createdAt`, and server-enforced `request.time` timestamps.
4. No third-party AI API keys are stored in Firestore.

## Dirty Dozen Adversarial Payloads (Must All Be Rejected)
1. Unauthenticated read/write to `/users/{userId}`.
2. Cross-user read/write (`uid != userId`) on `/users/{otherId}/projects/{projectId}`.
3. Unverified email claim (`email_verified: false`) writing to any collection.
4. Spoofed `ownerId` inside `/users/{userId}/projects/{projectId}` (`ownerId: "victim"`).
5. Ghost/shadow field injection on create or update (e.g., `role: "admin"`, `isAdmin: true`).
6. Oversized document ID poisoning (`projectId` > 128 chars or containing `/`).
7. Oversized `name` string (> 140 chars) or invalid `aspectRatio` (`"21:9"`).
8. Unbounded `lines` array (> 400 items) or invalid `lines[0]` element type.
9. Client-spoofed `createdAt` or `updatedAt` timestamp not equal to `request.time`.
10. Mutating immutable `createdAt` or `ownerId` during `update`.
11. Listing `/users` or `/users/{userId}/private` across users (`allow list: if false` on users & private).
12. Accessing non-existent/unmatched subcollections (blocked by global catch-all deny rule).
