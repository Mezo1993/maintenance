# Security Remediation Plan

**Repository:** `Mezo1993/maintenance`  
**Working branch:** `maintenance/security-remediation-2026-12-06`  
**Baseline:** `main` at `9c3474464d6b3394dcf58acf3668ab01a6eac694`  
**Status:** Planning and isolated code mitigation only. No production deployment, Supabase schema change, SQL, migration, permission change, or data operation has been performed.

## 1. Production safety rules

This application is treated as a live production system with existing users and mutable operational data.

- Never drop, truncate, recreate, or bulk-delete production data or tables.
- Do not run SQL, migrations, grants/revokes, RLS changes, or Supabase Auth migration without a separately approved and reviewed execution plan.
- Do not deploy or merge a security change that can lock out existing users before a tested transition and rollback plan exists.
- Preserve existing asset IDs, barcodes, work orders, histories, site assignments, stock balances, attachments, and audit records.
- Use additive, backward-compatible transitions; dual-read/write only when explicitly designed and verified.
- Keep service-role credentials server-side only. Never add them to browser assets or commit secrets.
- Treat publishable/anon keys as public identifiers, not as authorization controls.
- No claim of security is accepted without runtime tests against an isolated environment and evidence.

## 2. Confirmed repository observations

These findings are from source inspection on the baseline branch; they do not prove exploitation or current production database exposure.

### 2.1 Browser application

File: `maintenance-site/app.js`

- The browser loads the `users` collection and compares `username` and `password` values locally in the login component.
- The application bundle contained a hard-coded `admin/admin123` fallback in both the empty-users path and the data-load exception path.
- The fallback was removed in this branch. If no user records load, the app now has no locally fabricated administrator account.
- The bundle still performs client-side password comparison. This is not an acceptable authentication boundary and remains an open critical issue.
- The bundle is minified and no maintained source/build pipeline or package manifest is currently present in the repository tree.

### 2.2 Existing credential and session flow — confirmed from bundle

The browser's initial startup requests all 12 collections in one `Promise.all`, including `users`, before a user is authenticated. The login component then searches the downloaded user array and compares `username` and `password` in browser JavaScript. The users management form also contains a `password` field. No use of `localStorage` or `sessionStorage` was found in the current bundle; the signed-in user appears to be held in application memory and is lost on reload.

Consequences:
- User credential values are sent to every browser that can retrieve the `users` collection, before login. This is a confirmed source-level critical design flaw; it is not evidence that a specific third party has accessed them.
- Removing the fallback administrator did not fix credential disclosure or client-side authentication.
- Do not simply remove the `users` collection from the initial load or change the login component alone: that would prevent all current users from signing in.
- A safe migration needs account inventory, secure password reset/credential migration, stable user-ID mapping, role/site-scope preservation, and a tested staged cutover.

The current bundle also defines a numeric role hierarchy for only five legacy role labels: `فني` (0), `مسؤول صيانة` (1), `مهندس صيانة` (2), `مدير الصيانة` (3), and `أدمن` (4). The approved six-role model includes `مشرف الصيانة`, which is absent from this hierarchy. This confirms a role-model mismatch in the inspected bundle; it does not establish the exact live user assignments.

### 2.3 Netlify data function

Files:
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/data.js`

The two paths have the same blob SHA on the inspected baseline.

Observed behavior:
- GET reads an arbitrary caller-supplied `key` from `app_storage`.
- POST accepts an arbitrary caller-supplied `key` and array `value`, then upserts it.
- No visible user-session verification or per-action authorization is implemented in this function.
- CORS allows `*`.
- The function uses a publishable Supabase key. It does not contain a service-role secret in the inspected source.
- The actual impact depends on live Supabase grants/RLS and must not be overstated without read-only verification.
- The duplicate `maintenance-site/data.js` is in the static publish directory according to `netlify.toml`; verify whether it is served as a static asset before changing or removing it. Do not remove it merely because it duplicates the function.

### 2.4 Data collection inventory and narrow allowlist mitigation

The current browser bundle's initial load and collection-save call sites were inspected. The 12 collection keys in use are:

`users`, `equipment`, `workorders`, `pmplans`, `purchaserequests`, `transfers`, `sites`, `spareparts`, `activitylog`, `invoices`, `accessories`, and `readings`.

The bundle also reads and writes per-record image keys generated as `invimg-INV-<7 uppercase base36 chars>` and `spimg-SP-<7 uppercase base36 chars>`. The live production inventory contains examples of both namespaces. The initial exact-set allowlist would have blocked these existing image operations; this compatibility gap was found during the read-only production inventory and corrected on this branch.

Both copies now accept the 12 fixed collection keys plus only those two strictly validated per-record image-key formats for GET and POST. Tests cover known existing-format examples and malformed namespace rejection. This is still only a key-shape restriction, not authentication, authorization, site isolation, or protection of allowed values.

**Important limitation:** this does not authenticate callers, authorize roles, isolate sites, or protect any of the 12 allowed collections from an unauthorized caller if the underlying database grants/RLS permit access. It is defense-in-depth only. If a future application version introduces a new collection, its key must be reviewed and deliberately added to the allowlist on both copies.

### 2.5 Deployment configuration

File: `maintenance-site/netlify.toml`

- Functions directory: `netlify/functions`
- Publish directory: `.` (the `maintenance-site` directory when deployed from that base)
- This confirms the Netlify function path and means root-level files under the publish directory may be served statically.

### 2.6 Historical source recovery

- Git history contains an earlier readable React/Babel application in `maintenance-site/index.html` at commit `f381a7b31eaf3d3bc1c5af490023186ecb11f9e8` (file blob `8856bf5d16752977c721ef37f5307cad89fbe3c6`).
- The historical file loads React 18.2.0 and Babel Standalone 7.24.7 from CDNs and is not identical to the current React 19 minified `app.js`.
- The historical file is a recovery/reference source, not a safe drop-in replacement. Do not restore it over the current application. Any source reconstruction must preserve all current behavior and be verified against the shipped bundle.

### 2.7 Repository tooling

- No `package.json` was found in the inspected repository tree.
- The baseline `main` tree had no test suite or CI workflow. This remediation branch now adds a focused Node test suite and a read-only GitHub Actions workflow; it does not yet establish a full application build/test pipeline.
- Do not introduce a framework/build migration as part of the security patch without a separate compatibility assessment.

## 3. Isolated data-function test harness

Existing files on this branch:
- Test suite: `maintenance-site/test/data-function.test.js`
- GitHub Actions workflow: `.github/workflows/data-function-tests.yml`

The suite uses Node's built-in `node:test` runner and a mocked HTTPS transport; it does not contact Supabase or Netlify. It covers OPTIONS, allowlist rejection for GET/POST, valid GET including Arabic UTF-8, valid POST, non-array POST rejection, and unsupported methods.

**Verified CI result:** GitHub Actions run `47647357439` for PR commit `609d75cb17005fa251c374c94776a5d9d5ea39bf` completed successfully. The job log records **8 tests passed, 0 failed**, including the new byte-for-byte parity test. The workflow runs Node.js 22 and uses mocked HTTPS; no Supabase or Netlify request is made.

This is isolated unit-test evidence only. It does not verify live Supabase permissions, authentication, site isolation, production data, browser behavior, or Netlify deployment.

## 4. Change already made on this branch

Commit: `3e49622ba91aba77183600c0167602c41ec054ce` and `8d832c8f9191449493764b5f95d8ee5581b950c4`

- Removed the two hard-coded default administrator fallback paths from `maintenance-site/app.js`.
- Preserved the existing load-error message.
- Static comparison against `main` confirmed these were the only content changes in the application bundle at the time of verification.
- A static scan of the resulting bundle found zero occurrences of `username:"admin",password:"admin123"`.
- No browser runtime test has yet been run. This mitigation is not sufficient to secure authentication and must not be treated as a complete fix.

## 5. Required target architecture (design; not implemented)

### 5.1 Authentication

- Use a supported server-verified identity/session mechanism.
- Password verification must occur in the trusted authentication provider, never by downloading password values/hashes to the browser.
- The browser must receive only a session/token and safe user profile fields.
- The server must verify token signature, issuer, audience, expiry, and user status on every protected request.
- Session revocation and disabled-user behavior must be tested.
- Do not silently migrate current users or reset passwords. Inventory the existing account model first and design a staged account-linking process that preserves user IDs and role/site assignments.

### 5.2 Authorization

- Enforce authorization on the server and in database RLS; UI visibility is not a security boundary.
- Derive the actor identity from the verified session, never from caller-supplied `user_id`, `role`, or `site_id`.
- Scope every query and mutation to the authenticated user's authorized sites.
- Deny by default; explicitly allow each operation.
- Keep the six approved roles unchanged:
  1. مدير النظام
  2. مدير الصيانة
  3. مهندس الصيانة
  4. مشرف الصيانة
  5. الفني
  6. مسؤول الصيانة
- Preserve the approved work-order, transfer, stock-adjustment, and user-administration boundaries in `MAINTENANCE_SYSTEM_MASTER.md` and validate them against the live schema before implementation.

### 5.3 Data API

- Replace arbitrary-key arbitrary-array access with a typed, allowlisted operation contract.
- Validate request size, shape, IDs, relationships, allowed state transitions, and site scope.
- Use atomic targeted mutations or optimistic concurrency/version checks; never silently overwrite a newer full-array snapshot.
- Record actor, operation, target, timestamp, reason, and before/after values where appropriate.
- Return minimal safe errors; never echo database internals or secrets.
- CORS should allow only verified application origins; CORS is defense-in-depth, not authentication.

### 5.4 Database and RLS

Before any schema/security change:
1. Capture a fresh read-only inventory of production schema, constraints, indexes, grants, RLS flags/policies, functions, triggers, and storage policies.
2. Verify current backup/PITR status and a tested isolated restore; this is a gate, not permission to alter production.
3. Map existing users to the six approved roles and site scopes without changing assignments.
4. Design policies against actual tables and actual relationships.
5. Test anonymous denial, authenticated allowed paths, cross-site denial, role-specific denial, and concurrent writes in an isolated environment.
6. Prepare additive migration and rollback scripts, review them, and obtain explicit approval before execution.

## 6. Mandatory security test matrix

| Area | Required positive test | Required negative test |
|---|---|---|
| Authentication | Valid active user receives a server-verifiable session | Invalid, expired, revoked, and disabled users are rejected |
| Browser bundle | No password values/hashes or privileged secrets are shipped | No fallback/default account can authenticate |
| API | Authenticated user can perform an explicitly allowed action | Anonymous, malformed, forged-identity, and unsupported requests are denied |
| Role checks | Each of the six roles can perform only approved operations | Cross-role attempts are denied server-side |
| Site isolation | User sees permitted site data | Changing site ID/key cannot reveal or modify another site |
| Work orders | Approved transitions preserve complete history | Unauthorized open/close/reopen/delete is denied |
| Transfers | Only authorized approval path completes transfer | Caller cannot self-approve or skip handover/receipt |
| Inventory | Atomic issue/return/count flows preserve balances | Concurrent stale writes and unauthorized adjustments are rejected |
| Attachments | Authorized users can access permitted files | Cross-site/private attachment access is denied |
| Logging | Actor and timestamps are recorded | Client cannot forge audit actor or erase history |
| Deployment | Preview environment passes smoke tests | Production remains unchanged until separately approved |

## 7. Safe implementation sequence

1. **Completed (narrow mitigation):** remove hard-coded fallback administrator creation.
2. **Current:** document architecture, duplicate deployment files, and repository tooling constraints.
3. **Completed, narrow verification only:** all eight focused data-function tests passed in run `47647357439`, including handler-copy parity. This does not test authentication, RLS, site isolation, the browser app, or production. Establish a maintainable source/build path only after verifying the original bundle/source correspondence.
4. **Next, design:** specify server-verified authentication and a compatibility bridge for current users.
5. **Next, isolated environment:** implement and test the auth bridge and typed API against a non-production copy.
6. **Next, isolated database:** implement and test RLS/authorization against a verified schema snapshot.
7. **Next, preview:** validate all workflows, six roles, site isolation, Arabic UI, concurrency, attachments, and rollback.
8. **Final gate:** explicit approval for production migration/deployment; then staged rollout and post-deployment verification.

## 8. Explicit blockers — do not bypass

- Live production schema, grants, RLS policies, user table semantics, and storage policies have not been freshly verified in this branch.
- Existing password handling and account lifecycle are not yet mapped sufficiently to migrate users safely.
- No isolated test deployment or browser runtime test has been executed from this GitHub-only workflow.
- No full application build/test pipeline exists yet; the new CI covers only the isolated data-function contract.
- The publish domain/origin allowlist has not been verified.
- The static duplicate data file's live serving behavior has not been tested.
- Therefore, do not replace the data function with an assumed Supabase Auth implementation, do not change RLS/grants, and do not deploy.

## 9. Change log

| Date | Change | Evidence | Production impact |
|---|---|---|---|
| 2026-12-06 | Created isolated remediation branch | GitHub branch `maintenance/security-remediation-2026-12-06` | None |
| 2026-12-06 | Removed fallback administrator from both load paths | Commits `3e49622`, `8d832c8`; static scan | None; branch only |
| 2026-12-06 | Added allowlist validation to both data-function copies | PR #1 diff; focused GET/POST rejection tests | None; branch only |
| 2026-12-06 | Added isolated data-function tests and GitHub Actions workflow | Run `47647357439`: 8 passed, 0 failed | None; branch only |
| 2026-12-06 | Opened draft PR #1 | GitHub PR #1 | None; not merged |


## 10. Fresh production read-only inventory — 2026-12-06

Project identity was confirmed from the connected Supabase project list: production project `ccypshhswmzsyevprzyt` is `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.166. The separate `maintenance-test` project is not used for these findings.

Read-only schema and metadata inspection found:

- 14 tables in the `public` schema. The live row counts at the time of inspection were: `app_storage` 56, `roles` 4, `sites` 1, `users` 1, and zero in the other 10 relational tables. These are point-in-time counts, not a statement that the application has no operational data: `app_storage` is actively populated and contains the application's arrays and per-record image payload keys. Counts may change while production remains live.
- All 14 `public` tables had RLS disabled and FORCE RLS disabled.
- No policies were present on `public` tables.
- The `anon` and `authenticated` roles each had SELECT, INSERT, UPDATE, and DELETE privileges on all 14 `public` tables, and USAGE/SELECT on the 12 public sequences.
- Supabase Security Advisor reported 14 `rls_disabled_in_public` errors.
- The public function `public.rls_auto_enable()` is SECURITY DEFINER, owned by `postgres`, has `search_path=pg_catalog`, and the metadata/Advisor reports EXECUTE privileges for `anon` and `authenticated`. It is attached to the enabled database event trigger `ensure_rls`. The inspected definition handles DDL-created tables and enables RLS for `public`; it does not create access policies. Because its return type is `event_trigger`, ordinary direct invocation as a normal SQL function is not established by the EXECUTE grant alone. The Advisor warning is retained for privilege hardening review, but this report does not claim that an external user can directly invoke it or that it is exploitable. No invocation or mutation was performed.
- No public triggers were returned by the ordinary table-trigger inventory. No Storage buckets or Storage policies were returned by the inspected Storage metadata query. This does not establish that application images are absent: the live app currently stores image values in `app_storage` keys.
- No Supabase Edge Functions were listed in the production project.
- The Security Advisor also reported 18 unindexed foreign keys (performance INFO findings); these are recorded for later workload-aware review and are not being changed now.

### Application data versus normalized relational tables

A second aggregate-only query compared row counts in `public.app_storage` with the normalized relational tables. It did not read any JSON values or account credentials.

- The `app_storage` arrays currently contain: equipment 967, preventive plans 212, work orders 30, purchase requests 24, spare parts 97, invoices 51, transfers 5, activity log 109, users 9, roles 4, and sites 17.
- The corresponding normalized tables currently contain: equipment 0, preventive plans 0, work orders 0, purchase requests 0, spare parts 0, invoices have no corresponding normalized invoice table in the inspected public schema, transfers 0, users 1, roles 4, and sites 1.
- The relational `roles` catalog currently contains only four legacy role labels: مدير الصيانة، مهندس صيانة، مسؤول صيانة، فني. The approved six-role model is not represented in this catalog as inspected.
- The normalized `users` table has one active account assignment in role_id 1 and site_id 1. The separate application `users` array contains nine records; no user details, names, or password fields were read.

This confirms that the active application dataset is primarily stored in JSON arrays in `app_storage`, while the relational schema is incomplete or not yet populated in parallel. A migration must therefore preserve and reconcile the live arrays and their per-record image keys; copying only normalized tables would omit most current operational records. The 17 application site records also differ from the single relational site row. Do not infer the exact mapping or modify either representation until a field-level, ID-preserving reconciliation is designed and verified.

### Security interpretation

The combination of disabled RLS and broad `anon`/ `authenticated` table privileges is a confirmed high/critical exposure condition at the database authorization layer. It means these database roles are not constrained by row policies on the 14 public tables. This inspection did not perform an anonymous HTTP/API request or retrieve user/credential rows, so it does not claim that a specific unauthorized party accessed data. A safe, separately authorized runtime verification should be performed only after a containment and continuity plan is approved.

### Production protection boundary

All production inspection above used metadata and aggregate row counts only. No row contents, passwords, user profiles, image payloads, or business records were read. No INSERT, UPDATE, DELETE, DDL, migration, GRANT, REVOKE, RLS change, function invocation, deployment, or restore was performed. Do not attempt to enable RLS in bulk: policies must first be designed against actual user/site relationships and validated in an isolated production clone, because a naive enablement can immediately block existing app operations.

### Branch correction arising from live inventory

The first allowlist version omitted the application's existing per-record image namespaces. This would have broken image retrieval and new image writes if deployed. Both handler copies and focused tests have now been corrected on this isolated branch to allow only the observed generated formats. No production deployment occurred.


## 11. Follow-on architecture design

A separate design-only document now captures the staged production containment and authentication transition, including the current relational schema, site-scope implications, migration safety gates, and six-role authorization requirements:

- `SECURITY_CONTAINMENT_AND_AUTH_TRANSITION_DESIGN.md`

It does not authorize production SQL, migrations, grants, RLS changes, account changes, Netlify secret changes, merge, or deployment.


## 12. API error-surface hardening

A focused review of the current data handler found two avoidable information-disclosure/response-quality issues:

- Upstream Supabase error response bodies were returned to the browser in 502 responses.
- Unexpected handler exceptions returned their raw message in 500 responses; malformed POST JSON also fell through to the generic exception path and returned 500.

Both handler copies now return generic client-safe error messages for upstream and internal failures, and malformed JSON returns 400 before any upstream request. Tests verify that representative internal error details are not echoed and that malformed JSON is rejected without contacting Supabase.

This does not address the fundamental unauthenticated endpoint, broad CORS, missing role/site authorization, or database RLS/grant exposure. It is a narrow error-surface mitigation only.


## 13. Data API boundary review — confirmed from branch source

The current Netlify handler was reviewed directly after the error-surface changes. The following behaviors remain in the source and are not fixed by the allowlist:

| Area | Current behavior | Risk / required next control |
|---|---|---|
| Identity | No bearer-token/session verification before GET or POST | Any caller reaching the function can request allowed keys or submit writes; require verified identity before data access |
| Authorization | No role, user, operation, or site checks | Enforce server-side role/action/site policy; never trust client-provided role/site |
| GET scope | Returns the complete JSON array for an allowed collection key | Filter at a trusted API boundary; current mixed-site JSON arrays cannot be protected by per-row RLS |
| POST scope | Accepts any array for an allowed key and sends an upsert for that key | A caller can replace the entire collection value; implement per-record authorized operations and concurrency-safe updates before production rollout |
| Schema validation | Validates only that `value` is an array, not its item schema or allowed fields | Validate typed records, immutable identifiers, site references, status transitions, and field-level permissions |
| Concurrency | Uses `resolution=merge-duplicates` for the whole JSON value without an expected-version/CAS check | Concurrent whole-array writers can overwrite each other's changes; migrate to atomic record-level operations or a tested compare-and-swap strategy |
| CORS | `Access-Control-Allow-Origin: *` | Restrict browser origins after confirming production domains, but do not mistake CORS for authentication |
| Payload size | No explicit request-body size limit in the handler | Establish a limit based on verified existing image/record sizes and Netlify platform limits; reject oversized requests before upstream writes |
| Error handling | Now returns generic 502/500 messages and 400 for malformed JSON | Narrow mitigation tested; server-side logs/monitoring still need a safe design |
| Cache | Sends no-store/no-cache response headers | Retain for user/business data |

The endpoint's allowlist reduces arbitrary key selection but does not limit the authority over the contents of allowed collections. In particular, allowing the `users` key while no identity boundary exists means the collection is still not protected by the allowlist.

### Required release blocker

Do not deploy the current handler as a security solution. The API remains unauthenticated and permits whole-collection reads and writes. The next functional security milestone is an authenticated server-side compatibility layer with identity mapping and site-aware, operation-level authorization, tested against an isolated production clone.
