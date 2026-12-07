# Integration test safety gate: production endpoint coupling

**Date:** 2026-12-07  
**Branch:** `maintenance/security-remediation-2026-12-06`  
**Classification:** Static code review only  
**Status:** No live API calls, database writes, source changes, or deployment

## Executive finding

The current Netlify data function is not safe to use for live integration testing against `maintenance-test` because its Supabase hostname is hard-coded to the production project. Invoking its valid GET or POST path would send the upstream request to production, not the isolated test project.

No such request was made.

## Confirmed implementation facts

1. `maintenance-site/netlify/functions/data.js` contains a fixed Supabase hostname for production project `ccypshhswmzsyevprzyt`.
2. The function uses an embedded publishable key. A publishable key is public by design and does not authenticate an application user.
3. The handler processes `OPTIONS`, `GET`, and `POST`. The inspected code does not verify a bearer token, resolve a trusted application principal, or enforce the six-role/site authorization policy.
4. The handler does not import or invoke `lib/auth-boundary.js` or `lib/authorization-policy.js`; both helpers are design-stage references.
5. `maintenance-site/test/data-function.test.js` mocks `https.request`. Its GET/POST tests do not contact Supabase.
6. The current CI workflow performs Node tests and a browser bundle syntax check. It does not provide live Netlify/Supabase integration.
7. The isolated test project's public tables have RLS enabled, zero public policies, and the inspected table-grant query showed no direct grants to `anon` or `authenticated`.

## Risk

- Running the current function's GET path can read from the production project.
- Running its POST path can attempt to write to production `public.app_storage`.
- Replacing the hostname alone would not solve authentication, role authorization, site isolation, or test-project access-policy design.
- The restored test database contains production-derived sensitive records. It is not a safe public or untrusted-user test fixture.

## Required safe implementation design

### Gate 1 — Environment isolation
- Read the Supabase URL and key only from server-side runtime environment variables.
- Fail closed if configuration is missing or malformed.
- Require an explicit test-mode guard and verify the resolved project ref is exactly `fjmjvehivjcodevqhihe` before any request.
- Add unit tests that assert the production hostname is rejected in test mode.
- Never expose service-role credentials in client code, GitHub artifacts, logs, or documentation.

### Gate 2 — Identity and authorization
- Verify the Supabase Auth access token server-side.
- Resolve the internal user, active status, approved role, and site assignments from trusted records.
- Enforce operation-level and site-level authorization before every read and write.
- Never trust request-body user IDs, roles, or site IDs.

### Gate 3 — Synthetic-data test surface
- Keep restored production-derived collections read-only.
- Create a dedicated synthetic test namespace or fixture strategy after its access policy is designed.
- Avoid broad cleanup queries. Use uniquely prefixed test records and narrowly scoped, individually verified cleanup only if separately approved.
- Include read-back, failure-injection, concurrency, and attachment digest checks.

### Gate 4 — Review and release
- Run unit tests with injected upstream transport.
- Run isolated API tests only after confirming the test-only project target and identity policy.
- Verify no request can reach production from the test harness.
- Do not merge or deploy until the owner reviews the implementation and test evidence.

## Explicit non-actions

- No HTTP requests to Netlify or Supabase.
- No SQL reads or writes as part of this source review.
- No test or production database changes.
- No Auth account creation, RLS, policy, GRANT/REVOKE, or environment changes.
- No code changes, PR merge, or deployment.

## Evidence reviewed

- `maintenance-site/netlify/functions/data.js`, blob `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`.
- `maintenance-site/test/data-function.test.js`, blob `2eb06fdfed6630a7d031d37e43a484d0e4594304`.
- `maintenance-site/netlify/functions/lib/auth-boundary.js`, blob `810e493e9fcf9832ce8bb2191d90021101db652a`.
- `maintenance-site/netlify/functions/lib/authorization-policy.js`, blob `69ce22ebf20e7774c4dcbd6c7ce7d08b903359f1`.
- `docs/audits/2026-12-07/TEST_COVERAGE_AND_INTEGRATION_GAP_REVIEW_2026-12-07.md`.
- Test project metadata findings documented in `MAINTENANCE_SYSTEM_MASTER.md`, section 45.

**Decision:** the current handler must not be used for live integration testing until test-project target isolation and authenticated authorization are implemented and reviewed.
