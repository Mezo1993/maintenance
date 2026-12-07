# Concurrency and attachment integrity design

**Date:** 2026-12-06  
**Status:** Design and isolated policy tests only  
**Applies to:** Current `app_storage` whole-array collections and separate invoice/spare-part image keys  
**Production changes:** None

## 1. Confirmed current write flow

Read-only review of the current branch's shipped `maintenance-site/app.js` and both identical data-function copies confirms:

1. A collection load requests `GET /.netlify/functions/data?key=...`; the browser extracts `value` and discards `updated_at`.
2. The browser calculates a client-side canonicalized JSON string length + 32-bit rolling hash as a snapshot marker.
3. Before save, it performs a separate GET and compares the latest full array hash with the originally loaded marker. If different, it stops the save.
4. If the check passes, the browser sends a separate POST containing the entire replacement array.
5. The Netlify function validates the key and that `value` is an array, then upserts the complete array into `app_storage`.
6. The browser performs a further GET after POST but checks only the array length. Equal-length content divergence is not detected. If the verification GET fails, the code can still proceed with the submitted array.
7. The data function does not accept an expected version, does not compare-and-swap atomically, and does not return a committed content digest or monotonic version.

Both `maintenance-site/netlify/functions/data.js` and `maintenance-site/data.js` are kept byte-identical and use the same full-array POST behavior.

## 2. Confirmed race condition

The browser pre-save check and the subsequent POST are separate network/database operations. Example:

- A and B load collection version V.
- A's pre-save GET sees V and passes.
- B's pre-save GET also sees V and passes.
- A writes complete array A.
- B writes complete array B based on stale V and can replace A's change.

The read-before-write check narrows the timing window but does not close it. It is a time-of-check/time-of-use race. No evidence of a specific historical lost update was established; the overwrite risk is confirmed by the implementation.

The after-save length check is not a concurrency control: two different arrays can have the same number of records.

## 3. Required target write contract

A future write request should carry:

- `key`: allowlisted collection/image key;
- `expected_version`: version read with the collection;
- `operation_id`: client-generated unique idempotency identifier;
- `request_digest`: server-verified digest of the exact canonical request body;
- `value`: full array only during compatibility phase; later record-level operations.

A successful response should include:
- `committed_version`;
- `committed_digest`;
- `operation_id`;
- `committed_at`.

A stale version must return HTTP 409 with the current version and no write. The client must retain its unsaved work and offer a safe reload/compare/merge workflow; it must never silently retry by replacing the latest collection.

## 4. Atomic server-side algorithm

The version comparison and collection update must occur in one database transaction (e.g. a narrowly scoped server-only RPC or equivalent transactional service):

1. Authenticate and authorize the caller first.
2. Lock the target collection/version row for the duration of the transaction.
3. Check whether `operation_id` already committed:
   - same digest: return the original committed result without reapplying;
   - different digest: reject idempotency-key reuse.
4. Compare `expected_version` with the current version.
5. If unequal, return conflict without changing data.
6. Validate collection key, payload shape, size, and business constraints.
7. Write the complete value and increment version exactly once.
8. Store the operation ID, request digest, result version, actor, and timestamp in an append-only operation record.
9. Commit the data and operation record atomically.

Do not assume a PostgREST upsert with a conditional query parameter is an atomic compare-and-swap. A separate SELECT followed by POST is insufficient. The service-role credential, if used by the server, must never reach the browser.

## 5. Version model and compatibility

- Each existing `app_storage.key` needs an independent monotonically increasing version.
- A missing key may be treated as version 0 only after confirming that key has never existed; image-key creation needs the same rule.
- Do not use `updated_at` alone as a version: timestamps can collide, be client supplied in the current handler, and do not provide atomic compare-and-swap.
- Existing rows and JSON arrays must remain intact during bootstrap. A baseline version can be initialized without changing `value`, but only in an approved migration with a transaction and a before/after inventory.
- Keep the old read/write API operational during staged client rollout. A compatibility bridge must not allow legacy clients to bypass version checks after enforcement begins.
- The 56 production `app_storage` rows and every dynamic image key must be included in baseline reconciliation; preserve keys, IDs, array order where semantically relevant, references, and exact image payload bytes.

## 6. Image and parent-record integrity

Current image flow stores invoice/spare-part images under separate keys and references those keys from invoice/part records. The image write and parent collection write are separate operations.

Risks:
- image succeeds but parent save fails → orphan image key;
- parent save succeeds but image write fails → broken image reference;
- concurrent edits can change parent refs while a stale parent array is saved;
- clipboard collection export does not include separately keyed image payloads, so it is not a complete restorable backup.

Required target sequence:
1. Upload image bytes to a staged, immutable object/key with an operation ID and content digest.
2. Verify the stored bytes/digest and ownership/scope.
3. Commit the parent reference using the parent's expected version in the same transactional metadata operation.
4. Mark the staged object as referenced/committed.
5. Run a reconciliation process that reports orphaned staged objects and broken references; it must not auto-delete without an approved retention and recovery policy.
6. For failed parent commit, retain the staged object for retry/reconciliation rather than deleting it immediately.

Do not rename or move existing image keys as part of the initial concurrency rollout.

## 7. Migration and rollout stages

1. Synthetic unit tests for version conflicts, duplicate operations, same ID/different payload, concurrent writers, timeouts after commit, and image/parent partial failures.
2. Build and test the transactional primitive in a separately approved isolated schema; the current `maintenance-test` project has no established migration provenance and no policies, so it is not automatically safe to modify.
3. Verify database backup/restore and exact production inventory before any production migration.
4. Add versions without changing current collection values; reconcile all keys and versions.
5. Deploy a server endpoint that supports both read metadata and versioned writes, with authentication and site authorization already enforced.
6. Roll clients out gradually; monitor 409 conflicts and retain unsaved edits.
7. Enforce version requirement only after all active clients are upgraded or an explicit compatibility policy is approved.
8. Move from full-array replacement to record-level patch/append-only events later, after referential and audit requirements are designed.

## 8. Isolated decision helper

Added:
- `maintenance-site/netlify/functions/lib/versioned-write-policy.js`
- `maintenance-site/test/versioned-write-policy.test.js`

The pure helper evaluates input metadata, expected/current version equality, idempotent replay, idempotency-key reuse, invalid versions, and version exhaustion. It does **not** perform a database lock, write, digest calculation, or transaction and is not wired into the live data handler. Its tests prove the decision logic only, not concurrent database atomicity.

## 9. Explicit non-actions

No production or test SQL, table, column, index, RPC, trigger, endpoint, browser code, data, image, storage bucket, or deployment was changed. No production writes or concurrency probes were attempted. The new helper and tests are design references only.
