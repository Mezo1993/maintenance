# Invoice and attachment write-path audit — 2026-12-06

## Status and scope

Read-only static review of the current GitHub remediation branch:
- Repository: `Mezo1993/maintenance`
- Branch: `maintenance/security-remediation-2026-12-06`
- File: `maintenance-site/app.js`
- Reviewed the minified invoice-create callback and image-migration callback by source offsets.
- No production records, invoice contents, image payloads, credentials, or user passwords were read.
- No source application bundle was changed.

This is a source-code finding, not proof that any production invoice or image is currently damaged.

## Confirmed invoice-create sequence

The invoice creation callback performs these operations in order:

1. Generates a new invoice ID with the `INV` prefix.
2. If an invoice image is present, writes it to a separate key `invimg-${invoiceId}` before saving the parent invoice.
3. Builds invoice metadata and spare-part rows with new part IDs.
4. Calls the existing pre-save checks for `invoices` and `spareparts`.
5. Writes the complete `invoices` array.
6. Writes the complete `spareparts` array.
7. Updates local UI state and records the activity event.

The writes are separate network operations; no transaction spans image, invoice, and spare-part collections.

### Failure implications

| Failure point | Possible persisted state | Safe handling needed |
|---|---|---|
| Image write succeeds, invoice pre-save check or write fails | Image key may exist without a parent reference | Durable operation ID, staged-object manifest, safe retry/reconciliation |
| Invoice collection write succeeds, spare-parts write fails | Invoice exists while one or more associated part rows are absent | Transactional parent/parts commit or durable multi-step workflow with idempotent recovery |
| Request times out after server commit | Client may not know whether the write committed | Query operation ID and return original committed result; do not create a new invoice ID on blind retry |
| Two users update same collection | A stale full-array replacement can overwrite another user's changes | Atomic expected-version compare-and-swap |
| Parent references image key but image write is unavailable | Invoice may display without its image | Verify image bytes and reference before finalizing parent metadata |

The UI callback currently creates fresh IDs when invoked. A blind user retry after an ambiguous timeout can therefore create a second invoice/part set unless a stable operation ID and server-side idempotency record are introduced.

## Confirmed image-migration sequence

The image migration routine:
- Reads invoice and spare-part arrays.
- Writes embedded data URLs to separate image keys.
- Verifies returned data by array presence and string length.
- Builds replacement parent arrays with embedded image fields cleared and `image_key` references populated.
- Saves the invoice array and then the spare-parts array as separate full-array writes.

If image-key write succeeds but a later parent save fails, the original embedded image remains in the parent array because the replacement array was not committed. A new image key may remain unreferenced. This is an orphan candidate, not evidence of image loss.

String-length comparison is not cryptographic integrity verification and does not prove decoded image bytes are identical.

## Existing safeguards and their limits

- The current client has a pre-save read/check before full-array writes. It is not atomic and cannot close the time-of-check/time-of-use race.
- The current post-save verification checks array length, not a canonical content digest.
- `versioned-write-policy.js` tests decision logic only. It does not lock a database row, calculate the digest, write data, or create an idempotency record.
- `auth-boundary.js` and `authorization-policy.js` are not wired into the current data handler.
- The data handler has no explicit request-body size limit before JSON parsing/forwarding. Do not add an arbitrary limit until maximum legitimate payload sizes have been measured in a safe environment.

## Required remediation design

1. Recover a reproducible, readable browser source and build pipeline; do not patch minified `app.js`.
2. Introduce a stable operation ID before the first side effect and reuse it across retries.
3. Stage image objects immutably; store byte digest, content type, dimensions, owner/site scope, and operation ID.
4. Verify decoded bytes using SHA-256; never treat string length as sufficient.
5. Commit invoice metadata and associated spare-part rows atomically, with expected versions for every affected collection or a normalized transactional model.
6. Make the parent reference commit idempotent; same operation ID and digest returns the original result, while same ID/different digest is rejected.
7. Keep staged images on failed parent commit for retry and reconciliation; do not auto-delete potential orphans.
8. Reconcile all image keys against all parent references, report missing references and orphan candidates, and require explicit disposition before cleanup.
9. Test network timeouts both before and after server commit, partial failures at each step, concurrent users, duplicate retries, invalid image bytes, and recovery from a durable checkpoint.
10. Keep legacy data authoritative until exact record and image-byte parity is proven in an isolated environment.

## Release gate

Do not enable invoice/attachment transactional enforcement or migrate existing image keys until:
- A reproducible source/build pipeline exists.
- Trusted identity and site authorization are enforced server-side.
- Atomic versioned writes and idempotency are implemented and tested under concurrency.
- Every existing invoice/part/image reference is reconciled without unexplained missing items.
- A full backup/restore test includes every separately stored image.
- Rollback accounts for writes made after cutover; no old snapshot is restored over newer production data.

## Explicit non-actions

No SQL, schema, RLS, grants, production data, image payload, storage object, Netlify configuration, merge, or deployment was changed. No live write or failure injection was attempted.

## Verification status of the current remediation branch

At the time this audit was committed:
- Pull request #1 remained open, Draft, and unmerged.
- The latest observed GitHub Actions run `47690449488` completed successfully for commit `3be6571f380b5015d62cb4767c8c82d2048b1b51`.
- The run syntax-checked the shipped browser bundle and ran isolated data-function and authorization-policy tests.
- These tests do not exercise invoice creation in a browser, transactional database writes, Supabase Auth, site isolation in the live API, or attachment restore.
