# Work Order Lifecycle and Execution Workflow Audit — 2026-12-08

## Scope and method
Read-only review of the current `main` frontend bundle and production Supabase metadata/data summaries. No source files on production branch were changed. No SQL writes, schema changes, permission changes, merges, or deployments were performed.

Application source:
- `maintenance-site/app.js`
- SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`

Production project:
- Project ID: `ccypshhswmzsyevprzyt`
- Current legacy `app_storage` key `workorders`: 30 records.

## Confirmed findings

### 1. Current work-order UI
The current work-order table exposes the following fields:
- Work-order number (`wo_id`)
- Equipment
- Fault category
- Description
- Status
- Priority
- Open date
- Close date
- A displayed site value resolved through the existing site-resolution logic

The edit form currently exposes:
- `equipment_id`
- `type`
- `fault_category`
- `description`
- `status`
- `priority`

No current frontend references were found for `assigned_to` or `technician_id`. The form does not capture acceptance, start time, diagnosis, actions performed, labor hours, used spare parts, readings, or a distinct approval actor/time.

### 2. Close-date behavior
The work-order save hook:
- Sets `opened_at` if it is missing.
- When status is exactly Arabic `مكتمل`, sets `closed_at` if it is absent.
- When status is not exactly `مكتمل`, deletes `closed_at` from the object being saved.

This means the application currently treats a single status label as the trigger for close-date assignment. The code does not establish a separate close/verify/approve workflow. Statuses such as `تم التسليم` or `ملغي` must not be assumed to have equivalent close semantics without explicit testing and business confirmation.

### 3. Generic CRUD and deletion
Work orders use the generic collection CRUD component:
- A save constructs a replacement array for the entire `workorders` collection.
- A delete filters the selected record from the local array and writes the full replacement collection.
- No work-order-specific guard was found to prevent deletion when related history, parts, attendance, or other references exist.
- This whole-collection save pattern is susceptible to concurrent-update overwrites; a preflight fingerprint check elsewhere in the application is not an atomic compare-and-swap.

These are confirmed code-level design risks, not evidence that records have been lost.

### 4. Production legacy work-order data
Read-only query of `public.app_storage.value` confirmed:
- `workorders`: 30 records.
- 0 of 30 contain `assigned_to`.
- 0 of 30 contain `closed_at`.
- 0 of 30 contain `resolution`.
- 0 of 30 contain `site_id`.

Prior read-only audit found all 30 have status `مفتوح`, the same `opened_at` date (2026-09-01), and no recorded completion dates. This snapshot is time-specific and should be rechecked before any later migration or reporting decision.

No attempt was made to infer the correct site, technician, resolution, or completion date for any record.

### 5. Normalized schema versus live application model
The production normalized `public.work_orders` table includes:
- `assigned_to` and `reported_by` references to `public.users`
- `opened_at`, `closed_at`
- `description`, `resolution`
- `equipment_id`, `type`, `priority`, `status`

Related normalized structures include:
- `public.work_order_parts` linking work orders and spare parts
- `public.attendance` linking attendance entries to work orders
- `public.employees`

At the time of the latest schema/table scan, the normalized tables had zero rows, while the operational work-order records were in the legacy JSONB collection. The frontend does not use the normalized work-order fields as its operational workflow. Their presence in schema metadata is not evidence that assignment, labor, or parts consumption is live.

### 6. Security and site isolation
The production schema scan again reported RLS disabled on all 14 public tables, including `app_storage` and normalized work-order tables. Earlier privilege review found broad table privileges for `anon` and `authenticated`. The current work-order API path is not authenticated or scoped by role/site at the server boundary.

This is a critical security finding. Enabling RLS alone without a complete policy and API transition plan could interrupt current application access. No remediation was executed.

## Classification

| Finding | Classification |
|---|---|
| No technician assignment or technician workflow in current UI | Confirmed functional gap |
| No diagnosis, work performed, labor, or close-out evidence fields in current UI | Confirmed functional gap |
| Normalized work-order schema unused by current frontend workflow | Confirmed architecture mismatch |
| 30 legacy work orders lack assignee, close date, resolution, and site_id | Confirmed snapshot fact |
| Single status string controls close-date assignment | Confirmed workflow limitation |
| Whole-array replacement and non-atomic concurrency check | Confirmed data-integrity risk |
| Delete lacks a work-order-specific relationship/history guard | Confirmed code-level risk |
| Public tables have RLS disabled and broad client-role grants | Confirmed critical security exposure |
| Correct technician/site/close-out values for historical records | Unknown; requires authoritative evidence |

## Safe remediation sequence (proposal only)
1. Preserve the legacy collection as the current source of truth until a verified migration design is approved.
2. Define the work-order state machine and allowed transitions for the six approved roles without changing current role assignments.
3. Define the minimum execution record: assignee, accepted/start/completion timestamps, diagnosis, actions, labor, parts usage, readings, verification, and cancellation reason where applicable.
4. Establish immutable historical-site attribution rules; do not infer a historical site from an equipment's current location.
5. Design authenticated server-side authorization and site scoping before changing the UI or data API.
6. Design conflict-safe record-level writes and transactional linkage for work order, parts usage, and audit events.
7. Build and test on a genuinely isolated synthetic environment; the current test project contains production-matching data and must be treated as sensitive.
8. Plan a reversible, additive migration only after backup/restore capability and data reconciliation are verified and the user explicitly approves.
9. Test role-by-role, site-by-site, concurrent edits, partial failures, exports, and existing workflows before any production deployment.

## Change and deployment status
- Production database writes: none.
- RLS/GRANT changes: none.
- Production source edits: none.
- PR merges: none.
- Netlify deployments: none.
- User/account/role changes: none.

## Evidence limitations
This is a static code and read-only data audit. It does not prove whether external operational procedures capture information outside the application, nor does it prove exploitation or historical data loss. The live Netlify deployment could not be independently fetched in the previous network check; deployed behavior still requires a browser-side verification.
