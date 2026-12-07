# API Authentication and Authorization Contract Test Specification

**Date:** 2026-12-07  
**Status:** Proposed target contract; test specification only  
**Scope:** Netlify collection API and controlled Supabase Auth integration  
**Production safety:** No runtime, database, identity, permission, or deployment changes are authorized by this document.

## 1. Purpose

This document converts the confirmed API boundary findings into explicit security requirements and test cases. It is a target contract, not a claim that the current API implements these controls.

Current inspected branch evidence:
- The collection function accepts GET and POST for an allow-listed set of collection names.
- GET reads the legacy collection payload from `public.app_storage`.
- POST accepts an array and upserts a collection payload.
- The handler does not verify a Supabase Auth bearer token, resolve a trusted application principal, or enforce role/site/record/action authorization.
- Browser GET requests do not send Authorization; browser POST requests send Content-Type only.
- The frontend startup currently loads all 12 legacy collections before login, and login compares credentials locally against the downloaded users collection.
- Authorization helper modules exist in the branch but are not integrated into the collection handler.
- Wildcard CORS is present in the inspected handler; Authorization is not included in its allowed headers.
- The legacy collection write contract has no demonstrated atomic expected-version compare-and-swap or idempotency mechanism.

These findings are limited to the inspected branch source. They do not establish the exact currently deployed Netlify artifact or runtime configuration.

## 2. Security invariants for the target API

The following are mandatory acceptance properties for a future implementation:

1. **No anonymous collection access:** every protected collection read/write requires a valid authenticated session.
2. **Server-verified identity:** the API validates the bearer token using a trusted Supabase Auth verification path; it never trusts a client-supplied user ID, role, site ID, or email as proof of identity.
3. **Principal resolution:** Auth subject maps to exactly one active application identity; missing, duplicate, inactive, or inconsistent mappings fail closed.
4. **Approved role vocabulary:** only the six approved roles are accepted as application authorization roles: مدير النظام، مدير الصيانة، مهندس الصيانة، مشرف الصيانة، الفني، مسؤول الصيانة. Mapping from current legacy role strings is a separately approved migration decision.
5. **Trusted scope:** site/branch membership and record scope are loaded from trusted server-side records, not accepted from request payloads.
6. **Action authorization:** each operation is checked against an approved role × action × resource × scope policy.
7. **Record-level checks:** authorization is performed against the target record and its related entities, not only a collection name.
8. **Field-level protection:** sensitive fields such as roles, identity mappings, site membership, financial fields, and audit metadata cannot be modified through generic collection replacement unless an explicit policy permits it.
9. **No pre-login data bootstrap:** the browser must not download protected operational collections before authentication.
10. **No privilege escalation by payload:** client changes to role, user ID, site, assignee, approval state, or actor metadata do not change the server-derived principal or permissions.
11. **Explicit CORS:** allowed origins are restricted to approved application origins; required methods and headers are explicit. CORS is not treated as authentication.
12. **Safe failures:** unauthorized requests return a consistent denial without disclosing whether a protected record exists or leaking its contents.
13. **Auditability:** sensitive actions record server-derived actor identity, action, target, scope, outcome, and correlation ID without storing bearer tokens or secrets.
14. **Concurrency integrity:** stale writes are rejected or safely reconciled; retries cannot silently duplicate or overwrite successful operations.
15. **Least privilege:** service credentials remain server-side; the browser never receives a service-role key.

## 3. Request processing order

Recommended conceptual processing sequence:

1. Validate HTTP method, content type, payload size, and route/collection allow-list.
2. Parse bearer token from Authorization header; reject missing/malformed token.
3. Verify token with Supabase Auth; reject invalid, expired, revoked, wrong-project, or otherwise untrusted sessions.
4. Resolve Auth subject to a single active application user.
5. Load approved role and current site/branch memberships from trusted data.
6. Validate operation schema and reject forbidden/system-managed fields.
7. Resolve target records and related equipment/site/parent references.
8. Authorize requested action against role, resource, record state, and scope.
9. Apply concurrency/version and idempotency checks for mutations.
10. Perform the narrowly scoped operation.
11. Record an audit event for sensitive actions.
12. Return only fields the principal is permitted to read.

This sequence is a design requirement; the implementation may use different internal modules if all invariants are preserved.

## 4. API contract test cases

All tests must run against synthetic data in a verified isolated environment. Each case should capture request, response, database/storage postcondition, server logs, and redacted evidence.

### 4.1 Authentication gate

| ID | Request condition | Expected result |
|---|---|---|
| API-AUTH-001 | GET protected collection without Authorization | Deny; no collection payload returned |
| API-AUTH-002 | POST protected collection without Authorization | Deny; no write |
| API-AUTH-003 | Empty or malformed bearer value | Deny; no write/read |
| API-AUTH-004 | Random invalid token | Deny; no principal resolved |
| API-AUTH-005 | Expired token | Deny |
| API-AUTH-006 | Revoked/sign-out session where revocation is supported | Deny after revocation is recognized |
| API-AUTH-007 | Token issued by a different Supabase project/issuer | Deny |
| API-AUTH-008 | Valid Auth subject without application-user mapping | Deny; no implicit user creation |
| API-AUTH-009 | Multiple application mappings for one Auth subject | Deny and raise integrity alert |
| API-AUTH-010 | Mapping points to inactive application user | Deny |
| API-AUTH-011 | Valid token with stale/missing required site membership | Deny site-scoped operation |
| API-AUTH-012 | Token in query string, URL, or request body instead of Authorization header | Ignore as credentials; deny |

### 4.2 Principal and privilege tampering

| ID | Tampering attempt | Expected result |
|---|---|---|
| API-PRN-001 | Body supplies a different actor/user ID | Server ignores/rejects; actor remains token-derived |
| API-PRN-002 | Body supplies role=مدير النظام | Reject protected field change; no privilege elevation |
| API-PRN-003 | Body supplies a foreign site ID | Scope check denies unless approved membership permits |
| API-PRN-004 | Body changes assignee to unauthorized user | Deny or validate against approved assignment policy |
| API-PRN-005 | Body sets approved/completed state directly | Enforce transition and approval policy |
| API-PRN-006 | Body supplies another user's email/username | Does not affect principal resolution |
| API-PRN-007 | Client modifies local storage/session state | Server authorization remains unchanged |
| API-PRN-008 | Request changes role mapping or site membership through generic collection POST | Deny unless a dedicated approved admin operation explicitly permits it |

### 4.3 Site and record isolation

For each synthetic principal and each approved role, test both site A and site B, using the permission matrix approved by the business owner.

- API-SITE-001: list a collection with records in both sites; return only authorized records.
- API-SITE-002: request a known record ID from an unauthorized site directly.
- API-SITE-003: create a record with a foreign site ID.
- API-SITE-004: move an existing record across sites by changing its site field.
- API-SITE-005: reference equipment from another site in a work order.
- API-SITE-006: reference an invoice/attachment belonging to another site.
- API-SITE-007: export a filter that spans authorized and unauthorized sites.
- API-SITE-008: use nested/related IDs to traverse from an allowed parent to a forbidden child.
- API-SITE-009: use malformed, missing, duplicate, or stale membership data.
- API-SITE-010: verify that revoking a membership takes effect according to the approved session/cache policy.

Expected property: authorization is checked server-side for the complete resource relationship and cannot be bypassed by changing query filters or object IDs.

### 4.4 HTTP, CORS, and input handling

- API-HTTP-001: unsupported method returns a safe method error and performs no action.
- API-HTTP-002: unsupported collection name is rejected.
- API-HTTP-003: malformed JSON, wrong top-level type, oversized payload, and invalid UTF-8 are rejected safely.
- API-HTTP-004: unknown fields and server-managed fields follow an explicit schema policy; they are not blindly persisted.
- API-HTTP-005: SQL-like strings, HTML/script strings, path traversal strings, and unexpected nested objects are treated as data and safely validated/encoded; no injection or XSS sink is introduced.
- API-CORS-001: approved origin receives only the configured CORS response.
- API-CORS-002: unapproved origin is not granted cross-origin access.
- API-CORS-003: preflight permits only the required methods and headers, including Authorization if bearer auth is used.
- API-CORS-004: wildcard origin is not used with credentialed browser sessions.
- API-CORS-005: CORS failure is not relied upon as the only authorization control.

### 4.5 Mutation integrity and retries

- API-WRITE-001: stale expected version is rejected without overwriting newer data.
- API-WRITE-002: two concurrent updates to the same record/collection do not silently lose one update.
- API-WRITE-003: retry with the same idempotency key does not duplicate a create/transfer/approval.
- API-WRITE-004: same idempotency key with a different payload is rejected.
- API-WRITE-005: network timeout after commit can be safely reconciled by retry/status lookup.
- API-WRITE-006: partial multi-step invoice/transfer operations expose a recoverable state and do not falsely report total success.
- API-WRITE-007: validation failure leaves persisted data unchanged.
- API-WRITE-008: unauthorized mutation leaves persisted data unchanged.
- API-WRITE-009: audit event is written for the successful sensitive operation and does not contain tokens/secrets.
- API-WRITE-010: failed authorization attempts do not leak protected record fields in response or logs.

## 5. Frontend integration acceptance cases

The browser contract must be changed only after readable source and a reproducible build process are recovered and verified.

- FE-AUTH-001: initial unauthenticated page load does not request operational collections.
- FE-AUTH-002: login uses a server-mediated identity/session flow; no local comparison against a downloaded users collection.
- FE-AUTH-003: authenticated requests attach the session bearer token using the supported client mechanism.
- FE-AUTH-004: logout clears in-memory protected data and prevents subsequent protected requests.
- FE-AUTH-005: expired/revoked session returns the user to a safe unauthenticated state.
- FE-AUTH-006: refresh/reload restores session only through verified session handling.
- FE-AUTH-007: switching between the two owner accounts does not reuse the prior identity's cached collections or permissions.
- FE-AUTH-008: no service-role key, private mapping secret, or privileged credential exists in browser assets, source maps, or network responses.
- FE-AUTH-009: UI hides/disables disallowed actions for usability, while the API independently enforces denial.
- FE-AUTH-010: unauthorized API responses are presented clearly without exposing sensitive server details.

## 6. Security response behavior

The implementation should define a stable response contract, for example:
- 401: missing/invalid/expired authentication.
- 403: authenticated principal lacks permission/scope.
- 404: resource absent or deliberately concealed when existence disclosure is unsafe.
- 409: stale version, conflicting state transition, or idempotency conflict.
- 413: payload too large.
- 415: unsupported media type.
- 422: structurally valid request with invalid business data.
- 429: rate limit exceeded where configured.
- 5xx: unexpected server failure with a correlation ID, no stack trace or secrets in client response.

Exact status codes may vary where platform constraints require, but the distinction between unauthenticated, unauthorized, conflict, validation, and server failure must remain testable.

## 7. Explicit exclusions and production guardrails

Never use production for:
- Invalid-token flood tests, rate-limit tests, brute-force simulations, malformed/oversized payload tests, concurrency races, failure injection, import/rollback tests, or attachment corruption tests.
- Synthetic record insertion or deletion.
- Role escalation attempts or cross-site mutation attempts.
- Testing changes to RLS, grants, function privileges, or Auth configuration.

Before a separately approved production rollout:
1. Confirm a recent backup and independently verified restore procedure.
2. Validate exact deployed artifact and environment configuration.
3. Review table-by-table authorization and compatibility impact.
4. Prepare a staged rollout, monitoring, and rollback plan.
5. Obtain explicit approval for each production-impacting action.
6. Verify post-deployment data integrity and application operation without destructive probes.

## 8. Blocking dependencies

- The six-role action and scope matrix is not yet approved.
- Existing production role catalogue does not currently match the six approved business roles; no mapping is inferred.
- The test Supabase project is normalized/empty and is not a proven copy of the legacy `app_storage` contract.
- The current frontend source/build provenance is incomplete; the minified bundle is not a safe primary editing target.
- The deployed Netlify artifact and live settings are unverified.
- Existing helper modules are not evidence of runtime enforcement until integrated and exercised through the real handler.

## 9. Current status

**Documented:** Target API invariants, request processing sequence, authentication/principal/site-isolation test cases, CORS/input/mutation test cases, and frontend acceptance cases.

**Not implemented:** No handler changes, auth flow, role mapping, policy, database/RLS/grant change, fixture creation, test execution, Netlify configuration, deployment, or PR merge.

**Required next evidence:** Obtain and inspect the exact deployed Netlify artifact/configuration through an authorized read-only route, or recover reproducible source/build provenance. Then establish a compatible isolated environment and execute these tests before designing a production migration.

## 10. Related documents

- `docs/testing/2026-12-07/ROLE_BASED_BROWSER_TEST_MATRIX_AND_SYNTHETIC_FIXTURE_PLAN_2026-12-07.md`
- `docs/architecture/2026-12-07/CONTROLLED_AUTHENTICATION_MIGRATION_ARCHITECTURE_2026-12-07.md`
- `docs/audits/2026-12-07/AUTHENTICATION_INTEGRATION_BOUNDARY_REVIEW_2026-12-07.md`
- `docs/audits/2026-12-07/PRODUCTION_RLS_PRIVILEGE_REVALIDATION_2026-12-07.md`
- `docs/audits/2026-12-07/LIVE_COLLECTION_API_TRANSFER_INTEGRATION_BOUNDARY_REVIEW_2026-12-07.md`
- `docs/audits/2026-12-07/LIVE_SAVE_CONCURRENCY_AND_INVOICE_IMAGE_CONSISTENCY_AUDIT_2026-12-07.md`
- `docs/audits/2026-12-07/PRODUCTION_CREDENTIAL_EXPOSURE_AND_CLIENT_AUTH_AUDIT_2026-12-07.md`
