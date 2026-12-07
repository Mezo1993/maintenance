# Production Security Containment and Authentication Transition Design

**Date:** 2026-12-06  
**Status:** Design only — not approved for production execution  
**Repository branch:** `maintenance/security-remediation-2026-12-06`  
**Production project:** `ccypshhswmzsyevprzyt`

## 1. Executive decision

The production database metadata confirms a serious authorization weakness: all 14 tables in `public` have RLS disabled, no policies are defined for those tables, and the `anon` and `authenticated` roles have SELECT, INSERT, UPDATE, and DELETE privileges on all 14 tables.

The current application also relies on a browser-side user/password collection and a public Netlify data proxy. The data proxy uses a publishable key and does not validate a user session, role, or site scope. The current browser app loads full JSON-array collections from `app_storage`.

**Do not attempt a bulk RLS enablement or blanket privilege revocation in production.** The current app would likely lose access, and there are no tested policies that preserve its existing workflows. A safe containment must be staged and must not discard or overwrite the live `app_storage` dataset.

## 2. Confirmed production baseline (metadata and aggregates only)

At the time of the 2026-12-06 read-only inspection:

- 14 tables existed in `public`; all had RLS disabled and FORCE RLS disabled.
- No `public` table policies were present.
- `anon` and `authenticated` each had SELECT/INSERT/UPDATE/DELETE on all 14 tables and USAGE/SELECT on the 12 public sequences.
- Supabase Security Advisor reported 14 `rls_disabled_in_public` errors.
- `public.rls_auto_enable()` is SECURITY DEFINER, owned by `postgres`, configured with `search_path=pg_catalog`, and reported executable by `anon` and `authenticated`. It is attached to the enabled `ensure_rls` database event trigger. The function enables RLS on newly created public tables but does not create policies.
- The application currently stores operational arrays in `app_storage`: equipment 967, PM plans 212, work orders 30, purchase requests 24, spare parts 97, invoices 51, transfers 5, activity events 109, application users 9, application roles 4, and sites 17.
- Corresponding normalized tables for equipment, PM plans, work orders, purchase requests, and spare parts were empty at inspection. The normalized `users` table had one row and `sites` had one row; the normalized role catalog had four legacy roles.
- `app_storage` had 56 rows total, including dynamic per-record image keys for invoice and spare-part images.

These are point-in-time observations. Production remains live and counts can change. No user records, password values, image payloads, or business record contents were read.

## 2.1 Relational schema structure relevant to authorization

A second metadata-only inspection captured column definitions, primary keys, foreign keys, unique constraints, and indexes. No table row values were read.

- `app_storage`: primary key `key`; one JSONB `value`; `updated_at`. There is no site ID or user ownership column. The current single-row-per-collection layout cannot express per-site RLS directly.
- `sites`: primary key `site_id`.
- `users`: primary key `user_id`, unique `username`, `password_hash`, `role_id` FK to `roles`, `site_id` FK to `sites`, and `is_active`.
- `roles`: primary key `role_id`, role name and JSONB permissions.
- `equipment`: primary key `equipment_id`, unique `barcode`, `site_id` FK to `sites`.
- `employees`: primary key `employee_id`, `site_id` FK to `sites`.
- `work_orders`: primary key `wo_id`; references equipment, reporter user, and assigned user. Site scope is currently indirect through the equipment relationship.
- `preventive_maintenance_plans`: primary key `pm_id`, references equipment.
- `spare_parts`: primary key `part_id`, `site_id` FK to `sites`.
- `purchase_requests`: primary key `pr_id`, references spare part, requesting user, and supplier.
- `equipment_transfers`: primary key `transfer_id`, references equipment, source site, and destination site.
- `work_order_parts`: composite primary key `(wo_id, part_id)`, references work order and spare part.
- `attendance`: primary key `attendance_id`, references employee and optionally work order.
- `suppliers`: primary key `supplier_id`; no site scope column was present.
- All remaining normalized tables are included in the full schema inventory in the project database; no new schema has been proposed here.

### Consequences for policy design

1. `app_storage` cannot be safely isolated by site using a simple row policy because each collection key stores records for multiple sites in a single JSON array. A policy on `key` would grant or deny the entire collection, not individual records. Site filtering must occur in a trusted API layer until the data is safely decomposed into site-aware rows or equivalent secure partitions.
2. Work-order policies must validate site scope through the referenced equipment and must also validate the assigned/reporter user relationship. A client-supplied `site_id` alone is not sufficient.
3. PM plan scope follows its equipment; work-order parts must validate both the work order's site and the part's site. Purchase requests must validate the requesting user, part, supplier, and site consistency.
4. Equipment transfer operations touch both source and destination site scopes and require the approved maintenance-manager final approval workflow; they cannot be implemented as a simple single-site update.
5. The normalized `users.password_hash` column exists, but no password hashes or account records were read. It must never be returned by a general user-list endpoint or exposed to the browser. Password storage format and compatibility require separate controlled verification.
6. `suppliers` currently has no site column. Decide whether supplier records are company-wide shared master data or require site-specific association before designing its RLS policy; do not invent a site assignment.
7. The current normalized schema does not yet represent the full approved role/site assignment model, including multiple site assignments per engineer and temporary assignments. The design must support this without silently overwriting a primary site.

## 3. Immediate containment principles

1. Preserve application availability and all current data. No bulk permission changes.
2. Do not expose the Supabase service-role key to the browser, static files, GitHub, logs, or client bundles.
3. Keep the existing publishable key treated as public; it is not an authentication credential.
4. Do not consider CORS origin restrictions an authorization control. CORS does not prevent direct HTTP clients.
5. Do not return the complete `users` collection or password material to an unauthenticated browser.
6. Do not accept a client-supplied role, user ID, or site ID as proof of identity or scope.
7. Every server-side data request must derive the user identity from a verified Supabase Auth JWT and load current role/site assignments from trusted server-side data.
8. Until the new path is proven, do not remove or rewrite the existing data representation.

## 4. Target authentication and authorization architecture

### 4.1 Identity

- Use Supabase Auth as the identity provider.
- Link each existing application user to an Auth user UUID using a stable mapping. Do not rely on mutable display names or usernames as the primary link.
- Provision and verify accounts in controlled batches. Existing user IDs, business history, roles, site assignments, and status must be preserved.
- Do not copy plaintext passwords into Auth metadata, application tables, logs, or migration files. Use an approved invitation/password-reset process.
- Disable legacy browser-side password comparison only after the replacement login and account recovery flows have passed acceptance tests.
- Remove any fallback/default account path. Failed authentication or missing user mapping must fail closed.

### 4.2 Server-side API

- Replace the unauthenticated pass-through behavior with an authenticated API boundary.
- Verify the bearer JWT signature, issuer, audience, expiry, and subject on every request.
- Resolve the internal user mapping, active status, exact approved role, and authorized site assignments server-side.
- Reject missing, expired, invalid, disabled, or unmapped identities.
- Never trust client-submitted role or site scope.
- Enforce operation-level authorization server-side, not only by hiding buttons in the UI.
- Keep any service-role credential only in the server runtime secret store. Prefer user-scoped Supabase requests with RLS where practical; if a service-role server path is temporarily required, implement explicit server-side authorization and audit logging before every read/write.
- Use explicit allowed origins for browser behavior, but retain authentication and authorization independently of CORS.
- Return only the minimum data required for the authenticated user's authorized sites and permitted actions.

### 4.3 Site isolation

- Resolve allowed site IDs from trusted assignments for the authenticated user.
- Manager, engineer, supervisor, technician, and officer accounts must not receive all sites by default.
- The approved rule that each site has its own maintenance engineer must be represented as explicit user-to-site assignments; multiple assignments may be allowed.
- A temporary assignment must not silently change the user's primary site.
- Filter every collection and every mutation by authorized site scope. Validate referenced equipment, work orders, inventory, transfers, and attachments against the same scope.
- Do not assume the existing single `site_id` field or UI filters fully express the approved multi-site model.

## 5. Approved six-role model to enforce

The application authorization model must use exactly these business roles:

1. مدير النظام
2. مدير الصيانة
3. مهندس الصيانة
4. مشرف الصيانة
5. الفني
6. مسؤول الصيانة

The legacy four-role catalog is not an acceptable substitute. Do not rename or bulk-reassign current users automatically. The role and scope mapping must be reviewed against the existing user records and explicitly reconciled before activation.

Important approved operation boundaries:

- مدير النظام: system/security administration and oversight; does not directly open, close, or reopen work orders.
- مدير الصيانة: maintenance management, including approved work-order open/close/reopen authority; sole final approver of equipment transfers and inventory adjustments.
- مهندس الصيانة: technical analysis and work-order open/close/reopen authority within assigned site scope.
- مشرف الصيانة: work assignment and supervision; may close work orders but may not open or reopen them.
- الفني: executes assigned work and updates its technical details; cannot open, close, reopen, or delete work orders.
- مسؤول الصيانة: operational follow-up and coordination; cannot close/reopen work orders or alter technical diagnosis/measurements.

These role rules must be encoded in server-side authorization and database policies. UI checks are supplemental only.

## 6. Data model transition without data loss

The live application is currently dependent on `app_storage` JSON arrays. It is not safe to switch the application to the currently empty normalized equipment/work-order/PM/purchase/spares tables.

Required transition method:

1. Create a consistent, restorable production snapshot and validate a restore into an isolated project. Confirm binary/file backup coverage separately.
2. Export and inventory all current `app_storage` keys, row IDs, JSON item IDs, timestamps, and dynamic image keys in the isolated environment.
3. Build a source-to-target mapping for every field and relationship, including equipment IDs/barcodes, site assignments, work orders, PM plans, inventory, invoices, purchases, transfers, activity history, and attachments.
4. Identify duplicates, missing foreign references, invalid site IDs, and orphaned images without changing the source.
5. Build idempotent, additive migration scripts for an isolated clone only. Preserve source IDs and record provenance.
6. Compare source and target counts, stable IDs, field-level values, attachment hashes, timestamps, and relationships. Include Arabic, emoji, large image payloads, and special characters.
7. Run dual-read comparisons and controlled write-reconciliation tests in isolation. Do not run uncontrolled dual writes against production.
8. Define a short, explicit cutover/write-freeze or change-capture strategy that accounts for new records created during migration. Do not rely on a stale snapshot while production remains writable.
9. Keep the legacy source intact and read-only only after the new path is proven and the cutover is approved. No destructive cleanup is included in this plan.

## 7. RLS and database privilege strategy

RLS must be enabled table-by-table only after policies are designed and tested against the actual relationships and authorization model.

For each table, document:

- data owner and site-scope relationship;
- SELECT policy by authenticated identity and site assignment;
- INSERT policy including trusted creator and site scope;
- UPDATE policy including immutable identifiers and permitted status transitions;
- DELETE policy (prefer no physical deletion for business records; use controlled archival/cancellation);
- service-role or server-only access requirements;
- sequence privileges;
- attachment/storage access policy;
- tests for cross-site denial and same-site allowed operations.

The `ensure_rls` event trigger and `rls_auto_enable()` function require a separate review. Do not disable the event trigger or change function grants during this design stage. A controlled policy template for new tables must be tested first; merely enabling RLS without policies can break the application.

## 8. Staged delivery gates

### Gate A — Read-only verification
- Confirm current schema, grants, policies, functions, event triggers, storage buckets/policies, API exposure settings, and Auth configuration.
- Confirm recent backup/PITR coverage and restore feasibility without restoring over production.
- Inspect current Netlify environment configuration by names/status only; never print secret values.
- Confirm production custom domains and legitimate browser origins.

### Gate B — Isolated clone
- Restore a current production snapshot to a separate Supabase project.
- Restore/verify binary attachments separately.
- Reproduce the current app and data function against the clone.
- Run all compatibility tests without connecting to production.

### Gate C — Auth/API bridge
- Implement and test JWT verification and existing-user mapping in isolation.
- Test disabled/unmapped accounts, expired tokens, forged role/site claims, cross-site reads/writes, and concurrent requests.
- Verify that existing business records remain visible only to the proper site users.
- Verify that no password collection is returned to the browser.

### Gate D — RLS policies and privilege reduction
- Add policies and test grants in the clone.
- Validate all six roles and all site-scope rules.
- Test attachments and dynamic image keys.
- Confirm no workflow is unintentionally blocked.
- Prepare a transaction/rollback and monitoring plan.

### Gate E — Controlled production rollout
Requires a separate explicit approval. Use a small, reversible deployment with monitoring, pre/post row counts, smoke tests, and rollback that does not restore an old snapshot over newer data.
- Do not merge or deploy this PR automatically.
- Do not perform a broad RLS/grant change as a single operation.
- Stop immediately if error rates, authorization denials, record counts, or write reconciliation diverge from agreed thresholds.

## 9. Required test matrix

- Unauthenticated GET/POST denied.
- Expired, invalid-signature, wrong-audience, and revoked sessions denied.
- Disabled and unmapped user accounts denied.
- Client-supplied role/site escalation denied.
- Each of the six roles tested against allowed and forbidden operations.
- Cross-site read/write denied for all relevant entities and attachments.
- Site engineer sees only assigned sites; multiple site assignments work.
- Technician can update only assigned work orders.
- Supervisor can close but cannot open/reopen.
- System administrator cannot directly open/close/reopen work orders.
- Maintenance manager alone approves final equipment transfers and stock adjustments.
- Existing image-key formats continue to work only for authorized users.
- Concurrent updates do not overwrite unrelated records.
- Migration preserves IDs, barcodes, history, Arabic text, timestamps, and attachments.
- All legacy records created during the migration window are reconciled.

## 10. Explicit non-actions

This document is design only. No production SQL, DDL, DML, GRANT, REVOKE, RLS changes, event-trigger changes, user changes, password changes, Auth provisioning, Netlify secret changes, merge, deployment, restore, or data migration has been performed or authorized by this document.

The existing `app_storage` data and historical files must remain intact. Any execution phase requires a separate, explicit approval describing the exact operation, target environment, affected objects, expected user impact, validation, and rollback.


## 10. Isolated authorization-policy reference prototype (2026-12-06)

Two branch-only files were added as a design/test artifact:

- `maintenance-site/netlify/functions/lib/authorization-policy.js`
- `maintenance-site/test/authorization-policy.test.js`

The reference helper expresses the six approved Arabic role names and a deliberately small action matrix for work-order read/open/close/reopen/assignment/execution, request management, user-role administration, security administration, transfer approval, and inventory-adjustment approval. It fails closed for malformed actor context, unknown roles/actions, missing resource site scope, out-of-scope sites, and technicians not assigned to the work order. Cross-site approval requires explicit actor assignment to every involved site.

The helper is **not imported by the live data function, not wired to any route, and not an authentication implementation**. Its actor object must only be created by a future server component after verifying a signed identity and loading current trusted role/site assignments. It must never be populated from request-body claims. The prototype does not yet encode every business workflow or every field-level rule; it is a focused first policy slice.

The CI workflow was expanded to run every test file under `maintenance-site/test/*.test.js`, including the existing data-function suite and the new policy tests. The workflow result must be checked before claiming the new tests pass. No production files, Supabase permissions, user accounts, RLS policies, Netlify deployment, or main branch were changed.


### 10.1 Test-run finding and correction

The first combined CI attempt (run 47653725583, commit `90ff391eef13f6e532409f465d4d97a329cfea97`) failed before executing the policy assertions because the test imported the helper using an incorrect relative path. The existing data-function tests still passed in that run (14 passed); the authorization test file failed to load. The import was corrected to `../netlify/functions/lib/authorization-policy` in commit `7a3c7e488ebd6e757c514da02b9ccbf1d502e023`.

A later policy review also removed unapproved assumptions about who performs source handoff and destination receipt; the prototype now asserts only the explicitly approved final transfer approval authority (maintenance manager). Spare-part approval was separated from engineering review and assigned to the maintenance manager, while engineering review, supervisor review, technician request/receipt, and officer coordination remain distinct actions.

**Verification status:** the initial CI failure is confirmed; the import correction and matrix refinement are committed, but a CI run for the corrected head has not yet been observed. Do not treat the expanded policy suite as passing until GitHub Actions reports success.


## 10.2 Work-order closure and reopen-cycle reference tests (2026-12-06)

Added two design-stage files on the remediation branch:

- `maintenance-site/netlify/functions/lib/work-order-policy.js`
- `maintenance-site/test/work-order-policy.test.js`

The closure validator requires work performed, fault reason, diagnosis/action, assigned technician identity, post-repair test, operational state, closing actor, and a valid closure timestamp. It conditionally requires parts, non-negative labor hours, and attachments only when the corresponding requirement flags are set. It rejects a technician who is not assigned to the work order.

The reopen reference permits only the approved maintenance-manager and maintenance-engineer roles, requires a currently closed order, a documented reason, actor, timestamp, and prior closure evidence, and calls the existing site-scoped authorization reference. It returns a new work-order value with a new numbered cycle and preserves the previous closure in the closed-cycle history; it does not mutate the input object.

**Limitations:** this is pure reference logic and isolated tests only. It is not imported by the live data function, does not write to Supabase, and does not implement real database transactions, audit persistence, field-level UI, or concurrent-update protection. Its cycle/status shape must be reconciled with the actual live application data model before any integration. No production operation is authorized.


### 10.3 Verification result for the work-order lifecycle suite

GitHub Actions run [47654958543](https://github.com/Mezo1993/maintenance/actions/runs/47654958543), triggered by commit `46d8d0461e37ebaa012d5e3db0616d0c217aae08`, completed successfully: **40 tests passed, 0 failed**. This includes 17 authorization-policy tests, 14 data-function tests, and 9 work-order lifecycle tests. The workflow uses isolated Node.js tests and mocked HTTPS; it does not exercise a deployed browser, Netlify runtime, Supabase database, or production data.

The later commit `7202430802b32cff3c8743b8a0df26a16318ca04` only adds this documentation update and the work-order design notes; the tested code files were unchanged after the successful run.


### 10.4 Existing work-order UI model inspected in the shipped application bundle

A read-only inspection of `maintenance-site/app.js` on this branch confirms that the current work-order editor is configured through the generic `Bl` data-table/form component using:

- storage key `workorders`, record ID `wo_id`;
- fields exposed in the form: `equipment_id`, `type`, `fault_category`, `description`, `status`, and `priority`;
- status options: `مفتوح`, `قيد التنفيذ`, `مكتمل`, and `معلق`;
- date fields used by the list/reporting logic: `opened_at` and `closed_at`;
- the current `onBeforeSave` hook stamps `opened_at` if absent, stamps `closed_at` when status becomes `مكتمل`, and removes `closed_at` when status is changed away from `مكتمل`.

The inspected work-order form configuration does not expose assigned technician, diagnosis/action, work performed, post-repair test, operational state, parts/labor evidence, closure actor, reopen reason, or cycle history. It also allows status selection in the generic form. This is a code-level observation of the shipped bundle, not a read of live work-order payloads.

**Implication:** the new closure/reopen helper is intentionally a future policy reference, not a drop-in implementation. Integrating it directly into the existing generic editor would change the live data shape and status behavior, and could affect existing records. Before implementation, the current `app_storage.workorders` records must be inventoried by metadata/field-presence only, then a backward-compatible transition and compatibility tests designed. No work-order data was read or changed during this inspection.


### 10.5 Production work-order field-presence inventory (read-only, 2026-12-06)

A metadata-only `SELECT` expanded the existing `public.app_storage` row where `key = 'workorders'` and counted field presence across the 30 JSON objects. No business-field values, descriptions, identities, or timestamps were selected.

All 30 objects contain: `wo_id`, `equipment_id`, `type`, `description`, `status`, `priority`, `opened_at`, `reported_by`, and `cost`.

No object in this point-in-time sample contains: `closed_at`, `site_id`, `fault_category`, or an explicit technician-assignment field. The app bundle's editor configuration can create/use some of these fields in future edits, but they are not present in the current 30-record inventory.

This is a field-presence snapshot, not a guarantee that records will remain unchanged; the application is live and writes may continue. Site scope may be derived through related equipment or other logic and must be traced before any data-model change. Do not backfill, rewrite, or infer missing values. Any future change must preserve the 30 existing records and concurrent new writes, and must first establish the actual site-resolution and authorization path.


### 10.6 Existing work-order site resolution path in the browser bundle

Further static inspection confirms the browser bundle builds an equipment-to-site lookup from the loaded equipment collection. Its work-order site resolver first uses the linked equipment's `site_id` when `equipment_id` resolves, otherwise falls back to the work-order's own `site_id`. The work-order view filter then compares that resolved value with the current user's `site_id`, with a higher UI role-level bypass.

This explains how work orders lacking their own `site_id` may still appear site-filtered in the current interface. It remains **client-side filtering only**; it does not establish server-side authorization or RLS isolation. Orphaned work orders whose equipment cannot be resolved and which lack `site_id` need explicit handling in any future migration. No record values were read for this code inspection.


## 11. Role mapping and generic CRUD authorization audit (static code review, 2026-12-06)

The shipped browser bundle's role-level map was inspected directly. It recognizes only five role labels:

- `فني` → level 0
- `مسؤول صيانة` → level 1
- `مهندس صيانة` → level 2
- `مدير الصيانة` → level 3
- `أدمن` → level 4

There is no `مشرف الصيانة` entry in this map. Unknown role labels fall back to level 0. The user-role editor's options are built from the same five labels (with admin availability depending on whether an admin account already exists and on the current role level). This is a confirmed mismatch against the six-role model approved for the project. It does not prove which labels are assigned to the current nine application users; their role values were not read.

The same bundle derives broad UI flags from the numeric level: edit capability begins at level 1; a broader all-site bypass begins at level 3; and the generic data-table component displays both edit and delete actions whenever its `canEdit` flag is true. The generic save path writes the entire updated collection array, while its delete callback filters out the selected record and writes the resulting array. This is client-side behavior, not a server-side permission boundary.

**Confirmed code-level risks:**
1. The approved supervisor role is not represented in the shipped role map and is treated as the lowest level if present under that exact label.
2. Generic edit/delete controls are granted by a broad numeric threshold rather than resource/action-specific permissions.
3. The role level 3+ UI bypass permits broader site visibility in the browser; this is not proof of server-side site authorization.
4. Generic record deletion is available in the UI for any section using `canEdit`, which conflicts with the approved no-permanent-deletion/lifecycle-preservation direction for assets and operational records.
5. Role labels and permissions in the UI are not sufficient enforcement; the existing Netlify data endpoint does not establish a verified actor identity and site-scoped authorization.

**Classification:** confirmed design/code mismatch and security-control weakness in the reviewed bundle; no live exploit was attempted or established. No current user role assignments were inspected. No role, account, data, or permission was changed.

**Required remediation approach:** do not patch the role map alone or simply hide delete buttons. First inventory current role labels and user-to-site assignments using aggregate/metadata-safe methods, then define an explicit six-role action/resource matrix, and implement verified server-side identity plus trusted role/site lookup before enforcing that matrix. Replace destructive deletion with approved lifecycle/archive operations only after the data model and retention behavior are reconciled. All changes require separate approval before production execution.


## 12. Current application-user and role-definition inventory (aggregate-only production SELECT, 2026-12-06)

A read-only aggregate query expanded the nine `app_storage.users` objects but returned only role labels and counts. It did not select usernames, full names, passwords, user IDs, or raw site IDs.

### 12.1 Current user distribution

| Current stored role label | Users |
|---|---:|
| `أدمن` | 1 |
| `مدير الصيانة` | 0 |
| `مهندس صيانة` | 3 |
| `مشرف الصيانة` | 0 |
| `فني` | 1 |
| `مسؤول صيانة` | 4 |
| **Total** | **9** |

All nine user records currently have a non-empty `site_id`. The records reference four distinct site IDs. This is a point-in-time aggregate only; it does not establish that every user is assigned to the correct site, that all site assignments are valid, or that users should be redistributed. No user or site values were read or changed.

### 12.2 Stored role definitions

The separate `app_storage.roles` array contains exactly four string entries:

- `فني`
- `مدير الصيانة`
- `مسؤول صيانة`
- `مهندس صيانة`

It does not include `مدير النظام` or `مشرف الصيانة`. The user records use `أدمن` for the single system-administrator account, which differs from the approved canonical role label `مدير النظام`. The current nine-user distribution contains no maintenance manager or supervisor accounts, despite the manager role being present in the stored role-definition list.

### 12.3 Reconciliation findings and constraints

1. There are six approved canonical roles, but only four stored role-definition strings and five UI role-map entries; the admin label is inconsistent and the supervisor role is absent.
2. The current user set contains no manager or supervisor users. This is an inventory fact, not authorization to create accounts or reassign users.
3. All nine users have one `site_id` field, but the application model currently represents a single site per user. The requirement for engineers assigned per site and users who may need multiple authorized sites is not represented as a verified multi-site membership model.
4. Four distinct site IDs among nine users does not prove complete or correct site coverage. Do not infer assignments from job title, equipment, or site names.
5. The role editor currently exposes a password field and uses a generic editable record component. The existing login checks the loaded client-side user array. This reinforces the previously documented need for a staged authentication transition and a dedicated, server-authorized account-management path.

**Next design-only work:** produce a canonical role dictionary and a user-to-site membership model that supports multiple site assignments where approved, without changing current records. Before any implementation, map every existing user ID and current `site_id` to the actual site records, identify invalid/orphan references using aggregate-safe checks, and agree a no-data-loss transition. Do not add or modify accounts, role labels, role definitions, or site assignments as part of this audit.


### 12.4 User-site value format and UI impact cross-check

A further aggregate-only comparison classified each user's stored `site_id` value against both `sites.site_id` and `sites.site_name`:

| Role label | Users | Matches site ID | Matches site name only | Matches neither |
|---|---:|---:|---:|---:|
| `أدمن` | 1 | 1 | 0 | 0 |
| `فني` | 1 | 0 | 0 | 1 |
| `مسؤول صيانة` | 4 | 2 | 2 | 0 |
| `مهندس صيانة` | 3 | 0 | 3 | 0 |
| **Total** | **9** | **3** | **5** | **1** |

Static inspection of the shipped bundle shows that the current site selector values are built from `sites.site_id`, while the current user's scope is taken directly from `user.site_id`. Equipment and most operational collection filters compare those values as exact strings. The UI's broad site bypass applies only at role level 3 or higher (currently the maintenance-manager and admin labels in the bundle).

**Likely functional impact, based on the aggregate values and code path:** the three engineers whose stored assignment values match site names rather than site IDs will not match equipment records' site IDs in the current site-scoped UI filter; the technician's assignment matches neither a site ID nor a site name and also cannot resolve to a valid site through this path. Two of the four officers have site-ID-compatible values, while the other two have site-name-only values. This is a code/data consistency finding, not a live login/session test; exact screens visible to each account were not tested.

**Important security distinction:** the site filtering described above is browser-side filtering. The data endpoint's lack of verified actor authorization remains a separate security issue. A UI filter mismatch may hide records from a user's view, but it must not be treated as server-side isolation or data protection.

No assignments were corrected, no user/site records were edited, and no data was backfilled. Before any fix, establish a verified mapping for the six non-ID-compatible assignments, including the one unmatched value, then plan a controlled compatibility transition preserving each user's intended site. Do not use role labels, guessed site names, or broad manager/admin bypass to infer the missing mapping.


### 12.5 Detailed non-personal site-reference reconciliation (read-only)

The distinct user assignment values were compared with the 17 current site reference pairs (`site_id`, `site_name`). No username, full name, user ID, password, or other user-identifying field was selected.

- Three assignments contain the text `محطة البرج`. It exactly matches one site name, whose current reference ID is `site-2`; the stored user value is the name, not that ID. This is a strong candidate mapping but has not been applied.
- Two assignments contain `محطة وسط جدة`. That site name appears on two different site records, IDs `site-6` and `site-7`. It is ambiguous and cannot be mapped safely without independent confirmation.
- One assignment contains `المحطة الرئيسية`. It matches neither a current `site_id` nor a current `site_name`; its intended site is unknown.
- The other three assignments use `site-1`, which exactly matches a current site ID.

The duplicate `محطة وسط جدة` label is itself a site-master-data ambiguity. Do not rename, merge, delete, or regenerate either site record as part of this audit. Site identity must remain based on stable `site_id`, not display name.

**No remediation was performed.** The next safe step is to confirm the intended destination for the two duplicate-name assignments and the unmatched `المحطة الرئيسية` assignment from an authoritative business source, then separately approve a narrowly scoped, reversible correction plan. The three `محطة البرج` assignments should also be confirmed before normalization, even though the name currently resolves uniquely.


## 13. User account administration policy refinement (design-stage reference)

The authorization reference now separates three distinct capabilities:

- `user.account.manage`: granted to **مدير النظام** and **مدير الصيانة** for account creation, editing personal account details, and disabling accounts, subject to a future dedicated server-side implementation.
- `user.role.manage`: granted only to **مدير النظام** for role and permission changes.
- `security.manage`: granted only to **مدير النظام** for general security settings and session revocation.

This preserves the approved separation: the maintenance manager cannot change roles/permissions or issue activation tokens; the system administrator does not gain work-order open/close/reopen authority through administrative status. No passwords or password hashes may be displayed or retrievable by either role.

A focused test was added for these boundaries. The helper remains design-only and disconnected from the live function. Account creation, password reset, disablement, activation tokens, and session management still require a separate verified-identity implementation design, audit logging, and approval. No accounts, passwords, roles, sessions, or permissions were changed.


### 13.1 Verification of account-administration policy refinement

GitHub Actions run [47656042851](https://github.com/Mezo1993/maintenance/actions/runs/47656042851), triggered by commit `e5fdf9ad4ca24293cdce29af834d115e64877292`, completed successfully: **41 tests passed, 0 failed**. The added test verifies that system administrator and maintenance manager can manage user accounts, while only system administrator can change roles or security settings; the other four roles are denied these actions.

The tested authorization module remains a disconnected design reference. CI is isolated Node.js testing with mocked HTTPS, not a live authentication, browser, Netlify, Supabase, or production authorization test.


## 14. Authentication architecture audit and no-lockout transition design

### 14.1 Confirmed current login flow (static inspection of deployed browser bundle and function)

The shipped login component:
1. Receives the complete `users` collection as a browser prop.
2. Finds a user by comparing the entered username and password directly against `user.username` and `user.password`.
3. Calls the client-side login callback with the matching user object.
4. Does not submit credentials to a dedicated server authentication endpoint and does not verify a signed session/token.

The current data function's GET handler permits the `users` collection and returns its full array. Its POST handler accepts a replacement array for any allowlisted collection. The function does not inspect an Authorization bearer token, verify a Supabase Auth JWT, establish an actor identity, or authorize the requested operation against a role/site membership. CORS is `*`. The function uses a Supabase publishable key, not a service-role key; the key's public nature does not provide user authentication.

This confirms a critical architecture weakness in the reviewed code: **the browser receives the application user collection, including the password field, and performs the password comparison locally.** This is a code-path finding, not evidence that a particular third party accessed or used any credential. No credential values were selected or exposed during this audit.

Supabase Auth was found empty at the last read-only production inventory (0 users, 0 identities, 0 sessions). Consequently, no existing application account is currently proven to have a corresponding Supabase Auth identity.

### 14.2 Transition principles

- Preserve all nine current application user records, their stable application `user_id` values, role metadata, and site-assignment history.
- Do not copy plaintext legacy passwords into a new authentication system or expose them to a migration script, report, browser, or administrator.
- Do not delete the legacy password fields or disable the existing login until replacement authentication has been validated for every account and a rollback path is approved.
- New authentication must verify identity server-side and issue a signed, expiring session/token. Role and site membership must be loaded from trusted server-side records, never accepted from browser request fields.
- A successful authentication transition must not imply that legacy application authorization is safe; identity verification and authorization enforcement are separate workstreams.
- Keep the existing business data in `app_storage` during the transition. Do not combine authentication migration with conversion of equipment/work-order collections to relational tables.
- Do not enable RLS or revoke grants as an isolated emergency change without first proving every production access path and a safe replacement; otherwise the live application may stop working.

### 14.3 Proposed staged design (not implemented)

**Stage A — preparation and account recovery inventory**
- Confirm a current recoverable production backup and test restoration in an isolated environment.
- Inventory only non-secret account metadata needed for transition: stable application user ID, username identifier (restricted handling), active/disabled state, current role label, and intended verified site membership. Never export passwords.
- Determine whether each account has a verified recovery channel (email/phone or an approved administrator-assisted identity check). The current app schema inspected so far does not establish that such channels exist.
- Agree how users will set new credentials. Preferred path: individually verified invitation/password reset through Supabase Auth. Where no recovery channel exists, use an approved in-person/administrator identity-verification procedure and a one-time activation process. Do not invent email addresses or send invitations to unverified destinations.
- Resolve the outstanding user-to-site mapping ambiguities before granting new server-side scopes.

**Stage B — isolated authentication proof of concept**
- Use a separate non-production Supabase project and test accounts only.
- Create a server-only authentication/account-provisioning service using Supabase Auth administrative APIs. Keep the service-role key exclusively in Netlify server-side environment variables; never put it in `app.js`, HTML, GitHub, or browser requests.
- Verify Supabase Auth access tokens server-side on every protected request.
- Establish a trusted mapping between the Auth subject (`auth.users.id`) and the existing application `user_id`. The mapping must be unique, auditable, and non-client-editable. The final storage mechanism (dedicated relational table or another approved server-side mapping) must be selected after schema and RLS design; no table is created in this phase.
- Resolve the actor's canonical role and explicit authorized site IDs from trusted records. Reject missing, disabled, ambiguous, or unmapped identities by default.
- Test login, logout, expiry, revocation, account disablement, password reset, concurrent sessions, and cross-site denial without touching production.

**Stage C — dual-path compatibility pilot**
- Add a new authenticated server endpoint and a narrowly scoped feature flag in a reviewed branch. Existing users remain on the old path until individually provisioned and validated.
- Pilot with a small, explicitly approved set of test/pilot accounts and a non-production data copy. Do not let the new path accept browser-supplied role/site claims.
- During any production pilot, avoid simultaneous edits to the same user record or the same `app_storage` collection from two independent code paths. Use a controlled write strategy and parity checks to prevent lost updates.
- The new path must not return the users collection or any password field to the browser. User profile responses should contain only the minimum display fields needed by the UI.

**Stage D — account-by-account cutover**
- Migrate one account at a time after identity verification and credential setup. Verify that the user can sign in, sees only approved sites, and can perform only role-approved actions.
- Keep an explicit migration status per account (not started, invited, verified, enabled, rolled back) without storing credentials or activation secrets in application logs.
- Preserve the old account record and its stable application ID. Do not change its role or site assignment as a side effect of identity linking.
- Do not remove the legacy password field or old login route until all accounts are migrated, all critical workflows pass, and an approved rollback window has elapsed.
- After the cutover is proven and separately approved, securely retire legacy plaintext credentials and disable the legacy login. Record the credential-retirement operation without retaining the old values.

**Stage E — server authorization and database hardening**
- Wire the authorization policy only after server identity verification and trusted role/site resolution exist.
- Enforce authorization on every read and write, including collection/key access, record-level site scope, technician assignment, approval actions, and attachment access.
- Replace full-array write semantics with concurrency-safe, record-level operations or an explicitly versioned compare-and-swap strategy before multi-user production use.
- Design RLS policies from the actual production schema and access paths. Test anon, authenticated, service-role, and cross-site behavior in isolation first. Only then propose production grants/RLS changes for separate approval.
- Ensure audit events record actor, action, target, scope, outcome, and timestamp without secrets or password material.

### 14.4 Required acceptance gates before any production cutover

1. A recent production backup is verified restorable in an isolated environment.
2. Every current account has a verified owner and recovery/activation route.
3. Every account has a confirmed canonical role and explicit site membership; no ambiguous site mapping remains.
4. Every Auth identity maps to exactly one existing application user ID; duplicate and orphan mappings are rejected.
5. Browser responses never contain passwords, password hashes, service-role keys, or activation secrets.
6. All protected API routes reject missing, invalid, expired, disabled, and wrong-audience tokens.
7. All six roles pass positive and negative authorization tests, including multi-site boundaries and assigned-technician checks.
8. Existing equipment, work orders, preventive plans, purchases, transfers, parts, invoices, readings, and image-key counts/byte parity remain intact.
9. Concurrency tests demonstrate no lost updates during simultaneous edits.
10. Rollback is rehearsed and does not restore stale user/business data over newer live records.
11. User communications, support process, and cutover window are approved.
12. Separate explicit approval is obtained for each production code deployment, database migration, permission/RLS change, and legacy credential retirement.

### 14.5 Current blockers and non-actions

- No verified email/phone recovery channels have been established from the current user schema inventory.
- Supabase Auth currently has no corresponding identities.
- User-to-site values are inconsistent; duplicate site display names and one unmatched assignment remain unresolved.
- Production backup restoration and binary attachment recovery are not yet proven.
- No production authentication, user, role, site, RLS, grant, or password data was modified in this audit.
- No SQL DDL/DML, migration, account provisioning, password reset, deployment, merge, or credential deletion was performed.

**Decision:** continue with design and isolated tests only. The existing login must not be abruptly disabled because it would lock out active users. The target is server-verified authentication plus trusted authorization, introduced incrementally and account-by-account.


### 14.6 User-administration UI compatibility and credential exposure

Read-only static inspection of the current branch's shipped `maintenance-site/app.js` confirms:
- The login component searches the browser-loaded `users` array and compares `username` and `password` locally.
- The user-management generic table is configured for the `users` collection and exposes `username`, `full_name`, `role_name`, and `site_id` columns.
- Its editor field definition includes a `password` field alongside profile, role, and site fields. This is consistent with the existing legacy data shape; it is not an acceptable target design for credential administration.
- Role options are supplied by the existing legacy UI role list and the authorization UI continues to use numeric role levels. The approved six-role model is not yet represented as a complete, explicit user-administration policy in the shipped UI.
- The table's generic editor is configured with `canEdit: true`; the generic CRUD component must therefore be reviewed as a whole for who can reach the users section, whether account disable/archive is supported, and whether any delete callback can remove user records. This static inspection alone does not establish which live users can access those controls.

Required target behavior (design only):
1. Never return passwords, password hashes, recovery secrets, or activation tokens to the browser; remove password from all user profile/list/editor payloads.
2. Password creation/reset must use a trusted authentication provider's invite, recovery, or password-update flow; never read or display an existing password.
3. Preserve the approved split: system administrator and maintenance manager may create/edit profile/disable accounts; only system administrator may change roles/permissions, issue activation tokens, and manage general security/session controls. Neither may view credentials.
4. Replace generic user deletion with reversible account deactivation and auditable reactivation; preserve stable user IDs and historical references.
5. Represent the six approved role names explicitly. Do not infer authorization from numeric role rank or allow unknown role labels to fall back to technician.
6. Resolve and verify each user's canonical site membership before changing any mapping. Duplicate display names and unmatched values remain unresolved; never map by display name alone.
7. Enforce all actions in the server after validating the Auth identity and loading trusted role/site membership. UI visibility is supplementary only.

No user record, password, role, site assignment, production function, database permission, or deployment was changed during this inspection. This section documents code-level findings and a design target; it is not a claim that the target controls are implemented.


### 15. Export, browser data exposure, and Netlify collection endpoint review

Read-only inspection of the current remediation branch confirms:
- The browser export/clipboard component serializes the complete in-memory collections, including `users`, into one JSON payload. Because the legacy login model stores `password` in each user object and the browser loads the full users collection, this export path can copy password-bearing user records to the clipboard.
- The Netlify data function's allowlist explicitly includes `users`. The allowlist blocks unsupported collection names but is not authentication or authorization.
- GET returns the selected collection's stored `value` to the caller. The handler's request to Supabase uses a server-side API key, but no verified end-user identity or role/site authorization is established in the inspected handler before returning data.
- CORS is configured as wildcard. CORS is not an access-control boundary; changing it alone would not fix unauthenticated data access.
- The function sets no-store cache headers, which is useful defense-in-depth but does not prevent an authorized or unauthorized caller from receiving the response.
- Both `maintenance-site/data.js` and `maintenance-site/netlify/functions/data.js` currently contain the same handler implementation; any future approved fix must preserve parity or remove the duplicate only after confirming deployment/publish behavior.

Risk classification:
- Confirmed code-level exposure path: unauthenticated collection reads are not protected by verified identity/authorization in this handler.
- Confirmed sensitive export path: browser clipboard export includes the users collection, which in the current legacy model contains password fields.
- Not established: whether an external party accessed or copied production data; no exploit attempt or live unauthorized request was performed.

Safe remediation design:
1. Immediately stop including the users collection and all credential-bearing fields in general-purpose browser exports. Provide a separate, tightly controlled administrative export only if business need is confirmed, with credentials always excluded.
2. Do not merely strip `password` from the browser login payload while retaining client-side password comparison; that would break the existing login design. First introduce server-verified authentication and a credential reset/invite path, then return only minimal user profile fields.
3. Require a verified access token on every collection endpoint; derive actor, role, and site membership from trusted server-side records, never from request-body claims.
4. Authorize each collection and each record by role, site, assignment, and action. Deny by default.
5. Remove `users` from general collection access once the new authenticated profile path is proven. Keep any administrative user-management endpoint separate and narrowly scoped.
6. Restrict CORS to the actual application origin as defense-in-depth after the authentication design is in place; do not treat CORS as authorization.
7. Add automated negative tests for missing/invalid/expired tokens, disabled users, wrong site, wrong role, and attempts to request `users` through generic collection routes.
8. Keep both handler copies byte-identical until an approved deployment-structure change is made; validate the actual Netlify publish directory before removing either copy.

No production data, export, user account, function, database permission, or deployment was changed during this review. No live unauthorized-access test was attempted.


### 16. Attachment handling and concurrent-write review

Read-only inspection of the browser bundle and Netlify function found:

**Attachments**
- Invoice and spare-part images are converted in the browser to JPEG data URLs using `FileReader` and a canvas, with a maximum image dimension of 1,000 pixels and a configured JPEG quality of 0.7.
- The current storage design writes invoice and spare-part images under separate dynamic keys (`invimg-...` and `spimg-...`) and stores references in the corresponding invoice/part records.
- The production inventory snapshot previously recorded 45 image keys in `app_storage` (42 invoice-image keys and 3 spare-part-image keys), with no Supabase Storage buckets/objects at that inspection time.
- No image payload was opened or downloaded during this review. The inventory and key patterns are metadata-only findings.
- The image migration routine writes image keys before saving the updated invoice/parts collections. A failure between these operations can leave orphaned image keys; conversely, any future cleanup that deletes keys without proving all references have moved could break existing records.
- The general clipboard export includes invoice and spare-part collections, but its serialized payload does not explicitly include the separately keyed image bodies. This means it is not a complete attachment backup.

**Concurrency and write semantics**
- The browser's `bo(key)` pre-save guard reloads the collection and compares a client-side hash against the last loaded baseline. This correctly detects many stale-page edits before a write.
- The check and subsequent POST are separate requests. Two clients can both pass the check before either writes, then both submit full replacement arrays. This is a time-of-check/time-of-use race; the last write can overwrite the earlier write.
- The Netlify POST handler performs an upsert with `resolution=merge-duplicates` for the entire `value` array. It does not include an expected version, conditional update, row-level patch, or database transaction coordinating the preceding read.
- The post-write verification compares array length and then updates the local baseline from the returned array. Equal-length but different concurrent content is not proven equivalent by this length-only check.
- Therefore the current client guard is useful defense-in-depth but is not a concurrency-safe compare-and-swap implementation.

**Classification**
- Confirmed code-level race condition in full-array writes.
- Confirmed incomplete attachment backup coverage in the general clipboard export.
- Confirmed risk of orphaned image keys during interrupted image migration.
- Not established: actual lost-update incident, missing production image, or corrupted attachment. No production write, migration, cleanup, or concurrency test against live data was performed.

**Safe target design**
1. Preserve all existing image keys and references. Do not bulk move or delete them during remediation.
2. Before any attachment migration, produce metadata manifests for every image key and every record reference; verify key/count/byte parity and reference resolution.
3. Use a dedicated attachment backup process that captures image bytes, metadata, and a restore manifest; test restoration in an isolated environment.
4. Make image migration resumable and idempotent, with per-item state and post-write verification; leave old keys intact until the new copy and every reference are verified and a separate cleanup approval is granted.
5. Replace full-array writes with atomic record-level operations or a server-enforced version/CAS contract. The expected version must be checked and the write committed in one database transaction/RPC, not in separate browser requests.
6. If a temporary versioned collection protocol is considered, design it against the actual production schema and test simultaneous updates, retries, duplicate submissions, and partial failures in isolation first.
7. Keep append-only activity/audit events separate from mutable collection snapshots, and record actor, target, before/after version, outcome, and timestamp after trusted server authentication is implemented.
8. Do not add SQL functions, tables, triggers, RLS policies, or production migrations until a concrete design, isolated proof, backup/restore evidence, and separate explicit approval exist.

No production rows, image keys, attachments, activity records, database schema, permissions, or deployment were modified during this review.


### 17. Activity history and export safety review

Read-only static inspection of the current browser bundle found:

**Activity history**
- The client creates activity entries with an ID, browser timestamp, username/full name from the currently loaded client-side user object, section, action, and a record reference/value supplied by the caller.
- New entries are prepended to the in-memory activity array and the array is truncated with `.slice(0, 500)` before the complete array is written back to the single `activitylog` collection.
- The write is invoked with the bypass flag that skips the ordinary pre-save comparison. Consequently, simultaneous activity writes can overwrite each other, and every new event beyond the retained 500 can permanently evict the oldest event from the live collection.
- The actor identity and timestamp are generated in the browser, not established by a trusted server identity or server clock. They are therefore application history entries, not tamper-resistant audit evidence.
- The activity save failure is caught and ignored by the logging helper. A business operation can therefore appear successful in the UI while its corresponding activity event failed to persist.
- Production metadata at the 2026-12-06 inspection recorded 109 activity entries. This is only a point-in-time count; no activity payloads were read.

**CSV and printable output**
- The CSV serializer quotes cells and doubles embedded quotation marks, but it does not neutralize spreadsheet formula prefixes such as `=`, `+`, `-`, or `@` (including leading whitespace/control characters before them).
- This confirms a CSV formula-injection weakness in exported fields when a recipient opens the CSV in spreadsheet software. It does not establish that any existing production record contains a malicious value.
- The HTML print path escapes HTML special characters in titles and cell values. That is useful output encoding for the inspected path; it does not address CSV formula interpretation.

**Classification**
- Confirmed: activity history is capped at 500 entries in the browser write path.
- Confirmed: activity actor attribution is client-supplied and not cryptographically/server verified.
- Confirmed: logging errors are swallowed by the helper.
- Confirmed: activity updates use a full-array replacement and bypass the normal stale-data guard.
- Confirmed: CSV cells are not protected against spreadsheet formula execution.
- Not established: a specific missing audit event, malicious CSV value, or actual formula execution. No production payloads were inspected and no CSV was opened in spreadsheet software.

**Safe target design**
1. Treat the current `activitylog` as operational history, not a compliance-grade audit trail.
2. Do not increase or change retention by simply replacing the existing array. Preserve the current collection and produce a verified export/backup before any retention transition.
3. Design append-only server-side audit events with trusted actor identity, server timestamp, immutable event ID, target record ID, action, outcome, and correlation/request ID. Persist each event atomically and do not silently swallow persistence failures for security-sensitive actions.
4. Define retention, archival, and access rules before changing the 500-entry behavior. Any archival must preserve event order and integrity and be tested against concurrent writes.
5. Neutralize spreadsheet formula prefixes in CSV output using a documented spreadsheet-safe export strategy, and add tests for formula prefixes, whitespace/control-prefix variants, quotes, commas, CR/LF, and Arabic text.
6. Keep CSV escaping and HTML escaping as separate output-context protections.
7. Implement and test these changes on an isolated branch first. No production data, audit entries, CSV exports, database schema, permissions, or deployment were modified in this review.


### 18. Fresh read-only inventory of the normalized public schema

A fresh Supabase `list_tables(verbose=true)` inspection on 2026-12-06 confirmed the following structure in the production `public` schema. This is schema metadata only; no row payloads, credentials, or attachment bodies were read.

**Tables and structural coverage**
- `sites`: integer site ID, name, barcode prefix, location.
- `roles`: integer role ID, role name, JSONB permissions.
- `users`: integer user ID, full name, unique username, password_hash, role FK, one nullable site FK, active flag.
- `equipment`: integer ID, unique barcode, name/type, site FK, manufacturer/model, purchase date, status, meter reading, notes.
- `equipment_transfers`: equipment FK, source/destination site FKs, date, reason.
- `work_orders`: equipment FK, type, priority, status, reported-by and assigned-to user FKs, opened/closed timestamps, description, resolution.
- `preventive_maintenance_plans`: equipment FK, frequency type, numeric interval, last/next due dates, flexible flag.
- `spare_parts`: part number/name/unit, site FK, current/minimum stock, unit cost.
- `work_order_parts`: composite key (work order, part), quantity used.
- `suppliers`: name and contact information.
- `purchase_requests`: part, quantity, requester, supplier, status, request/approval/receipt dates.
- `employees`: name, job title, site FK, hire date.
- `attendance`: employee FK, date, check-in/out, regular/overtime hours, optional work-order FK.
- `app_storage`: key primary key, JSONB value, updated timestamp.

**Relationships confirmed by declared foreign keys**
- Equipment, users, employees, and spare parts refer to sites.
- Work orders refer to equipment and users for reporter/assignee.
- Transfer rows refer to equipment and source/destination sites.
- Preventive plans refer to equipment.
- Work-order parts bridge work orders and spare parts.
- Purchase requests refer to parts, requesters, and suppliers.
- Attendance refers to employees and optionally work orders.

**Important gaps relative to the approved operating model**
- The normalized `users` table has one `site_id` field, not a user-to-many-sites membership relation. This does not represent users authorized for multiple sites without an additional design.
- The current schema has no explicit per-site engineer assignment relation, technician specialty/certification model, or explicit site warehouse entity/stock-movement ledger.
- The normalized work-order table has an assignee and resolution field, but no dedicated work execution cycle/history, reopen reason/history, closure actor, post-repair test, work performed, diagnosis/action, suspension/wait intervals, or structured labor evidence.
- The normalized PM table is a basic schedule record; it has no checklist/task detail, assignment, execution result, or approval history.
- Inventory stores current/minimum stock on the part row and a work-order usage bridge, but no auditable receipts/issues/returns/count adjustments/stock ledger.
- Transfer table has source/destination/date/reason only; it does not represent the approved request/approval/source handover/destination receipt stages.
- Purchase requests have dates/status and foreign keys, but no explicit multi-step approval history, line-item audit, or receiving evidence.
- `roles.permissions` is a JSONB field, but its presence alone does not prove a complete six-role permission matrix or enforce it.
- The normalized tables are structurally present but the earlier exact read-only count queries found the operational records in `app_storage`; do not treat the empty normalized tables as a source for reconstructing live records. The row-count estimates included in the schema listing are not used as authoritative counts here.

**Security state**
- The fresh schema listing again reports RLS disabled on all 14 public tables.
- The earlier read-only privilege inspection recorded broad table grants for `anon` and `authenticated`. Together these are a critical confirmed database security configuration issue; no exploit was attempted.
- Do not simply enable RLS across these tables as an isolated quick fix: without correctly designed policies and a staged data-access transition, legitimate application access can break. No remediation SQL was run.

**Migration boundary**
- These tables are a potential target data model, not a verified live application data source. Before any migration, each app_storage collection and image key must be mapped field-by-field, with stable identifiers, relationship resolution, duplicate/orphan handling, and exact pre/post parity.
- A migration must be additive and staged: dual-read/dual-write or a controlled cutover plan, idempotent batches, version/concurrency protection, reconciliation reports, and a tested rollback that does not discard writes made after the snapshot.
- No schema, data, grants, RLS, roles, or application behavior were changed during this inventory.


### 19. Authentication, role mapping, and site-scope review

Read-only inspection of the current browser bundle and data endpoint confirms:

**Authentication**
- The application loads the complete `users` collection through the general collection endpoint before login.
- Login compares the entered username and password directly against the loaded user objects in browser JavaScript (`username` and `password` fields).
- The browser therefore receives the user collection, including the legacy password field, before authenticating the person. The password input being visually masked does not protect the stored/transmitted data.
- The login decision is client-side; the Netlify data endpoint does not validate a session or bearer token before returning collections or accepting writes.
- The current production Auth inventory previously returned zero Supabase Auth users, identities, and sessions. A direct cutover to Supabase Auth without account mapping and recovery preparation would lock out existing users or create mismatched identities.

**Role model**
- The shipped browser bundle maps only five labels to numeric levels: technician (0), maintenance officer (1), maintenance engineer (2), maintenance manager (3), and admin (4).
- The approved role `مشرف الصيانة` is absent from that map. Any unrecognized role falls back to level 0 in the inspected helper.
- UI permissions are broad numeric thresholds, not a six-role action/resource policy. Generic data tables expose edit/delete controls based on UI flags; these checks are not enforced by the server endpoint.
- The normalized `roles` table currently has four rows according to the earlier point-in-time count, while the browser bundle has five labels and the approved operating model has six roles. These are three different representations and must not be reconciled by guessing.

**Site scope**
- The normalized `users` table has one nullable site FK, while the browser user records use a legacy `site_id` value. Prior metadata-only reconciliation found mixed formats (some values match IDs, others match site names, including ambiguous duplicate site names and one unmatched value).
- A single site field cannot represent multi-site authorization where that is required. A name-to-ID conversion is unsafe where names are duplicated or unmatched.
- The browser applies site filtering and role-level bypasses. The endpoint does not derive the actor's trusted site memberships or enforce site scope on each read/write.
- Work orders without a resolvable equipment/site relationship require an explicit safe-access rule; do not silently expose them to all users or discard them.

**Classification**
- Confirmed critical architectural weaknesses: browser-delivered password data, client-side credential comparison, no verified server identity on the collection endpoint, incomplete five-role numeric UI mapping, missing supervisor role, unknown-role fallback to technician level, and client-only site restrictions.
- No evidence was gathered that a specific account was compromised or that an unauthorized person accessed records. No login attempt, credential test, role mutation, or site reassignment was performed.

**Required staged transition**
1. Preserve the existing nine application user records and all stable user IDs; do not modify passwords or site assignments as part of inventory.
2. Reconcile each account privately against an authoritative person, approved role, active status, and verified recovery channel. Resolve duplicate/ambiguous/unmatched site values manually with the authorized owner.
3. Define explicit six-role permissions and site membership rules, including multiple-site access and temporary assignments. No numeric fallback for unknown roles.
4. Establish Supabase Auth identities one-to-one with legacy user IDs using a verified recovery/invitation flow. Never migrate or expose legacy plaintext passwords; require password reset or secure invitation.
5. Build an authenticated server-side profile lookup that returns only non-secret profile fields and trusted role/site memberships. Remove `users` from the general collection endpoint only after the new path is proven and deployed through an approved cutover.
6. Enforce authorization and site scope server-side for every read/write; add positive and negative tests for all six roles, cross-site access, unassigned technicians, disabled users, orphan work orders, and multi-site users.
7. Rehearse account-by-account cutover and rollback in an isolated environment. Do not disable the legacy login globally until all accounts are mapped and the new authentication path is proven.
8. No account, password, role, site assignment, endpoint, RLS, schema, or production configuration was changed during this review.


### 20. Current source-to-target migration map (read-only snapshot: 2026-12-06)

A fresh SELECT-only inventory of `public.app_storage` returned 56 rows. Every row currently has a JSON array value. The query retrieved only key, JSON type, array length, stored byte size, and updated timestamp; it did not read any application payload, user record, password, or image content.

**Current source inventory**
| Source key | Array items | Stored bytes | Updated at (UTC) |
|---|---:|---:|---|
| equipment | 967 | 52,191 | 2026-10-27 |
| pmplans | 212 | 2,101 | 2026-09-29 |
| spareparts | 97 | 7,531 | 2026-12-06 |
| invoices | 51 | 3,745 | 2026-12-06 |
| workorders | 30 | 2,064 | 2026-09-29 |
| purchaserequests | 24 | 1,348 | 2026-10-05 |
| sites | 17 | 1,648 | 2026-10-27 |
| users | 9 | 821 | 2026-10-27 |
| transfers | 5 | 1,057 | 2026-10-08 |
| roles | 4 | 92 | 2026-09-29 |
| activitylog | 109 | 4,064 | 2026-12-06 |
| invimg-* | 42 keys, one array item each | 8,386,658 total | through 2026-12-03 |
| spimg-* | 3 keys, one array item each | 682,861 total | 2026-10-27 |
| accessories | no row found | — | — |
| readings | no row found | — | — |

The 56 rows comprise 11 collection keys plus 45 separate image keys. The absence of `accessories` and `readings` rows in this snapshot means the current endpoint will resolve those missing keys to an empty array; it does not prove that the corresponding UI sections are unused or that records never existed. Confirm intended behavior before creating source rows or target tables.

**Proposed mapping (not executed)**
| Source | Candidate target | Required reconciliation / known gap |
|---|---|---|
| sites | `sites` | Preserve source IDs; reconcile 17 source site records to normalized IDs without name-only matching where duplicates exist |
| users | `users` plus Supabase Auth identity mapping and a future user-site membership relation | Preserve all 9 legacy IDs; do not copy plaintext password fields; manually reconcile role, active status, and ambiguous site assignments |
| roles | `roles` | Source has 4 entries; approved model has 6 roles; explicit role mapping and permission matrix required before insert/update |
| equipment | `equipment` | Preserve all 967 stable equipment IDs and unique barcode/asset identifiers; normalized table lacks some legacy fields such as asset number, barcode metadata, condition, and other operational attributes; field-by-field map required |
| workorders | `work_orders` plus additive execution-cycle/history model | Preserve all 30 IDs; normalized table lacks full lifecycle, reopen cycles, closure evidence, waiting/suspension intervals, reassignment and detailed labor/parts evidence |
| pmplans | `preventive_maintenance_plans` plus future checklist/execution model | Preserve all 212 plan IDs; current target has only frequency/interval/date/flexible fields and does not fully represent task checklists, assignments, results, approvals, and postponement history |
| spareparts | `spare_parts` plus future stock movement ledger | Preserve 97 item IDs and per-site ownership; current stock fields alone do not represent receipts, issues, returns, and approved count adjustments |
| purchaserequests | `purchase_requests` and `suppliers` where matching is proven | Preserve request IDs; target lacks full approval history, item detail, receiving evidence and supplier lifecycle; do not fabricate supplier links |
| transfers | `equipment_transfers` plus additive approval/handover/receipt history | Preserve 5 transfer IDs; target currently has only equipment/from/to/date/reason and cannot represent the approved multi-stage transfer lifecycle |
| invoices | no current normalized target | There is no `invoices` table in the 14-table schema; retain source records and attachments until a separately approved target design exists |
| activitylog | no current normalized target | No append-only audit table exists in the current schema; retain all 109 events and design trusted actor/time/outcome audit storage before transition |
| invimg-* / spimg-* | Supabase Storage or another approved attachment target, plus stable reference mapping | 45 independent image keys must be mapped by exact key and verified byte-for-byte; current app_storage arrays are the only observed source; no Storage objects were present at earlier inspection |
| accessories / readings | no source row in this snapshot | Inspect intended feature behavior and historical code expectations; do not infer that an empty key is safe to seed or that target data can be discarded |

**Important source/target distinction**
- A fresh schema listing again shows the 14 normalized tables, while the operational collection rows above are held in `app_storage`. The normalized tables must not be treated as populated replacements.
- The target schema is incomplete for several approved workflows. Do not force-fit invoices, audit events, image bytes, work-order cycles, stock movements, or transfer stages into unrelated columns.
- A source collection's `updated_at` is a single timestamp for the entire array, not a per-record version. It cannot identify every record changed after a snapshot.
- Because the current API replaces complete arrays, a simple export-then-import process is not safe while users continue writing. A future migration must first introduce a concurrency-safe change capture or versioned write protocol and prove it in a separate environment.
- Exact parity must cover source key set, row count, stable IDs, relationships, null/unknown references, image key set, image byte hashes, and ongoing writes. Counts alone are insufficient.

**Safe migration sequence**
1. Keep `app_storage` authoritative and read-only inventory only.
2. Build a field-level mapping specification using synthetic fixtures, not production payload exports.
3. Resolve all ID, role, site, and relationship ambiguities before a batch is eligible.
4. Design an additive target extension for missing business history and attachments; no production DDL now.
5. Add concurrency protection and auditable change capture in an isolated environment before any live dual-write design.
6. Perform repeatable, idempotent batches with per-batch manifests and checkpoints.
7. Compare record and attachment parity repeatedly while writes continue; define a short, controlled cutover window only if required and approved.
8. Keep old source keys and the ability to roll back; never restore an older snapshot over newer live writes.
9. Require explicit approval for production schema, data, endpoint, RLS, permission, or deployment changes.

**Verification performed**
- Read-only production query only; no payloads, passwords, or image bytes were selected.
- No INSERT, UPDATE, DELETE, DDL, migration, grant, RLS change, or application write was executed.
- GitHub Actions run for commit `c7f37fd70b66b6999729563a64e5d6fb1b239574` completed successfully; this validates the isolated repository test workflow only, not production migration or runtime behavior.


## 21. Field-level source inventory from the shipped browser bundle (static inspection)

**Scope and method.** This section records field names that are explicitly referenced by the shipped `maintenance-site/app.js` bundle on this branch. It is a code-level inventory, not a claim that every listed field is present in every live record. No production row payloads, credentials, image data, or personal values were read for this section. Where the UI only displays or edits a subset, that limitation is stated; do not treat the UI subset as a complete database schema.

### 21.1 Equipment (`equipment`, record key `equipment_id`)
- Explicitly referenced in the bundle: `equipment_id`, `name`, `desc`, `type`, `model`, `plate`, `purchaseYear`, `purchaseValue`, `asset_no`, `barcode`, `status`, `condition`, `site_id`.
- The list/import reconciliation logic also references `aliases` on site records, but that is not evidence of an equipment field.
- The equipment table exposes a smaller visible subset (name, description, type, status, condition, site). The broader set above is drawn from explicit bundle references, including reconciliation logic; verify actual record-level presence and semantics before mapping.
- Preserve the existing `equipment_id`, `asset_no`, and `barcode` values exactly. Do not regenerate identifiers or normalize barcode strings as part of migration.

### 21.2 Work orders (`workorders`, record key `wo_id`)
- Current form references: `wo_id`, `equipment_id`, `type`, `fault_category`, `description`, `status`, `priority`, `opened_at`, `closed_at`; site resolution may use `site_id` or the linked equipment's `site_id`.
- The current generic form validates only that `equipment_id` is selected. It sets `opened_at` when absent, stamps `closed_at` when status is completed, and removes `closed_at` when status is not completed.
- Earlier metadata-only production inspection found the 30 current objects all had `wo_id`, `equipment_id`, `type`, `description`, `status`, `priority`, `opened_at`, `reported_by`, and `cost`; none had `closed_at`, `site_id`, `fault_category`, or an explicit technician-assignment field. This discrepancy between UI code references and current field presence must be resolved using a safe compatibility design, not by assuming those properties are populated.
- No current UI fields for assignment, diagnosis, completed work, post-repair test, closure actor, reopen reason, or execution cycles were found in the generic work-order form. The isolated lifecycle helper remains design-only and does not match the legacy record shape without an approved transition.

### 21.3 Preventive maintenance (`pmplans`, record key `pm_id`)
- Explicit form fields: `pm_id`, `equipment_id`, `notes`; the generic form requires an equipment selection.
- The current UI form does not expose a verified interval, due date, checklist, task steps, assigned technician, completion evidence, approval history, or meter-based trigger. Do not infer these fields exist merely because the application labels this section preventive maintenance.

### 21.4 Purchase requests (`purchaserequests`, record key `pr_id`)
- Explicitly referenced fields include `pr_id`, `po_number`, `part_name`, `part_no`, `quantity`, `priority`, `status`, `equipment_id`, `request_date`, `expiry`, `site_id`, and a prefill/re-request path.
- Request defaults include date, status, and priority. The form validates a non-empty part name and a quantity greater than zero.
- Other fields may exist in saved objects, but are not to be inferred from this partial form inspection.

### 21.5 Transfers (`transfers`, record key `transfer_id`)
- Explicit form fields: `transfer_id`, `equipment_id`, `accessory_id`, `from_site_id`, `to_site_id`, `transfer_date`, `reason`.
- The form requires either an equipment or accessory reference and a destination site; it may derive the source site from the selected asset/accessory when absent.
- The current form's source/destination/date/reason shape does not itself prove the approved multi-stage approval, source handover, destination receipt, or immutable transfer-history workflow exists.

### 21.6 Spare parts and invoices
- Spare-part form references: `part_id`, `part_name`, `part_no`, `qty`, `price`, `vat`, `total`, `brand`, `country`, `equipment_id`, `invoice_id`, `received_date`, `site_id`, and image references/keys.
- Invoice entry UI initializes header fields `invoice_no`, `supplier`, `date`, `image`, `site_id`, `equipment_id`; each invoice line references `part_name`, `part_no`, `qty`, `price`, `brand`, `country`, and `equipment_id`.
- The current invoice editor is a browser component; this static inspection does not establish a normalized invoice table or a complete invoice record schema. Production metadata inventory found invoice records and separately keyed image objects in `app_storage`; preserve image keys and references as part of any future parity check.

### 21.7 Sites, users, and activity log
- Site editor explicitly uses `site_id` and `site_name`; site resolution code also references optional `aliases`.
- User editor explicitly references `user_id`, `username`, `password`, `full_name`, `role_name`, and `site_id`. The password field is a confirmed legacy browser-editor reference and remains a security blocker; never copy credentials into migration fixtures, reports, or tests.
- Activity entries are browser-generated with `id`, `at`, `by`, `by_name`, `section`, `action`, and `record`; the current code keeps at most 500 entries in the client-side collection. Treat this as legacy application logging, not tamper-resistant audit evidence.

### 21.8 Mapping controls and open questions
1. This source inventory is not a payload schema. Before any migration, derive actual field presence and types using metadata-only queries where possible, then use synthetic records for transformation tests.
2. Keep legacy identifiers and references stable: equipment IDs, asset numbers, barcodes, WO/PM/request/transfer/part IDs, site IDs, user IDs, invoice IDs, and image-key references.
3. Resolve work-order site scope through equipment only after checking orphan handling; do not write inferred `site_id` values into production.
4. Confirm whether spare-part `qty` represents an on-hand balance, a received quantity, or another concept. The current form alone does not establish a stock ledger.
5. Confirm invoice header/line persistence and attachment-reference behavior before proposing relational target tables.
6. Do not introduce fields, tables, constraints, indexes, RLS policies, endpoint behavior, or backfills in production under this inventory. Any such change requires a separate reviewed design, isolated test evidence, backup/restore proof, and explicit production approval.

**Status:** static source inventory added; no application source changed; no production payloads read; no SQL, DDL, DML, permissions, RLS, migration, merge, or deployment performed.


## 22. Concurrency and whole-collection write analysis

**Evidence reviewed.** Static inspection of the current shipped `maintenance-site/app.js` and the two byte-identical Netlify handler copies confirms the following behavior. This section does not perform a live write or concurrency test.

### 22.1 Confirmed current write sequence
1. The browser loads a collection through `GET /.netlify/functions/data?key=...`; it stores a canonicalized-content hash in client memory for a pre-save comparison.
2. Before saving, `bo(key)` fetches the latest collection and compares its content hash with the page's earlier hash. If different, it stops the save.
3. The check and the subsequent POST are separate network/database operations. Another user can write after step 2 but before step 4. There is no atomic compare-and-swap protecting that interval.
4. The browser POSTs the entire array `{key,value}`; the server upserts the complete collection row using `Prefer: resolution=merge-duplicates`. It does not patch one record or require an expected version.
5. After POST, the browser GETs the collection again and checks only that the returned array length equals the submitted array length. It does not compare the returned content hash to the submitted content. Equal-length but different content can therefore pass this particular verification.
6. The client then updates its remembered hash from the returned array (or submitted array if no usable response was obtained). This is not a durable version token and does not prevent another concurrent writer from overwriting the collection.

### 22.2 Confirmed impact and limits
- **Confirmed design weakness:** two users editing different records in the same collection can each submit a full-array snapshot; a later write can replace the earlier user's change if it was based on a stale snapshot.
- **Confirmed race window:** pre-save GET/hash comparison and subsequent full-array POST are not one atomic operation.
- **Confirmed weak acknowledgement:** post-save length comparison cannot prove content parity.
- **Not established:** no evidence from this static inspection proves that a particular production user's changes were lost. Do not describe data loss as an observed incident without audit evidence.
- **Operational severity:** high data-integrity risk while multiple users edit shared collections, especially high-activity collections such as equipment, spare parts, invoices, and activity log.

### 22.3 Safe target design (proposal only)
Do not try to solve this by adding another browser-side GET or by comparing array length. The concurrency decision must be enforced atomically on the server/database side.

Preferred target, after isolated proof and explicit approval:
1. Introduce a monotonically increasing collection version (or a robust version token) for each storage key.
2. Require every write to include the version it read.
3. In one database transaction, compare the expected version and apply the write only if it still matches; otherwise return a conflict (HTTP 409) with no overwrite.
4. Return the new committed version and exact committed content digest/metadata. The client must treat a conflict as a reload/reconcile requirement, not silently retry the stale array.
5. Prefer record-level patch/transaction semantics for high-churn collections where feasible, while preserving legacy identifiers and references. A versioned whole-array write is an interim containment step, not the ideal normalized design.
6. Make image-key creation and parent invoice/part reference updates recoverable/idempotent; record orphan candidates for review, never automatically delete them during migration.

A conditional REST upsert alone is not assumed to provide the required atomic compare-and-swap semantics. A database transaction/RPC or equivalent server-side atomic primitive will need a separately reviewed implementation. Any new function must validate authenticated identity, trusted role and site scope, allowed collection/action, and expected version; do not expose a service credential or accept identity/role/site claims from the request body.

### 22.4 Required isolated test matrix before implementation
- Two clients read version N; client A writes successfully and receives N+1; client B's stale N write is rejected without changing A's data.
- Concurrent writes to different records in one collection preserve both changes through a safe merge or explicit conflict/reconciliation.
- Concurrent writes to the same record produce a visible conflict and never silently choose a stale snapshot.
- A server timeout after commit can be retried idempotently without duplicating records or reverting newer data.
- Equal-length but different server content is detected by digest/version, not array length.
- A failed image upload/reference update is recoverable; no automatic destructive cleanup.
- New collection versioning works for the existing 56-key legacy storage shape, including all 45 separate image keys, without rewriting production rows during rollout.

### 22.5 Current decision and guardrails
- **Finding:** confirmed check-then-write race and full-collection overwrite architecture.
- **Recommendation:** prioritize atomic version checks before any live multi-user workflow expansion or schema migration.
- **No implementation performed:** no Netlify handler change, SQL, RPC, table/column, migration, grant, RLS policy, production write, merge, or deployment.
- **Branch scope:** this is documentation and design only. The existing isolated tests do not prove the live endpoint is concurrency-safe.


## 23. Attachment/image persistence and migration safety

**Evidence reviewed.** Static inspection of the shipped browser bundle, including the image conversion, image-key save helper, invoice creation path, and the administrative image-relocation routine. No production image payload or row content was read and no image was moved.

### 23.1 Current attachment representation
- Invoice and spare-part images are converted in the browser to JPEG data URLs, with a maximum dimension of 1,000 pixels and JPEG quality 0.7.
- Image data is stored as a separate `app_storage` array under keys shaped like `invimg-INV-XXXXXXX` and `spimg-SP-XXXXXXX`; the associated invoice/part object stores an `image_key` reference.
- The administrative relocation routine scans invoice `image` and spare-part `invoice_image` inline data URLs, writes each image under a separate key, then prepares parent records with inline image content cleared and `image_key` set.
- The routine writes the updated `invoices` collection and then the updated `spareparts` collection as separate operations. It does not use one transaction spanning image keys and both parent collections.
- The current generic save helper verifies array length after a write, not byte-for-byte image content or a cryptographic digest. It does not provide a transactional commit across related keys.

### 23.2 Confirmed failure modes
1. **Orphan image key:** an image-key write may succeed, then a later image write or parent-collection write may fail. The image key can remain without a parent reference.
2. **Partial parent update:** invoice collection update may succeed while spare-parts update fails, leaving the relocation only partly reflected in parent records.
3. **Weak content verification:** equal array length does not prove the saved data URL/image bytes match the submitted bytes.
4. **Retry ambiguity:** the relocation process reuses deterministic keys based on invoice/part IDs, which helps overwrite the same target key on retry, but there is no durable migration ledger recording source hash, target hash, parent-reference completion, or final verification.
5. **Backup incompleteness:** the browser clipboard export of collection arrays does not include the separately keyed image bytes; a text export of parent collections alone is not a complete attachment backup.
6. **Size constraint:** the browser save helper rejects a serialized collection above approximately 5.4 million characters. Separate image keys reduce parent collection size, but each image-key value still travels through the same whole-array endpoint and can encounter request/body or service limits.

### 23.3 Existing production evidence and interpretation
- A previous metadata-only production inventory found 45 separate image keys (42 invoice-image keys and 3 spare-part-image keys), totaling approximately 9.07 MB of stored image payload bytes. No image content was inspected.
- This confirms separately stored image objects exist in the current production snapshot; it does not prove that every invoice/part reference resolves correctly.
- Do not infer orphaned images or broken references without a metadata-only reference/key reconciliation. Do not read image payloads merely to count or map references.

### 23.4 Safe migration protocol (proposal only)
1. Keep current source keys and parent records unchanged while inventorying the source-to-parent references using metadata only.
2. For each source image, compute a cryptographic digest in an isolated process and record source key, parent record ID, expected byte length, and digest in a migration ledger. Avoid copying image contents into logs.
3. Write the destination object idempotently to a new key/location; read it back in the isolated/test environment and compare digest and byte length.
4. Update the parent reference only after destination verification; use an atomic, version-checked parent update so a concurrent user edit cannot be overwritten.
5. Record explicit per-object states: discovered, copied, verified, parent-linked, parity-verified, and approved-for-cutover. A failed step remains retryable and visible.
6. Verify both directions: every source reference resolves to a verified target, and every target object is either referenced or recorded as an intentionally retained orphan candidate.
7. Run repeated parity checks while users continue writing. Capture changes since the previous pass with a reliable change/version mechanism; the current collection-level `updated_at` is not sufficient for per-record concurrent change capture.
8. Retain source image keys and original parent values through the agreed rollback window. No automatic orphan deletion or source cleanup during the migration.
9. Only after full parity, restore rehearsal, operational sign-off, and explicit approval may a separate cutover/retention proposal be considered.

### 23.5 Required synthetic tests
- Failure after writing one image but before the next image write; retry completes without duplicate parent records or loss of source.
- Invoice parent update succeeds and spare-parts parent update fails; retry reconciles both and reports partial state.
- Destination object has the correct length but altered bytes; digest check rejects it.
- Parent record changes concurrently during image migration; stale reference update is rejected rather than overwriting the user's edit.
- Existing image key is already present and matches the expected digest; retry is idempotent.
- Existing image key is present but digest differs; migration stops for review and never overwrites blindly.
- Every legacy image reference is checked against the exact image-key namespace and parent ID before cutover.

**Status:** design/documentation only. No image read, copy, delete, migration, endpoint change, SQL, DDL/DML, permissions, merge, or deployment performed.


## 24. Equipment transfer workflow and asset-location integrity

**Evidence reviewed.** Static inspection of the shipped browser bundle's transfers screen, generic record editor integration, and transfer post-save callback. No production transfer or equipment payload was read; no transfer was created or edited.

### 24.1 Confirmed current behavior
- The current `transfers` screen uses the generic `Bl` record-management component with `storageKey:"transfers"`, `canEdit:fl`, generic `onBeforeSave`, and `onAfterSave:iv`.
- The form validates that an equipment or accessory is selected and that `to_site_id` is supplied. It can infer `from_site_id` from the current equipment/accessory site when the field is empty.
- The transfer record is saved to the `transfers` collection by the generic editor. After that save, callback `iv` updates the equipment's `site_id` to `to_site_id`; an accessory's `site_id` is also updated when selected.
- This path has no distinct request, manager-approval, source handover, or destination receipt stages. The asset location update is triggered by record save, not by confirmed destination receipt.
- The generic record editor exposes edit and delete callbacks for its records when editing is enabled. The transfer screen does not supply a dedicated immutable-history workflow or a transfer-specific delete prohibition.
- The transfer fields currently shown include equipment/accessory, source site, destination site, transfer date, and reason. No source handover actor/time or destination receipt actor/time is collected by this form.

### 24.2 Impact and classification
**Confirmed design/control gap:** the current UI flow does not implement the approved transfer lifecycle. Saving/editing a transfer record can trigger a location change without the separately approved handover/receipt sequence. Generic editing/deletion also risks changing or removing the historical transfer record.

**Not established:** no evidence here proves that a particular production asset was moved incorrectly, that a user exploited the path, or that a transfer record was actually deleted. The review is static and does not execute the UI.

### 24.3 Approved target workflow
1. **Request:** create a transfer request with stable transfer ID, asset ID, current source site, proposed destination site, reason, requester, and timestamp. Creating a request does not change the asset's site.
2. **Manager approval:** only the Maintenance Manager may give final approval. Rejection requires a reason. Approval does not itself change the asset's site.
3. **Source handover:** record source-site handover actor, timestamp, condition/notes, and optional evidence. Asset remains associated with the source site while in transit; lifecycle status may be shown as in-transfer only through the approved state transition.
4. **Destination receipt:** record destination-site receiver, timestamp, condition/notes, and discrepancies. An incomplete or rejected receipt must not silently update the asset's site.
5. **Atomic completion:** only after valid receipt, update the asset's site to the destination in the same atomic server-side operation that completes the transfer and appends immutable history. Preserve the asset ID, serial number, and barcode.
6. **Audit and reversal:** retain request, approval/rejection, handover, receipt, and completion actors/timestamps. Corrections use a new compensating event with reason and authorization; never delete or rewrite the prior history.
7. **Concurrency:** compare the asset's current site/version with the source site/version captured at request/approval. Reject stale completion if the asset has since moved or another transfer is active.
8. **Scope:** enforce source/destination site permissions and role authority on the server/database. UI visibility is not an authorization boundary.

### 24.4 Required synthetic test cases
- Saving a request leaves the equipment and accessory `site_id` unchanged.
- A non-manager cannot approve; only the Maintenance Manager can final-approve.
- Approval alone leaves the asset at the source site.
- Handover alone leaves the asset at the source site.
- Destination receipt is required before location update.
- Missing/invalid receipt, rejected receipt, or mismatched asset/site blocks completion.
- Completion updates asset location and transfer state/history atomically, or changes neither.
- Concurrent transfer or stale source-site version is rejected.
- Completed transfer cannot be edited/deleted through generic CRUD; correction is a separately authorized compensating event.
- Cross-site unauthorized request/approval/handover/receipt attempts are rejected server-side.
- Asset ID and barcode remain unchanged throughout the lifecycle.

**Status:** confirmed static finding and design proposal only. No application code, production record, role, permission, database object, SQL, migration, merge, or deployment was changed.


## 24. Equipment transfer lifecycle — source-code audit

**Status:** Static source finding on the remediation branch; production behavior was not exercised and no live data was read or changed.

### 24.1 Confirmed current behavior

The shipped browser bundle wires the `transfers` collection to the generic `Bl` table editor:

- A transfer record contains the equipment or accessory reference, `from_site_id`, `to_site_id`, `transfer_date`, and `reason`.
- Validation requires an equipment or accessory and a destination site. It does not require an approval record, dispatch/handover evidence, destination receipt, or receiving actor.
- `onBeforeSave` fills a missing source site from the current equipment/accessory site and supplies a date.
- The generic save routine writes the full `transfers` array first, updates local state, and then invokes `onAfterSave`.
- The transfer `onAfterSave` callback immediately changes the equipment/accessory `site_id` to `to_site_id` when the transfer record is saved. There is no intervening manager approval, source handover, or destination receipt step in this path.
- The generic table delete handler removes the transfer from the array and saves it. It does not reverse the equipment/accessory site change or create a compensating event.
- The transfer view filter is client-side and uses the source/destination/current asset site values. It is not a server-side authorization boundary.

### 24.2 Risk assessment

1. **Premature location change — confirmed code-path weakness.** Saving a transfer record immediately changes the asset's current site, although the agreed business workflow requires manager approval, source handover, and destination receipt before the current site changes.
2. **Unapproved transfer — confirmed missing workflow controls in this UI path.** No approval status/actor/time is required before the post-save site update.
3. **Deletion inconsistency — confirmed code-path weakness.** Removing a transfer row does not roll back or reconcile the already-updated asset location; the transfer history can disappear while the changed site remains.
4. **Partial write — confirmed architectural risk.** The transfer array and equipment/accessory array are separate full-array writes. If one succeeds and the next fails, the two collections can disagree. This also compounds the previously documented stale-write race.
5. **Authorization — not server-enforced in this path.** The UI's `canEdit` and site filter do not provide trusted identity, role, or site-scope enforcement at the data endpoint.

These findings establish code behavior and design gaps, not evidence that a real transfer was mishandled.

### 24.3 Required target workflow (approved business design)

Keep the transfer as a lifecycle record with explicit states and immutable event history:

1. Request created with asset ID, source site, destination site, reason, requester, and timestamp.
2. Maintenance Manager approves or rejects; rejection requires a reason.
3. Source-site handover records the releasing actor, timestamp, and condition/evidence.
4. Destination-site receipt records the receiving actor, timestamp, and condition/evidence.
5. Only after successful destination receipt does the authoritative asset `site_id` change.
6. Preserve the asset's original unique ID and barcode throughout.
7. Cancellation/reversal is a separately authorized, audited compensating action; never erase a completed transfer history.
8. Enforce each transition on the server using verified identity, approved role, and authorized site membership. The Maintenance Manager alone has final transfer approval, as previously agreed.

### 24.4 Safe implementation sequence

- First implement and test a pure lifecycle/state-transition model using synthetic records only; do not wire it into the live UI or endpoint yet.
- Define explicit event fields and reconcile them with the actual legacy transfer objects before designing additive persistence.
- Design an atomic server-side transition that validates expected asset/site state and writes the transfer event plus asset location change together. Reject stale or out-of-order transitions.
- Add tests for unauthorized approval, wrong source site, receipt before approval/handover, duplicate receipt, stale asset location, cancellation, retry after timeout, and concurrent transfers of the same asset.
- Preserve all existing five legacy transfer records and all equipment/accessory IDs. Do not infer or fabricate historical approvals, handovers, or receipts; mark legacy evidence as unavailable where it is not present.
- Reconcile transfer deletion behavior without deleting historical production records. No production changes until backup/restore, test-environment parity, and explicit execution approval are established.

### 24.5 Execution status

No production SQL, DML, RLS, grants, migration, application endpoint change, merge, or deployment was performed for this audit. The source review and this design entry are documentation only.


## 25. Synthetic equipment-transfer lifecycle reference and tests

**Status:** Implemented and tested on the isolated remediation branch only. Not connected to the production UI, Netlify handler, database, or migration.

Artifacts:
- `maintenance-site/netlify/functions/lib/equipment-transfer-policy.js`
- `maintenance-site/test/equipment-transfer-policy.test.js`

### 25.1 Transition model

The in-memory reference uses the sequence `requested → approved → in_transit → received → completed`:

- Request creation requires a valid existing asset identity/site/version, a non-identical destination, a reason, a timestamp, a transfer ID, and a requester with trusted membership in the source site.
- Approval is restricted to the Maintenance Manager and requires trusted membership in both source and destination sites.
- Source handover requires prior approval and trusted source-site membership.
- Destination receipt requires source handover, trusted destination-site membership, and explicit acceptance.
- Finalization requires the same destination receiver recorded in the receipt event, the original asset identity, source site, and unchanged source version. Only then does the returned asset move to the destination and increment its version.
- Asset ID and barcode remain unchanged. Each transition appends an event to a new object; previous transfer and asset snapshots are not mutated.
- Invalid actors, missing site scope, malformed timestamps/history, stale versions, and out-of-order/replayed transitions fail closed.

### 25.2 Corrected security gaps

A review of the earlier draft found that it checked only a manager role at approval and a single `siteId` string at handover/receipt, with no trusted membership array at request time. The current reference now requires a known approved role and explicit `siteIds` membership for the requester, both-site manager approval, source handover, destination receipt, and completion by the same receiver. This remains safe only if production callers construct these values from verified server-side identity and membership records; request-body claims must never be trusted.

### 25.3 Test coverage and limitations

Synthetic tests cover requester scope, known roles, same-site rejection, manager-only approval and two-site scope, source/destination handover boundaries, accepted receipt, receiver identity at finalization, unchanged location before receipt, asset ID/barcode preservation, version conflict, malformed timestamps/history, out-of-order transitions, and immutable snapshots.

This is an in-memory reference, not a transaction or durable audit log. Atomic persistence of transfer events and asset location, idempotency keys, concurrent transfer locking, trusted authentication, server-side role/site lookup, and immutable durable event storage remain production gates. Do not wire it into the existing generic save callback. Preserve legacy transfer records and do not invent missing historical evidence.

## 26. Generic record deletion and lifecycle-history risk

**Status:** Static review of the shipped browser bundle; no production record was deleted or modified.

### 26.1 Confirmed implementation

The shared generic table component exposes Edit and Delete actions whenever its `canEdit` flag is true. Its confirmation dialog asks the user to confirm, but the delete callback then filters the selected ID out of the in-memory collection and writes the replacement full array through the generic storage function. There is no server-side deletion authorization, dependency check, soft-delete marker, or compensating event in that generic path.

The generic editor is used for operational collections including equipment, work orders, preventive-maintenance plans, purchase requests, transfers, spare parts, invoices, sites, and users (subject to each page's UI flag). The presence of a confirmation prompt does not make deletion safe or authorized.

For transfers specifically, the previously documented post-save site update is not reversed when the transfer record is later removed.

### 26.2 Risk classification

- **Confirmed design weakness:** deleting a record removes it from the stored array rather than retaining a lifecycle state or tombstone.
- **Confirmed auditability weakness:** the removed record and its history are no longer available through that collection after a successful overwrite; the activity log is a separate browser-generated array and is not a durable substitute.
- **Confirmed consistency risk:** generic deletion does not update or validate dependent records or reverse related state transitions.
- **Confirmed concurrency risk:** deletion is another full-array replacement and can overwrite concurrent additions/updates.
- **Not established:** whether any user has actually deleted a critical production record or whether a recoverable copy exists for a specific deletion.

### 26.3 Safe target

- Replace permanent deletion of operational records with role-authorized, reversible lifecycle states such as inactive, retired, cancelled, or archived, according to entity semantics.
- Preserve equipment identity/barcode, work-order closure cycles, PM history, transfer events, purchase/invoice references, and inventory movements.
- Use explicit, audited exceptional correction workflows where a record is legally/technically invalid; never silently erase history.
- Enforce identity, role, site scope, dependency checks, and transition rules on the server.
- Use atomic record-level writes with expected versions; do not replace entire arrays for lifecycle transitions.
- Build entity-specific retention and correction rules before changing the generic table UI. Do not assume one universal soft-delete field fits every entity.

### 26.4 Safe remediation gates

1. Inventory every collection's current delete affordance and role/site UI gate.
2. Map dependencies and determine entity-specific archive/cancel/retire behavior.
3. Test additive state transitions with synthetic fixtures and verify that old records remain readable.
4. Confirm restore/recovery capability and attachment parity.
5. Implement server-side authorization and atomic writes only in an isolated environment first.
6. Reconcile legacy records without deleting or fabricating history; production rollout requires separate explicit approval.

No production SQL, DML, RLS, grants, migration, endpoint/UI behavior change, merge, or deployment was performed for this review.


## 27. Authorized work-order closure reference

**Status:** Added to the isolated branch; not wired to production.

The earlier work-order helper validated closure evidence and technician assignment, but did not itself bind the closing actor to a permitted role or to the `closedByUserId` field. Added `closeWorkOrder` to the design-stage policy so closure now requires:

- Manager, engineer, or supervisor authorization through the six-role policy.
- Explicit resource-site scope.
- A non-closed/non-cancelled work order.
- Complete mandatory closure evidence and an assigned technician.
- `closure.closedByUserId` exactly matching the verified actor ID.
- A returned immutable work-order snapshot with closure evidence; no storage write occurs.

Synthetic tests now cover allowed and denied roles, actor attribution mismatch, invalid evidence/state, and site-scope denial. This closes a gap in the pure policy reference only; production identity, role/site resolution, atomic persistence, and audit durability remain unimplemented gates.


## 28. Technician work-order assignment boundary

The authorization reference previously required assignment for `WORK_ORDER_EXECUTE`, but did not apply the same boundary to `WORK_ORDER_READ` or `TECHNICAL_UPDATE`. This could allow a technician with site membership to read or technically update another technician's work order if a future caller used those actions without an additional check.

The reference now requires the trusted assigned-technician ID to equal the authenticated technician for all three actions: read, execute, and technical update. Missing assignment context fails closed. The server must resolve assignment from the persisted work order; client-supplied assignment fields are not trusted.

Synthetic tests cover all three actions for assigned, differently assigned, and missing assignment contexts. This is a policy-reference correction only, not a production authorization control.


## 29. Latest isolated CI verification (2026-12-06)

- Added workflow path coverage for `maintenance-site/netlify/functions/lib/**`, so edits to the authorization and lifecycle policy libraries trigger the same isolated test suite.
- Latest code-bearing test commit: `2347b040a4f6a596675a5d907c2f11c08c1166c1`.
- Push run [47661376009](https://github.com/Mezo1993/maintenance/actions/runs/47661376009): success.
- Pull-request run [47661380496](https://github.com/Mezo1993/maintenance/actions/runs/47661380496): success.
- Verified test output: **58 passed, 0 failed**.
- These are Node.js tests using synthetic fixtures and mocked upstream requests. They do not prove production identity, RLS, site isolation, durable audit, transaction safety, browser compatibility, or Netlify/Supabase integration.


## 30. CSV spreadsheet-formula injection mitigation

**Status:** Patched in the shipped browser bundle on the isolated branch and covered by tests; not deployed.

Static inspection found that the CSV builder quoted and escaped double quotes but did not neutralize spreadsheet formula prefixes. A cell beginning with `=`, `+`, `-`, or `@` (including after leading whitespace/control characters) could be interpreted as a formula by spreadsheet software when opened.

Added `safeCsvCell` directly beside the existing CSV builder in `maintenance-site/app.js`. It prefixes risky string cells with an apostrophe before CSV quoting, including full-width formula marker variants. Non-string numeric values remain numeric when converted for export. The CSV builder applies the helper to data cells and headers. Added `maintenance-site/test/csv-export-safety.test.js`, which extracts the helper from the actual shipped bundle, exercises formula and control-character cases, and verifies that the CSV builder uses it.

**Limitations:** This is a targeted patch to the minified shipped bundle. The readable historical source is not currently the build source in this repository; source/bundle parity and a reproducible build pipeline remain required before broader UI changes. The patch has not been browser-tested or deployed. Review exported data with the spreadsheet applications used by the company before production rollout.

### Latest CI update

After the CSV mitigation and test were added:
- Push run [47661636882](https://github.com/Mezo1993/maintenance/actions/runs/47661636882): success.
- Pull-request run [47661640736](https://github.com/Mezo1993/maintenance/actions/runs/47661640736): success.
- **62 tests passed, 0 failed.**


## 31. Baseline static response security headers

Static review found no existing Netlify `_headers` file or equivalent header configuration in `maintenance-site/netlify.toml`. Added `maintenance-site/_headers` on the isolated branch with:

- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Permissions-Policy` disabling unused camera, microphone, and geolocation browser access
- `Strict-Transport-Security: max-age=31536000`

Added a static configuration test. These settings are not confirmed live until an isolated Netlify deploy and response-header inspection. No Content Security Policy was added: `index.html` currently contains inline style and script blocks, and the bundle's resource requirements have not yet been fully inventoried. A restrictive CSP must be introduced only after nonce/hash strategy and all required connect/image/font/style sources are mapped and tested. This is branch-only and has not been deployed.


### CI verification for CSV and headers

The latest test-bearing commit `dbcee0752ce7fe0a60bf2e0a27fc18068da20389` passed:
- Push run [47661759383](https://github.com/Mezo1993/maintenance/actions/runs/47661759383)
- Pull-request run [47661764068](https://github.com/Mezo1993/maintenance/actions/runs/47661764068)
- **63 passed, 0 failed.**


## 32. CSV builder end-to-end unit verification

Expanded the CSV tests to execute the actual extracted `V0` CSV builder from the shipped `app.js` bundle with a controlled `No` accessor. The test verifies the generated CSV contains the UTF-8 BOM, CRLF row separators, formula-neutralized cell text, and ordinary text unchanged. This supplements the helper-only and source-wiring checks.

Latest test-bearing commit `22e97c8e921d9cda778adfb9ed10fab5caf2d419`:
- Push run [47661886839](https://github.com/Mezo1993/maintenance/actions/runs/47661886839): success.
- PR run [47661890274](https://github.com/Mezo1993/maintenance/actions/runs/47661890274): success.
- **64 passed, 0 failed.**

This remains a Node.js unit-level verification, not a browser download test or deployment verification.


## 33. Clipboard export no longer includes user password fields

**Status:** Patched in the shipped browser bundle on the isolated branch; tests passed; not deployed.

Static review confirmed that the clipboard data export serialized the complete `users` array, including the legacy plaintext `password` field. Added `safeUserExport` beside the export component in `maintenance-site/app.js`. It creates a separate export-only user array and omits `password`, `password_hash`, and `passwordHash`, while preserving profile, user ID, role, and site fields. It does not mutate the in-memory users or stored records. The success message now explicitly says password fields are excluded.

Added `maintenance-site/test/user-export-safety.test.js`, which executes the helper extracted from the shipped bundle, verifies field removal/profile preservation, verifies no mutation, and checks that the actual clipboard export uses the sanitizer.

This does not fix the underlying plaintext-password storage or browser-side login. It only prevents the clipboard export from copying those credential fields. The export remains incomplete as a full backup because separately stored image payloads are not included. It must not be described or relied upon as a complete restorable backup.

### CI verification

Latest test-bearing commit `b1d9779723b720d5b3967e452196620aeaca1a0b` passed Push run [47662067912](https://github.com/Mezo1993/maintenance/actions/runs/47662067912): **67 passed, 0 failed**.


## 34. Browser-bundle syntax gate in CI

The GitHub Actions workflow now runs `node --check maintenance-site/app.js` before the isolated test suite. This catches JavaScript parse errors in the actual shipped/minified browser bundle, including syntax regressions from targeted security patches. It does not replace a real browser smoke test, visual/function regression testing, or a reproducible build from readable source.


The export success notice was further clarified to state that the copied record data excludes both password fields and separately stored images. A bundle-level test verifies this disclosure. The latest run after this notice/test update remains **67 passed, 0 failed** (Push [47662284266](https://github.com/Mezo1993/maintenance/actions/runs/47662284266), PR [47662289929](https://github.com/Mezo1993/maintenance/actions/runs/47662289929)).


## 35. Temporary removal of generic permanent-delete UI action

**Status:** Implemented in the shipped browser bundle on the isolated branch; syntax and static tests passed; not deployed.

As an immediate containment measure consistent with the no-permanent-delete rule, removed the destructive Delete button from the shared generic operational table component in `maintenance-site/app.js`. The non-destructive Edit action remains. This prevents the generic table's permanent full-array removal callback from being initiated through that UI.

This does not create archive/retire/cancel workflows, does not remove every possible nested-line editor action, and is not server-side authorization. The old callback code remains unreachable through this table control and must not be treated as a security boundary. A later entity-specific lifecycle design must replace the temporary restriction with safe, audited correction/archive processes. No records were deleted or modified.

Added `maintenance-site/test/generic-delete-safety.test.js` to verify that the actual generic table component no longer renders the destructive control and still retains Edit.

Latest test-bearing commit `fdcb0cda1a6bb6885ec363d3e08f6ad4afe4dad0` passed Push run [47662410853](https://github.com/Mezo1993/maintenance/actions/runs/47662410853): **69 passed, 0 failed**, including the shipped bundle syntax check.


## 36. Fresh production read-only revalidation (2026-12-06)

**Method:** Supabase project metadata, Security Advisor, table inventory, and SELECT-only aggregate/metadata queries. No application payloads, names, credentials, image bytes, or business-record field values were read. No SQL writes, DDL, DML, GRANT/REVOKE, function invocation, or production configuration changes were performed.

### 36.1 Production status and live data location

- Production project `ccypshhswmzsyevprzyt` reports `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.
- `public.app_storage`: **56 rows**, all JSON arrays. Latest metadata inventory remains 11 collection keys plus 45 separate image keys.
- Collection item counts remain: equipment 967; PM plans 212; work orders 30; spare parts 97; invoices 51; purchase requests 24; sites 17; transfers 5; users 9; roles 4; activity log 109.
- Image keys: 42 invoice images and 3 spare-part images; each image key contains one array item. Payloads were not read.
- Normalized tables remain largely empty: `public.equipment`, `work_orders`, `preventive_maintenance_plans`, `spare_parts`, `purchase_requests`, and `equipment_transfers` each count 0. `public.users` count 1, `public.sites` count 1, `public.roles` count 4.
- Supabase Auth remains unused at this snapshot: `auth.users`, `auth.identities`, and `auth.sessions` each count 0.
- These counts confirm that the current operational dataset remains in `app_storage`; do not migrate from normalized tables alone or seed over the existing collections.

### 36.2 Current RLS and table grants

- Security Advisor again reports **14 critical RLS-disabled findings** across all 14 public tables.
- Direct catalog inspection confirms `relrowsecurity=false` and `relforcerowsecurity=false` for every public table.
- `anon` and `authenticated` each retain seven table privileges on every one of the 14 public tables: SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, and TRIGGER (196 role/table/privilege entries total).
- This is a confirmed high-severity configuration exposure. It is not proof that a particular attacker accessed or altered data. Do not apply the Advisor's blanket ENABLE RLS SQL: without complete tested policies it could block the live application. Any containment requires a separately approved, table-by-table policy and access transition.

### 36.3 SECURITY DEFINER event-trigger function warning

Fresh Security Advisor output now explicitly reports `public.rls_auto_enable()` as callable by `anon` and `authenticated` through the PostgREST RPC route. Read-only catalog inspection confirms:

- Function return type: `event_trigger`.
- `SECURITY DEFINER`, owner `postgres`, fixed `search_path=pg_catalog`.
- ACL contains EXECUTE for PUBLIC, `anon`, `authenticated`, `service_role`, and `postgres`.
- Active event trigger `ensure_rls` invokes this function on `ddl_command_end` for `CREATE TABLE`, `CREATE TABLE AS`, and `SELECT INTO`.
- Function body enables RLS on newly created public tables and logs failures; it does not create policies and does not retroactively enable RLS on the 14 existing tables.

**Classification:** Confirmed excessive EXECUTE grants and a Security Advisor RPC exposure warning. A successful direct PostgREST invocation was **not** tested; do not infer successful exploitation from the warning alone. The function was not invoked. Its event-trigger-only return type and invocation semantics require careful validation before selecting the least disruptive containment. Do not drop/replace the function or event trigger, and do not revoke privileges without explicit approval and a tested plan.

### 36.4 Operational decision

The production security blockers remain unresolved and unchanged. The branch-only UI/export containment does not protect the live deployment until separately approved and deployed. Preserve `app_storage` and all 45 image keys. The next production-security step is a reviewed, reversible containment proposal covering the unauthenticated Netlify endpoint, public table grants/RLS, and `rls_auto_enable()`, with exact rollback and application-compatibility tests. No such production step is authorized by this read-only audit.


### 36.5 PostgreSQL event-trigger invocation semantics

The production server is PostgreSQL 17. Its official documentation states that the special `event_trigger` return type signals that the function is to be invoked as an event trigger (not an ordinary application function): https://www.postgresql.org/docs/17/event-trigger-definition.html#EVENT-TRIGGER-DEFINITION. The PL/pgSQL trigger documentation likewise describes `event_trigger` as the required return type for event-trigger functions: https://www.postgresql.org/docs/17/plpgsql-trigger.html#PLPGSQL-TRIGGER.

This makes the Security Advisor's RPC-route warning a reason to review the excessive EXECUTE ACL, but **does not establish that a normal PostgREST RPC call can successfully execute this event-trigger function**. No direct invocation was attempted. Record the confirmed issue as overbroad EXECUTE privileges plus Advisor warning; classify successful RPC execution as unverified and do not test it against production.

## 37. Transfer lifecycle event-integrity hardening — 2026-12-06

A further branch-only review strengthened the design-stage helper `maintenance-site/netlify/functions/lib/equipment-transfer-policy.js`.

The history validator now rejects:
- approval events not attributed to the `مدير الصيانة` role;
- lifecycle event timestamps that move backwards;
- a received/completed history without an explicitly accepted destination receipt;
- a completed event attributed to someone other than the recorded destination receiver;
- completion source/destination values inconsistent with the transfer;
- a resulting asset version other than exactly `sourceAssetVersion + 1`.

Added a regression test for forged approval, rejected receipt, reversed event time, and altered completion version. GitHub Actions Push run `47663340490` and PR run `47663342992` both completed successfully on commit `fea6a01c7ac497956aae24da26b7e3d90296bd69`. The workflow also passed `node --check maintenance-site/app.js`.

**Limitations:** this remains a pure design/test reference and is not wired to the application, Netlify endpoint, Supabase, or RLS. Role names stored in events are not cryptographic proof of actor identity or site membership; a future server implementation must derive actors and memberships from verified authentication and trusted records, and must persist lifecycle transitions atomically. No production data, SQL, permissions, deployment, or merge changed.

## 38. Authentication scope and account reconciliation readiness — 2026-12-06

### 38.1 Policy prototype correction

Review of the design-stage authorization helper found that its common site-scope guard also required a resource site for global system-administration actions. That would incorrectly block a system administrator with no operational site assignment from managing global roles/security settings or global account profiles.

The prototype now treats `USER_ROLE_MANAGE` and `SECURITY_MANAGE` as global actions (still granted only to `مدير النظام` by the role matrix), and permits `مدير النظام` to manage account profiles globally. `مدير الصيانة` account management remains site-scoped. Operational reads and writes remain site-scoped, including system-administrator work-order visibility unless explicit site membership is supplied.

Regression tests cover global administrator actions with an empty operational site list and verify that maintenance-manager account management remains site-scoped. This is a correction to the isolated reference policy, not a production authorization change.

### 38.2 Account mapping register

Added `AUTH_ACCOUNT_RECONCILIATION_TEMPLATE.md`. It provides nine blank slots corresponding only to the previously observed count of nine legacy application-user records. It contains no usernames, IDs, password fields, hashes, recovery secrets, or actual user values.

The register requires independent identity and recovery-channel verification, explicit active/disabled decisions, one of the six approved role names, primary and additional site memberships, one-to-one Auth UUID mapping, owner approval, and a blocked state for unresolved accounts. It prohibits fuzzy role mapping, username-only identity matching, automatic account merging, and copying credentials into the register.

### 38.3 Current blockers remain

- Supabase Auth had zero users/identities/sessions at the last metadata-only production inspection.
- The live browser application still loads the legacy user collection before login.
- The Netlify data endpoint still accepts collection GET/POST without verifying an end-user session, role, or site scope.
- Legacy role/site values have not been read or reconciled account-by-account in this phase.
- No recovery-channel verification or one-to-one Auth mapping exists yet.
- Production RLS remains disabled across the 14 public tables at the last verified inspection.

No account values were read in this task. No Auth user was created, invited, disabled, or modified. No password or role/site assignment changed. No SQL, RLS, grants, production endpoint, deployment, merge, or data migration was executed.

## 39. Table-by-table RLS and site-isolation matrix

Added `RLS_POLICY_MATRIX_DESIGN.md` as a separate design artifact. It records the target scope source and SELECT/INSERT/UPDATE/DELETE intent for all 14 existing public tables, cross-table invariants, missing model capabilities, isolated implementation order, and mandatory negative tests.

Important design decisions captured:
- `app_storage` cannot be isolated by simple row-level policies because each JSON array contains records from multiple sites. Direct browser access must ultimately be replaced by an authenticated server boundary that filters individual records and performs atomic version-checked writes; no shortcut policy on the collection key is safe.
- Work-order scope follows linked equipment; technician access additionally requires trusted assignment.
- Work-order parts must validate both work-order and inventory site.
- Transfers require both source and destination scopes and a manager-only final approval; asset location changes only after accepted destination receipt.
- The current single `users.site_id` cannot represent multiple/temporary memberships or per-site engineer assignment.
- Supplier visibility needs an explicit shared-vendor rule because the inspected table has no site column.
- RLS rollout must follow Auth mapping, data model reconciliation, and isolated policy tests; never enable RLS with no tested policies.

This is design only. No SQL, table, policy, grant, trigger, function, Auth account, production endpoint, or deployment was changed.

## 40. Future equipment telemetry architecture

Added `FUTURE_EQUIPMENT_TELEMETRY_ARCHITECTURE.md` as a conceptual reference for the later remote-monitoring phase. It covers per-device identity and credential lifecycle, device-to-asset binding, MQTT-vs-HTTPS decision criteria (left intentionally open until actual hardware is known), canonical telemetry envelope, time-series storage layers, offline/replay handling, threshold/alert rules, role/site-aware dashboards, operational reliability, and integration with existing equipment/work-order records.

The design explicitly prohibits direct device writes to the browser-facing `app_storage` endpoint, shared fleet credentials, privileged keys in firmware, trusting payload-supplied asset/site IDs, or silently rewriting historical readings. It also defines how delayed data, device offline states, alert deduplication, and device reassignment should be handled.

No device, protocol, broker, endpoint, table, queue, extension, key, alert, or integration was created. Protocol selection awaits actual device models and vendor capability evidence.

## 41. Enterprise UI modernization blueprint

Added `UI_MODERNIZATION_BLUEPRINT.md` to define a safe page-by-page redesign path for the live Arabic RTL application. It covers source recovery, a restrained enterprise visual system, role-oriented dashboards for the six approved roles, navigation, shared components, localization/accessibility, page sequencing, and regression gates.

The blueprint records that the historical readable JSX can be recovered from Git commit `f381a7b` (embedded in the historical `maintenance-site/index.html`), but it is a React 18.2/Babel reference and the current shipped bundle contains React 19.2.8. It must not be wired back into production without reproducible-build proof. The historical ImportPanel path remains excluded pending a separate review.

No page, source file, component, dependency, or bundle was changed for this design. No deployment occurred.

## 42. Test Supabase environment readiness review

Added `TEST_ENVIRONMENT_READINESS_2026-12-06.md` following a fresh read-only inspection of `maintenance-test` (`fjmjvehivjcodevqhihe`).

Confirmed: project active on PostgreSQL 17.12; all 14 public tables exist and are empty; RLS enabled on all 14; zero public policies; inspected table privileges present for service_role but not anon/authenticated; migration history empty; no Edge Functions; no application functions or project-specific event triggers observed.

**Readiness decision:** this is not a production clone and is not ready for production-data or account-migration rehearsal. Its schema provenance is unclear because tables exist while the migration registry is empty. Preserve it unchanged until provenance is established. It can potentially host synthetic policy experiments after explicit schema-change approval.

Also recorded the current Netlify handler boundary: key allowlist and array validation exist, but no end-user token/session verification, trusted role/site derivation, or atomic expected-version check exists; wildcard CORS remains. The API key in the handler is a publishable/public key, not a service-role secret. The missing authentication and site enforcement—not the public key's mere presence—are the security concerns.

No test or production SQL writes, migrations, grants, policies, Auth changes, resets, or deployments were performed.

## 43. Isolated verified-auth boundary prototype

Added `maintenance-site/netlify/functions/lib/auth-boundary.js` and `maintenance-site/test/auth-boundary.test.js`.

The helper requires two injected server-side dependencies:
- `verifyAccessToken(token)`, which must verify the bearer token with Supabase Auth rather than decode an unverified JWT locally;
- `resolvePrincipal(authSubject)`, which must resolve the existing business user, active state, approved role, and site memberships from trusted server-side records.

The helper rejects missing/malformed/invalid tokens, resolver failures, unmapped subjects, Auth-subject mismatches, disabled accounts, unknown roles, and malformed site membership. It returns only the minimum actor context and deliberately ignores request-body identity/role/site claims. It never returns the bearer token, email, password fields, or raw JWT claims.

The module is **not connected to the live data handler**. The current test project has no Auth users or mapping records, so the callbacks are dependency-injected in unit tests; no real token, account, or database query was used. A future implementation must use the actual Supabase Auth user-verification endpoint/client and a reviewed trusted mapping store, then pass integration and negative tests before any handler rollout.

The test suite is included by the existing GitHub Actions glob `maintenance-site/test/*.test.js`. The latest commit's push and PR workflows have completed the syntax-check and test command successfully; final run status is being checked before declaring CI green.

## 44. Auth identity and site-membership schema design

Added `AUTH_IDENTITY_AND_SITE_MEMBERSHIP_SCHEMA_DESIGN.md`. It defines a one-to-one Auth-subject-to-existing-business-user mapping, separate primary/additional/temporary site memberships, explicit per-site maintenance-engineer assignments, trusted per-request authorization resolution, role-specific scope, and a staged account-by-account migration.

The design preserves legacy business `user_id` values, prohibits copying legacy passwords/hashes into the mapping, treats unresolved accounts as blocked, and separates global system-administration powers from operational site access. It explicitly retains the existing `users.site_id` compatibility field until all readers/writers and rollback paths are proven.

No DDL, migration, table, index, Auth user, invitation, account mapping, membership, or production change was created.

## 45. Historical UI source recovery security gate

A read-only scan of the historical JSX embedded in `maintenance-site/index.html` at commit `f381a7b` found a hard-coded fallback administrator credential pattern and the historical `ImportPanel` path absent from the current shipped bundle. It also confirms the historical React 18.2/Babel runtime differs from the current React 19.2.8 bundle.

The historical JSX is therefore not safe to copy into the active source tree or wire into the live app as-is. The fallback path must be removed, ImportPanel kept excluded pending review, and a reproducible build plus source/bundle parity demonstrated first. The inspected JSX segment did not match a service-role key, Supabase secret key, or JWT-shaped credential in a limited scan; this is not a complete secret audit.

This is a finding about a historical Git revision, not proof that the current shipped bundle still contains that fallback. The current remediation branch already removed the fallback path from the shipped bundle. No historical source was copied or changed.

## 46. Versioned collection writes and attachment integrity

Added `CONCURRENCY_AND_ATTACHMENT_SAFETY_DESIGN.md` after a fresh read-only review of the shipped browser save path and both identical Netlify handler copies.

Confirmed browser behavior: the client performs a separate GET/hash check before sending a full-array POST, then performs a GET after the save but checks only array length. The endpoint has no expected-version field, atomic compare-and-swap, committed digest, or idempotency record. This leaves a time-of-check/time-of-use race where two writers can both pass the check and the later stale full-array POST can overwrite the earlier writer. This is a confirmed implementation risk; no particular historical lost update was proven.

Added the pure design-stage helper `maintenance-site/netlify/functions/lib/versioned-write-policy.js` and 10 isolated tests. It evaluates expected/current version matching, 409 stale/future conflicts, idempotent replay, same operation ID with different digest, invalid metadata, and version exhaustion. It does not compute cryptographic digests, lock rows, write to a database, or provide transaction atomicity; it is not connected to the endpoint.

The design specifies a server-side transaction that authenticates/authorizes, locks the collection version, checks idempotency, compares expected version, writes the value and increments version, records operation metadata, and commits atomically. It also defines a staged immutable image upload + parent-reference commit workflow and orphan/broken-reference reconciliation without automatic deletion.

No SQL, schema, RPC, trigger, endpoint, browser bundle, image, data, storage, deployment, or production/test write was performed.

## 47. Online migration and cutover strategy

Added `ONLINE_DATA_MIGRATION_AND_CUTOVER_PLAN.md` to address continued writes while the live system is being migrated. The plan keeps `app_storage` authoritative, establishes a read-only baseline, requires atomic per-key version/change markers before online copying, copies into additive shadow targets, catches up dirty keys while users continue working, compares shadow reads, and uses an explicit cutover barrier. Rollback must reconcile writes made after cutover; restoring an old backup is not an acceptable rollback if it loses newer user changes.

The plan explicitly retains all current collection/image keys, IDs, references, and image bytes; preserves unknown fields until mapped; prohibits copying from empty normalized tables as the source; and requires no unresolved marker, relationship, or image reference before cutover.

No data was copied and no source or target database changes were made.

## 48. Normalized maintenance domain model

Added `TARGET_DOMAIN_MODEL_DESIGN.md` as the conceptual domain model for the future normalized platform. It covers organization/access, asset register and lifecycle, requests/work orders/execution cycles, PM plans and executions, per-site warehouses and inventory ledger, procurement/invoices, equipment transfer approvals/handover/receipt, audit and notifications.

The model preserves the existing asset IDs/barcodes and legacy user IDs, treats `app_storage` as the authoritative source until approved cutover, and explicitly forbids inventing missing historical assignments, PM executions, stock transactions, approvals, transfer handovers/receipts, or audit events. It includes relationship and integrity rules, six-role workflow boundaries, site-scope rules, and staged implementation order.

This is a conceptual model only. No DDL, schema, table, view, index, policy, grant, migration, or data movement was performed.

## 49. Source-to-target field mapping matrix

Added `SOURCE_TO_TARGET_MAPPING_MATRIX.md` for all 11 currently inventoried collection keys and 45 dynamic image keys. It records the known source fields, proposed target entities, mapping confidence, required identifier/site/relationship checks, and explicit unknowns.

Important discrepancies are called out rather than guessed: four legacy role rows versus six approved roles; mixed site IDs/names and duplicate names; differing work-order field evidence between static source inventory and production object metadata; PM records with only ID/equipment/notes confirmed; spare-part quantity without a movement ledger; transfer records without verified approval/handover/receipt; and 45 image keys whose exact parent/hash mapping still needs payload-level verification.

The matrix prohibits synthesizing missing historical events or using empty normalized tables as a source. It defines the exact read-only extraction and reconciliation package required before any approved migration.

No production payload or image was read/copied/changed as part of writing this matrix. No SQL, DDL, target schema, Auth, policy, endpoint, or deployment was changed.
