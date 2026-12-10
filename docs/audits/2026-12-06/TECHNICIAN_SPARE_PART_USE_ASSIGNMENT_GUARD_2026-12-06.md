# Technician spare-part use assignment guard — 2026-12-06

## Finding

A review of the isolated authorization-policy helper found that `SPARE_PART_USE` was allowed for a technician based on role and site scope, but it was not included in the technician's assigned-work-order guard. That was weaker than the approved rule that a technician performs work only on work orders assigned to them.

## Change made on the remediation branch

- Added `ACTION.SPARE_PART_USE` to the assignment-guard action list in `maintenance-site/netlify/functions/lib/authorization-policy.js`.
- Extended `maintenance-site/test/authorization-policy.test.js` to verify:
  - The assigned technician is allowed to record spare-part use for the scoped work order.
  - A different technician is denied with `not_assigned_to_actor`.
  - Missing assignment context is denied.
  - Existing cross-site denial remains in place.

## Scope and limits

This is a pure policy-helper correction and test only. The helper is not imported by the live Netlify data handler. It does not enforce spare-part usage in the current production application and does not change any inventory or work-order record.

## Verification

The GitHub Actions run for the final commit must pass before treating this isolated correction as tested. The test suite exercises the helper only; server integration, authoritative assignment lookup, database transaction, and RLS enforcement remain release blockers.

## Explicit non-actions

No production data, inventory balance, app_storage row, database schema, RLS policy, role assignment, live API, merge, or deployment was changed.
