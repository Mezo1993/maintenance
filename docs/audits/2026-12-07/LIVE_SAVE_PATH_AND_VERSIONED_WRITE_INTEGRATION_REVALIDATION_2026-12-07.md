# Live Save Path and Versioned-Write Integration Revalidation — 2026-12-07

## Scope

Read-only source inspection of branch `maintenance/security-remediation-2026-12-06`.

Reviewed:
- `maintenance-site/app.js`
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/netlify/functions/lib/versioned-write-policy.js`
- `maintenance-site/test/versioned-write-policy.test.js`

No source application logic was changed. No database, production, Netlify, Auth, or user data was changed. No test was run against production.

## Confirmed live browser flow

The minified browser bundle contains these operations:

1. `mc(key)` performs GET against `/.netlify/functions/data?key=...`.
2. `Sl(key)` loads a collection and stores a local fingerprint in `rc[key]`.
3. `bo(key)` fetches the latest collection again and compares its locally computed fingerprint to the earlier fingerprint. If different, it blocks the save and displays a conflict message.
4. `il(key, value, ...)` calls `bo(key)`, applies a client-side serialized-size check, then sends POST with JSON `{key, value}`.
5. After POST, the browser performs a follow-up GET and checks the returned array length against the submitted array length. It then updates its local fingerprint.

### What this protection does

- It can detect a changed collection between the page's initial load and the pre-save re-read, provided the re-read sees the latest committed state.
- It prevents some stale-page overwrites in ordinary sequential use.
- It checks a basic post-save count, not full byte-for-byte or semantic equality.

### What it does not guarantee

- The GET/check and subsequent POST are separate network operations. Another writer can commit after the check and before this POST.
- The server does not receive an expected version, ETag, or conditional-write token from the browser.
- The server does not atomically compare the previously observed version and commit the replacement.
- Two clients can both pass their pre-save checks and then overwrite each other's full-array writes.
- A same-length but different server response can pass the post-save count check.
- The browser POST request sends only `Content-Type: application/json`; it does not send an Authorization bearer token.

This is a time-of-check/time-of-use race (TOCTOU), not an atomic concurrency guarantee.

## Confirmed server handler behavior

`data.js` accepts a full array in POST and upserts `{key, value, updated_at}` into `app_storage` using merge-duplicates. It does not:
- receive or validate `expectedVersion`;
- compare the current version atomically;
- increment a version column;
- persist an idempotency operation record;
- use a transaction/RPC for compare-and-swap;
- invoke `evaluateVersionedWrite`;
- invoke the authentication boundary or role/site authorization policy.

## Versioned-write helper status

`versioned-write-policy.js` is a pure decision helper. Its own comments correctly state that it does not provide atomicity and that a future transaction/RPC must lock/read, evaluate, write the new value/version/idempotency record, and commit indivisibly.

The helper validates metadata, detects stale versions, recognizes same-operation retries, rejects idempotency-key reuse with a different digest, and prevents version overflow. The corresponding test file declares 10 test cases.

However, the helper is not imported by the live handler and is not called by the browser. Therefore passing helper tests cannot establish production concurrency safety.

## Risk classification

- **Confirmed implementation limitation:** browser preflight comparison is non-atomic.
- **Confirmed integration gap:** versioned-write helper is not connected to the API handler or browser save path.
- **Confirmed verification limitation:** post-save validation compares array length, not content digest or authoritative committed version.
- **Operational risk:** simultaneous edits to the same collection can still result in lost updates if both writes pass their pre-save checks.
- **Not established:** that a specific production record has already been lost due to this race, or that the deployed Netlify function is identical to this inspected branch.

## Safe remediation design (not implemented)

1. Preserve the legacy collection keys, record IDs, array shape, unknown fields, and image-key namespaces.
2. Introduce an explicit authoritative version contract in an isolated legacy-compatible environment first.
3. Have the client send expected version, unique operation ID, and payload digest with every write.
4. Perform version comparison, idempotency lookup, collection update, version increment, and operation-result persistence inside one atomic database transaction/RPC.
5. Return the committed version and a canonical digest; the client must verify those values rather than array length alone.
6. Treat version conflict as a recoverable conflict: reload, reconcile changed records, and require deliberate retry. Never silently resubmit an old full-array snapshot.
7. Include all legacy write paths, including invoice headers, spare-part rows, image keys, transfers, and accessory/equipment location changes, in the compatibility plan. Multi-key workflows need explicit transaction or recoverable state-machine design.
8. Test concurrent writers, retries, duplicate operation IDs, partial network failures, stale browser sessions, and mixed old/new client versions with synthetic data.
9. Only after isolated proof, obtain separate explicit approval for production schema/API changes, with verified backup/restore and rollback planning.

## Release boundary

No implementation, SQL, migration, RLS/grant change, Auth change, production write, Netlify setting change, merge, or deployment was performed or authorized by this review.
