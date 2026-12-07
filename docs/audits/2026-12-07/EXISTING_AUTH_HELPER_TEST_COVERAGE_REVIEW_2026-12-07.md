# Existing Helper Test Coverage Review — 2026-12-07

**Status:** Read-only source/test review. No tests were executed or changed.  
**Branch:** `maintenance/security-remediation-2026-12-06`

## 1. Files and exact blobs reviewed

- `maintenance-site/netlify/functions/lib/auth-boundary.js` — `810e493e9fcf9832ce8bb2191d90021101db652a`
- `maintenance-site/test/auth-boundary.test.js` — `093f9c83fab11d4034eda3c92ed906f2b67e78df`
- `maintenance-site/test/authorization-policy.test.js` — `0e9086b012516036e481e25a7ff90fe6d519a44e`
- `maintenance-site/test/site-resolution.test.js` — `94521b922c1a4e32527e92582c251415865148c6`
- `maintenance-site/netlify/functions/lib/authorization-policy.js`
- `maintenance-site/netlify/functions/lib/site-resolution.js`
- `maintenance-site/netlify/functions/data.js`

These are design-stage helpers and unit tests. The production handler does not import the helpers.

## 2. Existing tests already present

### Authentication boundary
Existing test file already covers:
- missing/malformed bearer token;
- case-insensitive Authorization header support;
- invalid/expired verifier result;
- token-verification exception;
- unmapped Auth subject;
- Auth subject mismatch;
- disabled principal;
- unknown role and malformed site membership;
- principal resolver exception;
- successful minimum actor context and deduplication;
- missing verifier configuration.

**Not covered / still required:**
- JWT issuer/audience/algorithm/expiry/revocation behavior of the real Supabase verifier (the helper only receives an injected callback);
- Auth subject mapped to duplicate application accounts;
- membership revocation between requests and cache invalidation;
- role/membership source precedence and stale membership behavior;
- request-body claims never influence the principal in a real handler;
- CORS/origin, rate limiting, and token leakage in logs/errors.

### Authorization policy
Existing tests already cover:
- exact six role names;
- admin work-order open/close/reopen denial and security action allowance;
- manager and engineer work-order lifecycle grants;
- supervisor close/assign but not open/reopen;
- technician assigned work-order execution and close denial;
- officer request management;
- global system-admin security/account actions;
- manager account management remains site-scoped;
- unknown role/action;
- cross-site denial and missing resource scope;
- transfer approval and inventory adjustment approval separation;
- spare-parts and purchase-request separation of duties;
- operational/audit read scope and technician assignment checks;
- manager override vs supervisor assignment;
- transfer review/coordination/evidence separation;
- request creation;
- fault/priority role separation.

**Not covered / still required:**
- exhaustive positive and negative assertions for every action constant against all six roles;
- malformed context matrix for every input field and array entry;
- actor with multiple authorized sites and resource spanning 2/3 sites;
- technician assignment coverage for every technician action, not only the currently guarded subset;
- global read-only oversight decision (not implemented);
- export and attachment actions (not defined);
- request-body spoofing at the API boundary;
- proof that server passes resource scope derived from persisted records rather than client values.

### Site resolution
Existing tests already cover:
- canonical equipment site requirement;
- equipment-linked work order/PM/purchase/spare/readings resolution;
- direct site fallback when equipment link absent;
- missing/dangling equipment link;
- linked equipment vs record site conflict;
- invalid linked equipment site;
- accessory direct site and linked-equipment consistency;
- invoice header and all equipment associations matching;
- invoice dangling/invalid equipment list;
- invoice without equipment association;
- transfer requires both valid endpoint sites and an existing asset;
- transfer missing source / missing asset / dangling equipment;
- same-site transfer endpoint deduplication;
- user exact canonical site ID;
- global restriction of sites and activitylog;
- unknown collection and malformed resolver context.

**Critical uncovered transfer condition:** the current transfer test accepts an equipment asset at SITE-A with `from_site_id=SITE-B` as long as both sites are valid and the equipment exists. The helper does not compare current asset location to the transfer's declared source. For accessories, the helper only checks that the accessory exists; it does not compare the accessory's own site to from_site_id. This must be fixed and tested before any integration.

**Other relationship gaps:** purchase request and spare-part resolver tests do not cover requester, work-order, stock location, supplier, or related-part site consistency.

## 3. Coverage interpretation

The existence of these test files means the earlier broad statement that no tests exist would be inaccurate. There is already a meaningful helper-level unit test base.

However:
- No test run was performed in this review.
- Existing tests are not evidence that helpers are called by the live API.
- Callback mocks do not prove Supabase Auth token verification or trusted membership resolution.
- Unit tests do not prove row-level filtering, atomic writes, concurrency, idempotency, or production RLS.
- The transfer source mismatch is an uncovered helper behavior, not a confirmed live exploit, because the resolver is not wired to the handler.

## 4. Recommended next test-only step

Before any runtime code integration:
1. Add failing synthetic tests for equipment and accessory current-location/source-site mismatch.
2. Add purchase-request and spare-part related-resource consistency tests after documenting their actual schema fields.
3. Expand authorization tests to exhaustively enumerate all action constants against all six roles.
4. Add a technician action classification test: every technician-granted action must declare either assignment-bound or site-only and have an explicit reason.
5. Run the existing isolated Node test suite and report exact command, commit, totals, failures, skips, and environment.
6. Keep the production handler unchanged until the above passes and the API transition design is approved.

## 5. Safety boundary

No source code, test code, production database, Auth, RLS, GRANT/REVOKE, Netlify, merge, or deployment changes were made.
