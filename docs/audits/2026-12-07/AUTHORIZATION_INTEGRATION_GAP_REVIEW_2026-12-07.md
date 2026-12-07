# Authentication and Authorization Integration Gap Review — 2026-12-07

## Scope and evidence
Read-only review of the remediation branch `maintenance/security-remediation-2026-12-06`:
- `maintenance-site/netlify/functions/lib/auth-boundary.js`
- `maintenance-site/netlify/functions/lib/authorization-policy.js`
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/app.js`
- `maintenance-site/test/auth-boundary.test.js`
- `maintenance-site/test/authorization-policy.test.js`

No production endpoint was called. No database, Auth, RLS, grant, user, role, site membership, deployment, or live handler changes were made.

## Executive finding
**Confirmed integration gap:** the live Netlify data handler does not import or call either `authenticateRequest` or `authorize`. The helpers are design-stage modules only. The handler accepts GET and POST requests without verifying a Supabase Auth bearer token or resolving a trusted actor. The frontend's current data access uses plain fetches to `/.netlify/functions/data`; the inspected bundle does not attach an Authorization bearer header or show a Supabase Auth client/session flow.

This establishes that the designed boundary is not enforced by this API path. It does not establish that an attacker has accessed or modified data.

## Evidence matrix

| Boundary | Current evidence | Assessment |
|---|---|---|
| Token transport | Browser GET fetch calls data function without Authorization header; POST uses only Content-Type | Confirmed missing in inspected data client |
| Token verification | Handler has no auth-boundary import/call | Confirmed missing |
| Trusted account mapping | `auth-boundary.js` expects injected `verifyAccessToken` and `resolvePrincipal`; no production implementations are wired | Designed, not implemented |
| Role/site source | Helper rejects unapproved roles, inactive/unmapped principal, malformed site list; live handler does not call it | Helper-only |
| Resource site resolution | `authorization-policy.js` expects trusted resourceSiteIds and assignedToUserId; live handler has no resource resolution | Helper-only |
| Action authorization | Live GET/POST only validate key and array shape; no role/action/site checks | Confirmed missing |
| Read minimization | GET returns the complete JSON array for a key | Confirmed whole-collection read |
| Write isolation | POST replaces/upserts the complete array value for a key | Confirmed whole-collection write model |
| Concurrency | Frontend has client-side compare-before-save logic, but server write does not enforce a version/CAS precondition | Confirmed server-side gap |
| CORS | Handler returns Access-Control-Allow-Origin: * and does not allow Authorization header | Confirmed; incompatible with bearer-auth browser flow as currently configured |
| Tests | Unit tests exercise helpers with injected mocks, not the deployed handler integration | Confirmed test boundary |

## Important implementation details
1. `authenticateRequest` correctly documents that JWT payloads must not be locally decoded as identity. It requires a verified Auth user and trusted server-side principal mapping.
2. The principal contract requires exact Auth subject match, active account, approved role, legacy user ID, and a string array of site IDs.
3. `authorize` fails closed for unknown roles/actions, missing resource scope, cross-site access, and technicians without a matching trusted assignment.
4. The current handler still serves whole collection arrays from `app_storage`; its POST accepts a client-supplied complete array. Wiring a role check around the current endpoint alone would not create safe record-level isolation.
5. The current browser bundle's fetches do not pass an Authorization header. The handler CORS allowlist currently only names Content-Type, so a bearer integration also requires a deliberate CORS/preflight design.
6. The client compare-before-save check is not an atomic server-side compare-and-swap. Concurrent writers can still race between read and write.

## Required architecture before any live integration
- Establish a verified Supabase Auth subject-to-existing-user mapping without exposing or migrating password material.
- Establish trusted, auditable per-user site memberships; do not infer membership from display names or client-provided site IDs.
- Implement server-only dependency functions for token verification and principal resolution. Service-role credentials, if ever needed, must remain server-side and must not bypass explicit authorization logic.
- Replace whole-array reads/writes with record-scoped operations or a carefully designed compatibility layer that filters and authorizes every returned/changed record. Preserve all existing records and legacy IDs.
- Resolve each resource's canonical site on the server, including indirect relationships (e.g. work order → equipment → site), and define explicit handling for unresolved legacy records. Fail closed for ambiguous scope; do not auto-map names.
- Enforce per-action role, site, and assignment checks on the server for both reads and writes.
- Add server-enforced concurrency/version preconditions and idempotency for retried writes.
- Define CORS origins and allow Authorization only for approved application origins; do not treat CORS as authorization.
- Add handler-level integration tests for unauthenticated, unmapped, inactive, cross-site, wrong-role, wrong-assignee, malformed payload, oversized payload, concurrent update, and retry scenarios.
- Prove backward compatibility and rollback using an isolated environment seeded with a sanitized snapshot. Do not test by changing production records.

## Safe migration sequence (proposal only)
1. Inventory the actual Auth configuration and account mapping in read-only mode.
2. Build an anonymized mapping-quality report; resolve ambiguous legacy references through reviewed evidence, not guesses.
3. Design a versioned record API alongside the legacy handler, without switching production traffic.
4. Test shadow reads and parity in an isolated environment; do not dual-write to production during the test phase.
5. Test per-record authorization, site isolation, concurrency, idempotency, and full rollback.
6. Obtain explicit approval for a narrowly scoped production change, after verifying a current restorable backup.
7. Roll out incrementally with monitoring and a documented rollback that does not overwrite newer writes.

## Decision
**Production release remains NOT READY.** The current helper unit tests are valuable but do not mitigate the live API gap until the verified identity boundary, resource resolution, and record-level authorization are integrated and tested. No production action is authorized by this review.

## Evidence limitations
- No browser session/runtime test was performed.
- No live API request was made.
- No Auth user or membership data was queried in this review.
- The absence of a token/session flow is based on the inspected current bundled `app.js` data-fetch snippets and handler source; revalidate if the frontend bundle changes.
