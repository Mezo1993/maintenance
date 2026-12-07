# Netlify collection API integration boundary and authorization design — 2026-12-07

## Status and scope

**Design/audit only. No runtime behavior changed.** This report records a fresh static inspection of the remediation branch at review time. It does not authorize production SQL, Supabase Auth migration, RLS/grant changes, Netlify configuration changes, merge, or deployment.

Repository: `Mezo1993/maintenance`  
Branch: `maintenance/security-remediation-2026-12-06`  
PR: #1 — open, Draft, not merged.

## Confirmed current request path

### Browser client

The current bundled client defines these operations:

- `mc(key)`: issues a GET to the Netlify data endpoint with a query-string collection key and cache-busting value. It sends no Authorization header.
- `il(key, value)`: issues a POST with JSON `{ key, value }` and only a Content-Type header. It sends no Authorization header.
- `bo(key)`: reads the current collection and compares a serialized snapshot before a save. This is a client-side stale-snapshot check, not an atomic server-side compare-and-swap.
- After POST, the client optionally GETs the collection and checks only the returned array length against the submitted length. Equal length does not prove that the same records or values were persisted.

### Netlify handler

`maintenance-site/netlify/functions/data.js` currently:

- Handles OPTIONS, GET, and POST.
- Allows 12 fixed collection keys and two constrained image-key namespaces.
- Performs GET/POST against the single `app_storage` table using a publishable Supabase key.
- Does not visibly verify a bearer token, resolve a trusted actor, enforce a role, or enforce site membership.
- Returns whole arrays for a collection and accepts whole-array replacement/upsert writes.
- Uses wildcard CORS and has no handler-level request-body limit or record-level schema/site validation.
- Has no server-side expected-version compare-and-swap or idempotency enforcement.
- Is byte-for-byte identical to `maintenance-site/data.js` at the last branch fetch.

The publishable key is not a secret and is not an authentication mechanism. This report does not claim that a specific attack was performed.

### Existing design-stage authentication boundary

`maintenance-site/netlify/functions/lib/auth-boundary.js` verifies the shape of an injected identity-verification result and an injected trusted principal lookup. Its contract requires:

1. A verified Supabase Auth subject from a real token verifier (for example, Auth `getUser(token)`).
2. A server-side lookup mapping that subject to an existing enabled internal user.
3. An exact approved role and explicit site membership list.
4. No reliance on user, role, or site claims from request JSON.

The helper is not connected to the Netlify handler, and no production Auth account mapping is established. Unit tests with injected callbacks do not establish real token verification or real account mapping.

## Critical integration constraint

The present API is collection-oriented, not resource-oriented. A role policy decision requires the actual resource site(s), and technician actions additionally require a verified task assignment. A whole collection may contain records for many sites, while records do not all carry a canonical `site_id`.

Examples found in the bundled client:

- Equipment import/merge writes `site_id` onto equipment records and may translate a legacy `site_name`.
- Work-order site filtering can derive the site from the linked equipment record when possible, then fall back to a work-order `site_id`.
- Earlier metadata-only production inspection found that the 30 existing work orders did not carry `site_id`; orphaned work orders may therefore have no resolvable site.

Consequences:

- Authenticating a request without filtering the returned array would still disclose records across sites.
- Checking only a request-level `site_id` would allow a client to claim a permitted site while including records from another site in the submitted array.
- Applying the policy helper once to a collection is not meaningful record-level authorization.
- Rejecting all collections until every record is classifiable may block current users and must be planned as a compatibility rollout, not deployed abruptly.
- Silencing the issue by trusting client-provided `site_id`, `role`, `userId`, or `assigned_to` is prohibited.

## Required target request contract

The following is the minimum safe integration contract; it is a design target, not implemented code.

### 1. Authenticate before data access

- Require a bearer access token on every data GET and POST.
- Verify it with Supabase Auth on the server; never decode an unverified JWT and trust its claims.
- Resolve the Auth subject to exactly one enabled internal user using a stable immutable mapping.
- Load role and site memberships from trusted server-side records.
- Fail closed for missing/invalid token, disabled or unmapped account, unknown role, malformed memberships, or unavailable identity provider.
- Do not expose passwords, password hashes, token contents, or private account attributes.

OPTIONS may remain a preflight-only response and must not read or write data.

### 2. Authorize records, not client claims

For every requested read/write:

- Determine each record's canonical resource site from trusted persisted relationships.
- For work orders, resolve the linked equipment site using a trusted lookup; do not trust an incoming work-order site value to override the equipment relationship.
- Require explicit assignment for technician task-scoped actions using a trusted assignment record/field.
- Deny or quarantine records with missing, ambiguous, or conflicting site relationships until reconciled; do not silently assign them to a default site.
- Ensure a submitted update cannot move a record between sites unless it is a separately authorized transfer/site-change workflow.
- For multi-site operations such as transfers, require membership and action permission for every involved site.
- Filter GET results server-side before returning them.
- For POST, validate every inserted, changed, and removed record against its persisted before-state and submitted after-state. A client must not gain access by omitting a protected record from the submitted array.

### 3. Do not retain unrestricted whole-array writes as the authorization primitive

Preferred direction: resource-level server operations with stable record IDs and server-side validation. If collection storage must remain temporarily for compatibility, a safe adapter needs all of the following before rollout:

- A server-read authoritative before-state.
- A deterministic record identity for every collection.
- A complete, reviewed site resolver for every collection and image namespace.
- A diff that identifies additions, updates, and removals without treating omission as implicit permission to delete.
- Authorization for each changed record and each affected site.
- An atomic transaction or compare-and-swap condition so concurrent writes cannot overwrite newer data.
- Explicit handling for records with no site, duplicate IDs, malformed records, and image ownership.
- Auditable operation IDs and replay-safe idempotency.

A simple read-modify-write in a Netlify function is not atomic and is not an acceptable substitute for database transaction/CAS semantics.

### 4. Frontend compatibility must be staged

The current browser client sends no bearer token. Enforcing authentication in the live handler before the frontend has a verified Auth session would break existing reads and writes and could interrupt live operations.

Required sequence:

1. Reconcile stable Auth-subject-to-existing-user mapping without changing current accounts.
2. Reconcile every user's site membership using immutable site IDs; ambiguous display-name matches remain unresolved.
3. Build and test a real Supabase Auth proof of concept in the isolated project, with synthetic users and sites only.
4. Update the frontend to obtain, refresh, and send the verified access token; verify logout/session-expiry behavior.
5. Exercise GET and POST through a separate Netlify test deployment pointed only at the isolated project.
6. Test per-collection site resolution, technician assignment, cross-site records, orphan records, concurrent writes, retries, and rollback.
7. Only after evidence, prepare a production rollout plan with maintenance window/compatibility strategy, recovery steps, backup restore proof, monitoring, and explicit owner approval.

Do not add a fake Authorization header, trust a locally stored role, or wire the design helper to the handler before the real verifier and principal resolver exist.

## Test plan for the future integration seam

The eventual handler integration suite must use injected dependencies and a synthetic database adapter; it must not call production Supabase or use real user records.

| Area | Required cases |
|---|---|
| HTTP | OPTIONS no data access; GET/POST allowed only with verified session; other methods rejected |
| Authentication | missing, malformed, expired, invalid, revoked token; verifier outage; no token leakage |
| Principal | unmapped subject, disabled user, subject mismatch, unknown role, malformed or empty site membership |
| Request forgery | body-supplied userId/role/siteIds/assignment never override trusted principal or persisted data |
| Read isolation | only records in authorized sites returned; mixed-site collections filtered; orphan/ambiguous records denied or quarantined |
| Write isolation | cross-site insert/update/delete denied; site reassignment denied outside transfer workflow; omissions cannot silently delete protected rows |
| Technician | only explicitly assigned task records; assignment must be loaded from trusted state |
| Input limits | malformed JSON, non-array payload where array compatibility applies, oversized body, invalid key, invalid image key |
| Persistence | upstream failure, timeout, conflict, duplicate operation ID, retry replay, concurrent writers, partial failure |
| Audit | actor, action, resource IDs, affected sites, result, operation ID; never log credentials/tokens |

These cases are acceptance criteria for a future integration; they have not been executed against the live handler.

## Confirmed blockers and release decision

1. The browser does not send bearer tokens.
2. The live Netlify handler has no effective authentication or authorization boundary.
3. Existing Auth-subject/internal-user mapping is not established.
4. Site membership data contains unresolved display-name-only and unmatched values.
5. Collection-level storage prevents safe site filtering without a complete resource/site resolver and controlled diff semantics.
6. Whole-array writes lack server-side atomic concurrency protection.
7. Production RLS/grants remain an independent unresolved database exposure; handler authentication alone would not fix direct database access.
8. Test project currently has no end-to-end-ready policies/grants; do not broaden privileges to make the current app run.

**Decision:** keep PR #1 Draft. Do not wire the helper to the live handler, change the deployed browser bundle, alter production Supabase, change Netlify settings, merge, or deploy until the blockers above are resolved and separately approved.

## Evidence and limitations

Evidence consists of static inspection of the remediation-branch `app.js`, `netlify/functions/data.js`, `lib/auth-boundary.js`, and existing isolated tests, plus the previously documented metadata-only production inventory. No production row contents, credentials, image payloads, or live API requests were used for this report.

This is a source-level finding, not a live penetration test. The currently deployed Netlify commit/configuration has not been independently verified.
