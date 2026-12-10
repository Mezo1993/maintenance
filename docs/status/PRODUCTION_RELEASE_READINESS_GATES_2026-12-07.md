# Production release readiness gates — 2026-12-07

## Decision

**NOT READY for production merge or deployment.** PR #1 must remain Draft. This is a deliberate safety decision: the current production data endpoint and database privilege model do not yet provide verified user authentication and site-level authorization. Shipping only the branch's isolated helper changes would not close those gaps.

## Verified state

| Area | Evidence-backed state | Release status |
|---|---|---|
| Automated isolated tests | GitHub Actions run 47756860300: 132 passed, 0 failed; browser bundle syntax check passed | Pass for tested code only |
| Production Supabase health | Last revalidation: ACTIVE_HEALTHY | Informational, not security approval |
| Production data preservation | Latest aggregate snapshot documented; live records remain in legacy app_storage arrays | Migration gate open |
| Production RLS | 14/14 public tables RLS disabled; no policies | Blocker |
| Production grants | anon and authenticated hold broad table privileges including write/truncate-related privileges | Blocker |
| Authentication | Existing browser-side legacy login; no verified mapping from current accounts to Supabase Auth subjects in prior inventory | Blocker |
| Site authorization | Current endpoint returns complete collections; no trusted actor or per-record site authorization | Blocker |
| Concurrency | Whole-array writes lack server-side compare-and-swap and idempotency | Blocker |
| Site reconciliation | Purchase requests 10/24, spare parts 45/97, invoice headers 25/51, user assignments 6/9 non-exact; transfer source missing 2/5 | Blocker for scoped rollout |
| Activity log | 109/109 inspected rows have no site/resource relationship | Restricted global handling required |
| Test environment | Prior inventory: RLS enabled but no policies/grants and zero rows; not app-ready | Blocker for end-to-end proof |
| Frontend provenance | Exact source revision/build chain and deployed commit remain unverified | Blocker for safe reproducible release |
| Netlify preview | Preview check succeeded, but its backend/API target has not been verified; preview was not opened | Blocker for preview validation |
| Backup restore | Backup artifact existence has been observed previously; a recent full restore test proving recoverability and post-backup write reconciliation is not established here | Blocker for sensitive changes |

## Mandatory gates before production changes

### Gate 1 — Recoverability and change control
- Identify a recent production backup and verify its integrity.
- Perform a restore test in an isolated project without replacing production.
- Prove how writes made after the backup point will be preserved/reconciled.
- Define rollback and forward-recovery procedures for each change.
- Obtain explicit approval for the exact operation and scope.

### Gate 2 — Identity and membership
- Inventory all existing application accounts without exposing password material.
- Establish verified account ownership/recovery and one-to-one Auth identity mapping.
- Define explicit site memberships for the six approved roles.
- Require independent confirmation for ambiguous legacy site values.
- Do not change roles or memberships during account migration without specific approval.

### Gate 3 — API authorization and data integrity
- Replace whole-collection access with a backward-compatible record-level API.
- Resolve actor identity from a verified session/token, never request-body claims.
- Authorize every record read and every changed record write using trusted persisted relationships.
- Validate transfer transitions against both source and destination scopes.
- Enforce optimistic concurrency/atomic writes and idempotency on the server.
- Bound request size and validate collection-specific schemas.
- Preserve current image access only through ownership of the parent invoice/part record.
- Keep all helpers disconnected until an isolated integration implementation proves these properties.

### Gate 4 — Site and record reconciliation
- Revalidate aggregate counts immediately before reconciliation.
- Complete evidence-backed review for every unresolved category.
- Require canonical immutable site IDs, independent reviewer/approver, unchanged-source preconditions, and auditable decisions.
- Keep unresolved/conflicting records in an explicit restricted exception process; do not guess, delete, or silently hide them.
- Preserve the global restricted classification for activity log until event-resource relationships are reliable.

### Gate 5 — Isolated end-to-end validation
- Prepare a non-production environment with representative synthetic data and the intended Auth, RLS policies, grants, and storage rules.
- Test all six roles, multiple sites, cross-site denials, work-order lifecycle, transfers, invoices/images, purchase requests, spare parts, and audit access.
- Test simultaneous edits, stale writes, retries, duplicate submissions, large/malformed payloads, and recovery.
- Demonstrate no data loss, duplication, or privilege escalation.
- Test frontend behavior against the isolated backend, not production.

### Gate 6 — Reproducible frontend and deployment
- Recover or reconstruct the exact maintainable source corresponding to the shipped browser bundle.
- Establish pinned dependencies, build command, source maps/artifact provenance, and repeatable output.
- Verify Netlify production site settings, base directory, environment variables, deployed commit, and preview backend target.
- Review the complete PR diff and CI on its exact head.
- Obtain explicit approval before marking PR ready, merging, changing Netlify settings, or deploying.
- After approved release, verify production health, data aggregates, auth behavior, site isolation, and rollback readiness.

## Explicitly prohibited shortcuts

- Blanket enabling RLS or revoking broad grants without tested policies and a coordinated release.
- Replacing legacy app_storage data with empty or partially populated normalized tables.
- Bulk or fuzzy mapping of display names to site IDs.
- Disabling legacy login before every account has a verified migration path.
- Opening a preview whose API target might be production.
- Merging PR #1 or deploying solely because unit tests pass.
- Claiming production security based on disconnected pure helpers or browser-only filtering.

## Current branch and CI

- Repository: `Mezo1993/maintenance`
- Remediation branch: `maintenance/security-remediation-2026-12-06`
- PR #1: open and Draft at last verification.
- Latest code test evidence in this work sequence: commit `9ca5e00b041b2c56c1d7c2af38dbd10ce540251d`, run `47756860300`, 132 passed, 0 failed.
- Later commits in this sequence update documentation only.
- No production data, schema, RLS, grants, Auth identities, memberships, Netlify configuration, merge, or deployment was changed.

## Completion definition

The project is not production-ready until every mandatory gate above has objective evidence and an approved release decision. The 132 passing tests are a meaningful unit-test milestone, not a substitute for end-to-end security, recovery, and production validation.
