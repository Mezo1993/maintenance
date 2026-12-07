# Authorization and Site-Isolation Acceptance Test Plan — 2026-12-07

**Status:** Test design only. No tests executed or production behavior changed.  
**Branch:** `maintenance/security-remediation-2026-12-06`

## 1. Purpose and evidence boundary

This plan converts the current design-stage helpers into an executable acceptance suite before they are connected to any live API.

Files reviewed on this branch:
- `maintenance-site/netlify/functions/lib/authorization-policy.js`
- `maintenance-site/netlify/functions/lib/auth-boundary.js` (previously reviewed; dependency-injected token/principal resolvers, not wired)
- `maintenance-site/netlify/functions/lib/site-resolution.js`
- `maintenance-site/netlify/functions/data.js` (generic whole-array handler; no helper integration)

The authorization and site-resolution helpers are not production enforcement. Passing their unit tests will prove only helper behavior, not that deployed endpoints enforce it.

## 2. Test fixture model

Use synthetic, isolated fixtures only. Never copy production user records, credentials, business data, or identifiers into test fixtures.

### Actors
Create one actor for each exact approved role:
- مدير النظام
- مدير الصيانة
- مهندس الصيانة
- مشرف الصيانة
- الفني
- مسؤول الصيانة

For every actor test:
- a valid userId and one authorized site;
- a second actor with two authorized sites;
- an actor with no site memberships;
- malformed or duplicate membership values;
- unknown role;
- missing userId / role / siteIds.

### Sites and relationships
Use three synthetic sites (A, B, C), equipment at A and B, and synthetic work orders/PM plans/parts/requests/invoices/transfers. Build authoritative relationship maps on the server side. Never accept these maps or the actor scope from request JSON.

### Assignment
Create:
- work order assigned to technician T1;
- work order assigned to technician T2;
- unassigned work order;
- reassigned work order with historical assignment events.

The server must resolve the current active assignment. Historical assignment alone must not grant current access.

## 3. Authorization-policy helper tests

### 3.1 Input and fail-closed cases

| ID | Scenario | Expected |
|---|---|---|
| AUTH-001 | Missing actor | deny: invalid_context |
| AUTH-002 | Missing userId | deny: invalid_context |
| AUTH-003 | Unknown role | deny: role_action_denied |
| AUTH-004 | Unknown action | deny: role_action_denied |
| AUTH-005 | siteIds not an array | deny: invalid_context |
| AUTH-006 | siteIds contains non-string/empty value | deny: invalid_context |
| AUTH-007 | resourceSiteIds not an array | deny: invalid_context |
| AUTH-008 | resourceSiteIds contains non-string/empty value | deny: invalid_context |
| AUTH-009 | Role lacks requested action | deny: role_action_denied |
| AUTH-010 | Operational action with empty resourceSiteIds | deny: missing_resource_scope |
| AUTH-011 | Actor site A, resource site B | deny: site_scope_denied |
| AUTH-012 | Actor sites A+B, resource site A+B | allow only if role has action |
| AUTH-013 | Actor sites A+B, resource sites A+B+C | deny: site_scope_denied |
| AUTH-014 | Client claims another role/site/user but verified actor remains unchanged | decision follows verified actor only; client claims ignored upstream |

### 3.2 Role/action grant matrix in the current helper

This table records actual helper grants, not a final company policy endorsement. The test suite must assert every listed grant and deny every unlisted action.

| Role | Current helper grants |
|---|---|
| مدير النظام | operational.read; audit.read; work_order.read; user.account.manage; user.role.manage; security.manage; security_audit.read |
| مدير الصيانة | operational.read; audit.read; work_order.read/open/close/reopen; work_order.assign_override; fault.technical_exception_review; user.account.manage; equipment_transfer.approve; inventory_adjustment.approve; spare_part.manager_approval; purchase_request.maintenance_approve; request.create; priority.approve_critical; pm.approve; supplier.management_decide |
| مهندس الصيانة | operational.read; audit.read; work_order.read/open/close/reopen; work_order.technical_update; work_order.technical_supervise; equipment_transfer.technical_review; spare_part.engineering_review; spare_part.technical_need; purchase_request.technical_review; request.create; fault.technical_diagnosis; fault.severity_assess; priority.recommend; pm.define; inventory.technical_review; supplier.technical_evaluate |
| مشرف الصيانة | operational.read; audit.read; work_order.read/close/assign; equipment_transfer.coordinate; spare_part.supervisor_review; request.create; fault.operational_triage; priority.set; work_order.wait_review; pm.distribute; inventory.count_record/review; purchase_request.justify; supplier.delivery_feedback |
| الفني | operational.read; audit.read; work_order.read/execute/technical_update; equipment_transfer.evidence; spare_part.request/receive/use; purchase_request.create; request.create; fault.observation; work_order.wait_record; work_order.technical_complete; pm.execute; supplier.field_feedback |
| مسؤول الصيانة | operational.read; audit.read; work_order.read; request.manage; spare_part.coordinate; equipment_transfer.coordinate; purchase_request.create; request.create; fault.coordinate; pm.schedule_track; inventory.coordinate; purchase_request.track; supplier.register_track |

**Important:** the helper's exact role grants are design-stage only. Any changes to this matrix must be documented and separately approved before production permission changes.

### 3.3 Technician assignment tests

| ID | Scenario | Expected |
|---|---|---|
| TECH-001 | Technician reads own assigned work order | allow, if site scope also matches |
| TECH-002 | Technician reads another technician's work order | deny: not_assigned_to_actor |
| TECH-003 | Technician executes own assigned work order | allow, if site scope also matches |
| TECH-004 | Technician executes unassigned work order | deny |
| TECH-005 | Technician submits own userId as assignment in request body but server assignment differs | deny |
| TECH-006 | Technician assignment was revoked/reassigned | old technician denied after current assignment changes |
| TECH-007 | Technician belongs to site A but assigned work order is at B | deny by site scope |
| TECH-008 | Technician uses work_order.close or work_order.reopen | deny: role_action_denied |
| TECH-009 | Technician invokes fault.observation for unassigned asset | **Current helper does not assignment-gate this action**; decide whether the observation workflow should require assignment or only site membership |
| TECH-010 | Technician invokes pm.execute | helper currently assignment-gates using assignedToUserId; test assigned and unassigned cases |

The assignment guard is currently limited to a hard-coded subset of actions. Review every technician action and explicitly decide whether it is assignment-bound, site-bound, or globally available within the site.

### 3.4 Global actions and administrator oversight

| ID | Scenario | Expected current helper behavior |
|---|---|---|
| ADMIN-001 | System admin user.role.manage with empty site list | allow |
| ADMIN-002 | System admin security.manage with empty site list | allow |
| ADMIN-003 | System admin security_audit.read with empty site list | allow |
| ADMIN-004 | Manager user.role.manage | deny |
| ADMIN-005 | Manager security.manage | deny |
| ADMIN-006 | System admin user.account.manage with empty site list | allow (special case) |
| ADMIN-007 | Manager user.account.manage with empty resource scope | deny |
| ADMIN-008 | System admin operational.read with empty resource scope | deny (missing_resource_scope) |
| ADMIN-009 | System admin operational.read for site B without membership | deny (site_scope_denied) |
| ADMIN-010 | System admin work_order.open/close/reopen | deny under current role grants |

**Known policy mismatch:** the approved system-administrator role includes general oversight, but the current helper does not grant global operational read. Implement a separate read-only oversight action only after its exact data/field scope is defined. Never make it a global write permission.

## 4. Site-resolution helper tests

### 4.1 Common fail-closed cases

| ID | Scenario | Expected |
|---|---|---|
| SITE-001 | Invalid collection/record/context | unresolved: invalid_context |
| SITE-002 | Missing validSiteIds | unresolved |
| SITE-003 | Unknown site ID | unresolved: unknown site |
| SITE-004 | Unsupported collection | unresolved: unsupported_collection |
| SITE-005 | Missing direct site where required | unresolved: missing site |
| SITE-006 | Site ID supplied by client but absent from canonical site set | unresolved |
| SITE-007 | Linked record missing from trusted lookup | unresolved |
| SITE-008 | Direct site conflicts with linked equipment site | conflict |
| SITE-009 | Global-restricted collection | global_restricted; require separate permission |

### 4.2 Collection-specific tests

| ID | Collection | Scenario | Expected |
|---|---|---|---|
| SITE-010 | equipment | Valid direct site A | single_site A |
| SITE-011 | equipment | Missing/unknown site | unresolved |
| SITE-012 | workorders | Valid equipment link to A, no direct site | single_site A |
| SITE-013 | workorders | Equipment link A, direct site B | conflict |
| SITE-014 | workorders | Missing equipment link and no valid direct site | unresolved |
| SITE-015 | pmplans | Valid equipment link | linked equipment site |
| SITE-016 | purchaserequests | Valid equipment link | linked equipment site |
| SITE-017 | purchaserequests | Requester/part relation disagrees with equipment site | **Current resolver does not check these relationships; add rules before API use** |
| SITE-018 | spareparts | Valid equipment link and matching direct site | single_site |
| SITE-019 | spareparts | No equipment link, valid direct site | single_site |
| SITE-020 | spareparts | Unknown direct site | unresolved |
| SITE-021 | spareparts | Part is related to a request/order at another site | **Current resolver does not check this relationship; add rules before API use** |
| SITE-022 | invoices | Valid direct site and all linked equipment at same site | single_site |
| SITE-023 | invoices | Any linked equipment at another site | conflict |
| SITE-024 | invoices | Invalid equipment_ids shape or dangling equipment | unresolved |
| SITE-025 | transfers | Valid from/to sites and valid equipment/accessory | multi_site with both sites |
| SITE-026 | transfers | Missing source or destination site | unresolved |
| SITE-027 | transfers | Equipment current site differs from from_site_id | **Current resolver does not check this; must be rejected before use** |
| SITE-028 | transfers | Accessory current site differs from from_site_id | **Current resolver does not check this; must be rejected before use** |
| SITE-029 | transfers | Neither equipment_id nor accessory_id | unresolved |
| SITE-030 | accessories | Valid direct site and linked equipment same site | single_site |
| SITE-031 | accessories | Linked equipment site differs | conflict |
| SITE-032 | users | Valid direct site | single_site |
| SITE-033 | users | User has ambiguous display-name-only site mapping | unresolved; no display-name inference |
| SITE-034 | activitylog | Any row | global_restricted |
| SITE-035 | sites | Any row | global_restricted |
| SITE-036 | readings | Valid linked equipment | linked equipment site; future-only collection |

## 5. Additional defects to resolve before API integration

1. **Transfer origin validation is incomplete.** The resolver checks that source/destination IDs are valid and the asset exists, but does not verify that the equipment/accessory currently belongs to the declared source site. A stale or fabricated from-site could therefore be accepted as a multi-site scope by the helper. Add a strict current-location equality check before use.
2. **Purchase-request and spare-part relationship closure is incomplete.** The resolver checks equipment linkage or direct site, but not every requester, source part, stock location, supplier, and related work-order relationship. Define canonical site resolution for each linked resource and reject cross-site inconsistency.
3. **Technician assignment coverage is action-specific.** The helper currently does not apply the assignment guard to every technician action (for example `fault.observation`). Define the assignment requirement per command, not by an incomplete hard-coded subset.
4. **Global oversight is missing.** System administrator's operational read is still site-scoped. Define a distinct global read-only action with explicit resource and field projection.
5. **User self-profile is not represented.** Do not use generic user directory access as a substitute for a self-profile endpoint.
6. **Resolver does not authorize.** A resolved site is only input to authorization. Every request must perform both relationship validation and policy authorization.

These are helper-design issues, not confirmed production exploit paths; neither helper is currently wired to the live handler.

## 6. API contract integration tests (future isolated handler)

Do not run these against production until the API is implemented and separately approved.

- Missing, malformed, expired, revoked, and wrong-audience bearer token.
- Valid Auth token with no app-user mapping.
- Disabled app user, mismatched Auth subject, unknown role, malformed membership.
- Client attempts to override userId, role, siteIds, assigned technician, approver, actor, timestamps, and audit fields.
- GET list filters each row; one forbidden row never leaks in a mixed-site response.
- GET detail rejects cross-site and unresolved rows.
- POST/PATCH cannot replace a full collection array or overwrite unrelated records.
- Field allowlists reject immutable IDs, site ownership, approval metadata, created_by, closed_at, and server audit fields except through their dedicated command.
- Two simultaneous updates with same expected version: one succeeds; the other receives a conflict without losing either user's work.
- Idempotency key retry creates one logical work order/invoice/transfer/stock movement only.
- Audit event is durable for every successful state change; failed writes do not create misleading success events.
- Invoice metadata and attachment references cannot be partially committed.
- CORS is restricted to known application origins; preflight never grants access.
- Rate/size/schema limits prevent oversized whole-array payloads.
- Error responses do not expose secrets, SQL, raw tokens, or internal stack traces.

## 7. Exit criteria before helper integration

The following must all be true:

1. Every action in the route catalogue has an explicit role allow/deny matrix.
2. Every collection and nested relationship has an authoritative site-resolution rule.
3. All transfer source-location checks are implemented and tested.
4. Technician assignment is enforced for every assignment-bound action.
5. Auth subject → app-user mapping is unambiguous and server-verified.
6. User/site membership data has a trusted source and revocation semantics.
7. Per-record reads and command writes replace whole-array access.
8. Optimistic concurrency, idempotency, and durable audit are designed and tested.
9. Synthetic multi-site tests pass in an isolated environment.
10. Production backup/restore and rollout/rollback are proven and explicitly approved.

## 8. Execution record

- This document is a test specification only.
- No test code was added or run in this step.
- No production data was read or changed in this step.
- No schema, RLS, grants, Auth, role, membership, Netlify, merge, or deployment changes were made.
- A green helper test suite will not be considered evidence of live API protection.
