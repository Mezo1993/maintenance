# Authentication and Site-Isolation Transition Plan
**Date:** 2026-12-08  
**Status:** Design only — no database, account, permission, or production changes authorized by this document.

## 1. Verified current-state findings

The following were verified from the current `main` application bundle and the isolated containment branch created from it:

1. The browser requests all 12 application collections at startup, before a user signs in: `users`, `equipment`, `workorders`, `pmplans`, `purchaserequests`, `transfers`, `sites`, `spareparts`, `activitylog`, `invoices`, `accessories`, and `readings`.
2. The `users` collection is retrieved through the same unauthenticated data endpoint as operational collections.
3. The login component compares `username` and `password` locally in the browser against the downloaded users array. This is not server-side authentication.
4. The browser calls `/.netlify/functions/data` without an Authorization bearer token. The function currently accepts GET and POST without verifying a user identity, role, or site scope.
5. The handler uses a publishable Supabase key. Its allowlist restricts key names, not which caller can read or write those collections. The `users` key remains on the allowlist.
6. The POST contract accepts a whole array for a collection. A valid key and array shape do not establish that each changed record is authorized or belongs to the caller's site.
7. The UI role-level map currently recognizes four names: `فني`, `مسؤول صيانة`, `مهندس صيانة`, and `مدير الصيانة`. Unrecognized roles default to level zero. The approved business model has six roles; `مدير النظام` and `مشرف الصيانة` are not represented in that map.
8. Site filtering in the browser is not a security boundary. The server currently does not derive an authorized site scope from a verified identity.
9. The previous Supabase audit found no Supabase Auth users in either inspected project. This must be rechecked immediately before any migration; it is not assumed to remain true.
10. The operational data currently resides primarily in JSON arrays in `app_storage`. Row-level security on the storage row alone cannot safely enforce per-record site isolation inside an array supplied as one JSON value.

## 2. Security objectives

- Authenticate each human user on the server using Supabase Auth.
- Never return the `users` collection or legacy password fields to an unauthenticated browser.
- Bind every authenticated identity to one existing application user record without changing that person's business role or site assignment implicitly.
- Enforce authorization on the server and in the database; UI checks are supplementary only.
- Preserve all existing records, IDs, relationships, images, and activity history.
- Keep all six approved roles exactly as defined by the business:
  1. مدير النظام
  2. مدير الصيانة
  3. مهندس الصيانة
  4. مشرف الصيانة
  5. فني
  6. مسؤول الصيانة
- Define permissions by action (read/create/update/delete/approve) and scope (company/branch/site), with a deny-by-default rule.
- Prevent lost updates when multiple users edit shared records concurrently.
- Keep production available during staged rollout and provide a tested rollback path.

## 3. Required target request flow

1. The browser signs in through Supabase Auth using the supported client flow. It receives a short-lived access token and refresh token managed by the supported SDK/session mechanism.
2. Every request to the Netlify data API sends the access token in the Authorization header.
3. The server verifies the token cryptographically against the configured Supabase project. It must not trust a user ID, role name, or site ID sent in the request body.
4. The server resolves the verified Auth subject to the existing application user identity and obtains the approved role and site scope from trusted database records.
5. The server authorizes the specific action, collection, and affected record(s). Unknown roles, missing mappings, disabled users, and ambiguous site assignments are denied.
6. Database operations run with a least-privilege design. If a privileged server key is required for a narrowly scoped operation, it remains server-side and is never sent to the browser.
7. The server returns only records and fields the caller is authorized to access.

## 4. Legacy account transition — preserve accounts, do not copy legacy passwords

- Do not bulk-copy existing `password` values into Supabase Auth or expose them to migration scripts, logs, tickets, or browser payloads.
- Do not assume legacy password values are plaintext or safely hashed. The format and strength have not been established.
- Establish a one-to-one mapping between each existing application user ID and an Auth user ID. Do not match accounts by display name alone.
- Preferred transition: create/invite Auth identities through a controlled enrollment process and require each user to set a new password through a verified recovery/enrollment channel.
- If usernames are not email addresses, decide and document the verified identity/recovery method before provisioning. Do not invent email addresses or silently transform usernames.
- Keep each user's existing role, site scope, enabled/disabled state, and business identity unchanged unless separately approved.
- Require an exception report for duplicate usernames, missing IDs, blank usernames, unknown role names, and unresolved site references. Do not auto-merge or reassign these records.
- Retain a protected mapping/audit record sufficient to trace each migrated identity to the original user record.

## 5. Six-role authorization matrix — decisions required before enforcement

The following are the six approved role names, not an assertion that the current system already implements them. For each role, the owner must approve exact permissions and scope before code or RLS enforcement:

| Role | Intended operational responsibility | Scope to verify |
|---|---|---|
| مدير النظام | System, users, settings, permissions, overall oversight | Company-wide; sensitive actions separately controlled |
| مدير الصيانة | Maintenance plans, requests, work, reports, performance | Company or assigned branches as formally approved |
| مهندس الصيانة | Technical analysis, equipment faults, engineering plans | Assigned branches/sites and equipment |
| مشرف الصيانة | Work allocation, technician follow-up, work-order verification | Assigned site(s) |
| فني | Perform assigned maintenance, inspections, readings, fault reports | Assigned work and site(s) |
| مسؤول الصيانة | Requests, records, coordination, operational administration | Assigned site(s) or branches |

No automatic permission inheritance should be inferred from the role order. Approval rights, user administration, exports, and cross-site visibility must be explicit.

## 6. Storage/API redesign requirements

The current whole-array replacement API is not sufficient for secure multi-site authorization. Before enabling authenticated production writes:

- Replace arbitrary whole-collection replacement with narrowly defined operations or per-record endpoints.
- Validate payload schemas, immutable identifiers, foreign keys, allowed state transitions, and site ownership on the server.
- For every update, compare the caller's authorized scope against both the existing record and proposed record; reject unauthorized site changes.
- Use optimistic concurrency with a database-generated version or equivalent atomic conditional update. A client-side hash followed by a later POST is not atomic and cannot prevent races.
- Treat related operations (for example invoice plus spare-part images, transfer plus equipment site change) as one database transaction where business consistency requires it.
- Keep audit events server-generated and durable; do not rely only on client-submitted activity log arrays.
- Move toward normalized per-record tables for data requiring row-level site isolation. Do not split or migrate the live JSON arrays until a verified backup, shadow-copy validation, dual-read comparison, cutover plan, and rollback procedure are available.
- For image data, preserve all existing references and verify byte-for-byte round trips before changing storage location or format.

## 7. RLS and database authorization

- Do not enable RLS on all production tables as a blanket operation.
- First inventory every table, view, function, trigger, grant, and default privilege against the exact current schema.
- Design policies around the verified Auth subject and trusted user-to-role/site mapping.
- Review SECURITY DEFINER functions, fixed search_path, EXECUTE grants, and ownership.
- Test both positive and negative cases for all six roles and cross-site access.
- Check behavior for anonymous, authenticated-but-unmapped, disabled, unknown-role, and expired-session callers.
- Verify service-role use is restricted to server-side code and never exposed in browser bundles or public responses.
- Apply database changes only through reviewed migrations after backup and isolated restore have been demonstrated.

## 8. Safe implementation sequence

### Phase A — no production mutation
- Confirm current project IDs, schema, data shape, user IDs, role values, site references, and active Netlify deployment provenance.
- Build a synthetic test dataset that contains no production credentials or personal data.
- Implement token verification and authorization in an isolated test function.
- Prove that unauthenticated requests cannot read users or any operational collection.
- Prove that a user at Site A cannot read, create, update, delete, export, or move records belonging to Site B.
- Test concurrent updates, retries, partial failures, and stale clients.

### Phase B — identity pilot
- Reconfirm backup artifact, encryption, retention, and successful restore to an isolated project.
- Pilot a small, approved set of accounts in an isolated environment.
- Verify enrollment, recovery, logout, token expiry, revocation, and disabled-user behavior.
- Compare existing user IDs, roles, and site scopes before and after; require zero unexplained differences.

### Phase C — staged production cutover
- Require explicit approval for the exact migration, user cohort, maintenance window, and rollback.
- Deploy API compatibility before changing browser login.
- Use a feature flag or controlled cohort only if it cannot leave an unauthenticated path open.
- Monitor authorization denials, write failures, data counts, image integrity, and application health.
- Stop the rollout on any unexplained data mismatch or user lockout.

### Phase D — legacy credential retirement
- After all users are verified on Auth and recovery has been tested, remove legacy password fields through a separately reviewed data migration.
- Verify that no code path, export, log, backup-access workflow, or endpoint exposes old password fields.
- Retain the minimum audit evidence required by company policy.

## 9. Mandatory release gates

Do not merge or deploy authentication/RLS changes until all are true:

- A recent encrypted backup exists outside the production project and a restore has succeeded in an isolated environment.
- Current production and test schemas/data have been re-inventoried.
- The exact user-account mapping and six-role permission matrix have been approved.
- Automated tests cover every role, every site boundary, and anonymous/invalid identities.
- No pre-login browser request can retrieve the users collection or operational data.
- Netlify environment variables and deployed artifact identity are verified without exposing secret values.
- Concurrency and transaction tests pass.
- Browser tests cover login, logout, refresh, recovery, offline behavior, and normal maintenance workflows.
- A documented rollback does not restore an older database snapshot over newer live transactions.

## 10. Explicit non-actions in this design

This document does not create Auth users, alter passwords, change role assignments, create tables, change RLS/grants, modify production data, deploy Netlify, or merge any pull request. Those actions require a separately reviewed implementation plan and the applicable approvals.
