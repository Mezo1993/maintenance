# Claude Snapshot Cross-Check — 2026-12-07

## Purpose and evidence boundary

This note consolidates the read-only Claude report supplied on 2026-12-07 with the current GitHub remediation-branch and main-branch metadata available at review time.

The Claude inspection was based on a user-provided archive dated 2026-11-25, reported as matching commit `9c3474464d6b3394dcf58acf3668ab01a6eac694`. It did not inspect the user's live local working directory at `/Users/mezo/Downloads/maintenance-main`. Its reconstructed JSX line numbers refer to a temporary Claude-generated file, not repository source. Treat all Claude code findings as snapshot-specific until revalidated against the current branch and live deployment.

No production database, Auth, RLS, grants, Netlify configuration, or deployment was changed by this review.

## High-severity findings from the supplied snapshot

The Claude report describes the following behavior in the 2026-11-25 snapshot:

1. User records, including password fields, were loaded into the browser before login; login compared credentials client-side.
2. A default administrator account was inserted by a fallback path when loading failed or returned an empty user list.
3. Full-data export included user password fields.
4. Activity log events lacked reliable site/resource linkage, before/after values, reason, and session correlation; writes swallowed errors and could overwrite the full local array.
5. Technician assignment fields/workflows were absent from the inspected work-order UI.
6. Reopening a work order removed the previous `closed_at` value rather than preserving a separate closure cycle.
7. Admin and maintenance-manager UI visibility appeared nearly equivalent, with broad site visibility implemented in the browser.
8. A delete control disappeared from one table in the later bundle; the affected table and intent were not established.

These are serious findings, but the report itself explicitly limits the inspected local archive to the 2026-11-25 baseline. They are not proof that each exact behavior remains in the current branch or deployed production bundle.

## Cross-check against current remediation evidence

The supplied Claude report independently reinforces already documented architectural blockers:

- The live Netlify data handler remains disconnected from `auth-boundary.js` and `authorization-policy.js`.
- The current handler still uses whole-collection reads/writes and does not establish a trusted authenticated principal, role, site membership, or per-record authorization.
- Client-side visibility and role checks cannot provide a security boundary.
- Activity logging and technician assignment need server-trusted identity and persisted relationship data.
- Existing policy-helper tests do not prove that the deployed API enforces those policies.

See the current-branch review:
- `docs/audits/2026-12-07/AUTHORIZATION_INTEGRATION_GAP_REVIEW_2026-12-07.md`
- `docs/audits/2026-12-07/FRONTEND_DELIVERY_AND_RUNTIME_BOUNDARY_REVIEW_2026-12-07.md`
- `docs/audits/2026-12-07/ROLE_POLICY_ACCEPTANCE_GAP_REVIEW_2026-12-07.md`

## Current GitHub branch comparison

Read-only comparison performed after receiving the Claude report:

- `main` head: `6dde3bd16bcce35081a0251b12190bb14c7bccf6`
- `maintenance/security-remediation-2026-12-06` head: `0fc9afce74176dc2ee3ff85e5800d892fb23e0c8`
- Merge base: `9c3474464d6b3394dcf58acf3668ab01a6eac694`
- Branch is 294 commits ahead of the merge base.
- `main` is one commit ahead of the remediation branch.
- The only file in that main-only commit is `docs/audits/2026-12-07/SECURITY_DEFINER_EVENT_TRIGGER_REVALIDATION_2026-12-07.md` (48 added lines). No application-code change was reported in that main-only commit.

This does not justify an automatic merge or rebase. Keep the remediation PR in Draft and do not merge/deploy until production release gates are met.

## Required revalidation before implementation

1. Reinspect the latest `app.js` and its actual deployed counterpart to determine whether any user/password fields still reach the browser. Do not infer safety merely from removing password fields from exports.
2. Trace the actual login/session path end-to-end. A secure outcome requires server-verified Supabase Auth tokens and a trusted mapping to existing application users and site memberships; no client-side password comparison or embedded fallback account.
3. Confirm that no credentials, password hashes, or password-equivalent secrets are returned by API responses, exports, backups, logs, or browser state.
4. Replace client-generated activity events with server-authored audit events that retain actor, action, resource, site, timestamp, reason, and relevant before/after state. Preserve append-only history and define concurrency behavior.
5. Define technician assignment as a persisted, server-verified relationship with a complete assignment/reassignment history.
6. Preserve work-order closure history as immutable cycles/events; reopening must create a new cycle and must not erase prior closure evidence.
7. Identify the table affected by the removed delete control and verify whether this is intentional and compatible with retention/business rules.
8. Revalidate all snapshot-specific findings against the latest branch and deployed bundle before making code changes.

## Safety and release decision

- No production data or schema changes authorized or performed.
- No Auth, RLS, grants, role, or site-membership changes authorized or performed.
- No Netlify configuration change, merge, or deployment performed.
- Do not restore the 2026-11-25 archive wholesale. It is a historical baseline and contains legacy behavior.
- Production remains **NOT READY** for merge/deployment until the existing release gates are satisfied, especially trusted authentication, record-level API authorization, concurrency-safe writes, and isolated end-to-end tests.
