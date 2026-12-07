# Six-role workflow and UI acceptance matrix

**Date:** 2026-12-06  
**Status:** Approved functional design reference; not wired to production.  
**Scope:** Six approved roles, operational actions, site scope, role dashboards, acceptance tests.

## 1. Authorization invariants

1. Authorization derives from a verified server identity and trusted role/site membership. Never trust user ID, role, site ID, assigned technician, or approval actor supplied by the browser.
2. Every operational query and mutation is constrained by explicit site membership and the resource's authoritative site relationship.
3. System Administrator global account/security authority is separate from operational work-order authority. It does not grant direct work-order open, close, or reopen permission.
4. Maintenance Manager and Maintenance Engineer may open, close, and reopen work orders. Maintenance Supervisor may assign and close but may not open or reopen. Technician executes assigned work only. Maintenance Officer coordinates and tracks but has no technical approval authority.
5. Only Maintenance Manager gives final approval for equipment transfers and inventory count adjustments.
6. Equipment site changes only after source handover and destination receipt are accepted.
7. Stock balances derive from append-only movements; direct balance overwrites are prohibited.
8. Reopening creates a new execution cycle and preserves every prior closure.
9. No permanent deletion of operational assets, requests, work orders, inventory movements, transfers, approvals, or audit history. Use cancellation, retirement, disablement, or compensating events.
10. UI hiding is usability only; server authorization and database controls are mandatory.

## 2. Role responsibility matrix

| Capability | System Administrator | Maintenance Manager | Maintenance Engineer | Maintenance Supervisor | Technician | Maintenance Officer |
|---|---|---|---|---|---|---|
| Global security settings and session revocation | Full | No | No | No | No | No |
| Create/edit/disable user profile | Full | Assigned site scope | No | No | No | No |
| Assign roles/permissions and activation tokens | Full | No | No | No | No | No |
| Operational read access | Explicit oversight, read-only by default | Assigned sites | Explicitly assigned sites | Assigned sites | Assigned sites, task-limited | Assigned sites |
| Create maintenance request | Oversight only | Yes | Yes | Yes | Yes | Yes |
| Technical diagnosis/severity | No | Oversight/exception | Yes | Operational triage | Record observations | Coordinate |
| Set operational priority | No | Approve critical/exception | Recommend | Yes | Report urgency | Record |
| Open work order | No | Yes | Yes | No | No | No |
| Assign/reassign technician | No | Oversight/exception | Recommend | Yes | No | Coordinate only |
| Execute work order | No | No | Supervise technically | No direct execution | Assigned work only | No |
| Close work order | No | Yes | Yes | Yes | No | No |
| Reopen work order | No | Yes | Yes | No | No | No |
| Define PM technical content | No | Administrative approval | Define | Distribute/monitor | Execute checklist | Schedule/track |
| Final equipment transfer approval | No | Yes | Technical review | Coordinate | Evidence if assigned | Coordinate |
| Inventory count adjustment approval | No | Yes | Technical review | Count/review | Record evidence | Coordinate |
| Spare-part technical need | No | Financial/exception approval | Define need | Review | Request/use/receive | Coordinate |
| Purchase request | No | Maintenance approval | Technical review | Justify need | Create request | Create/track |
| Supplier evaluation | No | Management decision | Technical evaluation | Delivery feedback | Field feedback | Register/track |
| Audit history | Security oversight | Assigned operational scope | Assigned operational scope | Assigned operational scope | Own/task scope | Assigned operational scope |

“Assigned sites” means explicit current membership, not automatic company-wide access. Temporary assignments must be time-bounded and auditable. System Administrator global account/security functions are not site-scoped, but operational access remains separately granted and read-only unless explicitly approved.

## 3. Work-order transitions

| Action | Authorized role(s) | Mandatory controls |
|---|---|---|
| Create/open | Maintenance Manager, Maintenance Engineer | Valid asset/site, requester, reason, priority, server actor |
| Assign/reassign | Maintenance Supervisor | Site scope, technician eligibility, reason, old/new assignee, actor/time |
| Execute | Assigned Technician | Assignment match; execution notes and timestamps |
| Suspend/wait | Technician records; Supervisor oversees | Reason, responsible party, start, expected date, resume event; distinguish wait from active work |
| Technical completion | Assigned Technician records | Work done, diagnosis, actions, parts, labor if applicable, post-repair test, resulting condition |
| Close | Manager, Engineer, Supervisor | Required evidence, actor/time, no missing mandatory fields |
| Reopen | Manager, Engineer | Reason; new execution cycle; prior closure immutable |
| Cancel | Authorized management workflow | Reason, actor/time; never delete record |

System Administrator does not open, close, or reopen work orders.

## 4. Transfer and inventory invariants

### Equipment transfer
Request → Maintenance Manager approval/rejection → source handover → destination receipt → update asset site.

- Approval actor must be Maintenance Manager.
- Both sites and actor scopes must be validated.
- Destination receipt must accept the same asset and approved transfer.
- Asset ID and barcode remain unchanged.
- Authoritative site changes only after accepted receipt.
- Reversal is a compensating event; never erase the original transfer.

### Inventory
- Each site has an independent warehouse/stock scope.
- Receipts, issues, returns, reservations, adjustments, and transfers are immutable ledger events.
- Current balance is derived from posted movements.
- Count adjustment requires before/after count, reason, counter, reviewer, final Manager approval, and timestamp.
- Work-order part issue validates both work-order site and warehouse/part site.
- No cross-site stock movement without approved stock transfer.

## 5. Role-oriented dashboards

| Role | Primary dashboard content | Authorized actions |
|---|---|---|
| System Administrator | System health, account status, security alerts, audit overview, configuration | User profiles, roles/permissions, activation tokens, session revocation |
| Maintenance Manager | Site portfolio, critical/overdue work, approvals, PM compliance, cost and stock exceptions | Open/close/reopen, final transfer/count/purchase approvals, site-scoped profile management |
| Maintenance Engineer | Assigned-site asset health, failure patterns, technical backlog, PM plans, repeat faults | Technical assessment, PM definition, open/close/reopen, technical reviews |
| Maintenance Supervisor | Daily work queue, technician workload, waiting/suspended work, SLA and safety exceptions | Assign/reassign, operational priority, close work orders, review execution |
| Technician | Assigned work, today's PM checklist, parts required, safety instructions, pending submissions | Execute assigned work, record diagnosis/actions/readings, request/receive parts, submit completion |
| Maintenance Officer | Requests needing triage, schedules, procurement follow-up, invoice/document completeness | Create/track requests and purchase requests, coordinate schedules, administrative updates within scope |

Dashboard metrics must use authorized records only. Empty states must not be confused with permission or loading failures. Each KPI documents its definition, time window, and site scope.

## 6. Cross-cutting UI acceptance

- Arabic RTL default and English LTR, preserving record semantics.
- Responsive desktop, tablet, and field-mobile layouts.
- Tables support pagination, sorting, search, explicit site filters, and safe loading/error/empty states.
- Required fields validated in UI and server.
- Critical actions require confirmation and explain their effect; no operational permanent-delete action.
- Attachments remain private and authorized through parent records.
- Exports include only authorized scope and exclude passwords, hashes, tokens, and secrets.
- CSV formula injection is neutralized.
- New sensitive audit events are server-generated and not silently truncated.
- Version conflicts preserve unsaved input and offer reconciliation; never silently overwrite newer records.
- Keyboard navigation, visible focus, semantic labels, contrast, and screen-reader announcements.

## 7. Mandatory acceptance test groups

### Identity and authorization
- Missing, expired, revoked, malformed, disabled, and unmapped identities are denied.
- Browser-supplied actor, role, site, assignee, and approver claims are ignored.
- All six roles are tested against every protected action, including prohibited actions.
- Multi-site and temporary membership expiry are enforced server-side.
- Global account/security administration works without operational site membership but does not grant operational mutation.

### Site isolation
- Same-site permitted access succeeds.
- Cross-site read, search, export, attachment, update, and delete attempts are denied.
- Work-order site derives from authoritative equipment relation.
- Work-order parts validate work-order and stock-site consistency.
- Transfer validates source and destination scope.
- Supplier visibility follows an explicit shared-vendor rule.

### Workflow integrity
- Supervisor cannot open/reopen but can close with complete evidence.
- Technician cannot execute/read an unassigned work order.
- Technician cannot close/reopen/delete.
- Manager/Engineer reopen creates a new cycle without rewriting prior closure.
- Transfer approval alone does not move asset; accepted destination receipt does.
- Inventory adjustment cannot post without final Manager approval.
- PM plan edits do not rewrite historical PM executions.
- Cancellation/reversal preserves original records.

### Data integrity and concurrency
- Preserve legacy IDs, barcodes, references, optional fields, and image keys.
- Stale writes are atomically rejected; unrelated changes are not lost.
- Retried operations are idempotent.
- Attachment references remain consistent; staged orphans are detectable and recoverable.
- Migration parity compares IDs, field digests, relationships, and image hashes, not counts alone.

### Reporting and UI
- Dashboard KPIs reconcile to documented queries and authorized scope.
- Arabic/English, RTL/LTR, mobile, keyboard, and accessibility checks pass.
- Search, filters, pagination, print, and export preserve site isolation.
- UI state is never treated as the authorization boundary.

## 8. Implementation gates

1. Fresh production inventory and account/site reconciliation.
2. Auth boundary and trusted principal mapping.
3. Additive membership model and server-side API authorization.
4. Atomic versioned writes and server audit/change capture.
5. RLS policies for normalized site-aware tables, with negative tests.
6. Work-order and transfer lifecycle enforcement.
7. Inventory ledger and PM execution foundations.
8. Role dashboards page by page with regression tests.
9. Isolated migration rehearsal, attachment hash parity, online catch-up, and rollback rehearsal.
10. Separate explicit approval before every production schema, permission, data cutover, or impactful deployment operation.

## 9. Current blockers

- Production operational data remains in public.app_storage; normalized public tables are not a replacement source.
- The production public schema was re-inspected read-only on 2026-12-06; earlier detailed security inspection found RLS disabled on all 14 public tables. Reverify immediately before remediation.
- Supabase Auth had no mapped legacy accounts in the documented inspection; identity/recovery verification remains outstanding.
- Legacy user/site/role mapping is unresolved.
- The current Netlify data endpoint is not yet an authenticated, site-filtering, atomic-write API.
- Historical execution, approval, inventory movement, and transfer receipt evidence is incomplete.
- A verified isolated clone and attachment-level parity rehearsal are prerequisites for migration.
- Current UI remains a legacy single-page application; this matrix is not a UI implementation.

## 10. Explicit non-actions

This document changes no production behavior. No user, role, permission, site membership, database schema, RLS policy, grant, endpoint, application bundle, or deployment was changed. No production values were copied or modified by authoring this document.
