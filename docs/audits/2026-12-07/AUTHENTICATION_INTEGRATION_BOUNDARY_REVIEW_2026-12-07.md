# Authentication Integration Boundary Review — 2026-12-07

## Scope and method
Read-only source review of the working branch `maintenance/security-remediation-2026-12-06`. Reviewed:
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/netlify/functions/lib/auth-boundary.js`
- `maintenance-site/netlify/functions/lib/authorization-policy.js`
- `maintenance-site/test/auth-boundary.test.js`

No production or test database writes were performed. No deployment or merge was performed.

## Confirmed current data-handler behavior
The reviewed `data.js` file:
1. Handles `OPTIONS`, `GET`, and `POST`.
2. GET accepts a permitted collection key and queries `public.app_storage` using the server-held publishable key.
3. POST accepts a permitted key and an array, then upserts the full collection value.
4. Does not inspect an Authorization bearer header.
5. Does not call Supabase Auth to verify a session.
6. Does not resolve a trusted application principal or check active status, role, site membership, record scope, or action permission.
7. Sets `Access-Control-Allow-Origin: *` and allows only `Content-Type` as a request header; Authorization is not currently in the CORS allow-header list.
8. Has no expected-version compare-and-swap precondition or idempotency handling in this handler.

The browser cannot use the existing bearer-token helper successfully with this handler until the CORS contract and server verification path are deliberately designed. Do not simply add an Authorization header in the browser and assume it is accepted.

## Confirmed design-stage helper behavior
`auth-boundary.js`:
- Requires an Authorization bearer token.
- Delegates token verification to an injected verifier; comments require trusted Supabase Auth verification, not local JWT decoding.
- Resolves the Auth subject to a trusted server-side principal.
- Requires an exact Auth subject match, active account, non-empty existing application user ID, one of the six approved roles, and a valid site-ID array.
- Returns only Auth subject, application user ID, role, and deduplicated site IDs; does not return token, email, claims, or request-body identity fields.
- Fails closed when verifier/resolver is absent or errors.

`authorization-policy.js` is a policy reference and explicitly states it is not connected to the live handler.

These helpers are not imported by `data.js`; their passing unit tests do not establish endpoint protection.

## Owner-specific account model
Owner confirmed:
- Each employee has one individual account.
- The owner has two separate application accounts: مدير النظام and مهندس الصيانة.
- Owner selected two separate company email addresses for those two accounts.
- Each account must map to its own Auth subject and its own existing application user ID, with independent role/site scope and audit attribution.
- Do not merge identities, infer one account's permissions from the other, or expose their relationship to other users.

## Required architecture before integration
A safe implementation needs two distinct server-side operations:

### A. Username-to-email login resolver
- Browser submits username and password only to a dedicated server-side login endpoint.
- Server resolves the normalized username against a private, authoritative account-to-verified-email mapping. The actual mapping must not be in browser code, public collections, Git, or logs.
- Resolver must not return the email to the browser.
- Unknown username and invalid password should produce indistinguishable public errors.
- Apply rate limiting, abuse monitoring, input bounds, generic error handling, and no-store responses.
- Do not fabricate email addresses or infer them from usernames.
- The two owner accounts require two independently verified mailboxes and two separate Auth identities.
- Source of truth for mailbox ownership and approval remains to be established; do not ingest employee addresses until that process is approved.

### B. Authenticated collection API
- Every non-preflight request verifies the Supabase access token server-side using the trusted Auth user lookup.
- Resolve Auth subject to exactly one active existing application user and trusted role/site memberships.
- Enforce role, action, collection, record, and site scope on the server before reading or writing.
- Ignore/reject userId, role, siteIds, email, or authorization metadata supplied in request JSON.
- Add the Authorization header to the CORS allow-list only for explicitly approved application origins; do not retain wildcard CORS by default for an authenticated API.
- Do not return the entire users collection or password/verifier material to browser clients.
- Keep login and data responses no-store.
- Preserve legacy record IDs and shapes while introducing version-aware writes, idempotency, and transactional handling in separately tested stages.
- Keep read-only migration/compatibility paths until parity and rollback criteria are met.

## Blocking unknowns
1. Exact current deployed Netlify frontend/function commit and site environment configuration have not been verified in this review.
2. The source of truth and approval workflow for company mailbox ownership is not established.
3. The exact trusted server-side mapping store/schema for Auth subject to legacy user ID and verified email is not selected.
4. The production legacy collection structure and normalized test schema differ; the isolated test project has no Auth users and no RLS policies, so it is not an end-to-end replica.
5. No staging login endpoint or live handler integration test exists in this reviewed source state.
6. Current app startup loads operational collections before presenting login, as established in the prior source audit. The client boot sequence must be redesigned so no operational data is requested before a valid session exists.

## Safe next work
- Continue source-only contract design and mock-based tests.
- Build an isolated end-to-end harness only after its data model and non-production configuration are reviewed.
- Verify deployed artifacts read-only before asserting production runtime behavior.
- Obtain explicit approval before any schema, RLS/grant, Auth-user, Netlify configuration, merge, or deployment change.

## Conclusion
**Authentication is not integrated and the current collection API must not be described as protected by the design-stage helpers.** The reviewed handler currently has no visible session verification or server-side authorization. Production authentication cutover is blocked pending an approved identity mapping source, integration design, deployed-artifact verification, isolated end-to-end tests, backup/rollback readiness, and explicit owner approval.


## Browser bundle revalidation
The current branch's shipped `maintenance-site/app.js` bundle was re-read directly (blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`). The bundle contains:
- an application startup effect that calls `Promise.all` for all 12 core collections: users, equipment, workorders, pmplans, purchaserequests, transfers, sites, spareparts, activitylog, invoices, accessories, readings;
- a login function that searches the already-loaded users array and compares `username` and `password` in the browser.

This confirms at source-bundle level that the current browser login is a client-side comparison and operational collection requests begin during application startup before successful login. This is not proof of which exact bundle is currently deployed on Netlify; deployed artifact identity remains unverified.


## Frontend/API transport and source-build revalidation
Further inspection of the same branch bundle confirms:
- API endpoint is `/.netlify/functions/data`.
- Browser GET requests send no Authorization header.
- Browser POST requests send only `Content-Type: application/json`; no bearer token is attached.
- The Netlify function directory currently contains only `data.js` plus the `lib` helper directory; no login/authentication function is present.
- The `maintenance-site` root inventory contains a compiled/minified `app.js`, `index.html`, `data.js`, `netlify.toml`, `_headers`, and function/test directories. No frontend source tree, package manifest, or lockfile was found in that directory listing.

Implication: do not patch the minified bundle as the primary remediation. Before a safe UI migration, recover or identify the authoritative human-readable frontend source and reproducible build/lockfile. If the bundle is the only available source, first establish a controlled source-recovery plan and prove byte-for-byte reproducible output in a non-production branch. Any replacement of the deployed bundle without this gate risks losing functionality or making future fixes unmaintainable.

The reviewed `_headers` file currently sets X-Content-Type-Options, Referrer-Policy, X-Frame-Options, Permissions-Policy, and HSTS; it does not set a Content-Security-Policy. Do not add a CSP blindly because the existing HTML/bundle may rely on inline behavior; derive and test a compatible policy first.
