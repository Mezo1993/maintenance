# Production Security Containment and Authentication Transition Plan

**Status:** Design only — not approved for execution  
**Prepared:** 2026-12-06  
**Target:** Existing production Supabase project and Netlify-hosted browser application  
**Safety boundary:** No SQL, schema change, GRANT/REVOKE, RLS change, credential reset, application deployment, merge, or production configuration change is authorized by this document.

## 1. Executive finding

A fresh metadata-only inspection of the active production Supabase project confirmed that all 14 tables in `public` have RLS disabled and that the `anon` and `authenticated` database roles have broad SELECT/INSERT/UPDATE/DELETE privileges on those tables. Supabase Security Advisor classifies the disabled RLS finding as **CRITICAL** and states that anyone holding the public anon key can read or modify every row through the Supabase client API.

This is an exposure at the database authorization boundary. The inspection did not perform anonymous API requests, read business rows, or establish whether a third party has accessed data. It must nevertheless be treated as an urgent production security incident/risk requiring a controlled containment plan.

The public publishable/anon key is designed to be present in browser clients; its presence alone is not a secret leak. The problem is the current database grants and missing RLS policies, combined with a data function that forwards requests using that public key without visible user authentication or authorization.

## 2. Confirmed current architecture

### Browser application
- One-page Arabic RTL React application loaded from `maintenance-site/index.html` and the minified `maintenance-site/app.js`.
- Browser reads collection data through `GET /.netlify/functions/data?key=...`.
- Browser writes complete collection arrays through `POST /.netlify/functions/data`.
- The client login currently depends on the `users` collection; the application loads user data through the same data endpoint.
- Current client-side site filtering is not a security boundary.
- Current endpoint CORS allows `*`; the endpoint has no visible session validation, identity binding, role authorization, or site-scope enforcement.
- The data handler uses the public publishable/anon key to access Supabase `app_storage`.
- The endpoint key allowlist is only defense-in-depth input validation. It is not authentication, authorization, or row-level isolation.

### Production database
- 14 `public` tables; all currently have RLS disabled and FORCE RLS disabled.
- No policies exist on those `public` tables.
- `anon` and `authenticated` have SELECT/INSERT/UPDATE/DELETE on all 14 tables, and sequence privileges were also found.
- `app_storage` has 56 rows and is the active application data store.
- Aggregate arrays include equipment 967, PM plans 212, work orders 30, spare parts 97, invoices 51, purchase requests 24, sites 17, and application users 9.
- The parallel normalized relational tables are currently empty for equipment, PM plans, work orders, spare parts, and purchase requests; relational sites has 1 row and relational users has 1 row. The relational role catalog has four legacy role names.
- Do not treat empty normalized tables as proof that the company has no operational records. Most live operational records are in `app_storage`.

### Authentication
- The deployed app's current login is browser-side and based on the `users` JSON collection.
- The data endpoint currently returns collection contents without verifying a logged-in identity.
- Do not switch the endpoint to require Supabase Auth until a compatible account-linking and rollout path is implemented and tested; doing so immediately would lock out existing users.

## 3. Risk classification

| Finding | Classification | Evidence / limitation |
|---|---|---|
| RLS disabled on all 14 public tables | Confirmed critical exposure | Supabase metadata + Security Advisor |
| anon/authenticated CRUD privileges on all 14 tables | Confirmed critical exposure | Read-only privilege metadata |
| Data endpoint has no visible authentication or authorization | Confirmed code defect | Inspected Netlify handler |
| Full collection arrays returned to browser | Confirmed architecture | Inspected app and handler |
| Site filtering enforced only in browser | Confirmed code architecture | No server-side identity/site check found |
| CORS wildcard | Confirmed hardening weakness | Handler response headers |
| Client-side password comparison / pre-login user collection | Confirmed code architecture | Inspected deployed bundle |
| Data loss from concurrent full-array writes | Confirmed design risk | Existing read/replace model; phase-zero synthetic CAS comparison |
| SECURITY DEFINER event-trigger function flagged by Advisor | Needs careful interpretation | Function is an event-trigger routine; ordinary direct SQL invocation is not established. Do not label it remotely exploitable without a specific valid invocation path. |

## 3A. Site-isolation implications from the actual relational schema

The production schema inspection shows that site ownership is not represented uniformly:

- Direct `site_id`: `equipment`, `spare_parts`, `users`, `employees`.
- Indirect through equipment: `work_orders.equipment_id → equipment.site_id`; `preventive_maintenance_plans.equipment_id → equipment.site_id`.
- Indirect through a work order/equipment: `work_order_parts.wo_id → work_orders.equipment_id → equipment.site_id`; its `part_id` must also resolve to a spare part in the same authorized site unless an explicit approved cross-site workflow exists.
- Indirect through a part: `purchase_requests.part_id → spare_parts.site_id`; requester identity is separately linked through `requested_by → users`.
- Transfer records have both `from_site_id` and `to_site_id`, and require the approved source/target transfer workflow.
- Attendance links to `employees` and optionally `work_orders`; both relationships must be checked for consistency.
- `suppliers` has no `site_id` in the inspected schema; whether suppliers are global or need site-scoped associations is a business rule to confirm before policy design.
- `roles` is a global catalog, not a site-owned business record.

**Critical limitation:** `app_storage` stores an entire collection array in one row per key. A row policy on `app_storage` can allow or deny the whole key row, but it cannot safely isolate individual equipment/work-order/site records embedded inside the JSON array. Allowing a user to read the `equipment` or `workorders` key exposes the entire array unless a trusted server filters it after authenticating the user. Therefore, simply enabling RLS on `app_storage` does not achieve per-site isolation. A server-mediated authenticated compatibility layer or a carefully reconciled record-level data model is required.

## 4. Containment principles

1. Preserve service continuity, all existing user accounts, equipment IDs/barcodes, sites, operational records, images, and audit history.
2. Do not turn on RLS without a complete tested policy set; Supabase explicitly warns that enabling RLS with no policies blocks API access.
3. Do not revoke anon/authenticated grants while the existing app still depends on the public-key data path.
4. Do not expose the service-role key or any privileged secret to the browser.
5. Do not use a shared hard-coded API password or a client-supplied role/site ID as proof of authorization.
6. The server must derive identity from a verifiable signed session/token, then derive role and site scope from trusted server-side records.
7. All data mutations must validate authorization and site scope server-side, not merely hide UI controls.
8. Avoid replacing whole JSON arrays as the long-term write model; use record-level, concurrency-safe mutations or normalized transactional operations after a parity-tested transition.
9. Keep the old application path available until a tested replacement is ready, but do not mistake that compatibility period for a secure state.
10. Maintain an auditable rollback path that does not restore stale snapshots over newer production data.

## 5. Recommended staged sequence

### Stage A — Incident readiness and evidence preservation (read-only first)
- Confirm current production project identity, deployment commit, Netlify publish directory, environment variable names (never print values), and active function version.
- Verify latest database backup/PITR coverage and perform a real restore into an isolated environment. A successful encrypted archive index is not proof of a successful database restore.
- Verify attachment/image backup coverage, including image values stored under `invimg-...` and `spimg-...` keys in `app_storage`.
- Record current user/account counts, application collection counts, site IDs, equipment IDs/barcodes, and checksums/exports using a safe consistent snapshot strategy.
- Keep production read-only during this stage. Do not test anonymous access against production without a separately approved incident-response test plan.

**Exit gate:** restore evidence, attachment preservation evidence, deployment identity, and a recoverable baseline are documented.

### Stage B — Build the authenticated server path in isolation
- Implement a server-side endpoint that verifies Supabase Auth JWTs using the supported verification method; never trust a user ID, role, or site list supplied only in request JSON.
- Resolve the authenticated subject to a legacy application account using a stable explicit mapping. Preserve legacy `user_id`, employee relationships, role, and primary site IDs.
- Keep the six approved application roles as the business authorization model:
  1. مدير النظام
  2. مدير الصيانة
  3. مهندس الصيانة
  4. مشرف الصيانة
  5. الفني
  6. مسؤول الصيانة
- Implement server-side permission checks for each operation and resource, including multiple site assignments where explicitly granted.
- Apply site isolation in database policies and/or trusted server-side queries. The browser must not choose its own effective scope.
- Use a privileged server-side secret only in Netlify server-side environment variables or another trusted server runtime. Never bundle it into `app.js`, HTML, client config, logs, or API responses.
- The server must use an explicit collection/operation allowlist and validate payload size, schema, identifiers, and allowed state transitions.
- Add audit records for identity, operation, target record, site, decision, and timestamp without logging passwords/tokens or sensitive payloads.

**Exit gate:** automated tests prove unauthenticated requests fail, authenticated users see only assigned sites, role permissions match the approved matrix, and unauthorized mutations fail.

### Stage C — Compatibility account enrollment
- Do not assume the existing browser-side password values can be safely migrated or reused.
- Establish a secure account activation/reset process for all nine current application accounts; do not expose or export their password fields.
- Link each Auth identity to the existing application user ID through a stable mapping that is unique and auditable.
- Validate disabled accounts, duplicate usernames, inactive accounts, role mapping, and site assignment.
- Test account recovery and administrator lockout recovery.
- Run the new authenticated path in an isolated environment with synthetic accounts and a sanitized copy of production data.

**Exit gate:** every active legacy user has a verified account-linking plan; no user ID, role, or site assignment is silently changed.

### Stage D — Data authorization and RLS in an isolated production clone
- Build policies table-by-table from the actual foreign-key graph and approved site model.
- Explicitly handle global reference records versus site-owned records.
- Define read, insert, update, delete, and approval permissions separately.
- Ensure a user cannot change their own role, site assignments, approval state, or audit metadata through ordinary record updates.
- Protect cross-site equipment transfers with the approved manager approval workflow.
- Test direct API calls, not only UI flows, for every role and site.
- Verify sequence access and function execution privileges separately.
- Confirm SECURITY DEFINER functions have safe ownership, fixed search_path, narrow grants, and justified execution paths.
- Do not bulk-enable RLS with an empty policy set.

**Exit gate:** full role × action × site test matrix passes in the isolated clone; no cross-site reads or writes; no unintended lockout of approved operations.

### Stage E — Controlled production cutover
- Requires separate explicit owner approval after Stages A–D.
- Deploy server-side authenticated endpoint first in a reversible, non-default route.
- Enroll and verify users in a planned sequence; preserve old user IDs and mappings.
- Switch a small pilot group/site first, monitor errors and denied operations, then expand.
- Only after all application traffic uses the authenticated server path and the rollback plan is verified, apply the approved RLS/grant changes in a controlled maintenance window.
- Keep a transaction/change log and exact rollback steps. Never restore an old data snapshot over current data as a rollback.
- Validate user login, equipment reads/writes, work orders, PM plans, spare parts, invoices/images, purchases, transfers, reports, and activity logging after cutover.

**Exit gate:** production smoke tests pass for all roles/sites; counts and identifiers reconcile; no unexplained missing or duplicate records; security checks pass.

### Stage F — Retire legacy access
- Remove the old unauthenticated data path only after all users are migrated and telemetry confirms no supported client still depends on it.
- Remove obsolete browser-side credential handling.
- Tighten CORS to known application origins as an additional control, not as a substitute for authentication.
- Keep an auditable period of monitoring and a documented emergency recovery procedure.

## 6. Permission and site model requirements

- A user's effective permissions are the intersection of role permissions and explicitly assigned site scope.
- مدير النظام has system-wide oversight and user/security administration but does not directly open, close, or reopen work orders.
- مدير الصيانة may have multiple explicitly assigned sites; no automatic all-site access unless granted as an explicit company-wide scope.
- Each site may have its own maintenance engineer(s).
- Supervisors and technicians are restricted to assigned site(s) and work assignments.
- Each site has its own warehouse/inventory scope.
- The server must enforce transfer workflow and preserve the equipment's stable identity and barcode.
- All six roles and previously approved work-order, PM, inventory, transfer, and approval rules remain authoritative. This document does not redefine them.

## 7. Data migration guardrails

- Treat `app_storage` as the current source of operational records until field-level reconciliation proves otherwise.
- Do not migrate from the empty relational tables as if they were the complete source.
- Preserve every source key, record ID, barcode, relationship, attachment reference, timestamp, and status history.
- Use idempotent batches and stable source-to-target mapping tables.
- Use optimistic concurrency/version checks or equivalent transaction controls so live writes are not overwritten.
- Compare source/target counts, IDs, per-site totals, and attachment hashes before switching reads.
- Dual-write only if conflict handling, ordering, retries, and reconciliation are explicitly designed and tested.
- Do not delete old `app_storage` data until a separately approved retention/retirement stage after verified parity and backups.

## 8. Required test matrix

| Area | Required evidence |
|---|---|
| Authentication | invalid/expired/missing JWT rejected; inactive user rejected |
| Identity mapping | every active legacy account maps to exactly one Auth subject |
| Role authorization | all six roles tested against each sensitive operation |
| Site isolation | cross-site read/write attempts denied at API and database layers |
| Work orders | open/close/reopen rights and immutable history preserved |
| Equipment transfers | manager-only final approval; source/target receipt flow enforced |
| Inventory | per-site stock isolation; adjustments require approval |
| Attachments | existing invoice/parts images readable by authorized users only |
| Concurrency | simultaneous updates preserve both valid changes or reject conflict |
| Audit | actor, site, operation, reason, and timestamp captured |
| Availability | failed auth service does not silently grant access; operational fallback documented |
| Rollback | app rollback does not overwrite newer business data |

## 9. Immediate stop conditions

Stop and obtain explicit approval if a proposed action would:
- change RLS, grants, policies, functions, triggers, schema, or production data;
- change account credentials, roles, or site assignments;
- disable the current data endpoint or alter Netlify production environment variables;
- require a production deployment or merge;
- overwrite live records from an older snapshot;
- remove or rewrite attachment/image keys;
- prevent active users from performing required work.

## 10. Current execution status

- Production inspection: metadata and aggregate counts only.
- Production writes/DDL/GRANT/REVOKE/RLS: none.
- Anonymous runtime probing: none.
- Netlify deployment: none.
- GitHub merge: none.
- Authentication migration: design only.
- RLS policy implementation: design only.
- Backup restore of a real production dump: not yet proven.
