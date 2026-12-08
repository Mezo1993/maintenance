# Preventive Maintenance Assignment and Work-Order Traceability Recheck — 2026-12-08

## Scope and evidence
Read-only recheck of:
- Production Supabase project: `ccypshhswmzsyevprzyt`
- Operational collection: `public.app_storage`, key `pmplans`
- Current frontend source: `maintenance-site/app.js` on `main`
- Source SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Database snapshot date: `2026-12-08`

This report supplements the existing preventive-maintenance schedule and execution audits. It does not replace them.

## 1. Rechecked plan data
The `pmplans` JSON array contains 212 records:
- 212 have `pm_id` and `equipment_id`.
- 212 have valid positive `interval_days` (2 at 30 days, 49 at 60 days, 161 at 90 days).
- 212 have `last_done_at` and `next_due_at`; all last-done values are `2026-09-01`.
- All 212 are overdue by `next_due_at` compared with the database date `2026-12-08`.
- 212 lack `site_id`.
- 212 lack all checked plan-level assignee fields: `assigned_to`, `technician_id`, and `assignee`.
- None of the 212 plan records contains the checked execution-history or work-order reference fields: `completion_history`, `history`, `completed_at`, `completed_by`, `work_order_id`, or `wo_id`.

The shared last-done date is stored data only; it is not proof that work was actually performed.

## 2. Work-order linkage recheck
The production `workorders` collection contains 30 records. None contains the checked PM reference fields `pm_id`, `pm_plan_id`, or `preventive_plan_id`.
The current work-order form and PM form inspected in `app.js` do not expose a cross-reference between a PM plan and a work order. No end-to-end plan-to-execution trace is represented in these inspected records and UI paths.

## 3. UI mutation and permission behavior
The PM page passes `storageKey: "pmplans"` to the generic CRUD component `Bl`.
- The visible PM form contains only `equipment_id` and `notes`.
- The page sets `canEdit: fl`; in the current frontend role map, `fl` is true at role level 1 or above.
- The generic CRUD component supplies add, edit, and delete callbacks. Delete filters the selected record from the local array and saves the resulting full collection.
- This is generic record maintenance, not a controlled PM lifecycle. No special approval, execution, completion, or history-preservation guard is wired to the PM page.
- This is frontend behavior only. Server-side authentication, role authorization, and site isolation are not enforced by this UI component; separate API/security audits document the backend boundary.

No deletion or mutation was performed, and this report does not claim that any user has used the delete capability.

## 4. Confirmed findings vs unknowns
| Finding | Classification |
|---|---|
| 212 plans have no plan-level assignee in the checked fields | Confirmed production snapshot |
| No PM execution-history/completion fields in the checked plan records | Confirmed production snapshot |
| No checked PM foreign-key fields in 30 work orders | Confirmed production snapshot |
| PM page uses generic add/edit/delete CRUD | Confirmed source behavior |
| PM page has no dedicated execution or approval action | Confirmed source behavior |
| Actual maintenance may have been recorded on paper or elsewhere | Unknown; external records not inspected |
| Whether all plans remain operationally required | Unknown; requires maintenance-owner validation |

## 5. Safe design implications — not implemented
1. Preserve all existing plan records and IDs.
2. Do not assign technicians or create work orders by guessing from current equipment/site data.
3. Design plan assignment separately from actual execution history.
4. Record each execution as an append-only event with executor, actual timestamp, checklist/results, parts/labor, evidence, and verifier as applicable.
5. Link each PM execution to its source plan and, where appropriate, a work order using a stable explicit reference.
6. Advance `last_done_at` and `next_due_at` only after a verified execution event, using the approved scheduling rule.
7. Prevent routine plan editing/deletion from erasing execution history; define archival/deactivation and audited correction paths.
8. Enforce role and site permissions server-side before any production implementation.
9. Test using a truly synthetic isolated environment; the existing test project mirrors production data and remains sensitive.
10. Obtain explicit approval, verify restorable backups, and prepare rollback before any production schema, permission, or code change.

## 6. Change status
- Production data writes: none.
- SQL DDL/DML or migrations: none.
- RLS/GRANT/REVOKE changes: none.
- Application source changes: none.
- Merge or deployment: none.
