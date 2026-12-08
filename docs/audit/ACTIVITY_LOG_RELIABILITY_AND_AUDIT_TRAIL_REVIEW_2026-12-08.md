# Activity Log Reliability and Audit-Trail Review — 2026-12-08

## Scope and method
Read-only review of the current `maintenance-site/app.js` on `main` (SHA `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`) and aggregate-only inspection of production `app_storage.activitylog`. No production rows, application code, permissions, or deployment settings were changed.

## Production snapshot
- Current stored events: 109.
- Oldest event timestamp: 2026-10-06 11:55:53.493+00.
- Newest event timestamp: 2026-12-06 05:45:47.292+00.
- Missing values among the UI's core fields (`by_name`, `action`, `section`, `at`, `record`, `id`): 0.
- Distinct event IDs: 109; duplicate IDs in the current array: 0.
- Actions: 77 `إضافة`, 30 `تعديل`, 1 `دمج معدات`, 1 malformed-encoding action value.
- Sections: invoices 48, spareparts 34, equipment 20, users 3, sites 2, transfers 2.
- No deletion action appears in the current action distribution. This is an observation about the stored sample, not proof that no deletion has ever occurred.

## Confirmed implementation findings

### 1. Actor identity is client-asserted
The event builder assigns `by` from the locally selected user's `username` and `by_name` from `full_name`. This application uses local credential comparison rather than a verified Supabase Auth identity/session. Therefore these fields are labels supplied by the browser, not independently authenticated attribution.

### 2. No before/after evidence
Each event stores `id`, `at`, `by`, `by_name`, `section`, `action`, and `record`. The event does not store the previous record, resulting record snapshot, changed field list, request/session identifier, or server-side actor identity. It cannot independently reconstruct what changed.

### 3. Browser-generated time
The timestamp is generated using the browser's `new Date().toISOString()`. It is UTC-formatted, but the client controls the clock; it is not a trusted server timestamp.

### 4. Best-effort logging can fail silently
The logger prepends the event to in-memory state, keeps only the first 500 entries, and attempts to save the entire `activitylog` array. Its save failure is caught and ignored. In the generic CRUD save flow, the main collection save completes before the logger is called, and the logger promise is not awaited. Consequently, a successful business-data change can occur without a durable corresponding activity event.

### 5. Log persistence bypasses the normal concurrency preflight
The logger calls `il("activitylog", nextArray, true)`. The `true` flag bypasses the normal `bo()` fingerprint preflight. The whole array is then POSTed as a replacement value. Two browser sessions can therefore overwrite each other's concurrent log additions; this is separate from the 500-entry retention cap.

### 6. The log is not tamper-resistant
The activity log is stored in the same generic `app_storage` collection mechanism as application data. The previously audited API has no authenticated actor/role/site authorization, and the production table currently has RLS disabled and broad grants. A client able to write collections through that API can potentially forge or replace activity-log content. No server-side append-only enforcement, immutable audit table, cryptographic chaining, or external archival was found in this implementation review.

### 7. Coverage is incomplete / not demonstrated
The generic collection editor invokes the logger for its add/edit save path. The current event sample contains no delete action, and the log schema does not represent before/after values. Special multi-step workflows (such as invoice/parts operations, transfers, imports, and image movement) need separate coverage tests; the present event list alone cannot prove that every sub-operation or partial failure is logged. Authentication/session events and permission changes are also not independently evidenced by the logger design.

## Classification
- **Confirmed defects:** client-asserted actor; browser-generated timestamp; no before/after snapshots; silent best-effort logging; full-array write without concurrency preflight; 500-event cap; no tamper resistance.
- **Operational risk:** activitylog is not a dependable compliance or forensic audit trail and must not be treated as authoritative proof of who changed what.
- **Not established:** no evidence in this review that a user forged, deleted, or exploited log entries; no claim that any production data was lost because of these defects.

## Recommended remediation design (not implemented)
1. Preserve the current log data; do not reset or replace the existing collection.
2. Move audit-event creation to a trusted server-side path that derives actor identity from a verified session.
3. Record server timestamp, action, entity, stable record ID, scoped site/branch, request correlation ID, and redacted before/after diffs.
4. Make events append-only with restricted database privileges and RLS; deny ordinary client update/delete.
5. Use transactional event insertion with the business mutation where feasible; otherwise use an outbox/reconciliation pattern.
6. Define retention and archival explicitly; do not silently truncate at 500.
7. Add tests for create/update/delete, imports, invoices/parts, transfers, image operations, permission changes, and failed writes.
8. Do not implement these changes until a separate plan is reviewed, backups/restoration capability is verified, and explicit approval is obtained.

## Safety
This report is documentation only. No SQL writes, migrations, RLS/GRANT changes, source-code changes, merges, or deployments were performed.
