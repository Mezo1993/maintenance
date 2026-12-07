# Project remediation status — 2026-12-07

## Executive status

The application remains a live production system. Work in this update was limited to read-only production/test Supabase inspection and documentation-only commits on the remediation branch, except for one documented markdown-only commit that was inadvertently made on `main` (details below).

**No production SQL, data, schema, RLS, grants, Auth users, roles, site assignments, Netlify settings, merge, or intentional deployment changes were made.**

## GitHub remediation PR

- PR: https://github.com/Mezo1993/maintenance/pull/1
- State: open, Draft, not merged.
- Branch: `maintenance/security-remediation-2026-12-06`
- Latest verified code-bearing branch commit: `d6fe0a45b7ee2b3340b1995ef56baa0d605a6409`. Later commits in this audit added documentation only; the status file is updated independently of its own commit SHA.
- Latest code-bearing test run: https://github.com/Mezo1993/maintenance/actions/runs/47751058780 — success on code commit `d6fe0a45b7ee2b3340b1995ef56baa0d605a6409` (includes `node --check maintenance-site/app.js` and isolated Node tests). Commits after that code head, including the frontend source-recovery report commits, are documentation-only; no functional test run is expected for those documentation-only changes. Job-log inspection of run `47751064317` confirms 106 tests passed and 0 failed.
- The commits after the tested code head are documentation-only; no new code tests were triggered for those docs-only commits.
- The branch comparison from tested code head showed five added audit reports only.

## New read-only findings documented

1. `docs/audits/2026-12-07/NORMALIZED_VS_LEGACY_LIVE_DATA_REVALIDATION_2026-12-07.md`
   - Exact public counts: roles 4, users 1, sites 1, app_storage 56.
   - Legacy arrays: 9 users, 17 sites, 967 equipment, 30 work orders, 212 PM plans, 97 spare parts, 51 invoices, 24 purchase requests, 5 transfers, 109 activity records.
   - Normalized role catalog contains four legacy roles and empty `permissions` JSON objects; system administrator and supervisor are absent from that catalog.

2. `docs/audits/2026-12-07/LIVE_NETLIFY_API_AUTHORIZATION_WIRING_REVALIDATION_2026-12-07.md`
   - Current Netlify data handler has no visible bearer-token verification, trusted principal resolution, role/site authorization, expected-version check, or idempotency enforcement.
   - Whole-array GET/POST and wildcard CORS remain.

3. `docs/audits/2026-12-07/PRODUCTION_PUBLIC_SCHEMA_RLS_AND_GRANT_REVALIDATION_2026-12-07.md`
   - 14/14 public tables have RLS disabled; zero public policies.
   - Both `anon` and `authenticated` have SELECT/INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER on all 14 public tables.

4. `docs/audits/2026-12-07/SECURITY_DEFINER_EVENT_TRIGGER_REVALIDATION_2026-12-07.md`
   - `public.rls_auto_enable()` is SECURITY DEFINER, owner postgres, pinned `search_path=pg_catalog`, returns `event_trigger`, and is attached to enabled DDL event trigger `ensure_rls`.
   - EXECUTE ACL includes PUBLIC/anon/authenticated/service_role. No direct RPC invocation or exploit path was tested or established.

5. `docs/audits/2026-12-07/TEST_ENVIRONMENT_READINESS_REVALIDATION_2026-12-07.md`
   - Test project is ACTIVE_HEALTHY with 14 public tables, RLS enabled, zero policies, no anon/authenticated table grants, and zero table rows.
   - It is not yet an end-to-end app test environment.

## Main-branch documentation-only commit — deployment verification caveat

A documentation file for the event-trigger finding was inadvertently created on the default `main` branch because the branch argument was omitted from one GitHub file-create call.

- Commit: `6dde3bd16bcce35081a0251b12190bb14c7bccf6`
- Exact changed path: `docs/audits/2026-12-07/SECURITY_DEFINER_EVENT_TRIGGER_REVALIDATION_2026-12-07.md`
- Commit diff confirms that this was the only changed file; it contains documentation only and no application code.
- The same report was also committed to the remediation branch.
- No GitHub Actions push workflow run was returned for that commit.
- Netlify deployment state could not be verified through the available connected services. The repository's Netlify base directory/deploy configuration remains unverified; therefore do not claim that no automatic Netlify build/deploy occurred.
- No further writes to `main`, no revert, and no deployment action were performed.

## Current blockers — do not bypass

1. Production authentication is not migrated to Supabase Auth; current legacy account mapping is incomplete.
2. Site assignment values include ambiguous display-name matches and unmatched entries; do not auto-map.
3. Production RLS/grants are unsafe, but changing them before verified identity/site policies risks outage.
4. Netlify data endpoint still has no effective authz/site boundary and has whole-array concurrency risk.
5. Normalized relational tables are not populated equivalently to legacy `app_storage`; migration cannot proceed from normalized tables alone.
6. Test project lacks policies and grants needed for safe end-to-end validation.
7. Current browser bundle has no verified reproducible source/build chain; historical JSX must not be restored wholesale.

## Next safe work

- Continue static source recovery and function/role/page audit without changing the shipped bundle.
- Prepare a synthetic test harness and six-role/site policy test matrix for the isolated project.
- Reconcile current account/site assignments using stable identifiers, aggregate-only reporting, and no writes.
- Design atomic app_storage writes and image handling; do not connect pure helpers until a real transactional backend is available.
- Verify Netlify deployment state through the owner's Netlify dashboard before asserting the main-branch markdown commit had no deploy effect.
- Keep PR #1 in Draft and do not merge/deploy until all release blockers are resolved and explicit approval is given.


### Frontend source recovery and feature trace (2026-12-07)
- Added `docs/audits/2026-12-07/FRONTEND_SOURCE_RECOVERY_REVALIDATION_2026-12-07.md`.
- Confirmed readable historical source at `f381a7b`, but it is not a safe drop-in replacement: it predates the current React 19 bundle, contains an old hard-coded `admin123` fallback, and is not proven equivalent to the current shipped app.
- Current and remediation branch checks found no adjacent source map or repository build manifest/config. Exact source revision/build command and exact deployed Netlify commit remain unverified.
- Static feature trace found the historical full-data JSON ImportPanel prompt/action absent from the current remediation bundle, while equipment-file import/merge and full-data export markers remain. Do not restore the old importer as-is; its write behavior requires a safe restore design.
- The remediation branch bundle does not contain the old fallback password literal, but this does not resolve the unauthenticated legacy login/data API risks. Six-role server-side authorization remains disconnected from the live API.
- No app source, production database, user, permission, Netlify setting, merge, or deployment was changed during this source-recovery audit.


### Netlify pull-request preview status (read-only check)
- The GitHub status for code commit `d6fe0a45b7ee2b3340b1995ef56baa0d605a6409` reports the Netlify deploy-preview check as `success` (preview deployment ID `6b1639044fb759b5648bd333`).
- This is a PR preview status, not evidence of a production deployment or production release.
- The preview URL was not opened and no login/data operations were attempted because the preview's environment/API target has not been verified; browser access could otherwise call a live backend.
- PR #1 remains open and Draft. No merge or production deployment was initiated.


### Data-function source parity revalidation
- Re-fetched `maintenance-site/netlify/functions/data.js` and `maintenance-site/data.js` from the remediation branch.
- Both files are exactly identical by fetched text and share blob SHA `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b` (5,226 characters).
- This confirms repository-copy parity only; it does not establish the deployed Netlify function matches these files or that the endpoint is authenticated/authorized.


### Fresh production RLS and table-grant revalidation (2026-12-07 05:01 UTC)
- Rechecked both Supabase projects: production and test projects report ACTIVE_HEALTHY.
- Production still has 14/14 public tables with RLS disabled; current table inventory reports 56 rows in `app_storage`.
- Fresh Security Advisor observation reports 14 critical RLS-disabled findings plus warnings for `public.rls_auto_enable()` being executable by both `anon` and `authenticated` as a SECURITY DEFINER function.
- A fresh read-only aggregate query against `information_schema.role_table_grants` confirms both `anon` and `authenticated` have SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, and TRIGGER on all 14 inspected public tables.
- Detailed evidence: `docs/audits/2026-12-07/PRODUCTION_RLS_AND_GRANTS_REVALIDATION_2026-12-07_0501UTC.md`.
- No RPC invocation, production write, SQL mutation, RLS/grant change, Auth change, merge, or deployment was performed. The findings do not prove a malicious invocation or specific data extraction.
- Do not apply blanket RLS-enable SQL or blanket privilege revocation; first complete identity/site reconciliation, isolated authorization tests, backup/restore proof, and an explicitly approved containment plan.


### PR preview check after latest documentation-only update
- Commit `6288aff366590cdf6cf3125adb806dd3b32f098e` has a successful Netlify deploy-preview status (deployment ID `6b163dd282ca576f8b6132e0`).
- The preview was not opened because its backend/API target remains unverified. This is not evidence of a production deployment.
- The accidental `main` documentation-only commit `6dde3bd16bcce35081a0251b12190bb14c7bccf6` has no GitHub status checks reported; this does not establish whether Netlify automatically deployed it. Netlify site settings and deployed production commit remain unverified.

### Six-role authorization policy test expansion (2026-12-07)
- Reviewed the design-only authorization policy and auth-boundary tests against the role/workflow acceptance matrix.
- Added four focused tests covering all technician task-scoped assignment checks, exclusive global admin/security actions, complete multi-site scope matching, and fail-closed behavior for users without operational site membership.
- Test-only code commit: `f84c3a8a44483ad595a6e16e99191ba723e6b605`.
- GitHub Actions PR run `47753814097` completed successfully: **110 tests passed, 0 failed, 0 skipped**; browser bundle syntax check also passed.
- Added `docs/audits/2026-12-07/AUTHORIZATION_POLICY_TEST_COVERAGE_REVIEW_2026-12-07.md`.
- The policy and auth-boundary helpers remain disconnected from the live Netlify handler. These synthetic unit tests do not prove live authentication, endpoint authorization, or RLS.
- Netlify PR preview status succeeded, but the preview was not opened because its backend/API target remains unverified.
- No production database, data, schema, grants, RLS, users, roles, memberships, Auth identities, Netlify settings, merge, or production deployment changed.

### Netlify collection API authorization integration boundary (2026-12-07)
- Re-fetched the current remediation-branch browser bundle, Netlify data handler, and design-stage auth-boundary helper.
- Confirmed the browser GET and POST calls currently send no bearer Authorization header. The client performs a pre-save snapshot comparison and post-save array-length check; these are not server-side atomic concurrency protection or proof that identical records were persisted.
- Confirmed the handler remains collection-level: GET returns a complete collection array and POST upserts a complete array. It has no trusted actor resolution, role/site authorization, per-record site filtering, record-level diff authorization, atomic CAS, or idempotency.
- Traced the site-resolution compatibility issue: equipment records use `site_id`; work orders may rely on linked equipment to derive site and legacy work orders may have no own `site_id`. A generic request-level site check or whole-array policy call cannot securely isolate records.
- Added `docs/audits/2026-12-07/NETLIFY_COLLECTION_API_AUTHORIZATION_INTEGRATION_DESIGN_2026-12-07.md` with the required trusted-auth contract, record-level site/assignment checks, staged frontend compatibility plan, and future synthetic integration acceptance matrix.
- Design only. No handler, browser runtime, production database, Auth account, role, site membership, Netlify setting, merge, or deployment changed.
- PR #1 remains open and Draft. The helper remains disconnected until verified Auth mapping, site reconciliation, record resolvers, and isolated transactional tests exist.


### Collection-to-site resolution inventory (2026-12-07)
- Static source review mapped all 12 loaded collections to their current client-side site relationship.
- Direct-site collections: equipment, accessories, users, and sites catalogue (global reference); invoices have a header `site_id` plus optional default equipment and per-line equipment references.
- Equipment-derived collections: workorders, pmplans, purchaserequests, spareparts, and readings use linked equipment site first, then record `site_id`. Conflicting site values are not rejected by the current client resolver and require explicit server-side conflict handling.
- Transfers can match either source or destination site, or linked equipment/accessory site in the client filter. Future transition authorization must separately check source/destination membership and persisted asset location.
- Activity log has no reliable site relationship in the current view and must remain restricted global audit data until event-to-resource relationships are established.
- Confirmed client startup fetches all 12 full collections before view-level filtering. These filters are not a confidentiality boundary.
- Confirmed legacy client all-site bypass at rank 3+ includes maintenance manager, which conflicts with the approved site-membership policy. Existing role audit already records the legacy role map issue; no runtime change made.
- Added `docs/audits/2026-12-07/COLLECTION_SITE_RESOLUTION_INVENTORY_2026-12-07.md`.
- This is static-source evidence only. No fresh production record-content query was performed; unresolved/missing/conflicting relationship counts still require a metadata-only read-only audit.
- No production data/schema/RLS/grants/Auth/site membership/Netlify configuration changed. PR #1 remains Draft; no merge or deployment.


### Fresh production collection/site metadata revalidation (2026-12-07)
- Revalidated production project status as `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.166.
- Read-only aggregate counts: equipment 967, workorders 30, pmplans 212, purchaserequests 24, transfers 5, sites 17, spareparts 97, activitylog 109, invoices 51, users 9; accessories and readings currently empty.
- Equipment: all 967 have valid exact site IDs. Work orders 30/30 and PM plans 212/212 have resolvable equipment references and depend on equipment for site resolution.
- Purchase requests: 17/24 have equipment references; 3 are dangling; 7 have neither equipment nor site. Total 10/24 currently unresolved.
- Spare parts: 52/97 link to equipment; remaining 45 have no equipment link and their site values do not match current site IDs, names, or aliases. Total 45/97 unresolved.
- Invoices: 51/51 have site values; 26 headers contain equipment_ids arrays with 28 equipment links, all valid and same-site. The other 25 invoice header site values do not match current site IDs, names, or aliases.
- Users: 3/9 site assignments match exact IDs, 5/9 match display names only, 1/9 unmatched. Site catalogue has 17 unique IDs and 16 distinct normalized names.
- Transfers: all 5 have valid destination IDs; 2 lack source IDs; all 5 lack status/stage. Current asset location matches destination for all five, but the absence of lifecycle state prevents inferring completion.
- Activity log: 109/109 have no site/resource relationship in inspected fields; keep restricted global until a trusted event-resource model exists.
- Added `docs/audits/2026-12-07/PRODUCTION_COLLECTION_SITE_METADATA_REVALIDATION_2026-12-07.md`. Corrected invoice relationship description in the static inventory.
- No production data, schema, RLS, grants, Auth users, site memberships, Netlify settings, merge, or deployment changed. PR #1 remains Draft.


### Collection site-resolution reference helper and CI (2026-12-07)
- Added pure design-stage `maintenance-site/netlify/functions/lib/site-resolution.js` and `maintenance-site/test/site-resolution.test.js`.
- Resolver supports direct site, equipment-derived site, invoice header plus equipment_ids validation, two-site transfers, global-restricted resources, and fail-closed unresolved/conflict outcomes.
- Added tests for missing/dangling links, cross-site conflicts, invoice equipment mismatches, transfer endpoints, exact canonical IDs, and restricted global collections.
- GitHub Actions run `47756171151` succeeded; **124 tests passed, 0 failed**; browser bundle syntax check passed.
- Added `docs/audits/2026-12-07/COLLECTION_SITE_RESOLUTION_REFERENCE_TESTS_2026-12-07.md`.
- Helper is pure and disconnected from the live Netlify handler. It does not establish production Auth, RLS, API authorization, or trusted relationship-map loading.
- Production unresolved classifications remain as documented in `PRODUCTION_COLLECTION_SITE_METADATA_REVALIDATION_2026-12-07.md`.
- No production changes, merge, or deployment. PR #1 remains Draft.


### Production site-reconciliation review plan (2026-12-07)
- Added `docs/audits/2026-12-07/PRODUCTION_SITE_RECONCILIATION_REVIEW_PLAN_2026-12-07.md`.
- Consolidated the latest unresolved aggregate classifications: purchase requests 10/24, spare parts 45/97, invoice headers 25/51, user site assignments 6/9 non-exact, transfers 2/5 missing source, and activity log 109/109 without inspected site/resource references.
- Documented evidence requirements, independent review, per-collection decision rules, privacy boundaries, change-register requirements, concurrency safeguards, rollback/compensation, and post-change acceptance criteria.
- The report contains no raw record identifiers, site names/IDs, user identifiers, business descriptions, or image data. It proposes no actual record mappings.
- Review-only documentation. No production query or mutation was performed in this step; no record, schema, RLS/grant, Auth, membership, Netlify, merge, or deployment change was made.
- All unresolved records remain unresolved pending fresh validation, trusted evidence, independent approval, and explicit authorization for any exact production change.


### Site reconciliation guard and expanded CI suite (2026-12-07)
- Added pure review gate `maintenance-site/netlify/functions/lib/site-reconciliation.js` and 8 focused tests in `maintenance-site/test/site-reconciliation.test.js`.
- The gate requires an exact canonical site ID, verified evidence, distinct reviewer/approver identifiers, unchanged source snapshot, and explicit approval. It only returns approval for a separate execution review; it cannot write production or authenticate reviewers.
- CI run `47756860300` succeeded on commit `9ca5e00b041b2c56c1d7c2af38dbd10ce540251d`: **132 tests passed, 0 failed, 0 skipped**; shipped browser bundle syntax check passed.
- Added `docs/audits/2026-12-07/SITE_RECONCILIATION_GUARD_TESTS_2026-12-07.md` with the evidence and limitations.
- Added review-only reconciliation process in `docs/audits/2026-12-07/PRODUCTION_SITE_RECONCILIATION_REVIEW_PLAN_2026-12-07.md`; no raw production identifiers or proposed mappings are committed.
- The helper remains disconnected from the live API; its boolean evidence/identity inputs must be supplied by trusted systems. These unit tests do not establish production authorization.
- No production reads/writes were performed in the helper/test change; no data, schema, RLS, grants, Auth users, memberships, Netlify settings, merge, or deployment changed. PR #1 remains Draft.


### Production release readiness gate review (2026-12-07)
- Added `docs/status/PRODUCTION_RELEASE_READINESS_GATES_2026-12-07.md`.
- Decision: **not ready for production merge/deployment**. PR #1 remains Draft.
- Consolidated mandatory evidence gates for backup restore/recovery, identity and site membership, record-level API authorization, concurrency/idempotency, unresolved site reconciliation, isolated end-to-end testing, reproducible frontend provenance, and verified Netlify environment targeting.
- Explicitly prohibited blanket RLS/grant changes, legacy data replacement, fuzzy site mapping, premature legacy-login shutdown, and opening an unverified preview.
- Latest verified automated test result remains 132 passed / 0 failed on run `47756860300`; documentation-only commits after that test do not change tested code.
- No production data/configuration, database schema, RLS/grants, Auth, memberships, Netlify settings, merge, or deployment changed.


### Frontend delivery/runtime boundary review (2026-12-07)
- Added `docs/audits/2026-12-07/FRONTEND_DELIVERY_AND_RUNTIME_BOUNDARY_REVIEW_2026-12-07.md`.
- Revalidated the checked-in HTML shell, compiled bundle, Netlify configuration, headers, live data handler, and disconnected auth-boundary helper.
- Confirmed `maintenance-site/_headers` contains nosniff, referrer, frame, permissions, and HSTS headers; no CSP is configured. A strict CSP is deferred because the HTML contains inline code and all runtime sources must be inventoried first.
- Confirmed inspected delivery paths do not include a package manifest/lockfile or frontend build command; bundle source map marker absent. Reproducible frontend build/source provenance remains a release gap.
- Reconfirmed the live handler's wildcard CORS and whole-array GET/POST behavior, without visible trusted actor, role/site authorization, record schema, request-size bound, or concurrency/idempotency precondition. Key allowlisting does not solve these boundaries.
- No runtime browser or live API test was performed. No production or Netlify change was made.


### Branch divergence and tested-code boundary recheck (2026-12-07)
- Compared remediation branch with `main`: branch is 289 commits ahead and 1 commit behind at this check. The single main-only commit is `6dde3bd16bcce35081a0251b12190bb14c7bccf6`, a documentation-only revalidation of the SECURITY DEFINER event-trigger metadata. No merge/rebase was performed.
- Compared the last code-tested commit `9ca5e00b041b2c56c1d7c2af38dbd10ce540251d` with the remediation branch: branch is 6 commits ahead, 0 behind; the reported changed files are documentation-only. Thus the 132-test CI evidence still covers the branch's code files; subsequent changes in this sequence are docs-only.
- PR #1 was rechecked and remains open and Draft.
- This comparison is a safety checkpoint only. No branch synchronization, merge, rebase, production change, or deployment was performed.


### Authentication and authorization integration gap revalidation (2026-12-07)
- Added `docs/audits/2026-12-07/AUTHORIZATION_INTEGRATION_GAP_REVIEW_2026-12-07.md`.
- Re-read the current remediation-branch `auth-boundary.js`, `authorization-policy.js`, `data.js`, `app.js`, and their unit tests.
- Confirmed the live Netlify handler does not import/call either helper. Browser data GET/POST calls inspected in the current bundle do not send a bearer Authorization header or show a Supabase Auth session/token flow.
- Confirmed the handler still returns whole collection arrays and accepts whole-array POST upserts; no server-side record-site resolution, action/role/assignment authorization, atomic CAS, or idempotency is integrated. The client snapshot comparison is not a server-side concurrency guarantee.
- Confirmed current CORS allows wildcard origin and only Content-Type; it is not configured for the proposed bearer-token flow.
- The design helpers correctly fail closed under their stated contracts, but mocked unit tests do not establish runtime protection. This is an integration gap, not evidence of a known exploit.
- Production release remains NOT READY. Do not simply wire a role check around the existing whole-array endpoint; first establish trusted Auth-to-user mapping, reviewed site memberships, server-side record resolution, per-record authorization, and isolated integration/concurrency tests.
- No production API call, database query or mutation, Auth/user/role/membership change, Netlify setting, merge, or deployment was performed. PR #1 remains open and Draft.
- This review is documentation-only; previously verified 132-test code coverage remains unchanged.


### Role-policy acceptance gap review (2026-12-07)
- Added `docs/audits/2026-12-07/ROLE_POLICY_ACCEPTANCE_GAP_REVIEW_2026-12-07.md`.
- Confirmed all six approved role labels are present and all 61 action constants are granted to at least one role. This is internal policy reachability, not proof that every business requirement is covered or that the policy is enforced at runtime.
- Identified product decisions/design gaps: whether system administrator needs global read-only operational oversight; how operational audit history can be resource/site-scoped while activitylog remains global-restricted; the need for endpoint-to-action mapping; and the absence of an integrated trusted assignment resolver for technician task scope.
- No policy code or runtime behavior changed. No production data, database, Auth, roles, memberships, Netlify settings, merge, or deployment changed.
- PR #1 remains open and Draft. Production remains NOT READY.
- Claude is suitable for a local read-only trace of admin dashboards, activity-log event relationships, task-assignment write paths, and source/build provenance. A restricted prompt is included in the report; no Claude access or local execution is claimed.


### Transfer source-site validation remediation (2026-12-07)
- Repaired the pure `site-resolution.js` transfer resolver so the referenced equipment/accessory must exist, have a canonical current `site_id`, and match the declared `from_site_id`. Accessory-to-equipment site consistency is also checked; ambiguous dual asset references are rejected.
- Added regression tests for equipment/accessory source mismatch, missing/unknown current site, linked accessory/equipment mismatch, and ambiguous asset references.
- Code commits: `2e5770ef6d9f89488327d4d5fa1320d7ab99e036` and `b253b696c049e44e7f403f7291d26710ae9dd237`; corrected one expected-result assertion in `0e65129e6f79d278f8fba06a7d7de93ffb33ce26`.
- First CI run `47759573095` caught one expected-reason mismatch (134 passed, 1 failed); the assertion was corrected.
- Full rerun `47759622626` succeeded: **135 passed, 0 failed, 0 skipped**; browser bundle syntax check passed.
- Detailed evidence: `docs/audits/2026-12-07/TRANSFER_SOURCE_SITE_VALIDATION_REMEDIATION_2026-12-07.md`.
- This is isolated pure-helper/test remediation only. `site-resolution.js` remains disconnected from the live Netlify handler; no production transfer/equipment data, SQL, schema, RLS, grants, Auth, users, roles, memberships, Netlify configuration, merge, or deployment was changed.
- PR #1 remains open and Draft. Do not infer production transfer security from this unit-level result.


### Transfer lifecycle revalidation and evidence hardening (2026-12-07)
- Found that the design-stage transfer helper revalidated asset site/version only at final completion, allowing a stale transfer to progress through approval, handover, and receipt before being rejected at completion.
- Added a shared exact asset ID/site/version guard to approval, source handover, destination receipt, and completion.
- Added explicit source-site and destination-site attribution to handover/receipt events; historical validation rejects missing or incorrect event-site attribution.
- Added regression tests for stale version/site/asset at each transition and forged/missing site evidence.
- CI run `47759978525`: **138 passed, 0 failed, 0 skipped**; browser bundle syntax check passed.
- Detailed evidence: `docs/audits/2026-12-07/TRANSFER_LIFECYCLE_REVALIDATION_AND_EVIDENCE_HARDENING_2026-12-07.md`.
- Helper remains disconnected from the live Netlify handler. The pure function does not provide database transactions, CAS, durable idempotency, or trusted identity.
- No production records, SQL, schema, Auth, roles, memberships, RLS, grants, Netlify configuration, merge, or deployment changed. PR #1 remains Draft.


### Transfer lifecycle role-boundary review (2026-12-07)
- Confirmed helper-level policy gap: request, source handover, and destination receipt currently accept any recognized role with the corresponding site membership; only final approval is restricted to maintenance manager.
- Completion requires the same actor as the accepted receipt, but does not independently restrict that actor's role.
- Recorded a recommended six-role transfer responsibility matrix and narrow action vocabulary in `docs/audits/2026-12-07/TRANSFER_LIFECYCLE_ROLE_BOUNDARY_REVIEW_2026-12-07.md`.
- The proposed role matrix remains a business-process recommendation; no role permissions or user assignments were changed.
- Handler integration must load trusted persisted transfer/asset state and server-side memberships, not accept client-supplied event history.
- No production data, SQL, Auth, roles, memberships, RLS, grants, Netlify, merge, or deployment changes. PR #1 remains Draft.


### Transfer lifecycle event chronology hardening (2026-12-07)
- Added a shared non-decreasing event-time guard to approval, source handover, destination receipt, and completion. New events earlier than the latest prior event are rejected before returning success.
- Added regression coverage for backward timestamps at each transition.
- CI run `47760204860`: **139 passed, 0 failed, 0 skipped**; browser bundle syntax check passed.
- Evidence: `docs/audits/2026-12-07/TRANSFER_LIFECYCLE_EVENT_CHRONOLOGY_HARDENING_2026-12-07.md`.
- Server-side timestamps and durable atomic event persistence remain future handler/database requirements; the helper alone cannot guarantee them.

### Transfer lifecycle role-boundary review (2026-12-07)
- Confirmed the helper currently permits any recognized role with matching site membership to request, hand over, or receive; only final approval is manager-only. Completion requires the same actor as receipt but does not independently restrict the actor's role.
- Recorded the proposed six-role responsibility boundary and required narrow action vocabulary in `docs/audits/2026-12-07/TRANSFER_LIFECYCLE_ROLE_BOUNDARY_REVIEW_2026-12-07.md`.
- This role matrix remains a recommendation pending business-process confirmation. No user role, permission, or membership was changed.


### Transfer event scope evidence hardening (2026-12-07)
- Request events now bind the source site; approval events bind both source and destination sites.
- Historical validation and regression tests reject forged request/approval site metadata.
- Full CI run `47760334892`: **140 passed, 0 failed, 0 skipped**; browser bundle syntax check passed.
- Evidence is appended to `docs/audits/2026-12-07/TRANSFER_LIFECYCLE_EVENT_CHRONOLOGY_HARDENING_2026-12-07.md`.


### Live collection API and transfer integration boundary review (2026-12-07)
- Re-read the remediation-branch live Netlify `data.js` handler and the design-stage auth, authorization, site-resolution, and transfer helpers.
- Confirmed the handler remains a whole-collection GET/POST API with no visible bearer-token verification, trusted principal resolution, role/site/assignment enforcement, server-side expected-version check, or idempotent atomic transfer-event persistence.
- Confirmed wildcard CORS remains. This is a configuration weakness to address as part of the staged auth transition, not proof by itself of an exploit.
- Confirmed the transfer helper checks destination ID shape but does not independently prove that the destination exists in the canonical site catalogue.
- Reconfirmed that client-supplied transfer history must not be trusted; the future server must load persisted state, validate asset/site/version and actor scope, then append one event transactionally.
- Added `docs/audits/2026-12-07/LIVE_COLLECTION_API_TRANSFER_INTEGRATION_BOUNDARY_REVIEW_2026-12-07.md` with the evidence boundary, blockers, concurrency risks, and safe staged transition.
- Documentation only. No production API request, database query/mutation, SQL, schema, RLS/grant, Auth, user/role/membership, Netlify configuration, merge, or deployment change was performed. The deployed Netlify artifact was not verified byte-for-byte. PR #1 remains Draft.


### Live save/concurrency and invoice/image consistency audit (2026-12-07)
- Re-read the remediation-branch browser bundle and both Netlify data-handler copies. The two handler copies still share blob SHA `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`.
- Confirmed the browser's `bo()` read-before-write snapshot check is separate from the subsequent whole-array POST. Two writers can both pass the check before either writes; this is a time-of-check/time-of-use race, not atomic compare-and-swap.
- Confirmed the post-save verification in `il()` checks collection length only, not full content/hash equality. The handler's returned `updated_at` is not used as a server-enforced expected-version token.
- Confirmed invoice creation saves an optional image key, then writes the complete invoice collection and spare-parts collection as separate requests. Failure can leave partial aggregate state.
- Confirmed image migration writes image keys separately, then updates invoice and spare-part collections sequentially; the explicit save-helper bypass skips the usual client snapshot comparison. No automated deletion is present, which avoids unsafe cleanup but does not make the flow atomic.
- Confirmed transfer UI persists the transfer collection before its after-save callback separately updates equipment/accessory site. Those writes can fail independently.
- Added `docs/audits/2026-12-07/LIVE_SAVE_CONCURRENCY_AND_INVOICE_IMAGE_CONSISTENCY_AUDIT_2026-12-07.md` with findings and a staged target architecture using record-level transactions, expected versions, idempotency, and safe image finalization.
- Source review only. No production API calls, database reads/writes, SQL, schema, RLS/grant, Auth, user/role/membership, Netlify, merge, or deployment changes. No claim is made that any actual production invoice/image is incomplete or orphaned. PR #1 remains Draft.


### Production data-integrity refresh and credential exposure finding (2026-12-07)
- Re-ran read-only aggregate checks against production `app_storage`; current collection counts include equipment 967, workorders 30, pmplans 212, purchaserequests 24, transfers 5, sites 17, spareparts 97, invoices 51, users 9, roles 4, activitylog 109, plus 45 separate image keys.
- Corrected initial relationship-query interpretation with independent follow-up queries: all 52 spare-part equipment references resolve; 45 spare parts have no equipment reference. All 88 non-empty spare-part invoice references resolve; 9 spare parts have no invoice reference. 42 invoice image keys and all 3 spare-part image keys resolve; 9 invoices have no image key. No missing image-key references were found. All 28 invoice-to-equipment references in the prior baseline remain an earlier finding; current aggregate check found zero dangling invoice equipment references.
- Current independent checks confirm zero dangling equipment references for work orders and PM plans. Purchase requests currently have 17 records with an equipment reference: 14 resolve and 3 do not; 7 records have no equipment reference. The 3 unresolved purchase-request references remain a reconciliation item.
- **Critical security finding:** current production aggregate inspection confirms 9/9 user records contain a non-empty `password` field. No values or lengths were retrieved. None matched common bcrypt/Argon2/scrypt prefixes; this does not prove plaintext and other encodings remain possible.
- Current production catalog check confirms `public.app_storage` has RLS disabled and both `anon` and `authenticated` have SELECT privilege.
- Reviewed remediation-branch `app.js`: login compares entered username/password directly against the client-loaded users collection. Reviewed Netlify handler returns collection GET without visible bearer-token/principal verification. Deployed artifact identity was not independently verified byte-for-byte.
- Added `docs/audits/2026-12-07/PRODUCTION_CREDENTIAL_EXPOSURE_AND_CLIENT_AUTH_AUDIT_2026-12-07.md`. This is a critical exposure requiring urgent controlled remediation and owner approval before any production containment or account migration.
- No password values/hashes retrieved or disclosed; no password resets, Auth changes, SQL writes, RLS/grant changes, schema/migrations, Netlify changes, merge, or deployment performed.


- Fresh Supabase Security Issues check confirms 14 public tables with RLS disabled (critical), including `app_storage`, `users`, roles, sites, equipment, work orders, and transfers; it also reports one anon-executable and one authenticated-executable SECURITY DEFINER warning for `public.rls_auto_enable()`. The function was not invoked.
- The credential-exposure report now includes this current advisor evidence. Do not blanket-enable RLS or revoke grants as an emergency shortcut; that could break the live application.


### Controlled authentication migration design (2026-12-07)
- Added `docs/architecture/2026-12-07/CONTROLLED_AUTHENTICATION_MIGRATION_PLAN_2026-12-07.md`.
- Documented the unresolved identity constraint: current accounts use username/password only, while Supabase password Auth uses email or phone identities. The owner must select a verified email, verified phone, or a separately reviewed server-side username-auth design. No synthetic identity aliases should be invented.
- Plan preserves existing application `user_id` records and business relationships, maps verified Auth subjects server-side, enforces the six approved roles and site scopes, and retires legacy credential exposure only after staged compatibility and rollback tests.
- Plan requires approval before production Auth, user, role, membership, SQL, RLS/grant, Netlify, or deployment changes.


- Additional source confirmation: browser startup requests all 12 core collections concurrently before rendering the login screen; local credential comparison happens only after loading. Combined with the reviewed unauthenticated GET handler and production anon SELECT/RLS state, this indicates no server-side confidentiality boundary in the reviewed architecture. Actual deployed bundle and Data API exposure must still be verified read-only before asserting deployed exposure.


### Production role catalogue drift (2026-12-07)
- Read-only aggregate check confirms `app_storage.roles` contains 4 distinct strings: فني، مدير الصيانة، مسؤول صيانة، مهندس صيانة.
- The 9 current user records span 4 labels: أدمن (1)، فني (1)، مسؤول صيانة (4)، مهندس صيانة (3). No user-identifying fields were retrieved.
- Compared with the approved six roles, the catalogue lacks مدير النظام and مشرف الصيانة; the user collection uses legacy أدمن rather than مدير النظام. The browser role-rank map also lacks مشرف الصيانة.
- Added `docs/audits/2026-12-07/PRODUCTION_ROLE_CATALOGUE_AND_USER_ROLE_DRIFT_REVIEW_2026-12-07.md`. No role or user assignment was changed. Do not auto-map or rename roles.


### Owner decision: verified company email for authentication (2026-12-07)
- Owner confirmed that employee accounts can be associated with email addresses.
- Adopted verified company email as the preferred identity channel for the controlled migration, while recommending that employees retain username entry at the login screen and the server privately resolve username to verified Auth email.
- Added `docs/architecture/2026-12-07/VERIFIED_COMPANY_EMAIL_IDENTITY_BINDING_DECISION_2026-12-07.md`.
- This authorizes design and isolated synthetic testing only. It does not authorize production email collection, account linking/creation, Auth changes, password resets, SQL writes, role/site changes, RLS/grant changes, Netlify changes, or deployment.
- Before a production pilot, confirm authoritative employee-email ownership, individual mailbox availability for all accounts, account-linking approver, and pilot account/window.


### Owner's two-account email decision and test-project revalidation (2026-12-07)
- Owner confirmed each employee has one individual account, while the owner will operate two distinct application accounts: مدير النظام and مهندس الصيانة.
- Owner selected two separate company email addresses, one for each account. Treat these as separate Supabase Auth identities and separate application user mappings; do not merge, share credentials, or inherit roles between them.
- Added `docs/architecture/2026-12-07/OWNER_TWO_ACCOUNT_SEPARATE_EMAIL_DECISION_2026-12-07.md`; verified the created file by fetching it from the working branch.
- Re-read the current branch `data.js`, `auth-boundary.js`, `authorization-policy.js`, and `auth-boundary.test.js`. The auth boundary and role policy remain design-stage helpers and are not imported by the live data handler. The handler still accepts collection GET/POST without visible bearer verification, principal resolution, role/site authorization, or server-side concurrency preconditions.
- Revalidated the isolated test project read-only: ACTIVE_HEALTHY; 14 public tables; RLS enabled on all 14; zero public policies; zero Supabase Auth users; no anon/authenticated table grants returned by the inspected information_schema grant query. This is not yet an end-to-end app test environment.
- Root-level `MAINTENANCE_SYSTEM_MASTER.md` was not present on the working branch (GitHub contents lookup returned 404); created a new central master reference at the repository root and verified its creation commit.
- No actual email addresses were collected or committed. No test or production Auth users, policies, grants, SQL writes, migrations, roles, memberships, Netlify settings, merge, or deployment were changed.
- PR #1 remains open and Draft. The master reference is documentation/navigation, not a security certification; production remains NOT READY for auth cutover.


### Separate owner-account identity isolation tests (2026-12-07)
- Added two synthetic tests to `maintenance-site/test/auth-boundary.test.js`:
  - the System Administrator and Maintenance Engineer accounts resolve from distinct Auth subjects to distinct existing application user IDs and separate roles/site scopes, even when request bodies attempt to forge the other account's fields;
  - an Auth subject cannot inherit the other account's principal mapping.
- GitHub Actions run `47763732557` completed successfully on commit `9eba8e2ccb4b0ab7556f7db1bdc0d7c1b8a48194`: **142 passed, 0 failed, 0 skipped**; browser bundle syntax check passed.
- This is isolated unit testing of the design-stage auth-boundary helper using mocked token verification and principal resolution. It does not create Auth users, prove live Supabase integration, or connect the helper to the live Netlify handler.
- Updated `MAINTENANCE_SYSTEM_MASTER.md` with this tested-code boundary.
- No production/test database writes, Auth identities, email mappings, roles, memberships, RLS/grants, Netlify settings, merge, or deployment were changed. PR #1 remains Draft.


### Authentication integration boundary re-review (2026-12-07)
- Re-read current branch `data.js`, `auth-boundary.js`, and `authorization-policy.js`. Confirmed the data handler still lacks bearer verification, Auth lookup, trusted principal resolution, and server-side role/site/record authorization; helper modules remain unconnected. Handler CORS does not currently allow Authorization and is wildcard-origin. Full collection POST remains without server-side expected-version/idempotency enforcement.
- Documented required separate login resolver and authenticated collection API contracts, owner two-account mapping, pre-login data-load concern, and unresolved deployment/mailbox/mapping-store blockers in `docs/audits/2026-12-07/AUTHENTICATION_INTEGRATION_BOUNDARY_REVIEW_2026-12-07.md`.
- Updated `MAINTENANCE_SYSTEM_MASTER.md` with the new review.
- This is source-only review and documentation. No application code, tests, SQL, Auth users, production/test records, policies, grants, Netlify settings, merge, or deployment were changed.


- Re-read current branch browser bundle `maintenance-site/app.js` (blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`): startup loads all 12 core collections in `Promise.all` before login; login compares username/password locally against the loaded users array. Added this direct source-bundle evidence to the auth integration review. Exact deployed Netlify artifact still not verified.


### Controlled authentication migration architecture and fresh environment check (2026-12-07)
- Added `docs/architecture/2026-12-07/CONTROLLED_AUTHENTICATION_MIGRATION_ARCHITECTURE_2026-12-07.md` with proposed login/API contracts, private mapping-store alternatives, two-owner-account isolation, multi-site checks, legacy compatibility constraints, test/release gates, and explicit approval boundaries.
- Rechecked Supabase project health read-only: production and test projects are ACTIVE_HEALTHY. Test project still has 14 public tables with RLS enabled and zero rows. Its normalized users/roles/sites schema differs from production legacy app_storage collection model; no test Auth users/data created. It is not yet a drop-in end-to-end staging environment.
- No SQL, schema, Auth, user, role, membership, RLS/grant, Netlify configuration, application code, merge, or deployment changes were made.


- Further frontend review confirms current browser calls to `/.netlify/functions/data` do not send Authorization; POST sends only Content-Type. There is no login/auth Netlify function. The maintenance-site directory contains compiled/minified app.js but no human-readable frontend source tree, package manifest, or lockfile. Source recovery/reproducible build is a blocker before safe frontend auth integration; no minified-bundle patch was attempted. Existing _headers has no CSP; do not add one without compatibility testing.


### Production RLS/privilege revalidation (2026-12-07)
- Fresh aggregate read-only catalog query: 14 public tables RLS-disabled, 0 enabled, anon SELECT on all 14, authenticated SELECT on all 14, and zero public policies.
- Current Security Advisor completed: 14 critical `rls_disabled_in_public` findings; warnings that anon and authenticated can execute `public.rls_auto_enable()` as SECURITY DEFINER. Function was not invoked.
- Full evidence and cautious risk classification recorded in `docs/audits/2026-12-07/PRODUCTION_RLS_PRIVILEGE_REVALIDATION_2026-12-07.md`.
- No production row data, SQL writes, grants, revokes, policies, function invocation, Auth changes, or deployment actions were performed. Blanket RLS/revoke remediation remains prohibited without tested table-by-table policy and explicit approval.


### Frontend entrypoint and deployment provenance revalidation (2026-12-07)
- Re-read current `maintenance-site/index.html`: Arabic RTL, inline CSS, inline runtime error listener, and one external `app.js?v=1793099656692` script. Existing headers have no CSP.
- Rechecked site directory inventory: no readable frontend source tree, package manifest, lockfile, source map, or frontend build config. No hand-edit or historical source replacement attempted.
- Netlify live base directory, production branch, build command, deploy contexts, and deployed commit/artifact remain unverified. Added detailed report `docs/audits/2026-12-07/FRONTEND_ENTRYPOINT_AND_DEPLOYMENT_PROVENANCE_REVALIDATION_2026-12-07.md`.
- No Netlify settings, environment variables, deployment, frontend runtime, production DB/Auth/RLS/grants, or user access changes made.


### Historical frontend source and CI/build provenance (2026-12-07)
- Read historical `maintenance-site/index.html` at commit `f381a7b`: the 119,476-character JSX application is embedded in HTML and loads React/ReactDOM 18.2.0 UMD plus Babel Standalone 7.24.7. It contains the old ImportPanel and a hard-coded fallback credential marker that is absent from the current compiled bundle. Do not restore it wholesale.
- Current `app.js` remains a 314,841-character minified artifact. Current CI (Node 24) only syntax-checks the bundle and runs isolated Node tests; it does not compile the frontend, run browser regressions, or deploy.
- No reproducible frontend build chain or live Netlify deploy provenance established. Detailed report: `docs/audits/2026-12-07/HISTORICAL_FRONTEND_SOURCE_AND_CI_BUILD_PROVENANCE_REVIEW_2026-12-07.md`.
- Documentation-only update. No application code, data, SQL, Auth, permissions, Netlify settings, deployment, merge, or PR status changes. PR #1 remains Draft.


- Further mapped historical JSX modules (login, dashboard, tables, edit/invoice/catalog/predictive/report components). Confirmed legacy full-data ImportPanel writes collections sequentially through the old save helper; a mid-import failure may leave partial changes. No restoration attempted; replacement requires preview, validation, concurrency/version control, audit logging and synthetic rollback tests.

### Historical-to-current frontend feature inventory (2026-12-07)
- Added `docs/audits/2026-12-07/HISTORICAL_TO_CURRENT_FRONTEND_FEATURE_INVENTORY_2026-12-07.md` with historical UI modules, 12 collection-key continuity checks, current minified helper markers, and explicit limits on static parity claims.
- Current generic table export contract is visible in minified bundle. Full JSON import and equipment merge remain unverified; do not infer absence solely from minified names. Browser regression against synthetic fixtures is required before source recovery or redesign.
- No code, data, SQL, Auth, role/site membership, RLS/grants, Netlify, deploy, merge, or PR status changes.


- Historical GitHub history shows repeated deletion/re-addition of `maintenance-site/index.html` across multiple commits. This is further evidence that historical JSX revisions are not automatically authoritative for the current minified bundle; no historical file restoration is approved.


- Re-listed exact GitHub directories: no readable frontend source tree, package/lock files, source map, or frontend build configuration exists in `maintenance-site/`; only the data-function test workflow is present. No Netlify connector is available in this session, so live site settings/deployed artifact remain unverified. See the updated frontend feature inventory audit. No deployment or configuration changes.


### Role-based browser test matrix and synthetic fixture plan (2026-12-07)
- Added `docs/testing/2026-12-07/ROLE_BASED_BROWSER_TEST_MATRIX_AND_SYNTHETIC_FIXTURE_PLAN_2026-12-07.md`.
- Coverage is defined for all six approved roles and all 12 legacy collections, including server-side site isolation, direct-ID tampering, session revocation, concurrency/stale writes, invoice attachment partial failures, transfer lifecycle, import failure/rollback rehearsal, export leakage, and Arabic RTL/mobile regression.
- Permission outcomes are deliberately marked unresolved until the business owner approves read/create/edit/delete/approve/export and company/branch/site scope per role. No legacy role mapping or permission grant was inferred.
- Synthetic fixture definitions use fictional IDs/sites only; no fixtures or tests were executed.
- Test execution remains blocked on a schema-compatible isolated environment and verified frontend source/build/deployed artifact. No production writes, SQL, Auth, roles, RLS/grants, app code, Netlify, merge, or deploy changes.


### API authentication and authorization contract test specification (2026-12-07)
- Added `docs/testing/2026-12-07/API_AUTHENTICATION_AUTHORIZATION_CONTRACT_TEST_SPEC_2026-12-07.md`.
- Defined target invariants and cases for authentication gate, trusted principal resolution, role/site/record authorization, client payload tampering, CORS/input validation, concurrency/idempotency, safe error responses, and frontend session integration.
- Current-branch findings are clearly separated from target requirements; helper-module presence is not treated as proof of runtime enforcement.
- No code, database, Auth, roles, RLS/grants, synthetic data, tests, Netlify configuration, deployment, merge, or production data changed.
- Next blocker remains evidence of deployed Netlify artifact/configuration or reproducible frontend source/build, followed by a proven isolated environment compatible with the legacy collection contract.


### Current API handler/auth helper source revalidation (2026-12-07)
- Re-fetched current branch handler, auth helper, authorization policy helper, helper tests, Netlify config, and headers.
- Confirmed current `data.js` still has no bearer verification or trusted principal/role/site authorization; it supports collection GET and array POST, wildcard CORS, and does not allow Authorization in CORS headers.
- Confirmed auth/policy helpers remain explicitly design-stage and unintegrated. Unit tests use injected mocks; they do not prove real Supabase Auth or deployed handler enforcement.
- Confirmed repository Netlify config does not establish live Netlify settings or deployed artifact. Publishable API key in source is not classified as a service-role secret; effective security depends on Auth, database privileges, RLS, and deployed configuration.
- Added detailed evidence and safe sequencing in `docs/audits/2026-12-07/CURRENT_API_HANDLER_AUTH_HELPER_SOURCE_REVALIDATION_2026-12-07.md`.
- No app code, SQL, data, Auth, role/site membership, RLS/grants, Netlify settings, deployment, or PR status changed.


### Legacy data compatibility and controlled storage transition (2026-12-07)
- Added `docs/architecture/2026-12-07/LEGACY_DATA_COMPATIBILITY_AND_CONTROLLED_STORAGE_TRANSITION_2026-12-07.md`.
- Defines expand/prove/contract sequencing, preservation of 12 legacy collection keys and stable IDs, synthetic adapter parity, transactional business operations, change-capture requirements, reconciliation, and application-level rollback that does not rewind live data.
- Explicitly prohibits naive dual-write, stale backup restore, production backfill/cutover, and destructive cleanup without separate approval and verified controls.
- Long-term canonical storage model remains an open architecture decision; current test project is not a compatible staging clone.
- Documentation only; no production query/write, SQL, schema, RLS/grant, Auth, data, role/membership, Netlify, deployment, merge, dual-read/write, or tests executed.


### Authorization and domain helper integration readiness (2026-12-07)
- Added `docs/audits/2026-12-07/AUTHORIZATION_HELPER_INTEGRATION_READINESS_REVIEW_2026-12-07.md`.
- Re-fetched current branch handler, policy helpers, site resolver, transfer/work-order lifecycle modules, associated tests, and CI workflow.
- Confirmed helper modules are not wired into the live handler and their pure tests do not establish API/Auth/database integration.
- Identified the need for a lossless adapter between legacy record field variants and helper input contracts; unresolved historical site ownership must not be auto-mapped.
- Decision: do not connect helpers directly to whole-array collection GET/POST. Require trusted loaders, narrow commands, transaction/CAS/idempotency, actual handler integration tests, and synthetic browser/API parity first.
- Documentation only; no tests or runtime/database/Auth/permission/Netlify/deployment changes.


### Frontend source recovery and build provenance (2026-12-07)
- Added `docs/audits/2026-12-07/FRONTEND_SOURCE_RECOVERY_AND_REPRODUCIBLE_BUILD_REVIEW_2026-12-07.md`.
- Revalidated current `index.html`, `app.js`, `netlify.toml`, `_headers`, and CI workflow blob versions.
- Confirmed current browser artifact is minified (~314,841 chars); no source map/sourceURL markers, readable source tree, package manifest/lockfile, or bundler config was found in the inspected frontend directory.
- CI checks shipped bundle syntax and isolated Node tests; it does not compile the frontend or establish artifact reproducibility.
- Historical JSX revision is not proven to be the source of the current React 19.2.8 bundle. Do not restore it or edit the minified bundle as a primary development strategy.
- Decision: recover original source/build provenance or reconstruct a documented source tree and prove behavior parity before UI/auth changes. Static marker scan limitations are recorded.
- Documentation only; no source/build/dependency/CI/Netlify/deployment/runtime/production changes.


### Current frontend bundle static sink review (2026-12-07)
- Added `docs/audits/2026-12-07/CURRENT_FRONTEND_BUNDLE_STATIC_SINK_REVIEW_2026-12-07.md` for the current bundle SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`.
- Identified HTML escaping in the inspected print/export HTML path and formula-leading cell sanitization in CSV export.
- The inspected `innerHTML`/`dangerouslySetInnerHTML` markers were React DOM runtime code; marker presence alone is not an application vulnerability.
- No confirmed exploitable issue was established. Minification/no source map prevents full taint tracing; browser hostile-input tests and source-level review remain required.
- Limited static review only; no code, test, CI, header/CSP, Netlify, or production change.


### Work-order and preventive-maintenance compatibility review (2026-12-07)
- Added `docs/audits/2026-12-07/WORK_ORDER_AND_PREVENTIVE_MAINTENANCE_COMPATIBILITY_REVIEW_2026-12-07.md`.
- Confirmed current work-order UI status values are Arabic legacy states and use `closed_at`; isolated helper expects English `closed/cancelled/approved` and structured closure fields. Direct integration on raw legacy records is blocked pending a lossless status/field adapter.
- Confirmed PM plan editor exposes equipment and notes only; recurrence/due dates/assignment/checklist/execution evidence are not exposed in this editor. Underlying PM record schema still requires metadata-only inventory.
- Invoice site resolver requires direct canonical site ID before associations; decision to derive invoice ownership from equipment associations remains unresolved pending real data-shape/business rule verification.
- No code, DB, permissions, CI, Netlify, or production changes.


### Equipment, inventory, and transfer UI review (2026-12-07)
- Added `docs/audits/2026-12-07/EQUIPMENT_INVENTORY_AND_TRANSFER_UI_REVIEW_2026-12-07.md`.
- Equipment editor does not expose dedicated serial-number/warranty fields; `asset_no` is present in export columns but not editable field definitions. Stored data may contain other variants; field inventory still required.
- Spare-parts equipment association is labelled optional but save validation requires a valid equipment reference. Confirm central-stock business rule before changing validation.
- Transfer UI has source/destination/date/reason but no explicit approval/handover/receipt evidence. Transfer helper remains disconnected and existing two-step persistence risk remains.
- No production/database/runtime/UI/CI/deployment changes.


### Procurement, invoice, and spare-parts financial workflow review (2026-12-07)
- Added `docs/audits/2026-12-07/PROCUREMENT_INVOICE_AND_SPARE_PARTS_FINANCIAL_WORKFLOW_REVIEW_2026-12-07.md`.
- Confirmed invoice subtotal/VAT/total arithmetic is performed in browser code, with VAT rate hard-coded at 15%; the API must independently validate and recompute authoritative amounts and rounding.
- Confirmed invoice image storage, invoice-header persistence, and spare-part receipt persistence are separate operations. Collection preflight does not provide cross-collection atomicity; partial aggregate/orphan image risk remains.
- Confirmed purchase-request expiry is browser-calculated as three calendar months via `Date.setMonth`; month-end overflow and policy definition require deterministic tests and procurement-owner confirmation.
- Catalogue aggregation totals purchase/receipt rows but is not proof of available stock or a complete stock ledger.
- No production values queried; no runtime/DB/storage/permissions/CI/Netlify/deployment changes.


### Dashboard KPI and reporting scope review (2026-12-07)
- Added `docs/audits/2026-12-07/DASHBOARD_KPI_AND_REPORTING_SCOPE_REVIEW_2026-12-07.md`.
- Confirmed completion rate counts exact `مكتمل` status over all supplied rows; displayed open count is total minus completed, not an explicit count of open statuses. Average closure duration omits rows without valid date pairs and does not show sample size.
- Per-site dashboard counts work orders by equipment IDs currently mapped to each site; unresolved/no-equipment and historical-site semantics need reconciliation.
- Invoice reports filter non-manager rows by direct `site_id`; totals are recomputed from linked spare-part rows, creating potential omission or mismatch when linkage is incomplete.
- Positive controls confirmed: CSV formula-prefix neutralization and HTML escaping for print. Clipboard JSON export removes known password-related keys but is not a verified backup process.
- No production values queried; no runtime, DB, permission, CI, Netlify, or deployment changes.


### Role authorization and site isolation integration review (2026-12-07)
- Added `docs/audits/2026-12-07/ROLE_AUTHORIZATION_AND_SITE_ISOLATION_INTEGRATION_REVIEW_2026-12-07.md`.
- Revalidated the current branch's `data.js`, `auth-boundary.js`, `authorization-policy.js`, browser bundle, and policy unit tests.
- Confirmed the handler still performs collection GET/array POST without bearer-token verification, trusted principal resolution, role/action enforcement, server-derived site/record filtering, CAS, or idempotency. The authentication and authorization helpers remain unconnected.
- Policy tests exercise synthetic pure-helper behavior only; they do not test the Netlify handler, Supabase Auth, RLS, actual legacy record adapters, or deployed runtime.
- Reconfirmed that the six approved roles and legacy production role labels differ, and prior aggregate site-assignment reconciliation contains noncanonical and ambiguous values. No automatic role/site mapping is safe.
- Classified this as a confirmed source-level API integration defect, not evidence of exploitation. No runtime code, production SQL/data/schema/RLS/grants, Auth users, roles, site assignments, Netlify settings, merge, or deployment changes.


### Prioritized security remediation execution plan (2026-12-07)
- Added `docs/architecture/2026-12-07/PRIORITIZED_SECURITY_REMEDIATION_EXECUTION_PLAN_2026-12-07.md`.
- Sequenced work into explicit gates: deployed artifact/exposure verification; backup restore and forward-recovery proof; synthetic legacy-compatible test environment; frontend source/build recovery; identity, six-role and site mapping; authenticated narrow API and concurrency contract; table-by-table RLS/grant design; six-role negative/positive testing; controlled pilot and release.
- Recorded the current blockers: deployed Netlify artifact unverified, restore rehearsal not evidenced, no legacy-compatible staging environment, frontend provenance unresolved, no production Auth mappings proven, role/site reconciliation incomplete, API helpers unconnected, and RLS/grant remediation untested.
- No runtime code, production SQL/schema/RLS/grants, Auth accounts, role/site assignments, Netlify settings, merge, or deployment changes.


## Deployment boundary and production API activity revalidation

- Latest branch head at review: `44e13b6b39508abccab3c0293a789eb3c3a4d43e`; PR #1 remains Draft/open/not merged.
- The only GitHub Actions workflow excludes `docs/status/**`, `docs/audits/**`, and `docs/architecture/**` from its path filters. The current documentation-only head commit therefore did not trigger CI; exact-SHA lookups returned no `pull_request` or `push` runs.
- Production Supabase remains ACTIVE_HEALTHY; Security Issues reports 14 critical RLS-disabled findings.
- Last-24-hour aggregate logs show 1,376 successful GET requests to `/rest/v1/app_storage` (HTTP 200). Caller identity and auth state are not established by this aggregate.
- Netlify production settings/deployed artifact remain unverified because no Netlify connector was available. Do not infer deployment from GitHub branch state or Supabase gateway logs.
- Detailed report: `docs/audits/2026-12-07/DEPLOYMENT_BOUNDARY_AND_PRODUCTION_API_ACTIVITY_REVALIDATION_2026-12-07.md`.
- No production/runtime/permissions/deployment changes.

## GitHub branch protection and CI guardrails

- Confirmed: GitHub reports `main` unprotected, required checks disabled, and no repository rulesets. No unauthorized push/merge was established.
- Active workflow `442907065` is limited to bundle syntax check and isolated Node tests; no frontend build, browser/E2E, live Auth integration, artifact publication, or deployment.
- Documentation paths are excluded from workflow triggers; Actions artifacts listing is empty.
- No protection setting or workflow was changed. Enabling branch protection requires explicit approval.
- Detailed report: `docs/audits/2026-12-07/GITHUB_BRANCH_PROTECTION_AND_CI_GUARDRAIL_REVIEW_2026-12-07.md`.

## Netlify deploy check revalidation

- GitHub check-runs for remediation head `317721fc171be05edf785131e077f4bfa46942bc` show three Netlify App checks (redirect rules, header rules, pages changed), all neutral with output title `Deploy canceled`, pointing to deploy ID `6b165c14d867759351c81cdd`.
- Cancellation reason and whether this was production or preview remain unknown because Netlify deploy detail/log access is unavailable.
- Do not retry deploy until logs/reason are reviewed. No deployment was initiated.
- Details: `docs/audits/2026-12-07/DEPLOYMENT_BOUNDARY_AND_PRODUCTION_API_ACTIVITY_REVALIDATION_2026-12-07.md`.

## Proposed six-role permission matrix

- Added a conservative owner-review proposal at `docs/architecture/2026-12-07/PROPOSED_SIX_ROLE_PERMISSION_MATRIX_FOR_OWNER_REVIEW_2026-12-07.md`.
- It distinguishes system administration from operational approval, limits technician/supervisor/engineer/coordination scope, and requires server-derived site/record scope and separation of duties.
- It is not approved for implementation. Business decisions about company-wide scope, financial thresholds, work-order closure, stock movement, exports, and emergency access remain unresolved.
- Existing legacy role labels and ambiguous site assignments remain unchanged and unmapped.
- Documentation only; no production permissions or data changed.

## Supabase advisor revalidation

- Fresh Security Advisor: 14 public tables without RLS; two SECURITY DEFINER EXECUTE ACL warnings for `rls_auto_enable()`.
- Catalog metadata confirms this is an event-trigger function registered on DDL events, not an ordinary business RPC. No invocation attempted; advisor warning is not proof of a working RPC exploit.
- Fresh Performance Advisor: 18 foreign keys without covering indexes (INFO). No index changes made.
- Production project ACTIVE_HEALTHY; no Supabase development branches on the production project.
- Backup/PITR and restore rehearsal remain unverified. No backup or restore action initiated.
- Detailed report: `docs/audits/2026-12-07/SUPABASE_SECURITY_PERFORMANCE_ADVISOR_REVALIDATION_2026-12-07.md`.
- Read-only inspection/documentation only; no production changes.

## Production backup/recovery gate

- Supabase organization metadata reports Free plan; official Supabase documentation says automatic daily backups are for Pro/Team/Enterprise. Free projects should maintain manual off-site exports.
- No current database export, Storage export, PITR recovery point, or successful restore rehearsal was verified. This does not prove no backup exists outside connected tools.
- Database backups exclude Storage object bytes; both database and Storage require recovery coverage.
- No backup, restore, plan, billing, or production change performed.
- Backup/recovery remains a critical blocker. Detailed evidence and safe procedure: `docs/audits/2026-12-07/PRODUCTION_BACKUP_AND_RECOVERY_READINESS_REVIEW_2026-12-07.md`.

## Auth and Storage recovery inventory

- Fresh aggregate counts: `auth.users=0`, `storage.buckets=0`, `storage.objects=0`.
- Legacy `app_storage` still contains the previously verified 9 application user records; these are not Supabase Auth users.
- The app's image references are not shown to be Supabase Storage objects. Actual deployed file storage path remains to be identified before backups can be designed.
- Detailed report: `docs/audits/2026-12-07/PRODUCTION_AUTH_AND_STORAGE_RECOVERY_INVENTORY_2026-12-07.md`.
- Read-only inspection only; no user, file, schema, or deployment changes.

## Legacy image storage / backup scope

- Production has 42 `invimg-*` and 3 `spimg-*` rows in `app_storage` (aggregate JSONB size 9,069,519 bytes). Image values were not read.
- Current branch source stores/loads these image payloads through the Netlify data API as `app_storage.value` JSONB. Supabase Storage remains empty; this does not mean no application images exist.
- Database backup must include all `app_storage` values, including image payloads. Deployed Netlify artifact still needs identity verification.
- Detailed report: `docs/audits/2026-12-07/LEGACY_IMAGE_STORAGE_AND_BACKUP_SCOPE_REVALIDATION_2026-12-07.md`.
- Read-only only; no production changes.

## Priority-one production privilege finding

- Fresh read-only grant inventory confirms `anon` and `authenticated` hold SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, and TRIGGER on all 14 public tables.
- Combined with RLS disabled on all 14 tables, this is a critical configuration gap. It does not prove successful external access or exploitation; actual Data API reachability still requires verification.
- Do not run blanket REVOKE or RLS changes: the current legacy application data path has not been migrated to verified authenticated server-side access and could break.
- Detailed report: `docs/audits/2026-12-07/PRODUCTION_TABLE_GRANTS_AND_ANON_WRITE_PRIVILEGE_REVALIDATION_2026-12-07.md`.
- No production changes made.

- Follow-up ACL expansion also confirmed `MAINTAIN` is granted to `anon` and `authenticated` on the same public tables; no grant option observed. No permission changes made.

## Additional privilege-surface findings

- 12 public sequences grant `USAGE/SELECT/UPDATE` to `anon` and `authenticated`.
- `public.rls_auto_enable()` is SECURITY DEFINER and has EXECUTE grants to PUBLIC/anon/authenticated/service_role; it is an event-trigger function and was not invoked.
- Per-owner default ACLs for `postgres` and `supabase_admin` broadly grant table/sequence/function privileges for future objects in `public`.
- A safe privilege remediation must include existing table ACLs, sequence ACLs, routine EXECUTE ACLs, and future-object default ACLs. No changes have been applied.
- Detailed findings: `docs/audits/2026-12-07/PRODUCTION_TABLE_GRANTS_AND_ANON_WRITE_PRIVILEGE_REVALIDATION_2026-12-07.md`.

## Corrective interpretation and verification limits

- Supabase Security Advisor flags `public.rls_auto_enable()` as callable via RPC by anon/authenticated; catalog confirms SECURITY DEFINER but return type is `event_trigger` and body depends on event-trigger context. No direct call was attempted, so successful arbitrary RPC execution remains unproven. Keep as an exposed EXECUTE concern requiring review.
- Observed `supabase_admin` default ACLs are platform-managed; do not change them. Review customer-owned `postgres` defaults separately.
- Actual Data API exposed-schema settings and direct RPC reachability remain unverified. The PostgREST log path metadata was insufficient to establish request paths.
- Corrective details: `docs/audits/2026-12-07/PRODUCTION_TABLE_GRANTS_AND_ANON_WRITE_PRIVILEGE_REVALIDATION_2026-12-07.md`.

- Ownership mapping confirmed all 14 public tables and 12 sequences are owned by `postgres`; the public SECURITY DEFINER routine is also owned by `postgres`. Customer `postgres` default ACLs are therefore relevant to future postgres-owned objects; `supabase_admin` defaults remain platform-managed. No ACL changes.

## Correlated Netlify/Supabase anonymous access path — 2026-12-07

- Current browser bundle GET/POST requests to `/.netlify/functions/data` omit Authorization. Netlify function forwards to `/rest/v1/app_storage` with only the publishable apikey; no employee JWT is forwarded or verified.
- The function's allowlist includes `users` and all legacy collections plus image keys, returns complete stored arrays, and allows wildcard CORS. It has no role/site/record authorization.
- Production RLS is disabled on 14/14 public tables and `anon` has broad DML/TRUNCATE privileges. Together, current source and DB state establish a serious anonymous access path to allowlisted legacy collections. No live request/exploit was attempted; deployed Netlify artifact identity remains unverified.
- Legacy user records contain a credential-related field; no credential values were read, and plaintext/hash status is not established.
- Do not immediately revoke anon grants or enable RLS: the current application depends on this path. First validate an authenticated backward-compatible server boundary in isolation, then require recovery proof, rollback, and explicit production approval.
- Full report: `docs/audits/2026-12-07/PRODUCTION_TABLE_GRANTS_AND_ANON_WRITE_PRIVILEGE_REVALIDATION_2026-12-07.md`.
- No production requests, SQL writes, ACL/RLS/Auth changes, Netlify settings, deployment, or merge.
