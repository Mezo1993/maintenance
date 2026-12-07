# Authorization Policy Decision Register — Proposed Defaults (2026-12-07)

**Status:** Recommended design defaults for review; not production authorization and not a request to change live users or permissions.  
**Authority:** Derived from the six role definitions and workflow requirements already approved for the project. Any policy implementation still requires review and separate production approval.

## 1. Decisions that can be derived safely from approved role definitions

| ID | Policy question | Recommended default | Rationale / guardrail |
|---|---|---|---|
| P-01 | Does system administrator have global operational visibility? | **Yes, read-only oversight**, through a separate `dashboard.global.read` / `report.global.read` action | The approved role includes general oversight. This must not grant global create/update/approve or direct work-order lifecycle actions. Keep global security audit separate from operational audit. |
| P-02 | Is maintenance manager global? | **No. Site-scoped only**, based on explicit assigned site memberships | The approved role manages maintenance operations, but not automatically every branch. Cross-site actions require membership in every involved site. |
| P-03 | Can system administrator directly open, close, or reopen work orders? | **No** | Previously agreed role workflow reserves these operational decisions to maintenance manager/engineer; admin oversight is not operational execution. |
| P-04 | Can supervisor open or reopen work orders? | **No.** Supervisor may assign/follow up and close/verify only within the approved close workflow | Consistent with the agreed supervisor responsibilities and current policy prototype. |
| P-05 | Can technician see all work orders at their site? | **No. Assigned work orders only** | Enforce per record on the server using persisted assignment history/current assignment. Site membership alone is insufficient. |
| P-06 | Can manager change user roles or permissions? | **No.** System administrator only | Manager may manage permitted account profile/status fields within assigned sites; role/permission changes remain global admin-only. |
| P-07 | Can any role permanently delete operational records? | **No permanent deletion** for equipment, work orders, transfers, invoices, inventory movements, PM history, or audit events | Use lifecycle status, cancellation, archive, or superseding events with reason and actor. Any exceptional privacy/legal erasure process is separate and audited. |
| P-08 | Who approves final transfer? | **Maintenance manager** | Preserve the previously approved final-approval authority. Technical review, coordination, source handover, and destination receipt remain distinct events. |
| P-09 | Who approves stock adjustment? | **Maintenance manager** | Require count evidence, before/after quantity, reason, requester, approver, and immutable stock movement. Never edit balance directly. |
| P-10 | Can client/browser author activity log entries? | **No** | Server derives actor, action, resource, and site; event is append-only and committed with the business operation or durable outbox. |
| P-11 | Can export bypass normal row-level access? | **No** | Export uses the same per-record scope and field projection as the corresponding read action, with a separate auditable export action. |
| P-12 | Are unresolved legacy site references automatically mapped by display name? | **No** | Keep restricted until independently evidenced and reviewed; never infer from similar names or current equipment location. |

## 2. Decisions needing a narrowly defined workflow, with recommended defaults

### P-13 — Transfer handover and destination receipt

**Recommended default:**
- Maintenance officer coordinates the transfer and required documents.
- Maintenance supervisor records or verifies source handover only when explicitly assigned to the source site.
- Maintenance supervisor at destination records or verifies receipt only when explicitly assigned to the destination site.
- Technician may attach technical/condition evidence but cannot approve or change the canonical equipment site.
- Maintenance manager approves the transfer.
- The equipment's canonical location changes only after destination receipt is verified.
- Source and destination events include actor, timestamp, asset ID, condition, attachments, and transfer ID.

This is a proposed operational division. The exact role authorized to attest handover/receipt must be confirmed against company procedure before implementation.

### P-14 — User directory visibility

**Recommended default:**
- Every user can read a minimal self-profile.
- Maintenance manager and supervisor can see only operationally necessary staff profiles in their assigned sites.
- Engineer and officer see only the minimum staff details needed for technical coordination and scheduling.
- Technician sees only assigned team/task contact details needed to execute work.
- System administrator can administer the global directory.
- No user directory endpoint returns passwords, hashes, Auth tokens, recovery secrets, or security-question material.

Field-level projection should be defined separately (display name, work contact, role label, active status, authorized site labels). Personal fields not needed for work remain hidden.

### P-15 — System-admin dashboard scope

**Recommended default:**
- Global read-only KPIs, site summaries, exception queues, and operational health.
- Drill-down to a record only if the admin oversight permission explicitly allows it and access is audited.
- Sensitive business attachments and personal data remain separately restricted.
- No implicit global write or approval permissions.
- Global security events are a separate permission and audit stream.

This resolves the mismatch between the approved “general oversight” role definition and the current helper's site-scoped `operational.read`.

### P-16 — Export permissions

**Recommended default:**
- System administrator may export approved global operational summaries, with field minimization and audit.
- Maintenance manager exports only assigned-site data.
- Other roles export only the specific records/fields needed for their workflow.
- Exports containing personal data, invoices, or attachments require a separate permission and audit event.
- Export generation must query the same authorized record set as the UI/API; never export the raw collection array.

### P-17 — Cross-site engineer access

**Recommended default:**
- Engineer can access only sites explicitly assigned in trusted membership data.
- A cross-site technical review is allowed only if the engineer is a member of every involved site or receives a separately audited temporary assignment.
- Temporary assignment has start/end, reason, issuer, and revocation; it does not alter the engineer's primary site or permanent membership.

## 3. Canonical action vocabulary additions required

The following additions are recommended before route implementation:

- `dashboard.global.read`
- `report.global.read`
- `site.directory.read`
- `user.profile.read`
- `user.directory.read`
- `equipment.read`, `equipment.create`, `equipment.update`, `equipment.retire`, `equipment.relocate`
- `work_order.export`, `operational.export`
- `purchase_request.read`
- `transfer.read`, `transfer.request`, `transfer.handover`, `transfer.receive`
- `invoice.read`, `invoice.create`, `invoice.update`
- `attachment.read`, `attachment.create`, `attachment.delete`
- Future only: `device.read`, `device.manage`, `reading.read`, `device.ingest`

Each action must be assigned to one or more canonical roles and tested with positive and negative cases. Avoid broad aliases that accidentally grant more than one resource/action family.

## 4. Role policy invariants

These invariants should become executable tests:

1. No unauthenticated actor may read or mutate protected business data.
2. Client-supplied role, site, user, assignment, approval, or actor fields never establish trust.
3. A principal can access only records whose trusted resolved site is within the principal's current membership, except explicit global read-only oversight actions.
4. Global read-only oversight never implies global writes, approvals, or attachment access.
5. A technician can access a work order only while a trusted assignment is active.
6. A manager cannot manage roles, permissions, or global security.
7. An administrator cannot directly execute maintenance work-order open/close/reopen actions.
8. A supervisor cannot open/reopen work orders and cannot approve transfer/stock adjustment.
9. Transfer approval and destination receipt are separate; canonical equipment location changes only after receipt.
10. Inventory balance changes only through approved movement/adjustment commands.
11. Operational audit is site/resource-scoped; global security audit is separate.
12. Permanent deletion is unavailable for operational history.
13. Exports cannot exceed the caller's read scope or field projection.
14. Unresolved legacy site relationships fail closed without automatic repair.
15. Every state-changing command is version-checked and produces durable server-authored audit evidence.

## 5. Items deliberately not decided here

- Whether temporary cross-site assignments require manager or system-admin approval for each business unit.
- Whether supervisors may attest destination receipt when no destination supervisor is assigned.
- Exact personal profile fields visible to each role.
- Which export formats and sensitive columns are needed by each role.
- Whether a separate compliance/auditor role will ever exist (not part of the six approved roles).
- Retention durations and any legally mandated erasure exceptions.

These must be resolved through documented business rules, not inferred from current code.

## 6. Safety and implementation status

This register is a design recommendation only. It does not alter the policy helper, users, roles, memberships, database, API, RLS, grants, Netlify, or production.

Production remains **NOT READY** for merge/deployment. The current helper is not wired into the live API. All implementation and rollout steps remain gated by isolated tests, backup/restore proof, concurrency guarantees, and separate explicit approval.
