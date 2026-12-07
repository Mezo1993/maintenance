# Authorization policy test coverage review — 2026-12-07

## Scope

Compared the design-only role/action policy, authentication-boundary helper, unit tests, and role/workflow acceptance matrix on branch `maintenance/security-remediation-2026-12-06`.

## Confirmed coverage before this update

- The policy defines the six approved Arabic role names exactly.
- Existing tests covered core separation of duties for work-order open/close/reopen, supervisor assignment/closure, technician assignment checks, manager-only final transfer and inventory approval, purchase/spare-part workflows, user account versus role/security administration, and basic same-site/cross-site decisions.
- The authentication-boundary tests cover missing/malformed bearer tokens, verifier failure, unmapped/mismatched/disabled principal, unknown role, malformed site membership, resolver failure, and ignoring forged request-body identity claims.
- The authorization and authentication helpers are explicitly documented as design-stage references and are not connected to the live Netlify handler.

## Test gaps identified and closed

Added four tests to `maintenance-site/test/authorization-policy.test.js`:

1. All technician task-scoped actions require an exact trusted assignment; missing and mismatched assignments are denied.
2. Global role/security actions are exclusive to the system administrator.
3. Every site in a multi-site resource scope must be within the actor's explicit membership; partial cross-site scope and malformed/empty scope are denied.
4. Operational actions fail closed for roles with no site memberships; system administrator global status does not imply operational site access.

## Verification

- Test-only commit: `f84c3a8a44483ad595a6e16e99191ba723e6b605`.
- GitHub Actions PR run: `47753814097` — completed successfully.
- Job log confirms `110` tests passed, `0` failed, `0` skipped.
- Shipped browser bundle syntax check completed successfully.
- Netlify PR deploy-preview status is reported as success, but the preview was not opened because its backend/API target has not been verified.

## Evidence boundaries and remaining blockers

- These are pure Node.js unit tests with synthetic actors and sites. They do not authenticate against Supabase, query live membership records, exercise Netlify requests, or prove RLS behavior.
- The helpers remain disconnected from `maintenance-site/netlify/functions/data.js`; no live API authorization was implemented.
- The test project still lacks the policies/grants and verified identity mapping needed for end-to-end app testing.
- No production data, schema, RLS, grants, users, roles, site assignments, Auth identities, Netlify settings, or deployment were changed.
- PR #1 remains Draft and unmerged. No production deployment was initiated.

## Next required work

1. Trace the exact handler call graph and define a fail-closed integration seam without changing production behavior.
2. Build a fully synthetic Netlify-handler integration harness that injects verified token and trusted-principal dependencies; test every HTTP method, collection key, image-key path, malformed payload, cross-site request, and error path.
3. Reconcile the legacy user/site mappings without exposing credentials or auto-resolving ambiguous display names.
4. Only after an isolated authenticated API works, design RLS policies against a faithful test schema and obtain separate approval for any production operation.