# Netlify Data Handler Test Coverage Gap Review — 2026-12-07

## Status and scope

- Review type: source and test inspection only.
- Repository: `Mezo1993/maintenance`.
- Reviewed branch: `maintenance/security-remediation-2026-12-06`.
- Files inspected:
  - `maintenance-site/netlify/functions/data.js`
  - `maintenance-site/netlify/functions/lib/auth-boundary.js`
  - `maintenance-site/netlify/functions/lib/authorization-policy.js`
  - `maintenance-site/test/data-function.test.js`
  - `maintenance-site/test/auth-boundary.test.js`
  - `.github/workflows/data-function-tests.yml`
- No application, database, Auth, permission, deployment, or production data was changed.
- No tests were executed as part of this review. Test counts below are source inventory counts, not a new CI result.

## Confirmed findings

### 1. The live handler does not invoke the authentication helper

The handler in `maintenance-site/netlify/functions/data.js` processes OPTIONS, GET, and POST without extracting or verifying a bearer token. It does not call `authenticateRequest`, resolve a trusted principal, or invoke `authorization-policy.js`.

The helper files explicitly describe themselves as design-stage/not wired to the live handler. Their existence does not protect the endpoint.

### 2. Handler tests currently encode anonymous read/write success

The event factory in `maintenance-site/test/data-function.test.js` creates events with `httpMethod`, query parameters, and body, but no authorization header. The successful GET and POST tests nevertheless expect HTTP 200. These tests currently verify the anonymous-access behavior rather than requiring authenticated access.

The mocked HTTPS layer verifies request construction and response handling only. It does not contact Supabase Auth or exercise Netlify's deployed request boundary.

### 3. Authentication helper tests are isolated unit tests

The tests in `auth-boundary.test.js` inject mock implementations of `verifyAccessToken` and `resolvePrincipal`. They cover useful fail-closed helper behavior, including invalid tokens, disabled accounts, mismatched Auth subjects, unrecognized roles, malformed site memberships, and separate owner accounts.

They do not establish that:
- a real Supabase access token is verified against Supabase Auth;
- a real trusted identity-to-legacy-user mapping exists and is queried;
- the deployed handler calls the helper;
- each collection operation is authorized by role, site, record, and action;
- the browser sends an access token.

### 4. Authorization policy is not connected to collection operations

The policy module provides role/action and site-scope decisions, but the inspected handler does not call it. The handler still reads or writes complete collection arrays based on a client-supplied collection key.

### 5. Additional handler safeguards are not covered or implemented in the inspected path

The inspected handler currently:
- returns wildcard CORS origin;
- allows only `Content-Type` in CORS request headers, not `Authorization`;
- has no request-body size limit before JSON parsing;
- accepts full-array collection writes;
- has no expected-version compare-and-swap or idempotency contract;
- has no trusted server-side site filtering or record-level authorization.

These are source findings, not proof that a particular user has exploited the endpoint or that the currently deployed Netlify artifact is identical to this branch.

## Test inventory

- `data-function.test.js`: 14 test cases in the inspected file.
- `auth-boundary.test.js`: 14 test cases in the inspected file.
- Workflow command: `node --test maintenance-site/test/*.test.js`.
- Workflow also runs `node --check maintenance-site/app.js`.

A full source inventory of all 12 `maintenance-site/test/*.test.js` files finds 142 declared `test(...)` cases: 14 in `data-function.test.js`, 14 in `auth-boundary.test.js`, and 114 across the other ten files. This is a static source count, not a fresh execution result. A later and more relevant workflow run was located: run `47763732557` (run #498), event `push`, completed successfully on 2026-12-07. Its log reports 142 tests passed, 0 failed, and the browser-bundle syntax-check step also succeeded. The workflow run's executed head commit is `9eba8e2ccb4b0ab7556f7db1bdc0d7c1b8a48194`; its PR association points to PR #1 and the then-current PR head `a56a25e5f3616180e3135fc3a9fe193d6e619932`. Thus the 142-case source inventory is reconciled with this CI run at the inspected test suite state. This remains isolated Node tests plus a syntax check, not browser E2E, live Supabase Auth, RLS, deployed API, concurrency, or production verification. The report-only commit made after the tested code commit does not change application code.

## Required test coverage before handler integration can be considered ready

1. Missing, malformed, expired, and invalid bearer tokens must be rejected by the actual handler before any database request.
2. A valid token must be verified through a real Auth verification adapter in an isolated test environment; unverified JWT decoding must not be accepted.
3. Missing, disabled, or mismatched Auth-subject mappings must fail closed.
4. Every collection key and image-key namespace must have explicit role/action authorization.
5. Site-scoped reads must return only authorized records; writes must reject cross-site and forged ownership/site fields.
6. Global administrative actions must be explicitly distinguished from operational data access.
7. CORS preflight must allow only configured origins and the required authorization header.
8. Oversized bodies, malformed payloads, unsupported methods, and upstream failures must be tested.
9. Concurrent writes must detect stale versions or use a transactional command contract; retry behavior must be idempotent.
10. Browser integration tests must prove that the client obtains, stores, refreshes, and sends the access token without exposing privileged secrets.
11. Regression tests must preserve legacy collection keys, stable IDs, unknown fields, image payloads, and existing record relationships.

## Recommended next sequence

1. Recover or establish the reproducible frontend source/build path before changing the browser bundle.
2. Build an isolated, legacy-compatible test environment; the existing normalized test Supabase project is not a drop-in substitute for the production `app_storage` model.
3. Implement and test the authentication adapter and principal resolver against synthetic identities only.
4. Integrate the verified actor and authorization policy into a narrow handler contract, preserving legacy data shape and adding concurrency protections.
5. Run handler, browser, authorization, concurrency, and compatibility tests in isolation.
6. Only after evidence and a separate explicit approval, plan production Auth/RLS/grant changes with verified recovery and rollback.

## Safety boundary

No production SQL, migrations, grants, RLS policies, Auth users, role assignments, live data, Netlify settings, merge, or deployment changes were performed or authorized by this review.
