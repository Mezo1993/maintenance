# Maintenance project remediation status — 2026-12-06

## Executive status

**Overall project status: NOT READY FOR PRODUCTION RELEASE.**

The remediation branch contains read-only audit reports, design references, isolated pure-policy helpers, and automated tests. It does not yet provide a secure, integrated production application. The live production database and deployment were not changed.

## Current GitHub state

- Repository: `Mezo1993/maintenance`
- Branch: `maintenance/security-remediation-2026-12-06`
- Pull request: [#1](https://github.com/Mezo1993/maintenance/pull/1)
- Current recorded head at this status document: `209cb5fefd50dbd3b8b09653ae3198ab27d38af1`
- PR state at review: open, Draft, unmerged.
- Latest observed CI: [47690832513](https://github.com/Mezo1993/maintenance/actions/runs/47690832513), successful.
- Successful checks: `node --check maintenance-site/app.js`; isolated data-function and policy test suite.
- The test suite does not prove production authentication, authorization, RLS, transactional concurrency, or UI behavior.

## Changes present in the branch

1. Removed the hardcoded fallback administrator path from the shipped browser bundle.
2. Added a strict collection-key allowlist and validation of legacy invoice/spare-part image-key formats in both identical Netlify function copies.
3. Added isolated Node tests and a GitHub Actions workflow.
4. Added pure authorization policy and authentication-boundary helpers with tests. These are not wired to the live endpoint.
5. Added pure work-order close/reopen-cycle, transfer lifecycle, and versioned-write decision helpers with tests. These are not wired to production data operations.
6. Added CSV formula neutralization, removed the generic table's permanent-delete control, and sanitized password fields from the clipboard user export.
7. Added role/workflow, data migration, RLS, concurrency, attachments, UI, source recovery, deployment, telemetry, and audit design documents.
8. Added a static invoice/image write-path audit and corrected the technician spare-part-use policy helper so use requires a matching trusted work-order assignment as well as site scope.

## Confirmed blockers

### P0 — Identity and endpoint authorization

- Browser login still compares username/password in the client.
- The current data endpoint still accepts GET/POST without validating a Supabase Auth bearer token.
- The endpoint still exposes the `users` collection to unauthenticated reads through its current design.
- Trusted identity and site membership resolution are not configured.
- `auth-boundary.js` and `authorization-policy.js` are not imported by the live data handler.
- Production RLS and grants require a fresh read-only revalidation before any remediation; earlier inspection found RLS disabled on all 14 public tables and broad anon/authenticated table privileges.
- The production Auth-to-legacy-user mapping has not been established.

**Consequence:** Do not treat helper tests or the collection allowlist as a secure API. Do not deploy an authentication cutover until account recovery, verified subject mapping, server-side authorization, site membership, and RLS policies are rehearsed safely.

### P0 — Data integrity and concurrent writes

- Current collections are whole-array replacements.
- Pre-save read/check and POST are separate operations; a time-of-check/time-of-use race remains.
- Post-save verification checks array length, not a content digest.
- The pure versioned-write helper does not provide database locks, transactions, atomic compare-and-swap, or idempotency persistence.
- Invoice image, invoice collection, and spare-parts collection writes are separate operations; partial completion and duplicate retry risks remain.

**Consequence:** Do not wire version metadata into the current endpoint as if it were atomic. A transactional server-side write primitive and stable operation IDs are required.

### P0 — Reproducible application source/build

- The browser application is currently a minified bundle.
- A reproducible source/build pipeline and source-map/build parity are not established.
- Historical readable JSX is not safe to restore blindly; it contains legacy behavior absent from the shipped bundle.
- Direct edits to minified `app.js` are prohibited until source recovery and parity gates pass.

**Consequence:** No major role/UI redesign or auth cutover should be made by patching the bundle.

### P1 — Role model and operational workflows

- The current browser role map still differs from the six approved exact role names.
- The supervisor role is missing from that UI mapping.
- The current UI has known user-management role-editing and plaintext password-field display issues.
- The isolated authorization helper is not yet connected to server requests.
- Work-order closure, reopen cycles, transfer approval/receipt, inventory movement, and PM execution are not yet enforced in the live application.

### P1 — Attachments and recoverability

- Separate invoice/spare-part image keys are not included in the existing clipboard collection export.
- Existing image references have not been reconciled against every image key with byte-level SHA-256 verification.
- A complete restorable backup including image payloads and audit evidence has not been proven.
- No automatic orphan deletion is permitted.

### P1 — Environment and release process

- Actual Netlify base directory, build command, environment variables, deploy contexts, and deployed commit need fresh verification.
- The test Supabase project is not currently an established end-to-end application environment.
- No isolated production-equivalent restore/cutover rehearsal has been approved and completed.
- PR #1 must remain Draft until the blockers above are addressed and the owner explicitly approves the release plan.

## Required order to reach a safe release

1. Reconfirm backup/restore capability and current production inventory without changing production.
2. Recover readable application source and reproducible build; prove source/bundle behavioral parity.
3. Resolve six-role mapping and legacy account-to-site memberships without changing live users.
4. Establish a verified Supabase Auth identity mapping and account recovery process in an isolated environment.
5. Implement server-side identity verification, authorization, site scoping, and negative tests.
6. Design and rehearse least-privilege RLS/grants for the actual normalized model; do not enable RLS blindly on the legacy table.
7. Implement atomic, versioned, idempotent writes and audit capture in an isolated environment.
8. Implement transactional invoice/parts/attachment workflow and byte-level image reconciliation.
9. Complete role-by-role UI and workflow tests using synthetic data.
10. Perform an online migration rehearsal with change catch-up, parity, and rollback that preserves writes made during cutover.
11. Obtain explicit approval for each production schema/security/data cutover and impactful deployment.
12. Deploy gradually, verify data integrity and real user workflows, and retain rollback/reconciliation evidence.

## Explicitly not done

- No production SQL or database mutation.
- No DROP, TRUNCATE, bulk DELETE, reset, or replacement of existing data.
- No production RLS, GRANT, REVOKE, Auth, Storage, Edge Function, or schema changes.
- No user, role, permission, or site-membership reassignment.
- No Netlify production configuration or deployment change.
- No PR merge.
- No direct patch to the minified browser application.
- No claim that the production application is fixed or secure.

## Ownership and approvals still required

The remaining gates are not safely resolvable by autonomous code changes alone. They require verified environment/source information and explicit owner decisions for production security, identity migration, data cutover, and deployment. Approval of design documents or a Draft PR is not approval to perform those operations.
