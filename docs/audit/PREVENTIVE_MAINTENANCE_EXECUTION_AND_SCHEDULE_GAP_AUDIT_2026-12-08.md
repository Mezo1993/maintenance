# Preventive Maintenance Schedule and Execution Workflow Audit — 2026-12-08

## Scope and evidence
Read-only review of production legacy data and current frontend source on `main`.
- Source: `maintenance-site/app.js`
- Source SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Production project: `ccypshhswmzsyevprzyt`
- Operational collection: `public.app_storage`, key `pmplans`

No data, schema, permission, source, deployment, or branch merge changes were made.

## 1. Current schedule data snapshot
The current `pmplans` collection contains 212 records.
- All 212 have an `equipment_id`.
- All 212 have `interval_days`.
- All 212 have `last_done_at`.
- All 212 have `next_due_at`.
- All 212 lack `site_id`.

Current interval distribution:
| Interval | Records | last_done_at | next_due_at |
|---|---:|---|---|
| 30 days | 2 | 2026-09-01 | 2026-10-01 |
| 60 days | 49 | 2026-09-01 | 2026-10-31 |
| 90 days | 161 | 2026-09-01 | 2026-11-30 |

All 212 `next_due_at` dates are earlier than the audit date 2026-12-08, so all are overdue by date comparison. This is a schedule-state observation, not proof that the maintenance was not performed outside the application.

## 2. Current frontend implementation
The current PM page uses the generic collection CRUD component with:
- storage key `pmplans`
- ID field `pm_id`
- columns: `pm_id`, `equipment_id`, `notes`
- form fields: `equipment_id`, `notes`

The current source does not reference `interval_days`, `last_done_at`, or `next_due_at`. Therefore the 212 stored schedules are not displayed, edited, or operationally advanced by this page. Editing notes or equipment through the current form does not constitute execution logging or schedule completion.

## 3. Execution workflow gaps
The current UI does not provide a complete PM execution record with:
- actual completion timestamp and executor identity
- checklist/tasks performed and results
- measurements and units
- condition before/after
- materials/parts and labor used
- evidence/attachments
- verification or approval
- reason for deferral, cancellation, or missed service

There is no evidence in the inspected frontend that completing a PM plan updates `last_done_at` and `next_due_at`, or that a completed task is recorded as a separate durable execution event.

## 4. Site and access implications
All 212 PM records lack `site_id`. Existing UI derives site scope through equipment resolution in some shared filtering paths. This is not historical site attribution and is not a server-side authorization boundary. Equipment transfers can change current site and thereby affect the apparent site of a historical PM plan.

Production public-table RLS and API authorization weaknesses are documented in separate security audits. No policy or grant changes were made here.

## 5. Data quality and interpretation cautions
- A common `last_done_at` value of 2026-09-01 across all records may be a bulk initialization/import date; it is not proof that all 212 tasks were actually performed that day.
- The stored schedule values are internally consistent: each `next_due_at` equals `last_done_at` plus `interval_days`.
- Do not automatically mark plans complete, change last-done dates, roll due dates forward, or assign sites.
- Before changing any schedule, verify actual maintenance records with an authoritative source and preserve the previous values.
- The absence of `site_id` must not be repaired by copying equipment's current site without a documented historical/effective-date rule.

## 6. Classification
| Finding | Classification |
|---|---|
| 212 PM schedule records exist | Confirmed snapshot |
| All 212 have equipment, interval, last-done and next-due fields | Confirmed snapshot |
| All 212 are date-overdue as of 2026-12-08 | Confirmed date comparison |
| All 212 have no site_id | Confirmed snapshot |
| PM UI only displays equipment and notes | Confirmed frontend behavior |
| PM UI ignores interval and schedule dates | Confirmed frontend gap |
| Actual work was performed on 2026-09-01 | Unknown; do not infer |
| All overdue tasks were missed in reality | Unknown; application data alone cannot prove this |
| Correct historical site for each plan | Unknown without effective-dated evidence |

## 7. Safe remediation proposal (not executed)
1. Preserve all 212 legacy records unchanged.
2. Confirm with maintenance operations whether the shared 2026-09-01 date represents actual execution, migration, or initial setup.
3. Define PM plan lifecycle separately from PM execution history.
4. Add a distinct execution record only after schema and authorization design is approved; do not overload the plan's notes field as a history log.
5. Define scheduling rules for interval-based and calendar-based plans, timezone, grace periods, deferrals, missed tasks, and next-due calculation.
6. Define technician execution, supervisor verification, and engineer/manager visibility according to the six approved roles without changing current assignments.
7. Define site attribution using effective-dated asset location or an explicit plan site; do not derive historical site from current equipment location.
8. Design server-side authorization, conflict-safe writes, and audit history before UI changes.
9. Test on a truly synthetic isolated environment. The existing test project mirrors production data and must remain treated as sensitive.
10. Verify restorable backups and prepare rollback before any production migration, then obtain explicit approval.

## 8. Change status
- Production writes: none.
- Schema/RLS/GRANT changes: none.
- Source changes: none.
- Merge/deployment: none.

## 9. Limitations
This audit is based on the current source snapshot and read-only data query. It does not establish whether work is tracked in paper forms or external systems. The live Netlify deployment was not independently verified in the prior network attempt.
