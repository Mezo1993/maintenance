# Authenticated API Contract and Safe Transition Design — 2026-12-07

**Status:** Design/review only. Not implemented. Not approved for production execution.  
**Target branch:** `maintenance/security-remediation-2026-12-06`

## 1. Why this document is needed

The current live Netlify function `maintenance-site/netlify/functions/data.js` is still an unauthenticated generic collection proxy:

- GET accepts an allowlisted collection key and returns its entire JSON value.
- POST accepts an allowlisted key and an array, then upserts the entire array.
- The handler does not call `authenticateRequest` or `authorize`.
- It does not derive a trusted actor, role, or site membership.
- It does not enforce per-record authorization, schema-specific validation, a request-size limit, or a concurrency precondition.
- CORS allows all origins and does not list the Authorization header.
- The `app_storage` representation stores multiple sites' records together in one JSON array per key. A database row policy on `key` cannot isolate records inside that array.

The helper modules are useful design references, but they are not active protections. Adding a single role check around the current whole-array GET/POST would still expose or overwrite records outside the caller's scope.

## 2. Non-negotiable transition constraints

1. Preserve the existing `app_storage` data and all new writes made during the transition.
2. Do not replace live collections with currently empty normalized tables.
3. Do not return the full `users` collection to an unauthenticated browser. Never return password hashes, plaintext passwords, reset tokens, or equivalent secrets from any user API.
4. Do not accept `userId`, `role`, `siteIds`, `assignedToUserId`, `site_id`, or approval identity from the request body as proof of authorization.
5. Do not turn on production RLS or revoke grants as a standalone emergency action; the existing app and policies are not ready for that.
6. Do not perform production DDL, DML, Auth provisioning, role/site changes, secret changes, merge, or deployment without separate explicit approval.
7. Every new path must support rollback without restoring an old database snapshot over newer live data.

## 3. Target request pipeline

Every protected API request must follow this order:

1. **Method and route validation:** accept only explicitly registered routes and methods.
2. **Authentication:** require `Authorization: Bearer <access_token>`; verify the token with Supabase Auth server-side (for example, `auth.getUser(token)`). Never decode a JWT locally and trust its payload.
3. **Principal resolution:** map the verified Auth subject to exactly one existing application user through an immutable mapping; verify active status and canonical role. Load current site memberships from trusted server-side records.
4. **Input validation:** validate content type, byte size, JSON structure, allowed fields, types, lengths, enum values, and cross-field constraints.
5. **Resource resolution:** load the target record and resolve its site from trusted relationships. Never trust a caller-supplied site as the source of truth.
6. **Authorization:** evaluate the exact action against the six-role policy and the resolved resource scope. For cross-site operations, require authorization for every involved site.
7. **Concurrency and idempotency:** require a version/ETag or equivalent precondition; reject stale writes. Use idempotency keys for retryable create operations.
8. **Mutation:** perform a narrow record-level operation, not a client-submitted replacement of a whole collection.
9. **Audit:** append a server-authored event in the same transaction as the business mutation where possible. If atomic audit persistence is unavailable, fail safely or use a durable outbox pattern; never silently swallow audit failures.
10. **Response minimization:** return only fields required by the caller's permitted view; never return secrets or unrestricted collections.

A failure at any stage must deny the operation without partially mutating business data.

## 4. Proposed API surface (logical contract, not deployed routes)

| Resource | Read contract | Write contract | Authorization source |
|---|---|---|---|
| Session / current user | Return minimal profile, canonical role, authorized site list, session status | Auth-provider sign-in/reset only; no client password comparison | Verified Auth subject → existing user mapping |
| Sites | Return only sites the principal may see; system-admin oversight view is explicitly separate | Site master-data administration only through separately approved action | Trusted membership and admin policy |
| Equipment | Paginated, filtered records in authorized sites | Create/update/archive one equipment record; preserve immutable asset ID/barcode and history | Equipment's stored site |
| Work orders | Read by authorized site; technician reads only assigned work orders | Narrow actions: open, assign, execute/update, close, reopen; not generic arbitrary field replacement | Site via linked equipment + persisted assignment + role/action |
| PM plans | Read plans for authorized equipment/sites | Define, approve, distribute, execute, schedule/track as separate actions | Linked equipment site and workflow role |
| Spare parts / inventory | Site-scoped stock and item views | Request, receive, use, count, approve adjustment as distinct commands | Part's site; linked work order where applicable |
| Purchase requests | Read only authorized requests | Create, technical review, justify, track, approve as distinct actions | Requesting user, part/site relationship, role |
| Transfers | Read only when authorized for source/destination scope | Request, coordinate, evidence, approve, handover, receive; location changes only after receipt | Both source and destination site memberships; manager final approval |
| Invoices | Site-scoped invoice metadata; attachments through authorized short-lived access | Create/update a single invoice with linked attachment references; atomicity/idempotency required | Invoice site and linked equipment |
| Activity log | Site/resource-linked operational history; separate global security audit | No client write endpoint; server appends immutable events | Event actor and resolved resource/site |
| Users | Minimal profile fields only; no password material | Dedicated account-management actions; role/security operations separate and admin-only | Verified actor, target user's scope, approved role matrix |
| Readings / devices | Future design only | Not in current implementation scope | Separate device identity and ingestion authorization |

The table is a target contract. It does not claim that these routes currently exist.

## 5. Current collection-to-resource resolution rules

The current JSON-array storage requires server-side resolution before any record is returned or changed:

- `equipment`: resolve from the equipment record's own canonical `site_id`.
- `workorders`: resolve via its linked `equipment_id` to the canonical equipment site; only use a work-order `site_id` as a fallback after validating it against the linked equipment. Orphaned work orders must fail closed for scoped access and enter a reconciliation queue; do not infer a site.
- `pmplans`: resolve via linked equipment.
- `spareparts`: resolve from the part's own site reference, but the production audit found unresolved site references for a subset. Those records must be quarantined from ordinary site-scoped access until individually reconciled; do not auto-map display names.
- `purchaserequests`: resolve through a validated equipment/part/requester relationship. The production audit found missing or dangling references in a subset; unresolved requests must fail closed for scoped access.
- `invoices`: validate the invoice site against all linked equipment sites; existing verified relationships may be read only within that scope. Unresolved site references remain restricted.
- `transfers`: authorize against both source and destination sites. Missing source scope or unclear lifecycle state must not be treated as completed or approved.
- `activitylog`: current event shape lacks dependable resource/site references. Keep it restricted until a server-authored event model and reliable historical linkage exist.
- `users`: never expose the collection wholesale. Return only a minimal self-profile or separately authorized user-directory projection.
- `sites`: site directory access must be explicitly scoped; system-admin global oversight is a separate read permission, not a global operational write grant.
- `accessories` and `readings`: empty at the last metadata check; do not infer that they are safe to activate or create new device functionality without a separate design and approval.

These are access-resolution rules, not instructions to modify or backfill production records.

## 6. Critical storage/concurrency blocker

The current `app_storage` table has a single JSONB value per collection key and an `updated_at` timestamp. The existing API replaces the complete array. This creates several problems:

- Two users editing different records in the same collection can overwrite each other's changes.
- A stale client can replace newer values even if its own edited record is valid.
- Per-record site filtering cannot be enforced by RLS while multiple sites remain inside one JSON array.
- Audit events stored as another client-written array can be lost or forged.

A secure API cannot be completed by adding only a bearer-token check to the existing handler.

Before any production mutation, choose and test one of these approaches in an isolated environment:

**Option A — Transactional compatibility layer:** keep the existing JSON representation temporarily, but implement server-side record-level commands in a transactional database function or equivalent transaction-capable service. It must lock/version the collection, validate the current record and related records, apply only the requested change, append audit evidence atomically, and return the new version. This still has a collection-level contention bottleneck and is an interim bridge, not the final scalable design.

**Option B — Site-aware record store:** design a staged, lossless migration to normalized/site-aware rows with stable IDs, explicit memberships, foreign keys, and tested RLS. Maintain a compatibility adapter or dual-read/controlled-write period so existing clients and concurrent writes are reconciled. Do not dual-write casually; define one authoritative writer and reconciliation guarantees first.

No choice should be made for production until workload, backup/restore, migration delta capture, rollback, and end-to-end tests are demonstrated.

## 7. Required endpoint authorization matrix

For every concrete route/command, create a reviewed mapping with these columns before implementation:

- HTTP method + route / command name
- collection or table touched
- action constant from `authorization-policy.js`
- required role(s)
- target resource ID
- trusted site-resolution path
- whether one site or multiple sites are involved
- technician assignment check (if applicable)
- permitted fields for this action
- immutable fields
- related records that must be validated
- concurrency/version requirement
- idempotency requirement
- audit event type and required before/after evidence
- response projection
- negative tests (unauthenticated, wrong role, wrong site, forged claims, stale version, missing relation)

A route must not ship if any of these are undefined.

## 8. Identity transition without lockout

1. Verify backup completeness and restore to an isolated project, including separately stored images/attachments.
2. Inventory existing application users using privacy-safe metadata and verify the actual password storage format only in a controlled, secret-safe manner. Do not export password material.
3. Establish a stable Auth-subject-to-existing-user mapping. Do not use display name or mutable username as the immutable key.
4. Provision a small test cohort in the isolated project and verify sign-in, refresh, sign-out, disabled-account behavior, and account recovery.
5. Test the API using real short-lived Auth sessions for all six roles and representative site memberships.
6. Keep legacy sign-in available until every existing account has a verified replacement path and a tested rollback. Do not leave a client-side password comparison fallback active after the secure path is enabled.
7. Cut over one controlled cohort only after approval, with monitoring and a reconciliation log. Do not bulk-disable accounts.

No Auth users or mappings are created by this design.

## 9. Required acceptance tests before production approval

### Authentication
- No token, invalid signature, expired token, wrong issuer/audience, revoked session → 401.
- Valid Auth identity without mapping, inactive app user, unknown role, duplicate mapping → deny.
- Client-supplied identity, role, site IDs, or assignment cannot elevate access.
- User-list responses and exports never contain password fields or hashes.
- No default/fallback account is created on API or browser load failure.

### Site and record authorization
- Each approved role tested for each operation, including explicit denials.
- Cross-site reads and writes denied unless the action explicitly requires both sites and the actor is authorized for both.
- Site resolution is derived from stored relationships, not request fields.
- Unresolved legacy records are denied to ordinary scoped endpoints without changing their stored values.
- Technician access requires a trusted persisted assignment; reassignment is separately authorized and audited.

### Data integrity
- Concurrent edits to different records cannot erase each other.
- Stale versions are rejected with a conflict response.
- Retried create commands cannot duplicate invoices, requests, transfers, or audit events.
- A business mutation and its audit record commit atomically or through a proven durable outbox.
- Work-order reopen preserves prior closure evidence and creates a new cycle.
- Transfers update equipment location only after the required destination receipt.

### Compatibility and operations
- Existing Arabic text, identifiers, barcodes, timestamps, attachments, and relationships survive round-trip tests.
- Existing image key formats remain available only to authorized principals.
- Test both browser and mobile/tablet layouts against the authenticated API.
- Verify deployed Netlify function identity/version and actual response behavior in an isolated environment.
- Confirm rollback does not restore an older snapshot over newer production writes.

## 10. Release gates and current decision

The following are blockers, not optional enhancements:

1. Trusted Supabase Auth identity and existing-user mapping.
2. Real handler integration with the auth boundary.
3. Per-record authorization and trusted site/assignment resolution.
4. Concurrency-safe narrow writes and durable audit events.
5. A compatibility/migration strategy for the JSON-array storage model.
6. Six-role end-to-end tests against the actual API in an isolated environment.
7. Verified restorable backups covering database and attachments.
8. A separately approved, monitored production rollout plan.

**Decision: NOT READY for production merge/deployment.** Keep PR #1 Draft. No code integration, schema changes, production writes, Auth changes, grants/RLS changes, merge, or deployment were performed as part of this design review.
