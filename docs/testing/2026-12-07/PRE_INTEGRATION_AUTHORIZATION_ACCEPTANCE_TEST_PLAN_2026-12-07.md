# Pre-Integration Authorization Acceptance Test Plan — 2026-12-07

**Status:** Test specification only. No tests added or executed in this step.  
**Target:** A future isolated API implementation, before any production rollout.

## 1. Existing test assets rechecked

The following current-branch tests and helpers were inspected:

- `maintenance-site/test/authorization-policy.test.js`
- `maintenance-site/test/auth-boundary.test.js`
- `maintenance-site/test/site-resolution.test.js`
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/netlify/functions/lib/auth-boundary.js`
- `maintenance-site/netlify/functions/lib/authorization-policy.js`
- `maintenance-site/netlify/functions/lib/site-resolution.js`

Existing unit tests exercise the pure helpers. The auth-boundary tests inject mocked token verification and principal resolution; they do not contact Supabase Auth or verify a deployed API. The policy tests call `authorize()` directly; they do not prove the handler uses it. The site-resolution tests pass fixture maps; they do not prove the handler obtains authoritative maps or filters database rows.

**Conclusion:** helper unit tests are useful but do not establish end-to-end authentication, authorization, row filtering, safe writes, or production protection.

## 2. Required isolated test architecture

Use a separate non-production Supabase project and a separate Netlify deploy/context. Do not point tests at the production project. Seed only synthetic fixtures with clearly artificial identifiers.

Test components:
1. Real Supabase Auth test users for each of the six roles.
2. Trusted app-user mapping and site-membership fixtures in the isolated project.
3. Netlify function invoked through HTTP, not direct helper calls only.
4. A controllable fake clock or deterministic timestamps for expiry/lifecycle tests.
5. Parallel request runner for concurrency/idempotency tests.
6. Audit event reader to verify each state change and denial.
7. Cleanup limited to the isolated test project only.

No test fixture, key, or test identity should be copied into production.

## 3. Authentication boundary tests

| ID | Scenario | Expected result |
|---|---|---|
| AUTH-01 | No Authorization header | 401; no collection data |
| AUTH-02 | Invalid, expired, malformed, or wrong-audience token | 401 |
| AUTH-03 | Auth provider timeout/error | Fail closed; no anonymous fallback |
| AUTH-04 | Valid Auth user without app-user mapping | 403 |
| AUTH-05 | Auth subject mapped to a different app-user | 403 |
| AUTH-06 | Disabled app account | 403 |
| AUTH-07 | Unknown/legacy role label | 403; no automatic role normalization |
| AUTH-08 | Missing or malformed trusted site membership | 403 |
| AUTH-09 | Request body forges userId/role/siteIds/isAdmin/assignedTo | Ignored; trusted identity used |
| AUTH-10 | Token contains forged custom role/site claims | Ignore claims unless independently verified against trusted server-side source |
| AUTH-11 | Mixed-case Authorization header | Accepted only when bearer syntax and token are valid |
| AUTH-12 | Auth identity lookup returns duplicate/ambiguous mappings | Fail closed and alert; do not choose arbitrary row |

## 4. Six-role and site-isolation matrix

Run each relevant action against all six roles. Do not rely on a small sample of roles.

| Test group | Required positive cases | Required negative cases |
|---|---|---|
| System administrator | Global security/role administration; approved global read-only dashboard | No work-order open/close/reopen; no global operational writes; no technician execution |
| Maintenance manager | Site-scoped open/close/reopen, assignment override, approvals | No unassigned-site access; no role/security administration; no bypass of audit |
| Maintenance engineer | Site-scoped technical diagnosis, technical updates, PM definition/review | No cross-site access without membership; no manager-only approvals |
| Maintenance supervisor | Site-scoped assignment, triage, permitted close/verification | No open/reopen; no transfer final approval; no stock-adjustment approval |
| Technician | Assigned work-order execution and permitted evidence | No unassigned work orders, no close/reopen/approval, no arbitrary stock adjustment |
| Maintenance officer | Request coordination, purchase tracking, inventory/transfer coordination | No technical diagnosis, no final approval, no cross-site access |

For every role test:
- one authorized site;
- a second unassigned site;
- a two-site resource;
- no site membership;
- revoked membership between two requests;
- record moved to a different site between read and write;
- malformed, unknown, or stale site identifier.

Expected: every protected response is filtered or denied server-side. A hidden UI control is not a passing result.

## 5. Record resolution and legacy-data tests

Fixtures must cover:
- equipment with valid canonical site;
- equipment missing/unknown site;
- work order/PM plan linked to equipment;
- dangling equipment relation;
- direct site conflicting with linked equipment;
- purchase request linked only to requester;
- purchase request linked only to spare part;
- spare part linked to equipment and spare part without equipment;
- invoice with multiple equipment links;
- transfer with missing source/destination, unknown asset, or mismatched endpoints;
- user with exact site membership;
- activity event without resource linkage;
- unknown collection and unknown image key.

Expected:
- unknown/conflicting references fail closed;
- no display-name auto-mapping;
- no client-provided relation map;
- no broad collection leak due to one unresolved row;
- unresolved record is excluded from normal role-scoped results and placed in a restricted review queue;
- resolver does not mutate/backfill legacy records.

## 6. Work-order lifecycle and technician assignment

| ID | Scenario | Expected |
|---|---|---|
| WO-01 | Create work order for valid in-scope equipment | One record and one audit event |
| WO-02 | Create for out-of-scope equipment | Denied; no write |
| WO-03 | Assign technician belonging to permitted site | Assignment event persisted |
| WO-04 | Assign inactive/unmapped technician | Denied |
| WO-05 | Technician reads assigned work order | Allowed within site scope |
| WO-06 | Technician reads another technician's work order | Denied, including list/search/export |
| WO-07 | Reassign work order | Old and new assignment history retained |
| WO-08 | Old technician attempts action after reassignment | Denied immediately |
| WO-09 | Close without required execution evidence | Denied with field-level validation |
| WO-10 | Close with evidence and current version | One close transition, durable audit |
| WO-11 | Reopen with reason | New cycle; old closure evidence remains |
| WO-12 | Duplicate close/reopen request | Idempotent response; no duplicate transition |
| WO-13 | Technician submits forged performer/approver/time | Server derives actor/time; forged fields rejected |
| WO-14 | Work order's equipment site changes during operation | Re-resolve and re-authorize before commit |

## 7. Transfers and inventory

Transfer lifecycle tests must prove:
1. Request and technical review do not change equipment location.
2. Final approval requires maintenance-manager permission for both sites.
3. Source handover and destination receipt are distinct events.
4. Destination receipt requires a destination-authorized actor.
5. Equipment site changes only after verified receipt.
6. Duplicate receipt does not create a second movement.
7. Missing source/destination or unresolved legacy transfer is blocked.
8. Transfer cancellation preserves the complete history.

Inventory tests must prove:
1. Count record is not a stock mutation.
2. Review is distinct from final adjustment approval.
3. Manager approval includes reason and before/after values.
4. Stock balance changes only through a movement/adjustment transaction.
5. Two concurrent adjustments cannot overwrite one another.
6. Duplicate request IDs do not double-apply a movement.
7. Cross-site movement requires both site scopes and explicit transfer linkage.

## 8. Concurrency, retry, and transaction safety

The current whole-array storage pattern has no version/CAS guarantee. A future handler must pass these tests before production:

- Two clients read version N; first write succeeds, second receives conflict (409) and cannot overwrite first.
- Two different records in one collection are updated concurrently without lost updates.
- Same idempotency key + same payload returns original result without duplicate effects.
- Same idempotency key + different payload is rejected.
- Network timeout after commit followed by retry does not duplicate business effects.
- Partial failure across invoice header, image metadata, and spare-parts links rolls back or is safely resumable through a durable transaction/outbox.
- Rejected write leaves business data and audit state unchanged.
- Successful state change and its audit event commit atomically or via a proven durable outbox.
- Version mismatch cannot be bypassed by force-save or alternate client path.

If these cannot be met with the current `app_storage` JSON-array model, stop and evaluate an additive normalized transaction boundary in the isolated project. Do not silently replace or split production collections.

## 9. Audit and privacy tests

- Every state-changing command records verified actor, role snapshot, action, resource type/id, canonical site(s), timestamp, request/correlation ID, result, and reason where applicable.
- Before/after snapshots exclude secrets and are appropriately minimized.
- Denied high-risk operations create a security event without leaking record contents to the caller.
- Client cannot forge audit actor, timestamp, site, or outcome.
- Operational audit visibility is scoped to the resource; global security audit is a separate permission.
- Historical unlinked activity events remain restricted; do not fabricate resource/site links.
- No endpoint, export, log, error, or attachment metadata reveals passwords, hashes, access tokens, service keys, or unnecessary personal information.

## 10. API and input hardening tests

- Unknown collection, method, command, field, query parameter, and content type are rejected.
- Request body size, array size, nested depth, string length, and attachment size are bounded.
- IDs are validated and encoded safely.
- No dynamic table/column selection from client input.
- CORS origin policy is explicitly limited to approved application origins; credentialed requests do not use wildcard origin.
- GET responses are not cached by browser/proxy.
- Error messages do not disclose database/provider internals.
- Rate limiting and abuse controls cover login, export, upload, and write commands.
- Attachment access checks owning record scope, not just opaque key syntax.

## 11. Release gates

Do not request production approval until all are true:

- [ ] The live handler uses verified Supabase Auth identity.
- [ ] Trusted role and site memberships are resolved server-side.
- [ ] Every endpoint maps to a narrow action and record-level scope.
- [ ] All six roles pass positive and negative integration tests.
- [ ] Legacy unresolved records remain safely restricted.
- [ ] Technician assignment is persisted and enforced on every path.
- [ ] Concurrency/idempotency/atomicity tests pass.
- [ ] Server-authored audit is durable and scoped.
- [ ] No secret or password data is returned to the browser.
- [ ] Isolated backup/restore and rollback procedure is proven.
- [ ] Production backup freshness and restore test are verified immediately before any approved change.
- [ ] Separate explicit approval is obtained for production DB/Auth/RLS/grants/API/deployment changes.

## 12. Final safety statement

This document specifies future acceptance tests. It does not establish that the current system passes them. The existing helper unit tests are not integration evidence. No production data was read or changed by this test-plan document. No code, database, identity, permissions, Netlify, merge, or deployment change is authorized by this plan.
