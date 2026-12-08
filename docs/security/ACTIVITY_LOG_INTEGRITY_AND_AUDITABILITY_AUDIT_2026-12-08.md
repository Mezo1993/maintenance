# Activity Log Integrity and Auditability Audit — 2026-12-08

## Scope and method
Static inspection of `maintenance-site/app.js` on `main` and a read-only aggregate query against the current production `app_storage` row for `activitylog`. No application, database, permissions, or deployment changes were made.

- Main app blob SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- File length: 314,781 characters
- Production project: Main workshop 360 (`ccypshhswmzsyevprzyt`)
- Current activitylog array length observed: 109
- Query returned no rows missing `by`, `at`, or `record` fields. This checks presence only, not authenticity or correctness.

## Confirmed findings

### 1. Logging coverage is extremely limited
The logging helper is declared as `sl(action, section, record)`. A full-file search found one invocation: when an invoice is added, after the invoice and spare-parts collections have been written. The call records action `إضافة`, section `invoices`, and invoice number or generated invoice ID.

No invocation was found for the other inspected mutation flows, including general create/edit/delete, work orders, equipment changes, transfers, purchase-request status changes/approvals, imports/merges, exports, user/role administration, login, or logout. Therefore the current log is not a comprehensive record of user activity.

### 2. Event fields are client-generated and insufficient for attribution
Each entry is assembled in the browser with:
- `id`: client-generated ID
- `at`: browser `new Date().toISOString()`
- `by`: current in-memory username
- `by_name`: current in-memory display name
- `section`, `action`, `record`

There is no server-verified actor identity, immutable user ID, role snapshot, site scope, request/correlation ID, server timestamp, source IP/device metadata, or authenticated session reference. Browser time and actor fields are therefore not independently trustworthy.

### 3. Save failures are silently discarded
The helper prepends the new entry to the locally held list, trims it to 500, updates UI state, then calls `il("activitylog", list, true)`. The third argument bypasses the normal fingerprint preflight. Any save error is swallowed by an empty `catch`; the caller receives no failure signal and the UI can show an entry that was not persisted.

### 4. Concurrent writes can overwrite one another
The helper sends the entire activitylog array, not an append-only server operation. It bypasses the fingerprint/concurrency check. Two active clients can each build a list from stale local state and replace the other client's entries. The 500-entry cap also permanently drops older entries on subsequent successful writes. No immutable archival store or retention policy was identified.

### 5. Event detail is not an audit-grade before/after record
The helper accepts one `record` value. The sole located invocation passes an invoice number or ID, not a before/after snapshot, changed field list, reason, approval identity, or transaction reference. It cannot reliably reconstruct what changed or correlate multi-step invoice/parts writes.

### 6. Current production snapshot
A read-only aggregate query observed 109 activitylog entries. All 109 had non-empty `by`, `at`, and non-null `record` fields. Distinct observed action strings included `إضافة`, `تعديل`, `دمج معدات`, and one malformed/replacement-character variant `��عديل`. These values may reflect legacy/manual entries or earlier code; they do not prove current code emits those events. No log payloads or personal data were extracted.

## Risk classification

| Finding | Classification | Impact |
|---|---|---|
| Only invoice-add invocation found in current app bundle | Confirmed defect | Most critical user and data changes are not represented |
| Actor and timestamp are browser-supplied | Confirmed design weakness | Entries can be spoofed or misdated |
| Save errors swallowed | Confirmed defect | False appearance of successful audit logging |
| Full-array overwrite bypasses fingerprint check | Confirmed concurrency risk | Concurrent entries can be lost |
| 500-entry cap | Confirmed retention limitation | Old history is discarded |
| No before/after or transaction correlation | Confirmed limitation | Cannot establish change history or multi-step completion |
| Historical action strings differ from current call site | Requires provenance verification | Existing entries cannot be attributed to current implementation |

No evidence of malicious alteration or a specific incident was established.

## Recommendations — design only, not implemented
1. Treat existing `activitylog` as an informational UI feed, not a compliance/security audit trail.
2. Design server-side event recording tied to verified authentication identity; do not accept actor, role, timestamp, or scope as authoritative client fields.
3. Use append-only event insertion with server timestamp, immutable actor ID, action, entity type/ID, site/branch scope, request/correlation ID, and outcome.
4. For material changes, record a minimal safe change set (changed field names and approved before/after values), excluding passwords, tokens, and unnecessary personal/sensitive data.
5. Ensure the business mutation and audit event are transactionally coupled where possible; otherwise use a durable outbox/idempotency design.
6. Apply retention, access control, export, and tamper-evidence requirements before replacing or migrating the existing feed. Preserve all 109 current entries and any new entries created during the transition.
7. Do not truncate, overwrite, normalize, or delete the current activitylog as part of a future migration. Backfill provenance as unknown unless independently verified.

## Required approvals before implementation
Any schema, RLS, API, authentication, retention, or production changes require explicit approval, a verified recoverable backup, an isolated test strategy, concurrency-safe migration plan, and rollback procedure. This report makes no such changes.

## Verification status
- Static source inspected on main; SHA recorded above.
- Production aggregate query was read-only.
- No source code modified.
- No database writes, migrations, grants, RLS changes, deployments, merges, or PR creation.


## Recheck correction — 2026-12-08
A subsequent focused recheck of the minified bundle corrected the coverage statement in section 1 above. The generic collection editor `Bl` invokes its supplied `onLog` callback after successful add/edit saves; multiple operational sections pass the shared `sl` logger into this editor. Therefore, the earlier statement that the helper had only one invocation (invoice-add) was too narrow and is superseded.

The confirmed implementation still does **not** establish comprehensive coverage:
- The generic editor's visible add/edit path is logged after the primary collection save.
- The logger itself is best-effort, silently catches failures, and writes the full capped array with concurrency preflight bypassed.
- The event contains only a record identifier, not a before/after change set.
- The stored production sample has no delete action, and there is no evidence here that delete, multi-step partial writes, image relocation, import sub-operations, authentication events, or permission transitions are comprehensively captured.
- Historical entries for `workorders`, `pmplans`, `purchaserequests`, and other areas are not demonstrated by the current section distribution; absence from this snapshot is not proof that those areas have never been changed.

The separate `docs/audit/ACTIVITY_LOG_RELIABILITY_AND_AUDIT_TRAIL_REVIEW_2026-12-08.md` records the focused recheck and current aggregate snapshot. No production or application changes were made.
