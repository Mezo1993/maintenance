# Multi-step operational transaction integrity review — 2026-12-07

## Scope and method

Read-only source review of the current branch:
- `maintenance-site/app.js` (compiled browser bundle; blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`)
- `maintenance-site/netlify/functions/data.js` (blob SHA `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`)
- `maintenance-site/netlify/functions/lib/equipment-transfer-policy.js` (design-stage helper; blob SHA `2f25d377437e445240d93ae7cd2768bf2bd0ea1d`)
- Relevant test files: `equipment-transfer-policy.test.js`, `data-function.test.js`.

No production endpoint was called. No business records, image payloads, credentials, or secrets were read. No SQL, database, Auth, RLS, grant, runtime, Netlify, deployment, merge, or branch-history rewrite was performed.

## Executive conclusion

**Confirmed high-severity integrity gap:** several user-facing business operations are represented as multiple independent whole-collection writes. The browser awaits each request in sequence, but there is no server-side transaction spanning the related collections/records and no compensating rollback. A later-step failure can leave a durable partial business operation.

This is a source-code finding. The exact deployed Netlify artifact and real-world failure frequency are not established.

## 1. Invoice and spare-parts receipt

### Confirmed sequence

The invoice save callback in the browser bundle:
1. Builds a new invoice header and one or more spare-parts records in memory.
2. Calls the pre-save version check for the `invoices` collection.
3. Calls the pre-save version check for the `spareparts` collection.
4. POSTs the full updated `invoices` collection.
5. POSTs the full updated `spareparts` collection.
6. Updates local React state and attempts activity logging.

The two pre-save checks are separate reads; they do not reserve either collection or make the later writes atomic.

### Failure outcomes

- If the invoice POST succeeds and the spare-parts POST fails, the invoice header remains persisted without its intended parts rows.
- If the invoice POST fails, the second write is not reached.
- There is no compensating delete/restore or transaction spanning the two collections.
- The activity logger catches and suppresses its own persistence failure, so successful business writes can exist without a durable activity entry.

### Classification

**Confirmed partial-commit possibility.** The normal code path has ordered awaits, not a cross-collection transaction.

## 2. Equipment/accessory transfer

### Confirmed sequence

The transfer UI uses the generic collection editor for `transfers`. Its save handler:
1. Builds the next transfer array.
2. Persists the full `transfers` collection with `il()`.
3. Updates local transfer state.
4. Calls the activity logger (which suppresses its own persistence failure).
5. Calls the `onAfterSave` callback.

For a newly added transfer with a destination site, the callback separately:
- Persists the full `equipment` collection with the asset's `site_id` changed, if an equipment ID matches; and
- Persists the full `accessories` collection with the accessory's `site_id` changed, if an accessory ID matches.

These writes are sequential and independent. The callback's update branch is conditioned on the generic editor's new-record flag; editing an existing transfer does not perform the same location update in the inspected code.

### Failure outcomes

- If the transfer row is saved but the equipment update fails, the transfer history can show the destination while the equipment record retains its previous site.
- If equipment update succeeds but accessory update fails for a transfer that references both, the records can diverge.
- The generic editor catches the callback error and displays a save error, but it does not undo the already-saved transfer row or earlier location update.
- There is no atomic server transaction or compensation in this path.

### Additional design/runtime distinction

The separate `equipment-transfer-policy.js` helper models a richer lifecycle (request, manager approval, source handover, destination receipt, completion, asset version increment). Its header explicitly states it is not wired to the production UI, Netlify handler, database, or RLS. Its unit tests validate the pure helper only; they do not validate the live generic transfer save path or transaction integrity.

### Classification

**Confirmed partial-commit possibility and lifecycle mismatch.** The production UI path is a simple transfer-record-plus-site-update sequence; the richer lifecycle helper is design-stage only.

## 3. Invoice image-key migration

The administrative image migration routine writes each separate image key first and verifies that key by reading it back. After processing images, it updates the invoice collection and then the spare-parts collection to replace inline image data with image-key references.

- A failure while writing a later image can leave earlier image-key rows stored while source collection values remain unchanged.
- If invoice collection update succeeds and spare-parts collection update fails, only the invoice references have been migrated.
- The routine does not remove the source image from its original record before the key write is verified; this is a useful safety property, but it does not make the whole migration atomic.
- No cleanup/rollback of already-created image-key rows is implemented on later failure.

**Confirmed non-atomic migration; orphan image keys or mixed migration state are possible.** The inspected routine intentionally avoids deleting source images on a failed verification.

## 4. Shared persistence behavior

The browser's `il()` helper:
- Performs a client-side pre-save GET/fingerprint comparison through `bo()` for ordinary saves.
- POSTs a complete array to the Netlify function.
- Performs a follow-up GET and checks the returned array length, not an authoritative version or full canonical content digest.
- Does not coordinate multiple collection writes as one transaction.

The Netlify function accepts one key/value array per POST and upserts it to `app_storage`; it does not provide a multi-key transaction or expected-version compare-and-swap. The client-side pre-check remains vulnerable to the already documented time-of-check/time-of-use race between the read and POST.

## 5. Work orders and other flows

The inspected work-order policy helper is a pure policy module and is not evidence of transactional wiring. This review did not establish a comparable multi-collection work-order save sequence in the compiled bundle. Work-order creation/editing should be traced separately from the source/build artifact when available; do not infer that the helper tests prove live work-order enforcement.

## 6. Test coverage and evidence limits

- `equipment-transfer-policy.test.js` exercises the pure lifecycle helper with synthetic actors/assets. It does not invoke the generic UI editor, `iv`, `il`, Netlify handler, or Supabase transaction.
- `data-function.test.js` mocks HTTPS and tests the single-key Netlify handler. It does not test a multi-collection transaction, partial failure between invoice and parts writes, compensation, idempotency, or concurrent business workflows.
- No dedicated integration/failure-injection tests were identified for invoice-header-plus-parts persistence, transfer-record-plus-asset-site persistence, or image-migration rollback.
- The previously recorded CI result (142 passing tests) remains unit/synthetic evidence and does not close these integration gaps.

## 7. Recommended target design (not implemented)

1. Move each business operation behind one authenticated server endpoint with a verified principal and server-derived site scope.
2. Use a database transaction/RPC or normalized relational write path to commit invoice header and parts together; similarly commit transfer state and asset location together.
3. Add idempotency keys and server-side expected-version checks to prevent duplicate retries and lost updates.
4. For transfers, make the approved lifecycle explicit and persist request/approval/handover/receipt/completion evidence with actor identities from verified sessions.
5. For image migration, use resumable per-image checkpoints, durable verification, and safe cleanup only after source/reference integrity is proven; do not remove original images as a shortcut.
6. Add isolated failure-injection tests for every boundary: fail first write, fail second write, fail verification read, retry after timeout, duplicate submit, and two concurrent writers.
7. Keep an operation-level audit/outbox event in the same transaction as the business change; do not let a swallowed audit failure create a false success impression.

## 8. Operational decision

**Do not patch the current live save sequence by simply reordering browser calls or adding client-side rollback.** A browser rollback can itself fail and can overwrite a concurrent user's newer data. The safe correction requires a tested server-side transactional boundary and a migration/rollout plan compatible with the legacy `app_storage` model.

Before implementation: recover/identify maintainable frontend source and build process, create an isolated schema-compatible test environment, prove backup and restore readiness for production database plus JSONB image payloads, and test the new endpoint against synthetic data. Production changes require separate explicit approval.

## Change record

Documentation only. No application code, tests, database, business records, Auth identities, roles, site assignments, RLS/grants, Netlify settings, deployment, merge, or production behavior changed.
