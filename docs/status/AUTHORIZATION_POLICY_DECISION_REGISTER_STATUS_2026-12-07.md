# Status delta — authorization policy decision register (2026-12-07)

## Completed

Added:
- `docs/architecture/2026-12-07/AUTHORIZATION_POLICY_DECISION_REGISTER_2026-12-07.md`

It records recommended defaults derived from the six approved roles, including:
- System administrator global read-only oversight as a separate permission, without global operational writes.
- Maintenance manager remains explicitly site-scoped.
- Technician access is limited to currently assigned work orders.
- No permanent deletion of operational history.
- Manager final approval for equipment transfers and stock adjustments.
- Server-authored append-only audit.
- Scoped export and user-directory projections.
- Transfer handover/receipt and other unresolved details marked as proposals requiring business-process confirmation.

## Why this matters

The current authorization helper grants system administrator `operational.read` but still requires resource site scope and membership; it does not yet implement global read-only operational oversight. The decision register makes the intended separation explicit without changing the helper.

It also separates the transfer's final approval from source handover and destination receipt, rather than treating one generic transfer action as the entire lifecycle.

## Actions not taken

No source/test code, SQL, database schema/data, Auth users, role assignments, memberships, RLS, grants, Netlify configuration, merge, or deployment changes.

## Test boundary

This was a documentation-only change. No tests were run. Latest previously verified code CI remains run `47756860300` (132 passed, 0 failed, 0 skipped) on code commit `9ca5e00b041b2c56c1d7c2af38dbd10ce540251d`. It does not verify production runtime authorization.

Production remains **NOT READY** for merge/deployment. Keep PR #1 Draft.
