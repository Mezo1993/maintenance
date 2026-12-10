# Operational Workflow Compatibility Review — Work Orders and Preventive Maintenance

**Date:** 2026-12-07  
**Scope:** Current shipped browser bundle and disconnected lifecycle/site-policy reference helpers  
**Artifact reviewed:** `maintenance-site/app.js` blob `72a7cabe725e9f655039fb8e670748b1e2c273a8`  
**Classification:** Confirmed UI capability gaps and helper integration incompatibilities; no production record mutation

## 1. Executive summary

This review compared the live-branch browser workflow contracts with the isolated design-stage work-order and site-policy helpers.

Two confirmed integration blockers were found:
1. The work-order helper uses English lifecycle states (`closed`, `cancelled`, `approved`) while the current browser UI uses Arabic legacy statuses such as `مفتوح`, `قيد التنفيذ`, `مكتمل`, and `معلق`. The current UI stamps `closed_at` when status is `مكتمل`; the helper writes `closed` and reopens to `approved`. Direct integration against legacy records would not be backward-compatible.
2. The current PM plan editor exposes only equipment selection and notes. It does not expose a schedule interval/frequency, next-due date, checklist/procedure, assigned executor, completion record, or execution evidence. This is a confirmed UI limitation, not proof those fields do not exist in stored records.

**Decision:** Keep lifecycle helpers disconnected until a tested, lossless status/field adapter is defined. Do not bulk-update existing work-order statuses or PM records to fit helper contracts.

## 2. Work-order current UI contract (confirmed by source inspection)

The current work-order editor:
- Uses the legacy status choices `مفتوح`, `قيد التنفيذ`, `مكتمل`, and `معلق`.
- Exposes equipment, fault category, description, status, priority, opened date, and closed date.
- Requires an equipment selection.
- On save, sets `opened_at` if absent.
- Sets `closed_at` when status is `مكتمل`, and removes `closed_at` when the status is changed away from `مكتمل`.
- Does not expose technician assignment, structured closure evidence, parts used, labor hours, post-repair test, operational state, reopen reason, or cycle history in the generic editor inspected.

These are source-level UI findings. They do not prove that all current database records share identical fields or that no separate workflow exists elsewhere.

## 3. Disconnected work-order helper compatibility

The design-stage `work-order-policy.js`:
- treats `closed` and `cancelled` as terminal states;
- returns a closed work order with status `closed`;
- only reopens a work order whose status is exactly `closed`;
- returns reopened work orders with status `approved`;
- requires assignment and structured closure fields such as `technicianUserId`, `workPerformed`, `faultReason`, `diagnosisAndAction`, `postRepairTest`, `operationalState`, `closedByUserId`, and `closedAt`.

The current browser workflow instead uses the Arabic status vocabulary above and the legacy field `closed_at`. Therefore, direct helper invocation on raw legacy records is unsafe:
- a legacy `مكتمل` record is not recognized by the helper's `status === "closed"` check;
- the helper may treat a legacy completed record as non-terminal during close validation;
- a helper-generated `closed` or `approved` value is not one of the current UI's status options;
- the helper's closure object does not automatically preserve/update the legacy `closed_at` field;
- the assignment and closure evidence requirements cannot be populated reliably from the current generic form.

This is an integration incompatibility, not a production runtime defect: the helper remains disconnected from the live handler and UI.

## 4. Preventive-maintenance editor capability

The current PM plan editor uses collection `pmplans`, ID field `pm_id`, and exposes:
- `equipment_id`
- `notes`

It validates that an equipment item is selected. The current editor does not expose:
- recurrence interval or frequency;
- interval unit (days/weeks/months/operating hours);
- last performed date;
- next due date or due calculation;
- maintenance task checklist/procedure;
- required parts/tools;
- assigned technician/team;
- execution state and completion evidence;
- deferral/exception reason;
- approval or review history.

This is a confirmed UI capability gap based on the current editor definition. It does not establish that the underlying 212 legacy PM records lack other fields; that requires a separate metadata-only field inventory.

**Operational risk:** a PM record that only identifies an equipment item and notes cannot, through this editor alone, reliably drive due-date scheduling, recurrence alerts, assignment, execution, or proof of completion.

## 5. Related site-resolution constraint

The current site resolver expects canonical `site_id` and relationship fields. For invoices it requires a valid direct `site_id` before checking `equipment_ids`. The corresponding unit tests cover invoices with a canonical header site and associations, but do not test a missing header site with otherwise valid equipment associations.

This behavior fails closed and may be an intentional policy choice. Do not change it until the real invoice header shape and business ownership rule (single-site vs multi-site invoice) are established. If invoice ownership is derived from associated equipment, the resolver and tests need an explicit rule for one-site, multi-site, and mixed/unknown associations.

## 6. Required compatibility design before integration

1. Build an explicit mapping table from every observed legacy work-order status to a canonical lifecycle state; preserve original status values during transition.
2. Define how `closed_at` and any future structured closure snapshot coexist. Do not erase or rewrite legacy timestamps.
3. Resolve technician assignment using verified application-user IDs; do not infer assignment from a display name.
4. Define the treatment of legacy completed records with no closure evidence. Preserve them as historical completions; do not force retroactive evidence.
5. Introduce cycle history only through a versioned, additive transition that preserves unknown fields and prior values.
6. Define PM recurrence and execution requirements with maintenance stakeholders before altering the current PM editor or schema.
7. Add adapter tests for every legacy status, missing/unknown fields, old records, and concurrent updates.
8. Add handler-level integration tests with trusted identity and transactional/version checks before any live pilot.

## 7. Classification

| Finding | Classification | Operational significance |
|---|---|---|
| Work-order UI and helper status vocabularies differ | Confirmed integration blocker | Direct integration may mis-handle already-completed orders and create unsupported states |
| Generic work-order editor lacks assignment and structured closure evidence | Confirmed UI gap | Cannot support helper's close contract without workflow design |
| PM editor exposes only equipment and notes | Confirmed UI gap | No recurrence scheduling or execution evidence in this editor |
| Actual PM record fields beyond UI fields | Needs metadata-only verification | Do not infer stored-schema absence from UI |
| Invoice ownership without direct site ID | Needs business/data-shape verification | Current helper safely rejects unresolved invoice scope |

## 8. Non-actions

No production records were read or changed in this review. No SQL, migrations, Auth, RLS, grants, role/site assignment, runtime source, UI, CI, Netlify settings, deployment, PR merge, or user account changes occurred. The isolated helpers and tests remain design references only.
