# MAINTENANCE SYSTEM MASTER
**Last reviewed:** 2026-12-07  
**Repository:** `Mezo1993/maintenance`  
**Working branch:** `maintenance/security-remediation-2026-12-06`  
**Production status:** Live system — changes require controlled approval

> This is the central navigation and decision register. It is not a claim that every page, table, deployed artifact, permission, or workflow has been exhaustively verified. Each fact below is tagged by evidence status and points to its detailed report.

## 1. Governing safety rules

- Preserve all existing and newly recorded business data, users, identifiers, relationships, files, and audit history.
- Never drop/truncate/recreate production tables or bulk-delete records.
- No production SQL writes, migrations, RLS/GRANT changes, Auth/user/role/site-membership changes, Netlify settings, merge, or deployment without separate explicit owner approval.
- Verify a current restorable backup and rollback plan before sensitive changes.
- Do not assume a prior inventory remains current; re-check mutable production facts immediately before a change.
- Do not expose credentials, password verifiers, service-role keys, employee email mappings, or personal identifiers in source control or reports.
- Distinguish confirmed source/database evidence from hypotheses and unverified deployed behavior.

## 2. System architecture — confirmed at source-review level

- Browser application: `maintenance-site/app.js` (compiled/minified React bundle in the reviewed branch).
- Netlify collection function: `maintenance-site/netlify/functions/data.js`; a second copy exists at `maintenance-site/data.js`. Their repository copies were previously confirmed byte-identical at blob SHA `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`.
- Supabase production project: `ccypshhswmzsyevprzyt`.
- Supabase isolated test project: `fjmjvehivjcodevqhihe`.
- GitHub remediation branch: `maintenance/security-remediation-2026-12-06`.
- PR #1: open, Draft, not merged at the latest checked snapshot. Do not treat its preview as production.
- Exact deployed Netlify function/frontend commit and production site configuration remain unverified.

## 3. Data model and live-data preservation

The legacy production `public.app_storage` JSON collection model is still operationally significant. Read-only inventories have counted collections including users, sites, equipment, work orders, PM plans, purchase requests, transfers, spare parts, invoices, activity logs, accessories, readings, and separate invoice/parts image keys.

A parallel normalized relational schema exists but is not a faithful populated replacement for the live legacy collections. A normalized-only migration would omit live operational data.

Detailed evidence:
- `docs/audits/2026-12-07/NORMALIZED_VS_LEGACY_LIVE_DATA_REVALIDATION_2026-12-07.md`
- `docs/audits/2026-12-07/PRODUCTION_COLLECTION_SITE_METADATA_REVALIDATION_2026-12-07.md`
- `docs/audits/2026-12-07/LIVE_SAVE_CONCURRENCY_AND_INVOICE_IMAGE_CONSISTENCY_AUDIT_2026-12-07.md`

Unresolved site/resource relationships must remain unresolved until exact evidence and an approved review exist. Never infer site IDs from display names where duplicates or unmatched values exist.

## 4. Approved role catalogue

The six approved roles are exactly:
1. مدير النظام
2. مدير الصيانة
3. مهندس الصيانة
4. مشرف الصيانة
5. الفني
6. مسؤول الصيانة

The production legacy role catalogue/user labels do not yet fully match this model. Do not rename roles, auto-map legacy aliases, or reassign users without owner approval.

Evidence:
- `docs/audits/2026-12-07/PRODUCTION_ROLE_CATALOGUE_AND_USER_ROLE_DRIFT_REVIEW_2026-12-07.md`
- `docs/audits/2026-12-07/ROLE_POLICY_ACCEPTANCE_GAP_REVIEW_2026-12-07.md`

## 5. Authentication decisions and constraints

### Owner-confirmed identity decisions

- Employees each have one individual account.
- The owner has two distinct application accounts: مدير النظام and مهندس الصيانة.
- The owner selected two separate company email addresses, one per account.
- These are two independent Auth identities and two independent application accounts. They must not be merged or share permissions.
- Keep username-based login UX if implemented through a private server-side username-to-verified-email resolver.
- Each Auth subject must map server-side to exactly one existing application user ID. Keep current application user IDs stable.
- Resolve role, active status, and site memberships from trusted server-side records, never request JSON or browser-controlled metadata.

Decision records:
- `docs/architecture/2026-12-07/VERIFIED_COMPANY_EMAIL_IDENTITY_BINDING_DECISION_2026-12-07.md`
- `docs/architecture/2026-12-07/OWNER_TWO_ACCOUNT_SEPARATE_EMAIL_DECISION_2026-12-07.md`
- `docs/architecture/2026-12-07/CONTROLLED_AUTHENTICATION_MIGRATION_PLAN_2026-12-07.md`

Actual email addresses must not be committed to GitHub. No Auth users have been created or linked in production.

## 6. Critical security findings — confirmed in inspected production metadata/source

- Production public schema was reported with 14 tables lacking RLS and broad table privileges for anon/authenticated in the detailed audit.
- Production app_storage user records have non-empty legacy password fields; values were not retrieved. Their exact encoding is not established.
- The reviewed browser code compares username/password locally and loads core collections before showing login.
- The reviewed Netlify data handler accepts whole-collection GET/POST and does not visibly verify bearer sessions, resolve a trusted actor, or enforce role/site/record-level authorization.
- The handler uses wildcard CORS and lacks server-side expected-version/CAS and idempotency enforcement.
- These are serious design/exposure findings. They do not prove a particular unauthorized read or successful exploitation. Deployed artifact identity and active Data API exposure require separate read-only verification.
- Do not apply blanket RLS or revoke grants as a shortcut; this could interrupt the live app.

Detailed reports:
- `docs/audits/2026-12-07/PRODUCTION_CREDENTIAL_EXPOSURE_AND_CLIENT_AUTH_AUDIT_2026-12-07.md`
- `docs/audits/2026-12-07/LIVE_COLLECTION_API_TRANSFER_INTEGRATION_BOUNDARY_REVIEW_2026-12-07.md`
- `docs/audits/2026-12-07/PRODUCTION_RLS_AND_GRANTS_REVALIDATION_2026-12-07_0501UTC.md`
- `docs/audits/2026-12-07/AUTHORIZATION_INTEGRATION_GAP_REVIEW_2026-12-07.md`

## 7. Authorization and helper modules

The branch contains design-stage pure helpers, including:
- `maintenance-site/netlify/functions/lib/auth-boundary.js`
- `maintenance-site/netlify/functions/lib/authorization-policy.js`
- `maintenance-site/netlify/functions/lib/site-resolution.js`
- transfer and work-order lifecycle helpers.

The auth boundary requires verified bearer-token identity and trusted principal resolution; the authorization policy models six roles and site scope. **These helpers are not wired into the live collection handler.** Passing isolated unit tests is not evidence of live endpoint protection.

## 8. Test environment status

Latest read-only check on 2026-12-07 for test project `fjmjvehivjcodevqhihe`:
- Project ACTIVE_HEALTHY.
- 14 public relational tables.
- RLS enabled on 14/14.
- Zero public RLS policies.
- Zero `anon` / `authenticated` table grants returned by the inspected information_schema query.
- Zero Supabase Auth users.
- Test schema does not reproduce the populated production legacy app_storage model.

Therefore the test project is isolated but not yet an end-to-end application/auth test environment. No test users, policies, grants, migrations, or data were created in this check.

## 9. Concurrency and workflow integrity

Confirmed source risks:
- Client read-before-write snapshot checks are not atomic server-side compare-and-swap.
- Whole-array writes can overwrite concurrent updates.
- Invoice image, invoice header, and spare-part records are written as separate requests.
- Transfer array and asset location updates are separate writes.
- Transfer helpers are not integrated into the live API.

Target design requires trusted persisted-state loading, record-level authorization, expected-version checks, idempotency, and atomic transactions while preserving legacy compatibility.

Evidence:
- `docs/audits/2026-12-07/LIVE_SAVE_CONCURRENCY_AND_INVOICE_IMAGE_CONSISTENCY_AUDIT_2026-12-07.md`
- `docs/audits/2026-12-07/TRANSFER_LIFECYCLE_EVENT_CHRONOLOGY_HARDENING_2026-12-07.md`

## 10. CI evidence and limits

Latest verified isolated test run for this branch snapshot: GitHub Actions run 47763732557 on code commit 9eba8e2ccb4b0ab7556f7db1bdc0d7c1b8a48194 completed successfully with 142 passed, 0 failed, 0 skipped; the shipped browser bundle syntax check also passed. This adds two tests for the owner's separate System Administrator and Maintenance Engineer identities. These are pure helper tests with mocked token verification/principal resolution, not live Supabase Auth or API integration.

These are pure unit tests with mocks; they do not prove live Supabase, Netlify, browser, RLS, Auth, or production integration.

## 11. Open release blockers

1. Verify exact deployed frontend and Netlify function artifacts and active Data API exposure read-only.
2. Complete controlled authentication architecture and isolated end-to-end test harness.
3. Establish verified company email ownership and private username-to-email mapping process; never store actual mappings in Git.
4. Resolve site memberships and ambiguous legacy assignments with evidence; no auto-mapping.
5. Wire trusted Auth principal resolution and six-role/site/record authorization into a separately tested API path.
6. Design transactional record-level writes, concurrency control, idempotency, and safe image consistency.
7. Validate backup restore and rollback before sensitive production work.
8. Reconcile normalized/legacy data without losing legacy operational records.
9. Keep PR #1 Draft; no merge or deploy until gates and owner approval.

## 12. Change register

| Date | Change | Scope | Status |
|---|---|---|---|
| 2026-12-07 | Separate company emails for owner's two accounts | Decision/documentation | Confirmed; implementation not started |
| 2026-12-07 | Verified company email identity channel | Architecture decision | Confirmed; no production mapping |
| 2026-12-07 | Auth-boundary and role-policy helper references | Branch-only test/design code | Not connected to live API |
| 2026-12-07 | Read-only production/test audits | Metadata/source review | No production writes |

## 13. Current operational boundary

No production SQL writes, schema/migration changes, RLS/grant changes, Auth identity creation/linking, password reset, role or site-membership changes, Netlify settings changes, PR merge, or intentional production deployment were performed in this review sequence.

**System release status: NOT READY for authentication cutover or production security remediation.** Continue read-only verification, isolated test design, and documentation until a specific change receives explicit approval.


## 14. Authentication integration boundary re-review (2026-12-07)

Latest source review confirms `maintenance-site/netlify/functions/data.js` still has no visible bearer-token verification, Supabase Auth lookup, trusted principal resolution, or server-side role/site/record authorization. It accepts collection GET/POST, uses wildcard CORS, and does not implement expected-version/idempotency in the handler. The existing `auth-boundary.js` and `authorization-policy.js` remain unconnected design-stage helpers. The handler's CORS allow-header list does not currently include Authorization, so a frontend token-header change alone is not a valid integration.

Required next design stages:
- Private server-side username-to-verified-company-email resolution; never expose or commit the mapping.
- Distinct Auth subject and existing application user mapping for the owner's two separate email/account identities.
- Server-verified session and trusted actor resolution on every data API request.
- Server-side action/collection/record/site authorization and restricted user collection handling.
- Explicit approved-origin CORS, no-store behavior, staged compatibility, concurrency/idempotency, and transactional write design.
- Remove pre-login operational data loading from browser startup only as part of a staged, tested authenticated boot flow.

Detailed report: `docs/audits/2026-12-07/AUTHENTICATION_INTEGRATION_BOUNDARY_REVIEW_2026-12-07.md`.

**Status remains blocked:** no source-of-truth mailbox mapping process, selected trusted mapping store/schema, deployed Netlify artifact verification, or isolated end-to-end Auth/API harness is established. No implementation or production changes were made in this review.


The current branch browser bundle was re-read at blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`: startup requests all 12 core collections concurrently before login, and login compares submitted username/password against the client-loaded users array. This is confirmed in the branch source bundle, not yet independently matched to the deployed Netlify artifact. See `docs/audits/2026-12-07/AUTHENTICATION_INTEGRATION_BOUNDARY_REVIEW_2026-12-07.md`.


## 15. Controlled authentication migration architecture (2026-12-07)

Added `docs/architecture/2026-12-07/CONTROLLED_AUTHENTICATION_MIGRATION_ARCHITECTURE_2026-12-07.md` defining the proposed login resolver, private username-to-Auth mapping, independently verified sessions, API authorization contract, two-account separation, multi-site scope, legacy compatibility, test gates, and approval boundaries. No implementation is authorized by this design document.

Fresh read-only Supabase checks: production and test projects both ACTIVE_HEALTHY. The test project has 14 public tables, all RLS-enabled and zero rows. Its normalized `users(username,password_hash,role_id,site_id,is_active)` / roles / sites schema is not a representative copy of the production legacy JSON collection model. No test Auth users or data were created. Test environment therefore remains unsuitable for end-to-end compatibility testing until a safe staging strategy is approved.


Additional frontend integration blocker: bundle API calls to `/.netlify/functions/data` contain no Authorization header; POST sends only Content-Type. Function directory has no login/auth function. The site directory listing contains a compiled/minified app.js but no readable frontend source tree, package manifest, or lockfile. Source recovery and reproducible build verification are required before a safe UI migration; do not hand-edit the minified bundle. The current _headers file has no CSP; policy must be derived/tested rather than added blindly. Details in the auth integration boundary review.


## 16. Production RLS/privilege revalidation (2026-12-07)

Fresh read-only production catalog query reconfirmed 14 public tables with RLS disabled, 0 with RLS enabled, SELECT privilege for both `anon` and `authenticated` on all 14, and 0 public RLS policies. Current Supabase Security Advisor completed with 14 critical RLS-disabled findings and two warnings for executable `SECURITY DEFINER` function `public.rls_auto_enable()` (anon and authenticated). The function was not invoked. No production rows were queried in the aggregate check and no writes/privilege changes were made. Full report: `docs/audits/2026-12-07/PRODUCTION_RLS_PRIVILEGE_REVALIDATION_2026-12-07.md`.


## 17. Frontend entrypoint/deployment provenance revalidation (2026-12-07)

Added `docs/audits/2026-12-07/FRONTEND_ENTRYPOINT_AND_DEPLOYMENT_PROVENANCE_REVALIDATION_2026-12-07.md`. Reconfirmed the Arabic RTL entrypoint loads one minified `app.js?v=1793099656692`, includes inline CSS and inline error-handler JavaScript, and current `_headers` has no CSP. The site directory still lacks frontend source, package manifest, lockfile, source map, and build configuration. Netlify base directory, production branch, build command, deploy contexts, and deployed commit/artifact remain unverified; repository `netlify.toml` alone does not prove live settings. No settings, secrets, source runtime, or deployment changed.


## 18. Historical frontend source and CI/build provenance (2026-12-07)

Inspected historical commit `f381a7b31eaf3d3bc1c5af490023186ecb11f9e8`: the historical 119,476-character `maintenance-site/index.html` embeds JSX with React/ReactDOM 18.2.0 UMD and Babel Standalone 7.24.7. It contains the legacy `ImportPanel` and a hard-coded fallback credential marker absent from the current 314,841-character minified `app.js` (blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`). The historical `maintenance-site/app.js` path does not exist at that commit; the old app was embedded in HTML. This source is a recovery candidate only, not a safe replacement.

The current GitHub Actions workflow uses Node 24, syntax-checks the shipped bundle, and runs isolated Node tests. It does not compile the frontend, install pinned frontend dependencies, run browser regressions, produce a deployment artifact, or deploy. No reproducible frontend build chain has been established. Detailed evidence and safe next gates: `docs/audits/2026-12-07/HISTORICAL_FRONTEND_SOURCE_AND_CI_BUILD_PROVENANCE_REVIEW_2026-12-07.md`.

No app code, production/test data, SQL, Auth, roles, memberships, RLS/grants, Netlify settings, deploy, merge, or PR state changed. PR #1 remains open/Draft.


Historical source structure was further inventoried: named UI modules include LoginScreen, Dashboard, GenericTable, EditModal, SectionTable, InvoiceModal, Predictive, Reports, CatalogModal, EquipmentSummaryModal, MergeEquipmentPanel, and ImportPanel. The historical ImportPanel applies collections sequentially via the legacy save helper, so a mid-run failure can leave a partial import. Any replacement requires preview, validation, concurrency/version protection, audit trail, and isolated rollback tests. See the expanded historical source/CI provenance report.

## 19. Historical-to-current frontend feature inventory (2026-12-07)

Added `docs/audits/2026-12-07/HISTORICAL_TO_CURRENT_FRONTEND_FEATURE_INVENTORY_2026-12-07.md`. The review records the historical named UI modules, verifies that all 12 legacy collection-key literals remain in the current bundle, and distinguishes minified/current evidence from unverified feature parity. A minified generic table export contract is visible; full JSON import and equipment merge are not confirmed in the current bundle and remain browser-test items. Historical component-name absence alone is not proof of feature removal. No source or runtime was modified.


Historical GitHub path review found three separate commits deleting older versions of `maintenance-site/index.html` (497, 529, and 813 removed lines in inspected patches), followed by a later re-add of a JSX/Babel source candidate. This confirms repeated entrypoint churn and further weakens any assumption that one historical HTML revision is the canonical source for the current bundle. All historical versions remain reference evidence only. See the expanded source/CI provenance audit.


Exact GitHub directory inventory recheck: `maintenance-site/` contains only the shipped bundle, HTML shell, Netlify config/headers, function source and tests; no `src/`, `components/`, frontend package manifest, lockfile, source map, or bundler config exists there. The only workflow is the data-function syntax/unit-test workflow. No Netlify connector/action is available in this session, so deployed artifact/site settings remain externally unverified. Details appended to the frontend feature inventory audit. No deployment was attempted.


## 20. Role-based browser test matrix and synthetic fixtures (2026-12-07)

Added `docs/testing/2026-12-07/ROLE_BASED_BROWSER_TEST_MATRIX_AND_SYNTHETIC_FIXTURE_PLAN_2026-12-07.md`. It defines a non-executed test plan for the six approved roles and all 12 legacy collections, with explicit cross-site authorization cases, synthetic-only fixtures, authentication/session tests, collection concurrency, invoice/attachment partial failures, transfer lifecycle, import rollback rehearsal, export leakage, and RTL/mobile regression. Exact allow/deny permissions remain unresolved pending an owner-approved role/action/site-scope matrix; no permissions were inferred from legacy labels. Test execution is blocked until an isolated schema-compatible environment and frontend build/deployment provenance are established. Documentation only: no fixtures inserted, browser tests run, application/SQL/Auth/role/RLS/Netlify changes, merge, or deployment.


## 21. API authentication and authorization contract test specification (2026-12-07)

Added `docs/testing/2026-12-07/API_AUTHENTICATION_AUTHORIZATION_CONTRACT_TEST_SPEC_2026-12-07.md`. It defines target security invariants and test cases for bearer-token verification, trusted principal resolution, approved-role/action/scope authorization, direct-ID and cross-site isolation, payload tampering, CORS/input handling, concurrency/idempotency, and frontend auth integration. It explicitly distinguishes inspected current-branch behavior from the target contract and does not claim these controls are implemented. No runtime code, SQL, Auth, roles, RLS/grants, fixtures, tests, Netlify settings, deployment, or merge changed.


## 22. Current API handler/auth helper source revalidation (2026-12-07)

Added `docs/audits/2026-12-07/CURRENT_API_HANDLER_AUTH_HELPER_SOURCE_REVALIDATION_2026-12-07.md` after re-fetching the current branch files. Confirmed again that `data.js` has no bearer verification or role/site/record authorization integration, accepts collection GET/array POST, uses wildcard CORS, and does not allow Authorization in CORS headers. The auth helper and authorization policy remain design-stage modules not wired into the handler; helper tests use injected mocks and do not establish live Supabase/Netlify enforcement. Repository `netlify.toml` does not establish live Netlify settings or deployed artifact. No runtime, SQL, Auth, data, permission, Netlify, deployment, or PR state changed.


## 23. Legacy data compatibility and controlled storage transition (2026-12-07)

Added `docs/architecture/2026-12-07/LEGACY_DATA_COMPATIBILITY_AND_CONTROLLED_STORAGE_TRANSITION_2026-12-07.md`. It recommends preserving all 12 `app_storage` keys and stable legacy IDs through the first authentication rollout, then using an expand/prove/contract approach with isolated compatibility adapters, synthetic parity/failure tests, server-side transactional commands, explicit concurrency/idempotency, and live-write reconciliation. It rejects naive dual-write and stale full-backup restore. Long-term canonical storage (legacy JSON, normalized relational, or hybrid) remains undecided. No production migration, schema, data, Auth, permission, dual-read/write, backfill, cutover, or deployment occurred.


## 24. Authorization/domain helper integration readiness review (2026-12-07)

Added `docs/audits/2026-12-07/AUTHORIZATION_HELPER_INTEGRATION_READINESS_REVIEW_2026-12-07.md`. Re-reviewed current data handler, authorization policy, site resolver, transfer and work-order lifecycle helpers, tests, and CI workflow. Confirmed helpers remain design-stage and are not wired into the handler. Identified field-shape compatibility gates (snake_case site/relationship fields versus camelCase transfer-domain inputs), unresolved historical site relationships, missing real handler/Auth/database transaction integration tests, and the need for a lossless legacy adapter. Decision: do not wire helpers directly into collection-level GET/POST handler; first establish canonical adapters, trusted data loaders, narrow commands, atomic versioned persistence, and actual handler integration tests. No runtime or production change, tests, SQL, Auth, permissions, deployment, or merge occurred.


## 25. Frontend source recovery and reproducible build provenance (2026-12-07)

Added `docs/audits/2026-12-07/FRONTEND_SOURCE_RECOVERY_AND_REPRODUCIBLE_BUILD_REVIEW_2026-12-07.md`. Re-fetched current HTML shell, minified app bundle, Netlify config, headers, and CI workflow. Current bundle is ~314,841 characters, with no source map/sourceURL marker and no committed readable source tree, package manifest/lockfile, or bundler config in the inspected frontend directory. CI syntax-checks the shipped bundle and runs isolated Node tests but does not build a frontend artifact. Historical JSX is not proven to be the source of the current React 19.2.8 bundle. Decision: recover original source/build provenance or reconstruct a documented source tree and prove browser parity before editing the bundle or undertaking UI modernization. Static marker scan is explicitly limited and not a full secret scan. No code/build/dependency/CI/Netlify/deployment change occurred.


## 26. Current frontend bundle static sink review (2026-12-07)

Added `docs/audits/2026-12-07/CURRENT_FRONTEND_BUNDLE_STATIC_SINK_REVIEW_2026-12-07.md`. A limited read-only scan of the current minified artifact found the application's print/export path uses an HTML escaping helper for dynamic title/header/cell text, and CSV serialization applies a formula-leading cell sanitizer. Matched `innerHTML`/`dangerouslySetInnerHTML` contexts inspected were React DOM runtime code. No confirmed exploitable vulnerability was established. Because source maps/readable source are absent, this is not a complete taint analysis or SAST; browser tests and source-level tracing remain required. No code, tests, headers/CSP, CI, or deployment changed.


## 27. Work-order and preventive-maintenance compatibility review (2026-12-07)

Added `docs/audits/2026-12-07/WORK_ORDER_AND_PREVENTIVE_MAINTENANCE_COMPATIBILITY_REVIEW_2026-12-07.md`. Confirmed the current work-order UI uses Arabic legacy statuses (`مفتوح`, `قيد التنفيذ`, `مكتمل`, `معلق`) and `closed_at`, while the disconnected lifecycle helper uses English states (`closed`, `cancelled`, `approved`) and a structured `closure` object. Direct raw-record integration is incompatible and could mis-handle historical completed work orders. The PM editor currently exposes only equipment and notes; recurrence, due date, execution assignment, checklist and completion evidence are not exposed by this editor. This does not prove absence from stored PM records. Invoice site resolution requires direct canonical `site_id`; ownership derivation from `equipment_ids` remains a business/data-shape decision. Helpers remain disconnected. No runtime/production changes.


## 28. Equipment, inventory, and transfer UI review (2026-12-07)

Added `docs/audits/2026-12-07/EQUIPMENT_INVENTORY_AND_TRANSFER_UI_REVIEW_2026-12-07.md`. The equipment editor exposes core identifiers and purchase details but no dedicated serial number/warranty fields; `asset_no` appears in export columns but not the editable field definition. Spare-parts UI labels equipment association optional while validation requires a valid equipment reference, blocking unassigned stock creation through this form. Transfer UI captures asset, endpoints, date, reason only; no explicit approval/handover/receipt lifecycle evidence is exposed. Existing transfer audit already documents separate transfer and asset-location writes. All are source-level UI findings; no data/schema/runtime changes.


## 29. Procurement, invoice, and spare-parts financial workflow review (2026-12-07)

Added `docs/audits/2026-12-07/PROCUREMENT_INVOICE_AND_SPARE_PARTS_FINANCIAL_WORKFLOW_REVIEW_2026-12-07.md`. Confirmed invoice arithmetic (including hard-coded 15% VAT) is calculated in the browser; server-side authoritative recomputation/validation is required. Invoice image storage, invoice header save, and spare-part receipt save are separate operations, creating partial-aggregate/orphan-image risk despite collection preflight checks. Purchase request expiry is calculated client-side as three calendar months using `Date.setMonth`, which can overflow for month-end dates; policy and month-end semantics need confirmation. Catalogue totals aggregate requests and receipt rows but do not establish on-hand stock. No invoice values or production rows were queried; no changes to runtime, storage, database, or deployment.


## 30. Dashboard KPI and reporting scope review (2026-12-07)

Added `docs/audits/2026-12-07/DASHBOARD_KPI_AND_REPORTING_SCOPE_REVIEW_2026-12-07.md`. Confirmed dashboard open-count is total minus exact `مكتمل` count; average closure duration uses only rows with valid open/close timestamps but does not show sample size. Per-site work-order KPIs group by current equipment IDs and may omit site-tagged work orders without resolvable equipment. Invoice report rows for non-managers filter by direct invoice.site_id, and derived invoice totals are recomputed from linked spare-part rows rather than falling back to stored header amounts. CSV formula-prefix neutralization and print HTML escaping are present. Clipboard JSON export removes three known password-related fields but is not a verified backup. UI filters do not replace database/API authorization. No production row values queried and no runtime/DB changes.


## 31. Role authorization and site isolation integration review (2026-12-07)

Added `docs/audits/2026-12-07/ROLE_AUTHORIZATION_AND_SITE_ISOLATION_INTEGRATION_REVIEW_2026-12-07.md`. Revalidated the current branch handler, auth boundary, authorization policy, browser bundle, and isolated policy tests. Confirmed `data.js` still exposes whole-collection GET/array POST without bearer verification, trusted principal resolution, role/action enforcement, server-derived record/site filtering, CAS, or idempotency. The auth and policy helpers remain unconnected. Existing helper tests exercise only synthetic pure-policy calls, not the handler/Auth/RLS/deployed runtime. Production role vocabulary and user/site assignments remain mismatched and cannot be auto-mapped. This is a confirmed source-level integration defect, not proof of exploitation. Documentation only; no production or runtime changes.


## 32. Prioritized security remediation execution plan (2026-12-07)

Added `docs/architecture/2026-12-07/PRIORITIZED_SECURITY_REMEDIATION_EXECUTION_PLAN_2026-12-07.md`. Establishes gated sequence: verify deployed Netlify/API boundary; prove backup restore and forward recovery; build a synthetic legacy-compatible test environment; recover reproducible frontend source; reconcile Auth identity, six-role and canonical site mappings; implement authenticated narrow API commands with trusted record-derived scope and concurrency controls; design/test RLS and grants table-by-table; run six-role browser/API negative tests; then separately approved pilot and release. Explicitly records current blockers and prohibits production changes until each gate is evidenced and separately approved. Documentation only.


## 20. Deployment boundary and production API activity revalidation (2026-12-07)

- Revalidated branch head `44e13b6b39508abccab3c0293a789eb3c3a4d43e`: PR #1 remains open, Draft, not merged, targeting `main`.
- The latest head commit changes only `docs/status/PROJECT_REMEDIATION_STATUS_2026-12-07.md`. The sole workflow's path filters do not include `docs/status/**`, `docs/audits/**`, or `docs/architecture/**`; no workflow run was returned for the head SHA on either `pull_request` or `push`. This is an expected path-filter skip, not a failed test.
- Current production Supabase project is ACTIVE_HEALTHY; current Security Issues check reports 14 critical public-table RLS-disabled findings.
- Aggregate last-24-hour Supabase logs show 1,376 successful `GET /rest/v1/app_storage` requests (HTTP 200). This proves active Data API traffic, but does not identify callers, authentication state, deployed frontend/function version, or unauthorized access.
- No Netlify connector was available in this session. Production site settings and exact deployed artifacts remain unverified; Supabase logs do not substitute for Netlify function/deploy logs.
- Detailed evidence and limitations: `docs/audits/2026-12-07/DEPLOYMENT_BOUNDARY_AND_PRODUCTION_API_ACTIVITY_REVALIDATION_2026-12-07.md`.
- Read-only/documentation-only. No runtime, SQL, data, Auth, role/site membership, RLS/grant, Netlify setting, merge, or deployment changes.

## 21. GitHub branch protection and CI guardrails (2026-12-07)

- Read-only GitHub metadata confirms `main` has `protected=false`, protection disabled, required status-check enforcement off, and no required checks configured. Repository rulesets endpoint returned an empty list.
- This is a confirmed repository governance gap. No unauthorized push/merge was established.
- Workflow ID `442907065` is active but only syntax-checks the shipped JS bundle and runs isolated Node tests; it does not build the frontend, run browser/E2E or live Auth integration tests, create deploy artifacts, or deploy.
- Documentation paths `docs/status/**`, `docs/audits/**`, `docs/architecture/**` are excluded from workflow path filters. Actions artifacts endpoint returned zero artifacts.
- Proposed branch protection is not enabled; it requires explicit approval after evaluating contributor workflow and emergency bypass needs.
- Detailed report: `docs/audits/2026-12-07/GITHUB_BRANCH_PROTECTION_AND_CI_GUARDRAIL_REVIEW_2026-12-07.md`.
- Read-only review; no GitHub settings, code, database, Netlify settings, or deployment changes.

## 22. Netlify GitHub check evidence (2026-12-07)

- GitHub check-runs for remediation head `317721fc171be05edf785131e077f4bfa46942bc` show three Netlify App checks (Redirect rules, Header rules, Pages changed), all completed with `neutral` and output title `Deploy canceled`.
- All three reference Netlify deploy ID `6b165c14d867759351c81cdd` for project `spontaneous-buttercream-cd05d2`.
- This proves the associated Netlify deploy was canceled, not successfully deployed. It does not establish the cancellation reason or production-vs-preview context.
- Netlify deploy details/logs could not be opened using available access; no Netlify connector is connected. Do not retry deploy before reviewing its cancellation reason.
- Detailed evidence: `docs/audits/2026-12-07/DEPLOYMENT_BOUNDARY_AND_PRODUCTION_API_ACTIVITY_REVALIDATION_2026-12-07.md`.

## 23. Proposed six-role permission matrix (owner review required)

- Added `docs/architecture/2026-12-07/PROPOSED_SIX_ROLE_PERMISSION_MATRIX_FOR_OWNER_REVIEW_2026-12-07.md`.
- It defines conservative role boundaries and proposed resource/action permissions for the six approved roles, plus mandatory company/branch/site scope, attachment/export/audit controls, and separation-of-duties principles.
- This is a proposal only, not an approved permission baseline. Explicit business decisions remain open for financial approvals, work-order closure, stock movements, site scope, exports, and emergency access.
- No legacy role labels or ambiguous site values were mapped. No production role/site membership, API, RLS, grant, Auth, SQL, or deployment changes.

## 24. Supabase security/performance advisor revalidation (2026-12-07)

- Fresh Security Advisor result: 14 public tables still report RLS disabled; two warnings report broad EXECUTE ACL on `public.rls_auto_enable()` for anon/authenticated.
- Read-only catalog metadata confirms `rls_auto_enable()` is SECURITY DEFINER with `search_path=pg_catalog`, and is registered as event-trigger function `ensure_rls` on `ddl_command_end` for CREATE TABLE / CREATE TABLE AS / SELECT INTO. No invocation attempted. Advisor ACL warning is not proof that ordinary RPC invocation works.
- The event trigger does not retroactively protect existing tables; the 14 findings remain.
- Fresh Performance Advisor reports 18 unindexed foreign keys across attendance, employees, equipment, equipment_transfers, preventive_maintenance_plans, purchase_requests, spare_parts, users, work_order_parts, and work_orders. These are INFO recommendations; no indexes were added.
- Production project is ACTIVE_HEALTHY; Supabase branch listing for this project is empty. Backup/PITR and restore rehearsal remain unverified through the available read-only project metadata.
- Detailed evidence: `docs/audits/2026-12-07/SUPABASE_SECURITY_PERFORMANCE_ADVISOR_REVALIDATION_2026-12-07.md`.
- No production SQL, DDL, RLS, grants, function ACL, indexes, Auth, backup/restore, or deployment changes.

## 25. Production backup and recovery readiness (2026-12-07)

- Fresh Supabase organization metadata reports plan `free` / `tier_free`; production project is `ACTIVE_HEALTHY`.
- Supabase's official backup guide states automatic daily database backups are for Pro/Team/Enterprise; Free projects should export using Supabase CLI `db dump` and keep off-site backups.
- No connected read-only tool exposed backup artifact listings or PITR recovery points; no manual export or restore evidence was available. This does not prove no exports exist elsewhere.
- Database backups exclude Supabase Storage objects. Recovery must include a separate Storage object export and byte/checksum verification.
- In-place restore causes downtime and an older restore point can lose later writes; no restore, plan upgrade, PITR, clone, or backup operation was initiated.
- Backup/recovery remains a critical unresolved release gate pending verification of encrypted off-site DB + Storage exports and an isolated restore rehearsal.
- Detailed report: `docs/audits/2026-12-07/PRODUCTION_BACKUP_AND_RECOVERY_READINESS_REVIEW_2026-12-07.md`.

## 26. Production Auth and Storage aggregate revalidation (2026-12-07)

- Read-only aggregate counts: `auth.users=0`, `storage.buckets=0`, `storage.objects=0`.
- Earlier verified legacy `app_storage` contains 9 application user records. They are not Supabase Auth identities; do not infer account loss or auto-migrate them.
- No Supabase Storage buckets or objects currently appear in production. The app's image-key references must be traced to their actual deployed storage mechanism before a file-backup plan is defined.
- This is consistent with the legacy browser-side login design found in source, but does not prove the exact deployed artifact.
- Detailed report: `docs/audits/2026-12-07/PRODUCTION_AUTH_AND_STORAGE_RECOVERY_INVENTORY_2026-12-07.md`.
- No Auth, Storage, application data, schema, or deployment changes.

## 27. Legacy image storage and backup scope revalidation (2026-12-07)

- Production `app_storage` schema is `key text, value jsonb, updated_at timestamptz`.
- Aggregate-only counts: 42 `invimg-*` rows (8,386,658 JSONB bytes) and 3 `spimg-*` rows (682,861 JSONB bytes), total 45 image-key rows / 9,069,519 JSONB bytes. No image contents or full key suffixes were read.
- Current branch `app.js` uses the Netlify data API to store/load these image values as JSONB under `invimg-*` and `spimg-*` keys; inspected source does not use Supabase Storage APIs. Current deployed artifact identity is still unverified.
- Supabase Storage's zero buckets/objects does not mean the application has no images. A complete database dump must include `app_storage` data and JSONB image payloads.
- Detailed report: `docs/audits/2026-12-07/LEGACY_IMAGE_STORAGE_AND_BACKUP_SCOPE_REVALIDATION_2026-12-07.md`.
- Read-only source and aggregate data inspection only; no production changes.

## 28. Production table-grant revalidation — priority-one security blocker (2026-12-07)

- Fresh read-only `information_schema.role_table_grants` query found both `anon` and `authenticated` have `DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` on all 14 public tables.
- This is a confirmed database privilege configuration gap, including destructive table privileges. Combined with RLS disabled on all 14 tables, it is high severity.
- It is not proof of successful external access, data exfiltration, or destructive operations. Actual Data API reachability/configuration still needs verification.
- Do not blanket REVOKE or enable RLS blindly: current legacy Netlify data handler depends on `app_storage` and does not yet have verified Auth integration. A blind change could interrupt live operations.
- Priority sequence: verify Data API exposure read-only, inventory legitimate clients, design per-table grants and RLS, test in schema-compatible isolation, then seek explicit approval for production changes.
- Detailed report: `docs/audits/2026-12-07/PRODUCTION_TABLE_GRANTS_AND_ANON_WRITE_PRIVILEGE_REVALIDATION_2026-12-07.md`.
- No production grants, revokes, RLS, Auth, SQL writes, or deployments changed.

- ACL expansion addendum: PostgreSQL 17 also reports `MAINTAIN` for both `anon` and `authenticated`; no grant option was observed. Direct ACL expansion showed no separate `PUBLIC` grant in the filtered result. See the addendum in the table-grant audit.

- Further read-only ACL review: all 12 public sequences grant `USAGE/SELECT/UPDATE` to both `anon` and `authenticated`; `public.rls_auto_enable()` is SECURITY DEFINER with EXECUTE granted to PUBLIC/anon/authenticated/service_role (event-trigger function; no invocation attempted); schema-specific default ACLs for both `postgres` and `supabase_admin` broadly grant table, sequence, and function privileges to anon/authenticated/service_role for future objects. See the addendum in the production table-grant audit. No SQL writes or ACL changes.

- Corrective interpretation: Supabase Security Advisor flags `public.rls_auto_enable()` as exposed at `/rest/v1/rpc/rls_auto_enable` for anon/authenticated. Catalog confirms SECURITY DEFINER and event_trigger return/body; no invocation was attempted, so successful direct RPC execution is not established. Treat EXECUTE exposure as requiring review, but do not probe production.
- Default ACL ownership: observed `supabase_admin` defaults are platform-managed metadata and must not be altered as customer settings. Review `postgres` defaults separately; do not change either without a tested plan.
- Data API exposed-schema settings remain unverified: project metadata did not surface them, runtime setting query returned NULL, and 24-hour PostgREST log path field only showed `/`.
- Corrective detail and current Supabase documentation references are in the production table-grant audit addendum.

- Ownership mapping: all 14 public base tables and 12 public sequences are owned by `postgres`; the only public SECURITY DEFINER routine observed is also owned by `postgres`. Thus customer-owned `postgres` defaults apply to future objects created by that owner; `supabase_admin` defaults remain platform-managed and must not be modified. Existing grants require separate object-level remediation.

## Correlated anonymous access path — 2026-12-07

- Re-fetched current branch browser bundle and Netlify function. Browser GET and POST calls to `/.netlify/functions/data` omit Authorization; Netlify forwards to `/rest/v1/app_storage` with only the publishable `apikey`.
- Netlify handler has wildcard CORS, no employee session verification, no trusted principal/role/site authorization, and returns full collection arrays. Its allowlist includes `users` and the other legacy collections plus per-record image keys.
- Production database inspection confirms `anon` has broad DML/TRUNCATE privileges on all 14 public tables and RLS is disabled. Therefore this source/database combination establishes a serious anonymous access path to the allowlisted legacy collections. This is not proof of a live exploit or of the exact deployed Netlify artifact matching this branch; no live request was sent.
- The `users` collection contains a credential-related field in its legacy record shape; no credential values were read, and storage format remains unclassified. Do not assume plaintext or secure hashing.
- Immediate production REVOKE/RLS changes remain unsafe before an authenticated replacement path and rollback plan are tested. Full analysis and containment gates: `docs/audits/2026-12-07/PRODUCTION_TABLE_GRANTS_AND_ANON_WRITE_PRIVILEGE_REVALIDATION_2026-12-07.md`.
- No production requests, SQL writes, ACL/RLS/Auth changes, Netlify settings, deployment, or merge.


## 29. Production site-reconciliation review protocol — 2026-12-07

- Added `docs/audits/2026-12-07/PRODUCTION_SITE_RECONCILIATION_REVIEW_PROTOCOL_2026-12-07.md`.
- Consolidates the latest documented unresolved aggregates: purchase requests 10/24, spare parts 45/97, invoice headers 25/51, user site assignments 6/9 non-exact, transfers 2/5 missing source, and activity log 109/109 without inspected site/resource references.
- Defines evidence requirements, exact canonical-ID mapping, independent approval for access/financial/inventory records, immutable audit evidence, conflict outcomes, and pre-write verification gates.
- No raw record identifiers, site names/IDs, usernames, descriptions, credentials, or image payloads are included. No record mapping is proposed.
- This protocol is documentation only. It does not authorize production corrections or connect the resolver to the live handler.
- Latest separately recorded isolated CI result in the current branch history: GitHub Actions run `47763732557` — **142 passed, 0 failed, 0 skipped**, including browser bundle syntax check. These are synthetic/unit tests, not live API/Auth/RLS/browser integration tests.
- PR #1 was rechecked after the report commit: open and Draft, not merged. GitHub's current snapshot reports `mergeable=false` / `mergeable_state=dirty`; this must be investigated before any future merge consideration. No merge or deployment was attempted.
- No production data, SQL, schema, RLS, grants, Auth identities, roles, memberships, Netlify settings, or application runtime was changed.


## 30. Live save path and versioned-write integration revalidation — 2026-12-07

- Added `docs/audits/2026-12-07/LIVE_SAVE_PATH_AND_VERSIONED_WRITE_INTEGRATION_REVALIDATION_2026-12-07.md`.
- Confirmed the browser performs a local fingerprint comparison and a separate pre-save GET before POST. This reduces some stale-page overwrites but is non-atomic; a second writer can commit between the check and full-array POST (TOCTOU race).
- Confirmed the post-save check compares collection length, not a canonical payload digest or authoritative committed version.
- Confirmed the pure `versioned-write-policy.js` helper is not imported by the live handler; the handler does not accept expected version or idempotency metadata and still upserts full collection arrays.
- The 10 helper tests prove decision logic only, not atomicity or live handler integration.
- Revalidated latest CI run `47763732557`: 142 tests passed, 0 failed; browser bundle syntax check passed. Executed commit `9eba8e2ccb4b0ab7556f7db1bdc0d7c1b8a48194`; run is associated with PR #1. This does not prove live API/Auth/RLS/browser E2E/concurrency safety.
- The test-coverage report was corrected to include this later CI evidence: `docs/audits/2026-12-07/NETLIFY_DATA_HANDLER_TEST_COVERAGE_GAP_REVIEW_2026-12-07.md`.
- No app runtime code, production database, SQL, RLS, grants, Auth identities, Netlify configuration, merge, or deployment was changed.


## 31. PR #1 base-divergence and merge-readiness revalidation — 2026-12-07

- Added `docs/audits/2026-12-07/PR_BASE_DIVERGENCE_AND_MERGE_READINESS_REVALIDATION_2026-12-07.md`.
- Latest comparison: main `e7c0f412f61acd31a57041f540b4461d61693a3c`; PR branch `73d31227afda6072eaa6afbc6519334cb22fa8c4`; merge base `9c3474464d6b3394dcf58acf3668ab01a6eac694`; branch is 483 commits ahead and 3 behind.
- The three main-side commits after merge base are documentation-only. File-content comparison found the event-trigger report identical on both branches; master and project-status markdown differ, with the PR branch carrying the expanded records.
- PR #1 remains open Draft and GitHub reports `mergeable=false`. Exact merge conflict calculation was not forced or experimentally resolved; no rebase, cherry-pick, merge, force-push, or deploy occurred.
- Future reconciliation must preserve all unique facts from main and PR branch, then re-run CI on the final candidate.
- No runtime files were changed by the three main-side commits inspected; they touched only the master, project-status, and event-trigger audit markdown files.


## 33. Authentication migration continuity and legacy login dependency review (2026-12-07)

- Added `docs/audits/2026-12-07/AUTHENTICATION_MIGRATION_CONTINUITY_AND_LEGACY_LOGIN_REVIEW_2026-12-07.md`.
- Re-read the current compiled browser bundle, data handler, auth-boundary helper, auth helper tests, and controlled migration plan.
- Confirmed login still compares username/password against the browser-loaded `users` collection; app startup fetches all 12 operational collections before login; and user management's field definition includes a password field.
- Confirmed current generic API returns whole collections, browser requests omit Authorization, and the auth-boundary helper remains unconnected. Helper tests use mocks and do not prove Supabase Auth or live handler integration.
- Migration continuity blockers: do not restrict `users` reads or legacy API access before a tested server-side username resolver, verified Auth session path, protected API, and post-login-only data loading are deployed in a controlled pilot. Remove credential fields from all general response/edit paths, not only exports.
- No verified session lifecycle, refresh, revocation, logout, or expiry integration was found in the inspected source path. This is a source-review finding, not a claim about external browser state or the deployed artifact.
- Documentation-only. No credentials/email addresses read, no runtime/DB/Auth/RLS/grant/role/site/Netlify changes, no merge or deployment.


## 34. Employee account lifecycle and administration source review (2026-12-07)

- Added `docs/audits/2026-12-07/EMPLOYEE_ACCOUNT_LIFECYCLE_AND_ADMINISTRATION_SOURCE_REVIEW_2026-12-07.md`.
- Current login predicate compares username/password but does not check an active-account flag. The generic user editor exposes username, password, full name, role label, and site; no explicit active-state field or dedicated Auth password-reset/change flow was found in the inspected bundle.
- Logout action clears only the local React user state; no provider sign-out or session revocation call is present in that action. No localStorage/sessionStorage session references were found in the bundle; this does not rule out external cookies or deployed-artifact differences.
- UI role ranking still uses legacy role labels rather than the approved six-role server-side model.
- Target lifecycle documented: verified-mailbox provisioning, one-to-one private identity mapping, server-enforced active state and authorization, Auth-managed password change/recovery, provider session termination, auditable disable/logout, and no secret logging.
- Source-review observations only. No actual records/credentials were accessed; no user/Auth/role/site/DB/RLS/grant/runtime/Netlify/merge/deployment changes.


## 35. User administration privilege and deletion semantics review (2026-12-07)

- Added `docs/audits/2026-12-07/USER_ADMINISTRATION_PRIVILEGE_AND_DELETION_SEMANTICS_REVIEW_2026-12-07.md`.
- Users UI is gated and filtered using client-side legacy role-rank flags; it exposes editing of username, password, role label, and site ID. This is not server-side authorization.
- Generic table renders edit but no reachable delete control in the inspected row renderer. The generic wrapper contains a destructive array-filter callback, but current UI does not appear to invoke it; deletion availability is therefore not established. Future design should prefer deactivation and history retention, not deletion.
- User changes are persisted by replacing the full users array through the unauthenticated generic data handler. No server-side self-escalation prevention, last-admin invariant, canonical site validation, or role authorization was found. This also inherits documented concurrent whole-array overwrite risk.
- Future controls: distinct server-authorized account actions, immutable IDs, approved role/site mappings, self-escalation and last-admin protections, audited deactivation, transactional per-record updates, and synthetic direct-API/concurrency tests.
- Documentation-only; no user records, credentials, Auth, roles, site assignments, SQL/RLS/grants, runtime, Netlify, merge, or deployment changed.


## 36. Activity log integrity and administrative audit review (2026-12-07)

- Added `docs/audits/2026-12-07/ACTIVITY_LOG_INTEGRITY_AND_ADMIN_AUDIT_REVIEW_2026-12-07.md`.
- Activity actor fields (`username`, `full_name`) and event metadata are assembled from browser state; they are not derived from a verified server-side principal.
- Each event is prepended to the client-loaded activity array, sliced to 500 records, and the entire array is POSTed. This is not append-only authoritative audit storage and normal use can discard older history.
- The audit helper updates local UI state before persistence and suppresses persistence errors, so the screen may show an event that did not persist.
- Audit UI is read-only, but the common unauthenticated full-array API does not enforce append-only immutability. No dedicated activity-log integrity/retention/failure test file was found among the 12 inspected test files.
- Future baseline: trusted server-derived actor, dedicated append-only transactional/outbox path, explicit failure handling, durable retention/archive, server/database immutability, and synthetic forgery/concurrency/failure tests.
- Documentation-only. No audit records, business data, SQL/Auth/RLS/grants, runtime, Netlify, merge, or deployment changed.


## 37. Multi-step operational transaction integrity review (2026-12-07)

- Added `docs/audits/2026-12-07/MULTI_STEP_OPERATIONAL_TRANSACTION_INTEGRITY_REVIEW_2026-12-07.md`.
- Confirmed invoice creation persists the invoice header and spare-parts rows through two separate full-collection POSTs. A failure after the first successful POST can leave a header without its parts; no cross-collection transaction or compensating rollback exists in the inspected path.
- Confirmed transfer creation persists the transfer collection first, then separately updates the equipment and/or accessory site collection through an after-save callback. Later failure can leave transfer history and current asset location inconsistent. Editing an existing transfer does not run the same location update in the inspected generic editor path.
- Confirmed invoice-image migration writes individual image keys, then updates invoice and spare-parts collections separately. Later failure can leave orphan image-key rows or partially migrated references; source image data is retained until after key verification.
- The shared browser save helper uses a client-side pre-save fingerprint check and follow-up array-length check; these are not atomic version control. The Netlify endpoint handles one collection key per request and offers no multi-key transaction.
- Transfer lifecycle policy/tests are design-stage pure logic and are not wired to the current UI or handler. Existing tests do not exercise live UI-to-handler partial failures, rollback, idempotency, or concurrent operations.
- Recommended target: authenticated server-side operation endpoints with database transactions, expected-version/idempotency checks, operation-level audit/outbox, and isolated failure-injection tests. No quick client-side rollback is recommended because it can itself fail or overwrite concurrent changes.
- Documentation-only. No application runtime, tests, production data, SQL/schema, Auth, roles, site assignments, RLS/grants, Netlify settings, deployment, merge, or production behavior changed.


## 38. Work-order and spare-parts operational linkage review (2026-12-07)

- Added `docs/audits/2026-12-07/WORK_ORDER_AND_SPARE_PARTS_OPERATIONAL_LINKAGE_REVIEW_2026-12-07.md`.
- The inspected work-order editor persists a single workorders collection and exposes equipment, type, fault category, description, status, and priority; its pre-save hook sets opening/closing timestamps.
- No technician assignment, work-order parts relation, material consumption/return, labor hours, repair-action record, or completion checklist was found in the inspected compiled bundle. Bundle-wide searches did not find `workorder_id`, `technician_id`, `assigned_to`, `used_qty`, or `issued_qty` references. This is a source/UI finding, not proof that no external or deployed implementation exists.
- Spare-parts records include a quantity field and equipment/invoice references; purchase requests are separate collection records. Invoice receipt rows link to invoice IDs but the inspected path does not link them to work orders or a stock movement ledger.
- Quantity semantics (on-hand balance vs received/record quantity) remain unverified. Do not calculate or adjust live stock from this assumption.
- Target design requirements documented for backward-compatible work-order assignment/execution history, immutable stock issue/return movements, invoice receipt provenance, server-enforced site scope, and isolated concurrency/failure tests.
- Documentation-only; no schema, runtime, business data, SQL, roles, site assignments, RLS/grants, Auth, Netlify, deployment, or PR merge changed.


## 39. Backup export execution safety and recovery evidence gate (2026-12-07)

- Added `docs/audits/2026-12-07/BACKUP_EXPORT_EXECUTION_SAFETY_AND_RECOVERY_EVIDENCE_GATE_2026-12-07.md`.
- Revalidated production project metadata: still `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.166. Previously documented organization metadata reports Free tier; current Supabase guidance says Free projects should create regular CLI exports and off-site backups, while automatic daily backups are for paid plans.
- No connected read-only action can enumerate manual export artifacts, PITR points, or restore-test records. This does not prove that no backup exists elsewhere.
- Clarified that application images are currently evidenced in legacy `public.app_storage` JSONB rows (45 image-key rows, 9,069,519 JSONB bytes), despite zero Supabase Storage buckets/objects in the prior aggregate check.
- Added an important CLI v3 guard: since 2026-11-04, hosted database commands require explicit `--remote`; verify installed CLI version and `db dump --help` before any future export. No command was run.
- Recovery remains blocked pending an operator-verified encrypted off-site database export and an isolated restore rehearsal. No backup/restore, plan change, SQL, Storage, Auth, runtime, Netlify, or deployment operation was performed.


## 40. Attachment and file-storage chain review (2026-12-07)

- Added `docs/audits/2026-12-07/ATTACHMENT_AND_FILE_STORAGE_CHAIN_REVIEW_2026-12-07.md`.
- The inspected browser bundle uses browser-side `FileReader`/canvas conversion to JPEG data URLs for image fields; generic image fields use a 1,000-pixel maximum dimension and quality 0.7, while invoice image entry uses 900 pixels and quality 0.5.
- Invoice and spare-part images are stored as separate JSONB arrays in `public.app_storage` under `invimg-INV-[A-Z0-9]{7}` and `spimg-SP-[A-Z0-9]{7}` keys; parent records refer to them through `image_key`.
- Both image upload and retrieval use the generic Netlify data endpoint. No Supabase Storage SDK/object path, PDF/document upload UI, or separate general attachment endpoint was identified in the inspected repository tree and browser bundle. This does not rule out external systems or a different deployed artifact.
- Confirmed risks: image and parent-reference writes are separate; verification is not a decoded-byte SHA-256 check; the handler has no explicit request-body size limit; image storage inherits the existing unauthenticated data-handler boundary and full-array concurrency risks.
- Historical aggregate context only: the prior image-storage review observed 42 invoice-image rows and 3 spare-part-image rows (9,069,519 JSONB bytes) and zero Supabase Storage objects at that time. These counts were not refreshed by section 40.
- Future design requires private controlled storage for new binary uploads only after approval, server-side identity/site authorization, content and size validation, immutable staging, operation IDs, SHA-256 verification, idempotent parent-reference finalization, read-only reconciliation, and isolated restore parity.
- Documentation-only. No payloads, database, schema, RLS, grants, Auth, storage objects, Netlify settings, source application code, merge, or deployment changed.


## 41. Attachment reference integrity and verification review (2026-12-07)

- Added `docs/audits/2026-12-07/ATTACHMENT_REFERENCE_INTEGRITY_AND_VERIFICATION_REVIEW_2026-12-07.md` after a focused static reinspection of image upload, migration, save, read-back, and display paths.
- Clarification: the 5.4-million threshold is a browser-side `JSON.stringify(collection).length` guard for a whole collection save. It is not a per-image byte limit and is not enforced by the Netlify handler.
- Generic collection save verifies the read-back array length, not exact element equality or a decoded-image SHA-256 digest. The legacy image migration similarly checks that a first value exists and has the same string length; same-length content mismatch is not excluded.
- New invoice image keys are written before the invoice and spare-parts parent collections, which are then saved separately. A later failure can leave an orphan image-key row or a partially persisted invoice/parts operation. The legacy migration leaves original embedded image values in the parent arrays until the parent-array updates succeed; it does not intentionally delete those originals during the key-write stage.
- The display path consumes the first element of the image-key array. The handler accepts arrays but does not validate a single valid JPEG data URL or decoded image integrity.
- No fresh live parent-to-image-key reconciliation was run. Missing references, orphan candidates, duplicate keys, malformed image arrays, and embedded-vs-key conflicts remain unquantified. A safe aggregate-only reconciliation specification is included in the report.
- Existing handler tests are mocked HTTPS tests; they do not prove live image-byte integrity or deployed behavior.
- Documentation-only. No database reads/writes, payload access, source code, storage, permissions, Auth, Netlify settings, merge, or deployment changed.


## 42. JSON export/import and attachment portability review (2026-12-07)

- Added `docs/audits/2026-12-07/JSON_EXPORT_IMPORT_AND_ATTACHMENT_PORTABILITY_REVIEW_2026-12-07.md`.
- Re-read current branch browser bundle at blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8` and Netlify handler at blob SHA `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`.
- Confirmed the UI's "complete backup" clipboard JSON includes 11 business collections (equipment, workorders, pmplans, purchaserequests, transfers, sanitized users, spareparts, accessories, readings, invoices, sites) but omits `activitylog` and all separate `invimg-...` / `spimg-...` image-key arrays. Parent image references may therefore be exported without image content.
- The action is clipboard serialization, not a downloadable/verified recovery artifact; no manifest, checksum, snapshot version, or restore verification exists. CSV exports selected display columns only.
- Confirmed the available import is a narrow `equipment-merge.json` workflow requiring an equipment array. It previews changes and then separately saves sites (if new) and equipment. It does not restore other collections, activity history, or image keys. Existing equipment is matched by normalized name and only selected empty/malformed fields are filled/repaired.
- Confirmed separate sequential site/equipment writes can partially persist if the later write fails. The handler's image-key allowlist only proves API support; the backup serializer does not include those keys.
- Credential hygiene: the export strips three recognized password field spellings from user objects, but this does not secure the live users API or make the export safe to disclose.
- Recommendations are design-only: accurately label partial exports; define a complete manifest and hashes; capture audit history and image objects; build isolated restore rehearsal; design idempotent/atomic or resumable imports with conflict reconciliation.
- Documentation-only. No live export/import, database rows, SQL, image payloads, runtime code, tests, Auth, permissions, Netlify settings, merge, or deployment changed.


## 43. Test coverage and integration gap review (2026-12-07)

- Added `docs/audits/2026-12-07/TEST_COVERAGE_AND_INTEGRATION_GAP_REVIEW_2026-12-07.md`.
- Recounted current branch test suite: 12 files, 142 named Node test cases.
- Inventory: auth boundary 14; authorization policy 36; CSV export safety 5; data handler 14; equipment transfer policy 19; generic delete safety 2; security headers 1; site reconciliation 8; site resolution 17; user export safety 3; versioned write policy 10; work-order policy 13.
- CI workflow uses Node.js 24, `node --check maintenance-site/app.js`, and `node --test maintenance-site/test/*.test.js`, with contents:read permission. It does not execute browser E2E, real Supabase Auth, live RLS, database transactions, or deployed smoke tests.
- Confirmed source integration gap: `netlify/functions/data.js` does not import/invoke auth-boundary, authorization-policy, site-resolution, versioned-write, equipment-transfer, or work-order policy modules. `auth-boundary.js` explicitly describes itself as design-stage and not wired to the live handler.
- Current handler unit tests use mocked HTTPS; valid GET/POST tests omit Authorization and expect success. They test current anonymous handler semantics and request formatting, not authenticated authorization. Do not flip tests to 401 until a safe, backward-compatible account migration and no-lockout rollout are designed and approved.
- Confirmed coverage gaps: no browser E2E, actual Auth/session lifecycle, direct API six-role/site matrix, live route-policy invocation, multi-step failure injection, real concurrent writers, image round-trip/digest and restore checks, mobile/RTL/accessibility, or deployment artifact parity.
- Prioritized P0/P1/P2 test plan and release interpretation are documented in the report.
- Documentation-only; no code/tests, database, SQL, production records, Auth, permissions, Netlify settings, merge, or deployment changed.

## 44. Frontend source recovery and reproducible build provenance review (2026-12-07)

- Consolidated the existing source-recovery evidence from `docs/audits/2026-12-07/FRONTEND_SOURCE_RECOVERY_AND_REPRODUCIBLE_BUILD_REVIEW_2026-12-07.md` and `docs/audits/2026-12-07/FRONTEND_SOURCE_RECOVERY_REVALIDATION_2026-12-07.md`.
- Revalidated the remediation branch tree at head `ffd921ecbe7cc004eefeb76852f1a7e80d0edca4`: `maintenance-site/` contains the HTML shell, compiled `app.js`, Netlify config/function code and tests, but no readable frontend source directory, package manifest, lockfile, source map, or bundler configuration was found. Repository tree search also found no alternate frontend package manifest or adjacent source map.
- Current branch blob identities: `index.html` `16b6692a1f4038d4d8a5ff11df07c317c04297b7`; `app.js` `72a7cabe725e9f655039fb8e670748b1e2c273a8`; `netlify.toml` `921acd59a85fc25b1a1c0301f52f9f0728fe534e`; `_headers` `5816d4a55f649489cd4cbdf13678cb76793f65f0`.
- The HTML shell loads the single bundled application script and contains inline error-handler JavaScript and inline CSS. The bundle includes React production/license markers. The Netlify config only sets the functions and publish directories; CI syntax-checks the bundle and runs Node tests, but does not build the browser app from source.
- Historical readable JSX exists at commit `f381a7b31eaf3d3bc1c5af490023186ecb11f9e8`, but it uses an older React 18/Babel runtime, contains an obsolete fallback credential pattern, and is not proven to generate the current React 19 bundle. It is reference material only and must not be restored wholesale.
- Existing audits also document that the historical full-data JSON importer is absent from the current bundle while equipment-file merge/import remains. This is a functional gap, not authorization to restore the old importer; any replacement needs a previewed, versioned, resumable restore design and isolated synthetic-data tests.
- Confirmed decision: do not hand-edit or replace the minified bundle, restore historical HTML, or begin UI modernization against an unverified source tree. First search owner-controlled VS Code workspaces, local archives and historical branches for the exact source/build inputs; if unavailable, reconstruct source separately and mark inferred behavior.
- Required gates before any candidate frontend can be considered: preserve current artifact/checksum; recover and pin dependencies/toolchain; reproduce or explain build differences; run isolated browser parity tests for all current workflows, role/site views, RTL/LTR, responsive layouts, exports/imports and image handling; verify API contracts; retain the current artifact as rollback.
- Deployment provenance remains unverified: no exact deployed Netlify commit/artifact or external build context has been established. No Netlify settings or deployments were inspected or changed in this task.
- Documentation consolidation only. No frontend code, tests, dependencies, SQL, database records, Auth, permissions, Netlify settings, merge, or deployment changed.


## 45. Production backup restore rehearsal in isolated test project (2026-12-07)

**Status: Completed for the `public` data scope only; no production writes.**  
**Production project:** `ccypshhswmzsyevprzyt`  
**Test project:** `fjmjvehivjcodevqhihe`

### Backup artifact and restore scope
- A direct-connection PostgreSQL custom-format archive was created from production on 2026-12-07 and passed a full `pg_restore --file=/dev/null` archive-read check.
- Two local copies were checked to have matching SHA-256 digest `39563092320bda785972c80cb26b9cad6a9e42e1ca39503356da21bc3dab1612`. The archive is sensitive and must remain in protected local backup storage; never commit or upload it to GitHub.
- The archive includes entries for production schemas beyond `public`, including Auth, Storage metadata, and Vault. The restore rehearsal intentionally selected **data only from schema `public`**. No Auth identities, Storage metadata, Vault secrets, or binary Storage objects were restored.
- The restore command completed with `RESTORE RESULT: SUCCESS`, using `--data-only --schema=public --no-owner --no-privileges --exit-on-error --single-transaction`. It did not use `--clean`, `--if-exists`, `DROP`, or `TRUNCATE`.
- Target was the isolated `maintenance-test` project. Production was not modified.

### Post-restore verification
Read-only `COUNT(*)` checks were run against all 14 public tables in both projects. Counts matched:

| Table | Production | Test |
|---|---:|---:|
| `app_storage` | 56 | 56 |
| `roles` | 4 | 4 |
| `sites` | 1 | 1 |
| `users` | 1 | 1 |
| `attendance` | 0 | 0 |
| `employees` | 0 | 0 |
| `equipment` | 0 | 0 |
| `equipment_transfers` | 0 | 0 |
| `preventive_maintenance_plans` | 0 | 0 |
| `purchase_requests` | 0 | 0 |
| `spare_parts` | 0 | 0 |
| `suppliers` | 0 | 0 |
| `work_order_parts` | 0 | 0 |
| `work_orders` | 0 | 0 |

- The 19 public foreign-key constraints were present and validated in both projects.
- The test project has RLS enabled on all 14 public tables and zero public RLS policies. The inspected table-grant metadata returned no direct `anon` or `authenticated` grants on those tables. `service_role` remains a privileged role; its key must never be exposed to browser code.
- Spot checks of the `roles`, `sites`, and `users` sequences showed sequence values ahead of the current maximum IDs. This was not a full per-sequence comparison and must not be generalized beyond those three checks.
- No business row contents, employee details, credentials, image payloads, or secrets were displayed during the verification.

### Limits and interpretation
- Matching row counts are evidence of count-level parity, **not proof that every column value or JSON element is byte-for-byte identical**.
- The successful rehearsal covers the selected `public` data restore only. It does not prove restoration of Supabase Auth, Vault, Storage metadata, or binary attachments.
- The database Storage catalog had no buckets or object rows at the prior metadata-only check. The 56 `app_storage` rows include legacy application collections and image-key records; embedded image data is therefore part of the `public.app_storage` sensitivity boundary.
- Treat `maintenance-test` as containing sensitive production-derived data. Do not use it for untrusted testers, expose its credentials, or assume its existing RLS configuration constitutes a complete authorization policy.
- No policies, grants, schema, production settings, application code, Auth identities, or deployments were changed.

### Corrected interpretation of earlier test-project inventory
Earlier sections of this master document correctly describe the test project's state **before** the restore (empty public tables). Those statements are historical snapshots and are superseded for the current state by this section: the test project's 14 public tables now contain the production-derived public data counts listed above.

### Evidence
- Operator terminal output: `RESTORE RESULT: SUCCESS`.
- Direct read-only production/test count comparison across all 14 public tables.
- Direct read-only foreign-key validation count comparison.
- Direct read-only RLS/policy/table-grant inspection on the test project.
- Local backup archive-read verification and matching local-copy SHA-256 checks recorded earlier in the project conversation.

**Next safe gate:** keep the test project isolated and use it for controlled synthetic/integration testing only after test identities and policies are deliberately designed. Do not enable policies, change grants, or alter production as part of this restore record.


## 46. Integration-test safety gate and production endpoint coupling (2026-12-07)

**Status: Static source inspection completed; no live API request or write test performed.**

### Confirmed source facts
- The current Netlify function `maintenance-site/netlify/functions/data.js` has a hard-coded Supabase hostname for the **production** project `ccypshhswmzsyevprzyt`. It does not select the target project from a test-only environment variable or injected configuration.
- The handler's upstream requests use the publishable key constant embedded in the function source. The key is public by design and is not an authentication credential.
- The handler currently supports `OPTIONS`, `GET`, and `POST`; the inspected implementation does not parse or verify a bearer Authorization token and does not invoke the design-stage `auth-boundary` or `authorization-policy` modules.
- `maintenance-site/test/data-function.test.js` replaces `https.request` with an in-memory mock. Its valid GET/POST cases therefore do not contact either Supabase project. These tests verify request construction and handler behavior under mocked upstream responses, not live integration.
- The current test workflow runs Node tests and a browser-bundle syntax check. It does not start a Netlify runtime, browser, local Supabase stack, or a real test-project API session.
- The test project's public tables have RLS enabled but no public policies, and the inspected table-grant query showed no direct `anon` or `authenticated` table grants.

### Safety conclusion
**Do not deploy or invoke the current Netlify data function as an integration test against the test project.** As written, it targets the production Supabase hostname. A GET could read production data; a POST could attempt to modify production `app_storage`. No such request was made during this inspection.

Likewise, do not assume that changing only the hostname is sufficient: the current handler lacks verified identity, server-side role/site authorization, and a safe test-project access design. The test project's RLS/policy state also means its API behavior must be designed and validated before live requests are attempted.

### Required design before a live test
1. Introduce an explicit, server-only environment configuration for the Supabase project URL and key; fail closed when absent. Never commit secrets or expose a service-role key to the browser.
2. Add a test-only guard that verifies the configured project identity is exactly the approved test project before any upstream request can be sent.
3. Inject/mock the upstream transport in unit tests and add a hard assertion that no test path can resolve to the production hostname.
4. Implement verified Auth identity and trusted principal resolution, then server-side six-role/action/site authorization before data access.
5. Decide how test identities access the test database without copying production identities or weakening test RLS.
6. Use a separate synthetic namespace/dataset for write tests. Do not write to the restored production-derived collections or run broad cleanup.
7. Add failure-injection, concurrent-write, read-back, and attachment round-trip tests before considering any operational cutover.

### Explicit non-actions
- No Netlify function invocation, HTTP request, or API probing.
- No production or test database write.
- No application source, test, environment variable, Netlify setting, RLS policy, GRANT/REVOKE, Auth account, merge, or deployment change.

### Evidence
- Static read of `maintenance-site/netlify/functions/data.js` (branch source blob `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`).
- Static read of `maintenance-site/test/data-function.test.js` (branch source blob `2eb06fdfed6630a7d031d37e43a484d0e4594304`).
- Static read of `maintenance-site/netlify/functions/lib/auth-boundary.js` and `authorization-policy.js`, both explicitly design-stage and not wired to the live handler.
- Read-only test-project RLS/policy/grant metadata inspection recorded in section 45.

**Next gate:** design and review an isolated, test-project-only API configuration and synthetic-data test harness. Do not use the current production-coupled handler for live integration testing.
