# Role-Based Browser Test Matrix and Synthetic Fixture Plan

**Date:** 2026-12-07  
**Status:** Design / documentation only — not executed  
**Target:** Legacy maintenance application and the proposed controlled authentication boundary  
**Safety:** No production records, credentials, user identifiers, or attachments may be copied into fixtures.

## 1. Purpose and non-goals

This plan defines a repeatable test basis before authentication, authorization, site isolation, concurrency, or frontend-source changes are implemented.

It does not declare the current permissions of any role. The repository and production catalogue review show that the current role labels/catalogue do not yet match the six approved business roles. Therefore, every allow/deny decision must be derived from an owner-approved permission policy and verified against the actual deployed application before it becomes an acceptance expectation.

This plan does not authorize:
- SQL, migrations, RLS, GRANT/REVOKE, Auth-user, role, or membership changes.
- Production writes, imports, deletes, or test records.
- Deployment, merge, or changes to PR #1.
- Restoring historical frontend source or editing the minified bundle.

## 2. Test principles and safety boundaries

1. Use a dedicated isolated test environment whose schema and application behavior are proven compatible with the production legacy collection model. The currently inspected Supabase test project is normalized and empty; it is not a drop-in staging copy.
2. Build fixtures entirely from invented values. Never export or clone production users, password fields, employee details, equipment identifiers, work orders, invoices, image keys, or site IDs.
3. Use synthetic identifiers with an unmistakable prefix, e.g. `SYN-`, and fictional site labels such as `SYN-SITE-A` and `SYN-SITE-B`.
4. Keep the test environment separate from production at the project, credentials, storage bucket, API URL, and deployment-context levels.
5. Run destructive, import, race-condition, and failure-injection tests only against disposable synthetic fixtures in that isolated environment.
6. Preserve test logs and evidence, but redact tokens, passwords, session cookies, personal information, and secrets.
7. Re-run read-only inventory checks before each test cycle. Do not assume counts, schema, deployment artifact, or application behavior remain unchanged.
8. A test is not passed merely because a UI control is hidden. The server/API/database boundary must independently deny unauthorized operations.
9. Record expected result, actual result, evidence, environment, build/commit, test identity, timestamp, and cleanup outcome for every test.
10. No production test should create, modify, or delete a record.

## 3. Six approved roles — permission decision matrix

The following roles are the approved role names. This table intentionally leaves action decisions unresolved; it is a verification framework, not a proposed grant of permissions.

| Approved role | Read | Create | Edit | Delete | Approve | Export | Required scope checks |
|---|---|---|---|---|---|---|---|
| مدير النظام | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Company-wide administration only where explicitly approved; test site-scoped and global admin boundaries |
| مدير الصيانة | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Approved company/branch/site scope; cross-site access must be explicit |
| مهندس الصيانة | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Assigned/authorized sites and technical records; no inferred access to unrelated sites |
| مشرف الصيانة | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Supervised teams, work orders, and authorized sites; delegation boundaries require confirmation |
| الفني | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Assigned work and authorized site/equipment only; no assumed access to other technicians' records |
| مسؤول الصيانة | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Policy decision required | Operational coordination records and authorized sites; approval and financial access require explicit policy |

### Required policy decisions before acceptance testing

For each role and resource/action pair, the business owner must approve:
- Read, create, edit, delete, approve/reject, assign/reassign, close/reopen, attach/download, import, export, and administrative actions.
- Whether access is company-wide, branch-wide, site-specific, assigned-record-only, or a combination.
- Whether a user may act on a record created by another user.
- Whether approval is separate from creation/editing (separation of duties).
- Whether sensitive fields (cost, invoice, supplier, employee, credentials, audit history) need additional restrictions.
- Whether historical records remain readable after a user loses site membership.
- Whether any break-glass access exists, who can invoke it, and how it is audited.

Do not map legacy labels such as أدمن or current role strings to the six approved roles automatically. Do not change existing assignments as part of test preparation.

## 4. Collection-level test coverage

The browser currently references these 12 legacy collections. The table identifies minimum test dimensions; it does not imply that every role should be allowed to perform every action.

| Collection | Minimum functional tests | Authorization / isolation tests | Integrity / concurrency tests |
|---|---|---|---|
| users | list/detail/edit workflow as actually implemented; activation state display | self/other-user visibility; role and site administration restrictions; prevent privilege self-escalation | duplicate identity, inactive account, stale edit |
| equipment | search/filter/detail/create/edit/status/location workflow | site A vs site B; direct record-ID access; assigned-site restrictions | duplicate serial/asset identity, stale edit, invalid site reference |
| workorders | create, assign, status transitions, notes, completion evidence | requester/assignee/supervisor boundaries; cross-site record access | simultaneous edits, invalid equipment reference, duplicate submission |
| pmplans | schedule/list/detail/update and due-state behavior | site/equipment scope and maintenance planning authority | invalid cadence/date, stale update, overlapping schedule |
| purchaserequests | request, line edits, status and approval flow | requester vs approver; supplier/cost visibility; cross-site scope | invalid equipment reference, duplicate request, concurrent approval |
| transfers | initiate, review, complete/cancel lifecycle | source/destination site authority; unauthorized cross-site transfer | equipment location consistency, partial failure, duplicate completion |
| sites | list/detail and any site administration workflow | company/branch/site administration boundaries; no self-assignment bypass | canonical ID validation, duplicate/renamed site handling |
| spareparts | catalogue, stock-related workflows, issue/return if present | warehouse/site scope, cost visibility, equipment linkage | negative/overdrawn stock, concurrent issue, invalid invoice/equipment refs |
| activitylog | display/search and audit details as implemented | restricted audit visibility; prevent alteration/deletion; site scope if established | append-only expectation, ordering, actor/resource linkage |
| invoices | list/detail, upload/download, image association | financial visibility, attachment authorization, cross-site leakage | missing/failed upload, orphan attachment, duplicate retry, partial parent/line save |
| accessories | catalogue/detail/assignment and site movement if present | site and equipment scope | duplicate assignment, stale update, invalid equipment/site refs |
| readings | list/detail/chart behavior if present; empty-state behavior | equipment/site visibility; ingestion identity must not imply human permissions | timestamp/unit validation, out-of-order readings, duplicate event, device-source authentication (future) |

## 5. Synthetic fixture catalogue

Use fictional fixture values only. These are logical fixture definitions, not instructions to insert into production.

### 5.1 Sites and identities

- `SYN-SITE-A`: fictional Branch A / Site A.
- `SYN-SITE-B`: fictional Branch B / Site B.
- `SYN-SITE-C`: optional third site for multi-membership cases.
- Six synthetic human test principals, one per approved role, with no relationship to real employee accounts.
- Two synthetic owner principals only if testing the approved two-account separation: separate identities, separate company email placeholders in the isolated environment, no shared session, and no privilege inheritance.
- A disabled principal, an unmapped principal, and a principal with no site membership to test deny-by-default behavior.
- Do not put real email addresses, actual usernames, production UUIDs, or password hashes in fixture files.

### 5.2 Equipment and related records

- `SYN-EQ-A-001`: Site A equipment.
- `SYN-EQ-B-001`: Site B equipment.
- `SYN-EQ-A-UNASSIGNED`: equipment without a valid assignment, for safe validation tests.
- `SYN-EQ-DANGLING`: a record with a deliberately invalid reference, only in an isolated fixture.
- `SYN-WO-A-001`: Site A work order referencing `SYN-EQ-A-001`.
- `SYN-WO-B-001`: Site B work order referencing `SYN-EQ-B-001`.
- `SYN-PM-A-001`: preventive plan referencing Site A equipment.
- `SYN-PR-A-001`: purchase request with valid equipment reference.
- `SYN-PR-DANGLING`: purchase request with an intentionally unresolved equipment reference.
- `SYN-TRANSFER-001`: transfer from Site A to Site B, with explicit lifecycle states.
- `SYN-PART-001`: spare part with synthetic stock movements.
- `SYN-INV-001`: invoice header and synthetic attachment.
- `SYN-ACC-001`: accessory assigned to Site A equipment.
- `SYN-READING-001`: synthetic reading with timestamp and unit; never represent it as a real device reading.

### 5.3 Attachments

Use tiny generated non-sensitive test files with synthetic names, for example:
- `SYN-invoice-001.txt`
- `SYN-equipment-photo-001.png`
- `SYN-workorder-proof-001.txt`

Test allowed and denied download, wrong-parent association, missing object, interrupted upload, retry, duplicate upload, and orphan cleanup. Do not use real invoices, photos, or documents.

## 6. Cross-site and role authorization test cases

For every role, execute the approved permission matrix against both Site A and Site B. Include:
- List request constrained to the principal's authorized scope.
- Direct detail request using a known synthetic record ID outside scope.
- Create request that submits a foreign site ID.
- Edit request that changes a record's site ID from A to B.
- Delete and approval attempts against an out-of-scope record.
- Export request with filters that include unauthorized site records.
- Attachment download using a guessed/known synthetic object key from another site.
- Tampered client payload that changes role, actor ID, site ID, assignee, or approval state.
- Session revoked/expired/inactive account requests.
- Two owner accounts used independently: signing into one must not inherit the other's role, session, site membership, or browser state.

Expected security property: the server/API/database denies unauthorized access even when the browser UI is bypassed or the request payload is manually altered. Exact allow/deny expectations depend on the approved policy matrix.

## 7. Workflow and failure-injection scenarios

### 7.1 Authentication and session
- Unauthenticated request to every protected collection endpoint.
- Invalid, expired, revoked, and wrong-project tokens.
- Auth subject with no application-user mapping.
- Inactive application user.
- Principal with missing or stale site membership.
- Username resolver ambiguity and unknown username.
- Concurrent sessions for the two separate owner identities.
- Logout and token refresh; verify no cached data remains accessible after logout.

### 7.2 Collection save and concurrency
- Two sessions read the same collection version; first saves; second attempts stale save.
- Simultaneous create operations with same synthetic unique key.
- Retry after network timeout where the first request may already have succeeded.
- Partial network failure while saving a multi-record collection.
- Verify no silent last-write-wins data loss.
- Verify conflict response is explicit and the client can reload/reconcile safely.

### 7.3 Invoice and attachment consistency
- Upload succeeds but invoice header save fails.
- Invoice header saves but attachment upload fails.
- Invoice header and attachment save but line-item save fails.
- Retry after ambiguous timeout.
- Wrong parent ID or cross-site attachment association.
- Missing object during download.
- Verify the system exposes recoverable state and does not silently claim full success.

### 7.4 Transfer lifecycle
- Initiate → approve/reject (if applicable) → complete/cancel.
- Failure after transfer record save but before equipment location update.
- Failure after equipment update but before transfer record state update.
- Duplicate completion request and retry.
- Source/destination site mismatch and unauthorized actor.
- Verify a single authoritative lifecycle state and reconciliable equipment location; do not infer historical transfers solely from current equipment location.

### 7.5 Import and bulk operations
- Preview and validate synthetic dataset before any write.
- Reject malformed row and unresolved references with row-level report.
- Inject failure at each collection boundary to detect partial import.
- Concurrent user edit while import preview is open.
- Stale version at commit time.
- Idempotent retry and explicit rollback rehearsal.
- Confirm no production import path is invoked during testing.

### 7.6 Export and reporting
- CSV/print/export with Arabic text, RTL, Unicode, commas, quotes, and line breaks.
- Export filtered to Site A while Site B records exist.
- Verify server-side scope filtering, not just client-side filtering.
- Verify hidden or restricted fields do not leak through export payloads.
- Large dataset pagination and memory behavior.

### 7.7 UI, accessibility, and responsive behavior
- Arabic RTL and English LTR layout.
- Desktop, tablet, and mobile viewport checks.
- Keyboard-only navigation, focus visibility, form labels, validation messages.
- Loading, empty, error, retry, and success states.
- Long Arabic names, mixed Arabic/English, numbers, dates, and right-to-left tables.
- Field technician workflow under constrained mobile viewport and unreliable network.
- Preserve all existing fields, links, and workflows identified in the feature inventory.

## 8. Test execution matrix and evidence

Each case must have a unique ID and record:
- Requirement/policy reference.
- Role and synthetic principal.
- Site membership and target record site.
- Action and API endpoint.
- Expected decision (allow/deny) from approved policy.
- Actual HTTP/API result and visible UI result.
- Database/storage postcondition in isolated environment.
- Build commit and environment identifiers.
- Evidence link with secrets redacted.
- Pass/fail/blocked status and defect reference.

Suggested ID namespaces:
- `AUTH-###`, `ROLE-###`, `SITE-###`, `COLL-###`, `CONC-###`, `INV-###`, `TRF-###`, `IMP-###`, `EXP-###`, `UI-###`, `REC-###`.

A test must be marked **BLOCKED**, not passed, when:
- The expected permission has not been approved.
- The test environment is not proven isolated and schema-compatible.
- The deployed artifact/build provenance is unknown.
- The test depends on an unavailable frontend source/build pipeline.
- The only evidence is a hidden/disabled UI control without server-side enforcement.

## 9. Exit criteria before any production remediation

1. Approved six-role permission matrix, including action and site scope.
2. Verified identity mapping and separate owner account behavior.
3. Isolated test environment matching the relevant legacy application data contract.
4. Reproducible frontend source/build provenance or a documented safe replacement plan.
5. API authentication and authorization tests pass at server boundary.
6. Cross-site direct-ID and export/attachment tests pass.
7. Concurrency, transfer, invoice, and import failure-injection tests pass with evidence.
8. Regression coverage confirms all 12 collections and preserved workflows.
9. Backup/restore capability and rollback procedure are independently verified before sensitive production changes.
10. Explicit approval for each production change, with a staged rollout and post-deploy validation plan.

## 10. Current status and dependencies

- **Confirmed:** The live application currently loads 12 legacy collections before login and uses a legacy collection save model; current frontend/API auth integration is not established by the inspected branch source.
- **Confirmed:** The inspected test Supabase project is empty and normalized; it does not reproduce the production legacy collection model.
- **Confirmed:** The six approved role names are the target business roles; the currently observed production catalogue is not aligned.
- **Unresolved:** Exact action permissions and scope for each approved role.
- **Unresolved:** Actual deployed Netlify artifact/settings and runtime behavior.
- **Unresolved:** A safe, representative staging strategy and reproducible frontend build source.
- **Not performed:** No fixtures inserted, no browser tests executed, no SQL or application changes, no Auth/role/site membership changes, no deployment, and no production data mutation.

## 11. Related evidence

- `docs/audits/2026-12-07/PRODUCTION_ROLE_CATALOGUE_AND_USER_ROLE_DRIFT_REVIEW_2026-12-07.md`
- `docs/audits/2026-12-07/PRODUCTION_CREDENTIAL_EXPOSURE_AND_CLIENT_AUTH_AUDIT_2026-12-07.md`
- `docs/audits/2026-12-07/LIVE_COLLECTION_API_TRANSFER_INTEGRATION_BOUNDARY_REVIEW_2026-12-07.md`
- `docs/audits/2026-12-07/LIVE_SAVE_CONCURRENCY_AND_INVOICE_IMAGE_CONSISTENCY_AUDIT_2026-12-07.md`
- `docs/audits/2026-12-07/TRANSFER_LIFECYCLE_EVENT_CHRONOLOGY_HARDENING_2026-12-07.md`
- `docs/audits/2026-12-07/HISTORICAL_TO_CURRENT_FRONTEND_FEATURE_INVENTORY_2026-12-07.md`
- `docs/architecture/2026-12-07/CONTROLLED_AUTHENTICATION_MIGRATION_ARCHITECTURE_2026-12-07.md`
