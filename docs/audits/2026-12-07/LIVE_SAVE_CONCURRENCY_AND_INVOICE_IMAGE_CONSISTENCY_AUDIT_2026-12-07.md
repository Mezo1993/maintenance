# Live save, concurrency, invoice, and image consistency audit — 2026-12-07

## Classification

Confirmed source-level design weaknesses in the current browser/Netlify save path. This is not evidence that a specific production record has already been lost or corrupted.

## Sources reviewed

- `maintenance-site/app.js` (remediation branch; shipped/minified browser bundle)
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/data.js`

The two data-function copies have the same Git blob SHA `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b` at this review.

No production API calls or database reads/writes were made for this source audit.

## 1. Existing client-side concurrency guard

The browser bundle implements:
- `Sl(key)`: loads a collection and records a deterministic client-side snapshot hash.
- `bo(key)`: reloads the collection before save and rejects if its current hash differs from the remembered hash.
- `il(key, value)`: normally invokes `bo`, sends the complete collection array via POST, then GETs the collection again.

This is a useful defensive check, but it is not an atomic compare-and-swap:
1. Two clients can both complete `bo` against the same old state.
2. Both can then POST their full arrays.
3. The later upsert can overwrite the earlier update.
4. The check and write are separate HTTP requests, leaving a time-of-check/time-of-use race.

The server does not receive an expected version/hash and does not compare-and-write atomically. The Netlify handler generates its own `updated_at` timestamp when it processes the POST, but that timestamp is informational: the browser does not submit a previously observed value as a precondition and the handler does not use it to reject stale writes.

## 2. Save verification is weaker than its message implies

After POST, `il` performs a GET and checks only the saved array length against the submitted array length. It does not compare the saved content/hash to the submitted content.

Therefore equal-length but different content can pass the length check. This is not proof that this has happened in production; it is a confirmed verification weakness in the code.

The server returns `updated_at`, but the browser save path does not use it as a concurrency token. The handler generates the timestamp on the client and performs a normal upsert by key.

## 3. Full-collection overwrite model

The browser constructs new arrays for ordinary create/edit/delete actions and sends the entire array. The handler upserts the entire JSON value for the collection key.

Consequences:
- unrelated concurrent changes to the same collection can be lost;
- the server cannot distinguish an authorized single-record change from a client replacement of the entire collection;
- record-level validation, conflict resolution, and durable idempotency are absent;
- retry behavior depends on client state rather than a server-side operation identity.

This requires a record-level or transaction-capable API design. A simple retry around the current full-array POST would not solve it.

## 4. Invoice and spare-part save is multi-step

The invoice creation callback:
1. optionally saves the invoice image under a separate `invimg-...` key;
2. builds the invoice header and spare-part line records;
3. checks the current invoice collection snapshot;
4. checks the current spare-part collection snapshot;
5. writes the complete invoice collection;
6. writes the complete spare-parts collection.

These are separate requests, not one database transaction. If an intermediate operation fails, partial business state can remain. For example, the invoice header may be saved while its spare-part lines are not, or an image key may exist before its parent record is saved.

No cleanup or compensating transaction is currently established by this path. Do not automatically delete such keys: an apparently orphaned image may still be referenced by an existing or concurrently edited record.

## 5. Image migration is also multi-step

The image migration flow:
- writes each image to a separate key;
- builds updated invoice and spare-part arrays containing image_key references;
- writes the invoice collection;
- then writes the spare-parts collection.

It also invokes the collection save helper with its explicit bypass flag, which skips the normal client snapshot comparison. The flow checks image-key array length after each image write, not byte-for-byte image content or durable parent/reference consistency.

If the migration stops partway through, image keys can exist before parent references are committed, and one parent collection may be updated while the other is not. No automatic deletion is performed, which is safer than risking removal of an image still referenced elsewhere, but the migration is not transactional.

## 6. Transfer callback coupling

The existing UI saves the transfer collection first. Its after-save callback then separately updates equipment and/or accessory site values. These writes are not atomic. A failure between them can leave transfer history and asset location inconsistent.

The design-stage transfer policy helper is not connected to this UI or live handler.

## 7. Safe target architecture

Do not patch this by adding another browser-side read-before-write check. The required design is:

### A. Atomic record operations
- A server endpoint accepts a narrow business command or record-level patch, not a replacement collection.
- Server loads trusted persisted state and resolves the affected record(s).
- A transaction validates the current version and writes all related rows/events together.
- The response returns canonical committed records and a server-generated version.

### B. Optimistic concurrency
- Every mutable record or aggregate has a monotonic version.
- Client sends `expected_version`.
- Server updates only if the persisted version still matches.
- A mismatch returns a conflict response and does not overwrite newer state.
- Conflict UI offers reload/compare/reapply; never silently retry a stale full-array write.

### C. Idempotency
- Each logical command has an idempotency key generated once by the client.
- Server persists command outcome and returns the same outcome for safe retries.
- Duplicate invoice creation, transfer receipt, image attach, and other non-repeatable actions must not create duplicates.

### D. Invoice and image consistency
- Save invoice header and its spare-part lines in one database transaction.
- Use stable image object identifiers and a staged upload/finalize flow.
- Finalize the parent references only after object upload verification.
- Keep old image keys until references are proven absent and a separately approved retention/cleanup policy exists.
- Reconcile interrupted uploads and incomplete invoice aggregates through read-only reporting first.

### E. Legacy compatibility and rollout
- Preserve existing `app_storage` keys and all current rows.
- Build the new path alongside the legacy path in an isolated environment.
- Add read-only shadow comparisons and synthetic concurrency/failure-injection tests.
- Migrate one business operation at a time with a compatibility window.
- Do not cut over until backup restore, authorization, concurrency, idempotency, and rollback gates pass.

## 8. Explicit non-actions

This review made no code changes, production API calls, database queries or mutations, SQL, migrations, schema changes, RLS/grant changes, Auth/user/role/site membership changes, Netlify configuration changes, merges, or deployments.

No actual production data was inspected for partial invoice/image writes. The source review identifies possible partial-state outcomes; it does not assert any existing orphaned image or incomplete invoice.

## Decision

**Current save mechanism is not safe for multi-user transactional business operations.** Retain it for the live application until a tested replacement is ready; do not introduce a partial CAS patch or change the existing client contract without an approved staged migration.
