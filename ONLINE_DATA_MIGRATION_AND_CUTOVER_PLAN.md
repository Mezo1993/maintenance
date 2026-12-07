# Online data migration and cutover plan

**Date:** 2026-12-06  
**Status:** Planning only — no production migration or cutover authorized  
**Source of truth:** Existing production `public.app_storage` until an explicitly approved cutover  
**Critical constraint:** users may continue creating and editing records during preparation.

## 1. Non-negotiable migration rules

- Never reset, truncate, drop, replace, or bulk-delete the current `app_storage` data.
- Do not treat the currently empty normalized tables as the source of truth.
- Preserve all 56 currently inventoried `app_storage` rows: 11 collection keys and 45 dynamic image keys. Re-inventory immediately before any operation because the application is live.
- Preserve business IDs, asset numbers, barcodes, site references, work-order references, image-key names, image bytes, and all current record fields, including fields not yet mapped.
- Do not generate synthetic business records in production.
- Keep old and new representations available until parity, user workflows, and rollback are proven.
- No production SQL, DDL, trigger, RPC, endpoint, RLS, grants, or deployment without separate explicit approval.

## 2. Why a one-time copy is unsafe

The app remains live while migration work proceeds. A one-time snapshot can become stale immediately: a user can update an equipment or invoice record after it has been copied but before cutover. Repeating a full copy without version tracking can overwrite a newer target value with an older snapshot.

The current browser GET/hash check followed by full-array POST is not an atomic concurrency guard. Therefore a safe online migration depends on first introducing a versioned write path and reliable change capture, not merely writing a data-copy script.

## 3. Recommended staged approach

### Stage A — immutable baseline inventory (read-only)

1. Capture the exact current key list and per-key array length.
2. Capture a cryptographic digest of each complete JSON value without exposing record values in logs.
3. For image keys, capture exact byte count and SHA-256 of the decoded payload; record references from parent invoices/spare parts.
4. Capture record identifiers and relationship counts in a privacy-safe reconciliation report.
5. Record source timestamp and database transaction/snapshot boundary where available.
6. Keep the inventory report outside the application database and protect it as operationally sensitive.

No copy or source mutation occurs in this stage.

### Stage B — versioned source writes and durable change markers

Before the migration snapshot is used for a cutover:
1. Add a monotonically increasing version per `app_storage.key`.
2. Route every write through a single server-side transactional operation.
3. In the same transaction, compare the expected version, write the new value, increment the version, and append a compact change marker containing key, committed version, digest, operation ID, actor, and timestamp.
4. Reject stale writers with HTTP 409; never silently retry a full-array overwrite.
5. Ensure every active client version is compatible before enforcing version-required writes.

The change marker may contain only key/version/digest if the migration worker can re-read the latest source value and verify that the version stayed unchanged. If the worker reads version V, copies the value, and sees V+1 at verification, it must discard that attempt and retry. The worker may mark V processed only if the current version is still V. This allows coalescing multiple overwritten collection snapshots without losing the latest committed state. If historical intermediate values must be retained, a separate durable event/value-history design is required.

The transaction/change-marker mechanism itself is a production schema/API change and requires explicit approval.

### Stage C — baseline shadow copy

1. Take a consistent baseline of all current keys after versioning/change capture is active.
2. Copy into additive shadow target tables only; do not mutate source rows.
3. Keep the source key and version alongside every staged target batch.
4. Use deterministic, idempotent mapping keyed by existing business IDs.
5. Preserve unknown/unmapped source fields in a compatibility payload until their meaning is reviewed; never silently drop them.
6. Copy image payloads byte-for-byte to the agreed staging destination; do not rename or remove legacy image keys.
7. Verify every parent image reference resolves to the expected image digest.

### Stage D — catch-up while users continue working

1. Read the compact change markers in committed order.
2. For each dirty key, read the latest source value and version.
3. Apply the mapping to the shadow target in a transaction keyed by source key/version.
4. Re-read the source version; if it changed during processing, leave the key dirty and retry.
5. Mark the marker processed only after target commit and parity checks succeed.
6. Continue until lag is within the agreed threshold and no unresolved key remains.
7. Reconcile images, relationships, duplicate IDs, orphan records, and site mappings.

If the source key changes repeatedly, process the latest stable version. Do not skip an unprocessed key simply because a newer marker exists; coalescing is safe only when the target represents the latest complete state and the required historical record semantics are preserved.

### Stage E — shadow-read comparison

For a controlled period:
- Keep production reads/writes on the legacy source.
- Compare new-target query results against source-derived expected results in the background.
- Compare counts, ID sets, per-record digests, relationship integrity, image hashes, and role/site filtering.
- Do not expose shadow data to users until access-control tests pass.
- Record mismatches and repair the shadow copy only; never "fix" the live source by copying from a stale target.

### Stage F — controlled cutover

Cutover is a separate approval decision. Before it:
1. Confirm all active clients use the authenticated, versioned endpoint.
2. Confirm all users have verified Auth mapping and site membership.
3. Confirm RLS policies and negative cross-site tests pass.
4. Confirm target parity at a current source version for every key.
5. Confirm no unprocessed change marker, failed batch, orphan image, or unresolved relationship remains.
6. Verify a recent restorable backup and rehearse rollback.
7. Define a short, explicit cutover barrier: either a brief write pause with user-visible messaging or an atomic source-version barrier that prevents writes from falling between old and new paths.
8. Route reads and writes to the new target only after the barrier is confirmed.
9. Keep the old source intact and read-only during the rollback observation period.

No destructive cleanup is included in this plan.

## 4. Rollback model

- Before cutover: abandon the shadow copy; source remains authoritative and unchanged.
- During cutover: revert routing to the old source only if all writes made to the new target since cutover have been captured and safely replayed back or otherwise reconciled. Never point users to an older source snapshot and discard newer target writes.
- After cutover: old source remains retained and read-only; reverse synchronization or a controlled write barrier is required before rollback.
- A rollback is not simply restoring a pre-migration backup. That would lose user writes made after the backup.
- Every cutover/rollback needs an owner, exact time boundary, reconciliation procedure, and tested evidence.

## 5. Mapping constraints

The current source inventory has 11 collection keys plus 45 image keys. Current normalized production operational tables were empty at the last read-only inspection. The mapping must therefore be designed from actual current JSON shapes, not from normalized target tables alone.

Known record families include:
- sites and users;
- equipment and work orders;
- PM plans;
- spare parts and invoices;
- purchase requests and transfers;
- activity log;
- accessories/readings only if keys reappear in a fresh inventory.

No missing collection should be synthesized based on historical code alone. Fields absent in current records must not be fabricated as historical facts. Preserve raw source fields for review.

## 6. Validation gates

A migration batch is accepted only when all applicable checks pass:
- exact source key and source version recorded;
- deterministic target mapping;
- source/target record ID set parity;
- record-level canonical digest parity for fields expected to be preserved;
- all foreign references resolve or are explicitly listed as unresolved;
- site/role mapping is approved and not inferred from ambiguous display names;
- all image keys and payload hashes match;
- no password/hash field is copied to ordinary target/browser payloads;
- idempotent rerun creates no duplicate records or duplicate side effects;
- concurrent source writes during copy cause a retry rather than stale overwrite;
- batch failure leaves source untouched and target retryable.

## 7. Decisions still open

- Final normalized target schema and compatibility-payload retention period.
- Transactional version/change-marker implementation (trigger vs server-only RPC).
- Whether change markers can safely coalesce by key or whether selected audit-sensitive collections need full event history.
- Image destination (retain app_storage image keys initially vs later Supabase Storage) after actual payload and backup review.
- Cutover barrier type and maximum acceptable write pause.
- Rollback observation duration and write reconciliation method.

These choices must be settled using verified schema and synthetic test evidence before production changes.

## 8. Explicit non-actions

No production or test data was copied. No source key was changed. No table, trigger, RPC, version column, change log, storage bucket, RLS policy, grant, or migration was created. No application traffic was redirected. This is a design document only.
