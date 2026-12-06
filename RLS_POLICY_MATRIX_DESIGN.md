# RLS and site-isolation policy matrix — design only

**Date:** 2026-12-06  
**Status:** Design/review artifact only. No SQL or production policy changes.  
**Production project:** `ccypshhswmzsyevprzyt`

## 1. Non-negotiable constraints

- Production is live. Do not enable RLS, FORCE RLS, change grants, create policies, alter triggers/functions, or deploy an authorization bridge without a separate explicit execution approval.
- Do not apply blanket `ENABLE ROW LEVEL SECURITY` or revoke all `anon`/`authenticated` privileges as a shortcut. With no tested policies, this could break the current application.
- Preserve every `app_storage` collection row, record ID, image key, relationship, timestamp, and concurrent write.
- Do not migrate from the currently empty normalized operational tables as if they were authoritative.
- The current browser client and data function are not trusted identity boundaries. Never accept role, user ID, site ID, or assignment claims from request JSON.
- The server must verify a Supabase Auth access token and resolve its Auth subject to an active legacy business user and trusted role/site assignments.
- The service-role key, if ever required for a server-only bridge, must remain in the server secret store and never be sent to the browser.

## 2. Confirmed architectural baseline

At the last read-only production inspection on 2026-12-06:
- All 14 public tables had RLS disabled and no public-table policies.
- `anon` and `authenticated` had SELECT/INSERT/UPDATE/DELETE privileges on all 14 tables.
- Supabase Auth had zero users, identities, and sessions.
- Operational collections remain in `app_storage` JSON arrays; the normalized operational tables are not the current source of truth.
- The `app_storage` table has one row per key, a JSONB `value`, and `updated_at`; it has no per-record site ownership column.
- `users` currently has one `site_id` FK, which cannot express the approved multi-site assignments or time-bounded temporary assignments.
- Work-order site scope is derived through linked equipment in the existing model; the work-order table itself has no site column in the inspected normalized schema.
- Supplier rows have no site scope column in the inspected schema.

These are point-in-time findings, not a claim that the live database has not changed since inspection. Revalidate metadata before any future execution.

## 3. Policy matrix by existing public table

The matrix describes the target policy intent, not executable SQL. Exact predicates must be derived from verified Auth identity and trusted relations, and tested in an isolated clone.

| Table | Row ownership / scope source | SELECT intent | INSERT / UPDATE intent | DELETE intent / special controls |
|---|---|---|---|---|
| `app_storage` | Current row contains an entire cross-site JSON collection; no per-record site key | No direct browser access. Serve only through authenticated server API that filters individual records by trusted site scope | No direct browser writes. Server validates each record, site, relationship, action, and expected collection version; use atomic compare-and-swap transaction | No physical deletion through client. Keep collection and image-key compatibility until verified cutover |
| `sites` | Site ID | Only authorized site list; global site catalog administration is separately controlled | System administrator manages site master data through audited server operation; avoid renaming IDs used as references | No hard delete; deactivate/retire with reference checks |
| `roles` | Global role catalog | Authenticated users receive only minimum role labels needed for UI; never trust client-provided permissions | System administrator only; enforce exactly six approved business role names through reviewed mapping, not bulk rename | No delete while referenced; permission changes are audited |
| `users` | Auth subject mapping plus active business user and approved memberships | Self minimum profile; authorized account administrators may read limited account profile in their scope; never expose password/hash/secret columns | Admin and maintenance manager may manage account profiles within their permitted scope; only system administrator changes role/permission; auth mapping is server-controlled | Disable/revoke rather than delete; credentials and recovery handled by Auth provider |
| `equipment` | `site_id` | Users with membership in the equipment site; technician visibility further restricted where operation requires assignment | Server validates site membership, immutable equipment ID/barcode, lifecycle transition, and role/action | No permanent delete; archive/retire via controlled lifecycle |
| `employees` | `site_id` | Site members with personnel access; technician receives only minimum necessary colleague data | Authorized site personnel operation; employee identity and primary site changes audited | No hard delete; deactivate with history preserved |
| `attendance` | Employee's site, optionally linked work order | Authorized site supervisor/manager and the employee's own permitted attendance view | Server validates employee/site and optional work-order scope; prevent spoofed actor/timestamps | No hard delete; corrections are compensating, audited records |
| `work_orders` | Linked equipment site, plus trusted reporter/assignee | Site members; technician only if assigned; other roles by action matrix | Server validates equipment site, reporter, assignment, priority, status transition, and role | No physical delete; cancellation/reopen are explicit lifecycle events. Closure requires mandatory evidence |
| `preventive_maintenance_plans` | Linked equipment site | Authorized members of equipment site | Engineer authors technical plan; manager approves; supervisor assigns; officer schedules/follows up; technician executes assigned work | No hard delete; supersede/version plans and preserve completion history |
| `spare_parts` | `site_id` / independent site warehouse | Authorized members of the part's site only | Receipts/issues/returns/count changes must use a stock ledger and approved workflow; no direct client balance overwrite | No hard delete; archive catalog item while preserving stock history |
| `work_order_parts` | Both linked work-order site and spare-part site | Only if both references are valid and same authorized site | Server verifies same-site relationship, WO state, part availability, and approved issue/return event | No direct delete; reverse with compensating stock movement |
| `suppliers` | No site field in inspected schema; potentially shared vendor master | Limited vendor master access based on explicit business permissions; no automatic assumption that every site user can see all commercial details | Manager approves technical qualification; engineer technical evaluation; supervisor service quality; officer maintains records; commercial approval may be external | No hard delete while referenced; deactivate vendor |
| `purchase_requests` | Requesting user + referenced part/site + supplier | Authorized site members involved in request; requester can follow own request | Technician/officer creates; engineer reviews technical specification; manager approves maintenance request; server validates site and linked part/supplier consistency | No hard delete; reject/cancel with reason and approval history |
| `equipment_transfers` | Both source and destination sites plus equipment | Users authorized for relevant source/destination steps; final approver sees both sites | Manager alone final-approves; source handover and destination receipt are separate authenticated events; asset site changes only after accepted receipt | No hard delete; reject/cancel/compensate with preserved history |

## 4. Cross-table invariants

1. A work order's effective site must match its linked equipment's current site at creation. Historical transfer/reopen semantics must not rewrite prior work-order history.
2. A technician may read or update work-order execution details only when the trusted assignment matches that Auth-mapped business user. A client-supplied technician ID is never sufficient.
3. Work-order parts must reference a work order and a part belonging to the same authorized site. Stock issue/return must be represented as ledger events, not direct quantity replacement.
4. A transfer references both source and destination sites. Approval requires the maintenance manager's trusted identity; final equipment site change occurs only after destination receipt is accepted.
5. PM plan scope follows linked equipment. A technician sees only assigned PM execution tasks.
6. Purchase request scope must reconcile requesting user, spare part, supplier, and site. Supplier has no site column today, so vendor master visibility needs a separately approved global/site rule.
7. Employee/attendance scope follows employee site, and optional work-order references must also be valid for the same site.
8. All role and site membership checks are resolved server-side from verified Auth subject and trusted database records. Browser UI checks are supplemental only.
9. Temporary site assignments are explicit, bounded, auditable memberships; they do not overwrite the primary site.
10. The system administrator's global security/role authority is separate from operational site membership. Operational data visibility remains limited to explicitly approved site scope until the business owner expressly defines broader oversight visibility.

## 5. Missing model capabilities to resolve before policy implementation

These are design gaps, not authorization to add tables:
- A one-to-many user/site membership model, including primary vs additional vs temporary assignment and validity dates.
- Explicit per-site maintenance-engineer assignment.
- A trusted Auth-subject-to-existing-business-user mapping with active/disabled state and one-to-one uniqueness.
- Explicit technician-to-work-order and technician-to-PM-task assignment history.
- A stock movement ledger for receipt, issue, return, reservation, and approved count adjustment.
- Transfer approval, source handover, destination receipt, and compensating event history.
- Work-order execution cycles, closure evidence, waiting/suspension intervals, and closure actor/time.
- A record-level or partitioned storage model that supports site filtering and atomic writes without exposing mixed-site JSON arrays.
- A documented shared-supplier visibility rule.
- Attachment ownership/site association and private storage policies.

## 6. Recommended implementation order (isolated clone only)

1. Verify backup restore, including all separately keyed image payloads, and confirm production writes are accounted for.
2. Reconcile all existing business users and sites without reading or copying password fields. Confirm duplicate site-name ambiguities manually.
3. Implement and test Auth subject mapping and server-side profile resolution in an isolated environment.
4. Keep legacy `app_storage` authoritative while building a trusted server API that authenticates each request, filters each record by site, validates relationships, and performs atomic version-checked writes. Do not expose raw mixed-site collections to the browser.
5. Add additive site membership and audit structures only after a reviewed schema design and explicit approval; preserve existing `users.site_id` as primary-site compatibility until cutover.
6. Implement per-table RLS policies on normalized, site-aware structures and validate same-site allow / cross-site deny for all six roles.
7. Test attachments, image keys, export, imports, all workflows, concurrency, and account recovery.
8. Perform a rehearsal with production-like data in an isolated project and compare IDs, values, relationships, image hashes, and event histories.
9. Obtain separate approval for production changes. Apply small reversible changes with transaction/rollback, monitoring, and no stale-snapshot restore over newer writes.

## 7. Mandatory negative tests before any production RLS/grant change

- Unauthenticated SELECT/INSERT/UPDATE/DELETE denied.
- Invalid/expired/revoked token denied.
- Disabled or unmapped user denied.
- Forged user ID, role, site ID, assigned technician, or target record ID in request body ignored/rejected.
- Every role tested against every action, including prohibited actions.
- Cross-site read, write, update, attachment read, and transfer attempts denied.
- Engineer sees only explicitly assigned sites; primary and temporary memberships behave independently.
- Technician cannot read or edit an unassigned work order.
- Supervisor can close but cannot open/reopen work orders.
- System administrator cannot directly open/close/reopen work orders.
- Only maintenance manager can finally approve equipment transfers and inventory adjustments.
- Work-order/part/purchase references cannot cross site boundaries.
- Collection version conflicts return a safe conflict response; concurrent unrelated updates are not lost.
- Dynamic invoice/spare-part image keys remain private and accessible only through authorized parent records.
- No business record is physically deleted by generic UI or API actions.
- Six-role UI, exports, search, filters, and reports do not leak cross-site data.

## 8. Explicit non-actions

This file contains no executable SQL, migration, policy definitions, grants, or deployment instructions. It is not a production change request. No production database or user data was modified, no RLS was enabled, no grants were revoked, and no endpoint behavior was changed while preparing this matrix.
