# Authorization and Domain Helper Integration Readiness Review

**Date:** 2026-12-07  
**Classification:** Source-level integration blockers and design risks  
**Scope:** Read-only review of branch helper modules and current collection handler  
**Status:** No helper was wired into the live handler; no runtime or production change.

## 1. Executive decision

**Do not connect the current helper modules directly to `data.js`.**

The helpers are useful policy/domain references, but they do not yet form a complete API boundary. Before integration, the application needs:
1. a canonical legacy-record adapter;
2. explicit field-shape and identifier contracts;
3. a trusted principal resolver and authoritative relationship loaders;
4. record-level authorization for both reads and writes;
5. transaction-capable persistence and concurrency control;
6. integration tests that invoke the actual Netlify handler with realistic dependencies.

The current `data.js` still performs whole-collection reads and writes and does not call the helpers. Wiring one or two helpers into that handler without changing its collection-level contract would create a misleading partial security boundary.

## 2. Files re-reviewed

- `maintenance-site/netlify/functions/data.js` — blob `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`
- `maintenance-site/netlify/functions/lib/authorization-policy.js` — blob `69ce22ebf20e7774c4dcbd6c7ce7d08b903359f1`
- `maintenance-site/netlify/functions/lib/site-resolution.js` — blob `d31b496be737da2782352e4247aa2582b4761ef1`
- `maintenance-site/netlify/functions/lib/equipment-transfer-policy.js` — blob `2f25d377437e445240d93ae7cd2768bf2bd0ea1d`
- `maintenance-site/netlify/functions/lib/work-order-policy.js` — blob `d887ac557b563923f2b18dc53ad0d6f05b781762`
- `maintenance-site/test/site-resolution.test.js` — blob `66b70b5228c36970dd7f8097d7be5ca83bce6e91`
- `maintenance-site/test/work-order-policy.test.js` — blob `07cf5cc518251b9652edc18fe7c2a9499045346d`
- `.github/workflows/data-function-tests.yml` — blob `6f0451cff27562d8e3dcd91a48422a63eff7f52d`

These are repository-branch sources, not proof that the same versions are deployed.

## 3. Confirmed integration boundary

### 3.1 Current handler

The current handler:
- accepts GET for an allowlisted key and returns the full stored array;
- accepts POST of an entire array and upserts the complete collection value;
- does not verify a bearer token;
- does not resolve an authenticated application principal;
- does not invoke the authorization, site-resolution, transfer, or work-order helpers;
- does not enforce record-level scope, expected version, or idempotency.

Consequently, helper unit tests cannot be interpreted as endpoint protection.

### 3.2 Helper modules

The reviewed helpers are explicitly marked design-stage and not wired to the handler. They accept already-constructed actor/resource context and do not themselves establish that the context came from trusted persisted data.

This is a valid separation for pure policy functions, but integration must supply the trusted dependencies. A handler must not pass request-body actor IDs, role names, site lists, assignments, asset locations, or resource versions as authoritative inputs.

## 4. Legacy field-shape compatibility blockers

The helpers currently use several explicit field contracts:

| Domain | Helper field examples | Required integration proof |
|---|---|---|
| Site resolver — equipment | `site_id` | Confirm every legacy equipment record uses this exact canonical field and value format |
| Site resolver — linked records | `equipment_id`, `site_id` | Map actual work-order, PM, purchase, spare-part, and reading reference fields without losing legacy variants |
| Site resolver — invoices | `site_id`, `equipment_ids` | Verify actual invoice header shape; do not assume a single or array equipment reference |
| Site resolver — transfers | `from_site_id`, `to_site_id`, `equipment_id`, `accessory_id` | Compare with actual transfer payload keys and legacy historical records |
| Transfer lifecycle helper | `assetId`, `siteId`, `version`, `transferId`, event objects | Establish an explicit adapter from current legacy transfer/equipment fields and define where a durable version is stored |
| Work-order policy helper | `assignedTechnicianIds` / `assignedToUserId`, `cycles`, `closure` | Verify actual assignment fields, status vocabulary, cycle semantics, and closure field compatibility |

**Finding:** helper modules have defined input contracts, but this review did not establish a complete field-by-field mapping from every legacy record shape to those contracts. Therefore, direct invocation on raw legacy arrays is not approved.

A future adapter must be pure and lossless: it may expose canonical read fields to policy helpers, but it must preserve original field values and unknown properties when constructing a committed record. It must not silently rename, drop, or rewrite legacy fields.

## 5. Site-scope fail-closed behavior and operational impact

The site resolver returns unresolved/conflict/global-restricted results for missing or inconsistent relationships. This is safer than guessing, but may block legitimate historical records whose site is implicit, display-name-based, or absent.

Known legacy evidence includes:
- some work orders rely on equipment references for site derivation;
- some user records have display-name-only or unmatched site values;
- some transfer records have missing historical source-site IDs;
- activity logs do not carry a dependable site/resource association in the inspected shape.

Required behavior:
- unresolved legacy records must not be silently assigned to a site;
- do not make them visible to every site as a fallback;
- preserve a separate, tightly controlled review path for approved global administration/audit;
- build a non-sensitive unresolved-record report before any migration;
- resolve historical records individually only where evidence supports it.

The resolver currently treats `sites` and `activitylog` as globally restricted. A real handler must apply a separate explicit action policy for those collections, not simply bypass site checks for administrators.

## 6. Authorization policy integration requirements

The authorization helper models six role names and many actions. It is a policy reference, not a complete business-approved permissions register.

Before endpoint integration:
- compare every action to the approved role/action/resource matrix;
- identify actions not yet approved by the owner;
- define read/list/export/attachment access separately from mutation permissions;
- define whether technicians may see only assigned work orders or other operational records;
- define system-admin global access and its audit trail;
- define cross-site transfer permissions as source + destination scope;
- define account management separately from role/security administration;
- verify that every endpoint maps to one narrow action and one resource type.

Do not infer that a helper's current ROLE_ACTIONS map is final approval of all six-role permissions.

## 7. Work-order lifecycle concerns to test before integration

The helper adds structured closure evidence and cycle history. This can improve auditability, but it changes the domain contract if current records do not already use the same fields.

Required compatibility tests:
- legacy closed work orders without `cycles`;
- records with older closure field names or partial closure data;
- reassignment and multi-technician assignments;
- reopened orders and repeated repair cycles;
- canceled, waiting, approved, and in-progress status variants;
- parts, labor, and attachment references;
- technician attribution versus actual authenticated actor;
- old records with no explicit site field but a valid equipment link.

No historical work order should be rewritten merely to satisfy a new helper shape. New lifecycle metadata must be additive and only introduced through an approved operation.

## 8. Transfer lifecycle concerns to test before integration

The transfer helper has meaningful invariants:
- manager approval is explicit;
- source handover and destination receipt are separate events;
- the destination receipt must be accepted;
- asset location changes only after receipt;
- event site attribution is validated;
- source asset version is rechecked at multiple transitions.

However, the helper is pure and does not persist anything atomically. The current UI/API writes transfer and asset location separately. Therefore:
- a handler must load transfer and asset from authoritative persisted state;
- it must validate both sites against the canonical site catalogue;
- it must compare the asset version atomically at commit;
- it must persist event and asset mutation in one transaction;
- it must use idempotency for repeated client commands;
- it must not trust a client-supplied transfer event history.

The transfer helper's own input contract is not a substitute for canonical-site lookup or database transaction semantics.

## 9. Required implementation sequence

1. **Legacy schema inventory:** document exact field variants and stable IDs for all 12 collections and image-key patterns.
2. **Canonical adapter:** write isolated pure adapters with round-trip tests and preservation of unknown fields.
3. **Trusted data loaders:** implement server-side functions to load one record and required relationships from authoritative storage.
4. **Trusted identity:** verify Supabase Auth token and map Auth subject to one active legacy user and trusted role/site memberships.
5. **Narrow API commands:** separate list/read/detail/create/update/approve/close/transfer actions; no generic whole-array mutation.
6. **Transaction layer:** enforce expected version, idempotency, and atomic related-record updates.
7. **Handler integration tests:** exercise the actual Netlify handler, including CORS, auth, malformed input, data-store failures, and response redaction.
8. **Synthetic integration environment:** run six-role and cross-site browser/API tests using non-production data.
9. **Shadow/read-only parity:** only after a separate privacy/load review; no production shadow writes.
10. **Pilot and release:** only after backup/restore evidence, owner-approved permissions, rollback rehearsal, and explicit production change approval.

## 10. Test gaps

Current tests exercise pure helper behavior using synthetic objects and mocks. They do not yet establish:
- raw legacy payload compatibility;
- actual Netlify event/request parsing;
- real Supabase Auth token verification;
- real trusted principal resolution;
- actual database transaction/CAS behavior;
- record-level filtering before serialization;
- CORS origin allowlisting and Authorization preflight;
- attachment authorization;
- deployed artifact parity;
- end-to-end six-role browser behavior.

The existing GitHub Actions workflow runs `node --check maintenance-site/app.js` and `node --test maintenance-site/test/*.test.js`. It does not compile a frontend source tree, perform live Supabase Auth integration, or deploy. This review did not trigger or claim a new test run.

## 11. Recommended decisions

- Keep helpers as isolated pure policy references until canonical adapters and handler contracts are ready.
- Do not edit the minified frontend bundle to add authentication.
- Do not wire only the bearer-token helper and claim the API is secure; collection GET/POST still needs record-level authorization and transactional writes.
- Keep unresolved site/history records unchanged and inaccessible through ordinary site-scoped operations until individually reconciled.
- Keep the production legacy storage model intact during the first authentication change.
- Build a separate integration test harness around the actual Netlify handler before any live route replacement.

## 12. Non-actions and approval boundary

No source runtime was changed. No tests were run in this review. No production or test database query/write, SQL, migration, schema, RLS/grant, Auth, role, site membership, storage, Netlify setting, deploy, PR merge, dual-read/write, or data backfill was performed.

A future code implementation can proceed in an isolated branch/test harness once source provenance and fixture contracts are available. Any production-facing cutover remains separately approval-gated.
