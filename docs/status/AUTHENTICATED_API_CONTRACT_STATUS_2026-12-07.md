# Status delta — authenticated API contract (2026-12-07)

## Work completed

Added design-only API contract:
- `docs/architecture/2026-12-07/AUTHENTICATED_API_CONTRACT_AND_SAFE_TRANSITION_DESIGN_2026-12-07.md`

The document defines:
- A request pipeline requiring verified Supabase Auth identity, trusted user/role/site resolution, resource resolution, per-action authorization, concurrency/idempotency, server-authored audit, and minimal responses.
- A logical route/resource contract for users, sites, equipment, work orders, PM, inventory, purchase requests, transfers, invoices, activity logs, and future readings.
- Server-side site-resolution rules and fail-closed handling for unresolved legacy references.
- The incompatibility between per-site RLS and the current one-JSON-array-per-collection `app_storage` layout.
- Two isolated design alternatives: a transactional compatibility layer as an interim bridge, or a staged site-aware record-store migration.
- Identity-transition, security, integrity, and release acceptance tests.

## Evidence basis

The live Netlify function was re-read from the current remediation branch. It still returns whole collection values for GET and accepts whole-array POST replacement; it does not import the auth boundary or authorization policy. The auth-boundary and authorization-policy modules remain design-stage helpers, not live protections.

The production storage model remains a JSONB value per collection key with no row-level site discriminator and no version/CAS field. This makes a simple role check insufficient and makes blind whole-array writes unsafe under concurrent users.

## Actions not taken

- No application code or test code changed.
- No SQL, DDL, DML, RLS, GRANT/REVOKE, Auth, user, role, or site-membership changes.
- No production data reads beyond existing branch evidence; no production writes.
- No Netlify secret/config changes.
- No merge, rebase, deployment, or restore.

## Verification boundary

The new commit is documentation-only. The latest previously verified code-test result remains CI run `47756860300` (132 passed, 0 failed, 0 skipped) on code commit `9ca5e00b041b2c56c1d7c2af38dbd10ce540251d`. This does not test the live production API or make the current handler secure.

Production remains **NOT READY** for merge/deployment. PR #1 remains Draft.
