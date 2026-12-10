# Test Coverage and Integration Gap Review
**Date:** 2026-12-07  
**Branch:** `maintenance/security-remediation-2026-12-06`  
**Scope:** Static review of all current Node test files, policy helpers, data handler, and GitHub Actions workflow  
**Classification:** Confirmed test inventory and source-level integration gaps; no live production behavior inferred

## Executive summary

The branch contains **12 test files and 142 individual Node test cases**. The suite covers several isolated security and workflow policy helpers well, and syntax-checks the shipped browser bundle. However, the core live Netlify data handler does not import or invoke the authentication boundary, authorization policy, site resolver, versioned-write policy, transfer lifecycle policy, or work-order lifecycle policy. Consequently, many tests validate design-stage reference logic rather than controls enforced on real requests.

The current CI is useful as a fast static/unit gate. It is not a browser end-to-end, Netlify integration, Supabase Auth, RLS, transactional concurrency, attachment restore, or production deployment verification suite.

## Test inventory (recounted from current branch)

| Test file | Cases | Primary coverage |
|---|---:|---|
| auth-boundary.test.js | 14 | Bearer parsing, mocked token verification, trusted principal mapping, inactive/unknown principal rejection, two-account separation |
| authorization-policy.test.js | 36 | Six roles, action/resource permissions, site scope, separation of duties |
| csv-export-safety.test.js | 5 | Spreadsheet formula injection neutralization |
| data-function.test.js | 14 | Allowlist, mocked HTTPS GET/POST, UTF-8, image-key patterns, error sanitization, static/function copy parity |
| equipment-transfer-policy.test.js | 19 | Transfer state machine, dual-site approvals, evidence, version/staleness, replay/order validation |
| generic-delete-safety.test.js | 2 | UI source guard against generic permanent-delete controls |
| security-headers.test.js | 1 | Baseline static response headers |
| site-reconciliation.test.js | 8 | Evidence-backed canonical site mapping approvals |
| site-resolution.test.js | 17 | Canonical site resolution and relationship consistency |
| user-export-safety.test.js | 3 | Password field removal from clipboard export |
| versioned-write-policy.test.js | 10 | Pure expected-version/idempotency policy validation |
| work-order-policy.test.js | 13 | Closure evidence, assignment, reopen cycles and authorization |
| **Total** | **142** | **12 files** |

The count is derived by enumerating named `test()` / `it()` cases in every test file at the reviewed branch head, not from an earlier report.

## CI workflow

`.github/workflows/data-function-tests.yml`:
- Runs on selected path changes for pull requests and pushes to the review branch.
- Uses Ubuntu, Node.js 24, and `node --check maintenance-site/app.js`.
- Runs `node --test maintenance-site/test/*.test.js`.
- Grants `contents: read`.

The workflow is a focused isolated test gate. It does not start a browser, Netlify Functions runtime, local Supabase stack, real Supabase Auth verifier, database policy test, or deployed preview smoke test.

## Confirmed integration gaps

### 1. Live handler does not enforce the tested identity/policy modules

The current `maintenance-site/netlify/functions/data.js` contains its own collection allowlist and generic GET/POST handler. It does not import or call:
- `lib/auth-boundary.js`
- `lib/authorization-policy.js`
- `lib/site-resolution.js`
- `lib/versioned-write-policy.js`
- `lib/equipment-transfer-policy.js`
- `lib/work-order-policy.js`

The authentication helper itself explicitly labels itself design-stage and not wired to the live handler. Thus its 14 passing unit cases do not prove actual requests require valid bearer tokens.

### 2. Existing data-function tests encode the current anonymous API behavior

The 14 handler tests mock `https.request`. The valid GET and POST cases call the handler without Authorization headers and expect successful responses. This verifies current handler behavior and mocked outbound request formatting, not authenticated authorization. It is not a claim that tests should simply be changed to expect 401; integration must be designed with a compatible account transition and no-lockout strategy first.

### 3. Policy tests validate pure logic, not persisted transactions

The authorization, transfer, work-order, site-resolution, and versioned-write suites exercise pure helper behavior. They do not demonstrate that the browser or server routes invoke those helpers, that trusted principal/site data is loaded from persisted records, or that multi-collection writes are atomic under concurrent activity.

### 4. Browser and operational behavior is untested end-to-end

No inspected test launches the application in a browser or exercises:
- login/logout and session expiry;
- role-specific page visibility and direct API calls;
- branch/site isolation across real request paths;
- equipment, PM, work-order, transfer, invoice, purchase, and inventory workflows end-to-end;
- image upload/read-back/restore and missing/orphan image references;
- mobile/RTL interaction, keyboard/accessibility, or browser compatibility;
- failure injection between multi-step collection writes;
- two simultaneous writers and lost-update prevention.

### 5. Data validation coverage remains narrow

The handler tests check allowlisted key names and that POST values are arrays, but do not establish schema validation for each collection, record-level field constraints, maximum body/image size, nested payload bounds, attachment MIME/base64 correctness, or server-side per-site authorization.

### 6. Production and deployment parity is not established

The test workflow syntax-checks the repository browser bundle, but does not prove the currently deployed Netlify artifact is built from this exact branch/head. No isolated deploy preview or deployed smoke test was part of this workflow.

## Prioritized test plan (design only)

**P0 — before any security cutover**
1. Add handler integration tests with injected verified Auth and trusted principal resolver; assert missing/invalid/expired token fails closed.
2. Add direct API authorization matrix tests for all six approved roles, each relevant action, and same-site/cross-site cases.
3. Add migration compatibility tests for existing legacy account/site records without changing production mappings.
4. Add tests that prove each live route invokes the authorization/site policy before any data read/write.
5. Add explicit regression tests for no password/hash exposure and pre-login user-data access removal after a safe account transition is approved.

**P1 — before operational workflow rollout**
1. Run failure-injection tests for invoice + parts, transfer + asset location, image-key + parent reference, and site + equipment merge sequences.
2. Add concurrency tests using two independent writers, stale versions, retries, idempotency, and duplicate request delivery.
3. Add attachment round-trip tests with digest verification, invalid image payloads, missing keys, orphan keys, and partial failure recovery.
4. Add restore rehearsal checks in an isolated environment using approved sanitized/synthetic data.

**P2 — before broad UI release**
1. Recover/establish maintainable frontend source and reproducible build.
2. Add browser E2E coverage for the six roles, responsive layouts, RTL/Arabic, accessibility, and major maintenance journeys.
3. Add deploy-preview smoke tests and artifact identity verification.
4. Add performance/load checks for collection sizes and image-heavy pages.

## Release interpretation

- **Confirmed:** 142 isolated Node test cases exist at the reviewed branch head.
- **Confirmed:** CI performs browser-bundle syntax checking and runs all current test files.
- **Confirmed:** Current live handler source does not invoke the isolated policy/auth helper modules.
- **Not established:** Browser E2E correctness, real Auth, server-side role/site isolation, RLS behavior, atomic transactions, restore integrity, deployed artifact parity, production security.
- **Recommendation:** Treat CI success as a code-level regression signal only, not as a production security or release approval.

## Explicit non-actions

No source code, tests, database, SQL, production records, Auth identities, role/site memberships, RLS/grants, Netlify settings, deployments, merges, or live application operations were changed. This review and its report are documentation-only.
