# Status delta — pre-integration authorization acceptance plan (2026-12-07)

## Completed

Added:
- `docs/testing/2026-12-07/PRE_INTEGRATION_AUTHORIZATION_ACCEPTANCE_TEST_PLAN_2026-12-07.md`

## Evidence-based test boundary

Re-read current branch unit tests:
- `maintenance-site/test/authorization-policy.test.js`
- `maintenance-site/test/auth-boundary.test.js`
- `maintenance-site/test/site-resolution.test.js`

They exercise pure helper behavior. Authentication tests inject mocked token/principal callbacks. Policy tests call the policy helper directly. Site tests use fixture relationship maps. These tests do not prove the live Netlify handler invokes the helpers, that Supabase Auth is actually queried, that list responses are row-filtered, or that database writes are transactional and concurrency-safe.

The new plan defines isolated integration tests for:
- Auth verification and trusted principal resolution.
- All six roles and cross-site access.
- Legacy unresolved relationships.
- Technician assignment and work-order lifecycle.
- Transfer handover/receipt and inventory adjustments.
- Concurrent writes, retries, idempotency, and atomic audit.
- Privacy, exports, attachments, and input hardening.
- Explicit release gates.

## Actions not taken

No code or test files changed; no tests were run; no production SQL/schema/data, Auth users, roles, memberships, RLS, grants, Netlify settings, merge, or deployment changes.

Latest previously verified code CI remains run `47756860300` (132 passed, 0 failed, 0 skipped) on code commit `9ca5e00b041b2c56c1d7c2af38dbd10ce540251d`. This does not verify the future acceptance scenarios or live production API.

Production remains **NOT READY** for merge/deployment; PR #1 stays Draft.
