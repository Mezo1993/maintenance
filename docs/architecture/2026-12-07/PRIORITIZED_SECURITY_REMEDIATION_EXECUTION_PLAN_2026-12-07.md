# Prioritized security remediation execution plan — 2026-12-07

## Status and authority

**Status:** implementation-ready planning artifact; no runtime or production change authorized.
**System:** live production; preserve every existing and concurrently created record.
**Branch:** `maintenance/security-remediation-2026-12-06`.
**Owner identity decision already recorded:** the owner will use two separate company email addresses and two independent accounts (system administrator and maintenance engineer). Other employees retain one individual account each. Actual addresses have not been collected or stored.

This plan sequences remediation from confirmed evidence. It does not authorize SQL, migrations, Auth account creation, RLS/GRANT/REVOKE changes, role/site reassignment, Netlify configuration, merge, or deployment.

## Priority summary

| Priority | Workstream | Why it comes first | Production effect now |
|---|---|---|---|
| P0 | Confirm deployed artifact and exposure boundary | Repository source is not proof of deployed behavior | None; read-only evidence |
| P0 | Restoreable backup and rollback proof | Required before sensitive changes | None; evidence only |
| P0 | Isolated legacy-compatible test environment | Existing normalized test project does not mirror live JSON storage | Synthetic data only |
| P1 | Recover frontend source/build provenance | Current frontend is a minified artifact without a proven build chain | Branch-only source archaeology |
| P1 | Identity and account mapping | Browser currently compares credentials; Auth identity mapping is absent | Synthetic accounts only |
| P1 | Six-role and site membership reconciliation | Legacy role labels and site assignments are inconsistent | No account/assignment changes |
| P1 | Authenticated narrow API and concurrency contract | Current handler exposes whole-collection GET/POST without trusted authorization | Isolated implementation only |
| P2 | Table-by-table RLS and grants | Production has 14 public tables with RLS disabled and anon/authenticated SELECT | Design and isolated tests only |
| P2 | Browser migration and feature parity | Prevent breaking existing workflows and mobile/RTL UI | Isolated environment only |
| P3 | Pilot, staged rollout and post-deploy verification | Control operational risk | Only after separate explicit approval |

## Gate 0 — establish the actual production boundary

### Required evidence
1. Identify the exact deployed Netlify site, deploy context, published commit, function artifact, environment-variable names (never values), and deployment timestamp.
2. Compare deployed browser bundle and function with the candidate Git commit using hashes.
3. Confirm Supabase project's Data API exposure settings and the effective public-schema grants using metadata-only inspection.
4. Review bounded, redacted logs for access to `app_storage` and the `users` collection. Do not retrieve credential values, request bodies, tokens, or personal identifiers.
5. Verify whether the public Data API, Netlify function, or both are reachable paths; distinguish configuration evidence from tested exposure.

### Acceptance
- Deployed commit and artifact hashes are known.
- Each public data path is documented.
- Any mismatch between deployed artifact and repository is explained.
- No write probes or credential-bearing response capture.

### Stop conditions
Unknown deployment ownership, unavailable audit logs, unexplained artifact mismatch, or evidence of active unauthorized access triggers escalation and containment planning; do not improvise production changes.

## Gate 1 — backup and recovery readiness

1. Identify the backup mechanism and most recent completed backup timestamp.
2. Confirm coverage of all relevant data domains, Storage objects, Auth identities, configuration and function artifacts as applicable.
3. Obtain evidence of a successful restore into an isolated project, not production.
4. Reconcile restored record counts and representative relationships against a consistent snapshot; account for live writes occurring after the backup.
5. Define a forward-recovery method for changes made after the backup. Never restore a stale snapshot over live production.
6. Document rollback owner, decision authority, expected recovery time, and exact stop/rollback triggers.

**Gate:** no production schema, permissions, Auth, or deployment change until restore is demonstrated and the owner explicitly approves the specific operation.

## Gate 2 — isolated environment compatible with legacy data

The current normalized test project is not a drop-in staging environment: its schema differs from production's `app_storage` collection model and its tables are empty.

Required approach:
- Build a dedicated isolated test project or isolated local stack with synthetic data shaped like all 12 legacy collections.
- Do not copy production credentials, personal data, invoice images, or secrets into test.
- Generate synthetic fixtures covering every observed relationship pattern, unknown fields, Arabic text, nulls, missing references, month-end dates, and historical records.
- Test round-trip serialization for every collection and image-key compatibility.
- Preserve all unknown fields and stable legacy IDs.
- Include concurrent writer simulations and partial failure injection.
- Keep test data clearly synthetic and non-deliverable to production.

**Gate:** all 12 collection adapters pass round-trip and compatibility tests; no production credentials are configured in the test environment.

## Gate 3 — recover frontend source and reproducible build

1. Search owner-controlled archives, local VS Code workspaces, historical branches and commits for the source and lockfile corresponding to the shipped bundle.
2. Record evidence for React/runtime versions, bundler and dependency versions.
3. Rebuild in an isolated checkout with pinned dependencies and no production secrets.
4. If exact source cannot be recovered, reconstruct a readable source tree in a separate branch and label inferred behavior.
5. Demonstrate feature parity for login, all 12 collections, images, invoice/parts flows, transfers, work orders, PM, reporting, Arabic RTL, English, mobile and tablet.
6. Add reproducible build CI only after source/build provenance is established.

Do not replace the current bundle with historical JSX or a guessed reconstruction.

## Gate 4 — identity and six-role mapping

### Identity rules
- Keep each existing legacy application user ID stable.
- Use a private, trusted mapping from Auth subject UUID to exactly one existing application user ID.
- Owner's system administrator and maintenance engineer identities remain two separate Auth accounts using two separate company email addresses.
- Every other employee has one account only.
- Never use synthetic email aliases or derive authorization from user-editable metadata.
- Resolve active status, role and site memberships server-side.

### Reconciliation work
- Produce a restricted mapping worksheet using opaque internal row references; do not place actual email addresses or credential values in Git.
- Resolve all legacy role aliases explicitly against the six approved roles.
- Resolve the 5 display-name-only and 1 unmatched site assignments individually. The duplicated site display name remains ambiguous until independently verified.
- Preserve original values and mapping provenance; no automatic fuzzy mapping, bulk backfill, or role reassignment.
- Test disabled accounts, duplicate Auth bindings, missing mappings and stale sessions.

**Gate:** every active account has a verified owner-approved identity, role and site scope; no account is cut over until tested recovery and rollback exist.

## Gate 5 — authenticated API and data-integrity contract

### Required server-side sequence
1. Verify bearer token with Supabase Auth trusted user lookup; do not authorize by decoding an unverified JWT.
2. Resolve Auth subject to the existing application user using a private mapping.
3. Load active state, approved role, and canonical site memberships from trusted server-side records.
4. Load the target record and derive its site, equipment, assignment and lifecycle state server-side.
5. Authorize the specific action on that resource.
6. Validate the full domain transition and referenced IDs.
7. Commit through a narrow server-side operation with transaction/atomicity where supported.
8. Use expected-version compare-and-swap and idempotency for retryable writes.
9. Return only the minimum permitted response; never return password material or full users collection.

Do not trust request JSON fields such as `role`, `user_id`, `site_id`, `assigned_to`, `approved_by`, `version`, or lifecycle state as authority.

### Compatibility constraints
- Retain the 12 legacy collection keys during transition.
- Avoid blind full-array writes, uncoordinated dual-write, and destructive migrations.
- Use canonical adapters that preserve unknown fields and legacy identifiers.
- Convert workflows with multiple HTTP requests (invoice header/images/parts, transfer plus asset location) into server-side atomic commands only after parity and failure testing.
- Treat activity history and unresolved site references conservatively; do not silently assign a site.

## Gate 6 — RLS and database privileges

Production metadata previously confirmed 14 public tables with RLS disabled and anon/authenticated SELECT grants. This is a critical configuration finding, but a blanket RLS enable or blanket revoke could break the live app.

Required isolated work:
- Inventory table, view, function and storage access paths.
- Design per-table SELECT/INSERT/UPDATE/DELETE policies from the approved role/action/site matrix.
- Test both `USING` and `WITH CHECK` for updates and prevent site reassignment.
- Test cross-site denial, unassigned resources, global audit data, image objects, and service operations.
- Review views for RLS bypass and all SECURITY DEFINER functions for ownership, search_path, ACL and side effects.
- Keep privileged functions out of exposed schemas where possible; avoid using SECURITY DEFINER as a shortcut.
- Verify policy behavior with real JWT role contexts in isolated tests.

No production RLS, grant, revoke, function ACL, or event-trigger change until each table has tested policies and an approved rollout/rollback plan.

## Gate 7 — six-role acceptance matrix

The exact approved roles are:
1. مدير النظام
2. مدير الصيانة
3. مهندس الصيانة
4. مشرف الصيانة
5. الفني
6. مسؤول الصيانة

Build a resource/action matrix for each role across equipment, work orders, PM plans, procurement, transfers, spare parts, invoices, accessories, readings, sites, users, and audit history. Include read/create/update/delete/approve/assign/close/reopen/export and global-vs-site scope. Where the business rule is not evidenced, mark it unresolved rather than inventing a permission.

Test positive and negative cases for all six roles, all site boundaries, direct API calls bypassing UI, malformed/missing scope, and stale assignments. The system administrator role must not implicitly gain operational work-order closure authority unless explicitly approved in the business matrix.

## Gate 8 — pilot and release

Before any production pilot:
- All previous gates signed off.
- Backup restore and forward-recovery proven.
- All six roles and every active account mapping reviewed.
- Integration/browser tests pass in isolated environment.
- No critical security test failures.
- Data reconciliation shows no lost/duplicated records or changed relationships.
- Rollback package and communication plan approved.
- Owner gives separate explicit approval for the exact pilot account, scope, change set, time window, and rollback trigger.

Pilot one noncritical account/site first. Do not migrate all accounts or enable all RLS policies in one untested action.

## Required verification after approved release

- Confirm deployed commit and artifact hashes.
- Verify each role can perform allowed operations and is denied forbidden operations.
- Verify cross-site access is denied at API and database layers.
- Verify login, refresh, expiry, logout, disabled account and recovery.
- Verify record counts, stable IDs, image object references, invoice totals, work-order links, transfer links and new writes made during rollout.
- Monitor API errors, authorization denials and operational support reports.
- Do not declare success until these checks pass.

## Current blockers

1. Exact deployed Netlify artifact and runtime configuration are not verified.
2. Restorable production backup and restore rehearsal are not evidenced in the current audit set.
3. No isolated environment currently mirrors the live legacy storage contract.
4. Frontend source/build provenance is unresolved.
5. No active production user is proven linked to Supabase Auth.
6. Legacy role and site assignments need individual reconciliation.
7. API helpers are not integrated with the handler.
8. Production RLS/grant remediation has not been designed and tested table-by-table.

## Change log

This plan is documentation only. No runtime code, production SQL, schema, RLS, grants, Auth users, account mappings, role/site assignments, Netlify settings, merge, or deployment were changed.
