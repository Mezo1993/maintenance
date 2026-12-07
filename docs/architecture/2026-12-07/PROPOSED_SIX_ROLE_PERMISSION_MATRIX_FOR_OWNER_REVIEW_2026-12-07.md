# Proposed Six-Role Permission Matrix — Owner Review Required

**Date:** 2026-12-07  
**Status:** Proposed least-privilege business policy; NOT approved for implementation  
**Scope:** Business-level permission design only. No account, role, site membership, API, RLS, grant, or production setting is changed by this document.

## 1. Purpose and decision boundary

This proposal converts the six approved role names into a conservative starting policy for review. It is not a statement of current production permissions and does not authorize applying these rules to existing users.

The existing production role labels and site assignments are not fully reconciled. Therefore:
- Do not rename roles or map legacy labels automatically.
- Do not assume a user has access to a site because a display name looks similar.
- Do not use UI hiding or client-side role rank as security enforcement.
- The server must resolve the authenticated principal, role, membership, and resource relationships from trusted persisted records.
- Unresolved account or site mappings must fail closed for protected operations while preserving the original stored values for later reconciliation.

## 2. Recommended role boundaries

### مدير النظام
- Global technical administration: user lifecycle, role catalogue administration, system configuration, security settings, and audit oversight.
- Read-only visibility across operational domains only where required for administration and explicitly approved.
- No automatic business approval, work-order closure, invoice approval, or stock movement authority merely because the account is globally privileged.
- No ability to grant itself or another account operational approvals outside the approved delegation process.

### مدير الصيانة
- Company-wide maintenance oversight and reporting, subject to approved organizational scope.
- Manage maintenance plans, work orders, priorities, assignments/escalations, maintenance performance, and operational approvals.
- Approve maintenance and operational workflows within delegated limits.
- Financial/procurement approval only where explicit thresholds and separation-of-duties rules are approved.

### مهندس الصيانة
- Technical analysis of equipment, failures, readings, repair methods, and maintenance plans within authorized branches/sites.
- Create and update technical findings, recommendations, and engineering documentation.
- Review technical completion evidence.
- No default authority to approve procurement spend, administer users, change role/site membership, or alter financial records.

### مشرف الصيانة
- Day-to-day team supervision within explicitly assigned sites/teams.
- Assign and reassign technicians, prioritize work, monitor work orders, verify execution evidence, and recommend/approve operational closure where delegated.
- No access to unrelated sites or teams by job title alone.
- No default authority for global administration or financial approvals.

### الفني
- View assigned work orders and the equipment/technical information necessary to execute them.
- Record inspection results, readings, faults, labor, used parts, notes, and completion evidence.
- Update only permitted execution fields and status transitions for assigned work.
- No authority to assign work to others, approve own work, delete historical records, approve purchases/transfers, or browse unrelated sites.

### مسؤول الصيانة
- Operational coordination: receive and register requests, maintain administrative details, coordinate scheduling, track status, manage document completeness, and prepare reports within assigned scope.
- Read operational records needed for coordination.
- Create or update administrative/request fields where delegated.
- No default authority to certify technical completion, approve own requests, approve financial expenditure, change asset custody, administer accounts, or modify audit history.

## 3. Proposed resource/action matrix

Legend:
- **Allow (scoped):** recommended permission within the role's verified scope and field-level restrictions.
- **Limited:** only named fields or explicit workflow transitions.
- **No default:** deny unless a separate documented delegation is approved.
- **Separate approval:** business owner must decide the exact threshold and separation-of-duties rule before implementation.

| Resource / action | مدير النظام | مدير الصيانة | مهندس الصيانة | مشرف الصيانة | الفني | مسؤول الصيانة |
|---|---|---|---|---|---|---|
| Users and account lifecycle | Allow (global admin) | No default | No default | No default | No default | No default |
| Role catalogue / site membership | Allow (admin, audited) | No default | No default | No default | No default | No default |
| Sites / organizational structure | Allow (admin) | Limited oversight | Read scoped | Read scoped | Read assigned | Read assigned |
| Equipment master data | Read/admin support; changes audited | Allow (company maintenance scope) | Limited technical fields | Limited operational fields | Read assigned; report condition | Limited administrative fields |
| Equipment location / transfer | No default business approval | Separate approval | Recommend technical impact | Initiate/review scoped | No default | Coordinate paperwork only |
| Work orders | Read/admin support | Allow (maintenance scope) | Create/update technical content | Assign/reassign/manage scoped | Limited assigned execution | Register/coordinate limited fields |
| Work-order closure | No default | Approve by delegation | Technical review | Approve scoped closure if delegated | Submit completion only | Verify paperwork only |
| Preventive maintenance plans | Read/admin support | Allow | Create/edit technical plan | Schedule/monitor scoped | Execute assigned tasks | Coordinate schedule/notifications |
| Purchase requests | No default business approval | Separate approval | Technical justification | Initiate/review need | Request parts via workflow | Register/track request |
| Supplier / purchase financials | No default | Separate approval | Limited technical specification | No default | No default | Limited administrative visibility |
| Spare parts / stock | No default stock movement | Approve policy/exception | Technical suitability | Scoped issue/return approval if delegated | Record consumption for assigned work | Coordinate requests and records |
| Invoices / financial documents | No default financial approval | Separate approval | No default | No default | No default | Limited document completeness only |
| Attachments | Admin access audited | Scoped business access | Technical attachments scoped | Team/site scoped | Assigned work only | Coordinating records scoped |
| Activity/audit log | Read-only oversight | Scoped read-only reports | Scoped read-only where needed | Scoped read-only where needed | Own/assigned activity only | Scoped read-only operational trail |
| Readings / telemetry future | Admin configuration only after separate design | Oversight | Technical analysis | Operational monitoring | Record manual reading if assigned | View alerts needed for coordination |
| Export / bulk download | Separate approval, audited | Scoped reports | Scoped technical reports | Scoped team reports | No default | Limited operational reports |
| Delete / destructive actions | No default business deletion; audited exceptional process | No default bulk delete | No default | No default | No default | No default |

This matrix is deliberately conservative. It is not an instruction to create all these capabilities. If a current workflow differs, first inventory and test that workflow; do not silently remove a required business function.

## 4. Mandatory scope rules

1. Company-wide scope is granted only to roles and users explicitly approved for it.
2. Branch/site scope is resolved from canonical persisted membership IDs, not display names or client-supplied values.
3. Technician access is limited to assigned work and associated equipment/records unless a separately approved emergency process applies.
4. Supervisory access is limited to the teams and sites explicitly assigned to the supervisor.
5. A record's site is derived from trusted relationships (for example, persisted equipment/site linkage), not a request payload.
6. Related records and attachments inherit authorization from their parent business record and are independently checked on download.
7. Exports, search, dashboards, counts, and reports must apply the same authorization scope as detail views.
8. Activity/audit records are append-only for ordinary business roles; privileged read access is audited.
9. A role does not imply approval authority for a transaction the same user created. Separation of duties should apply to purchases, financial approval, and other high-impact actions.
10. Cross-site transfer must validate both source and destination authority and preserve the event history.

## 5. Explicit unresolved business decisions

Before this policy becomes an acceptance baseline, the owner must decide:
- Which roles have company-wide access versus assigned branch/site access.
- Whether مدير الصيانة may approve purchase requests and invoices, and monetary thresholds.
- Whether مهندس الصيانة can approve technical closure or only provide technical review.
- Whether مشرف الصيانة may close work orders and approve parts issue/return.
- Whether مسؤول الصيانة may create work orders directly or only register requests.
- Whether technicians may view all equipment at their site or only equipment linked to assigned tasks.
- Whether the system administrator may read sensitive invoice/employee details, and under what audit conditions.
- Which roles may export each data domain.
- Whether emergency/break-glass cross-site access exists, who can invoke it, and how it is reviewed.
- Historical access behavior after a user's site membership is revoked.

## 6. Existing data compatibility — no inferred mapping

Previously verified production aggregates showed legacy role labels:
- `أدمن`
- `فني`
- `مسؤول صيانة`
- `مهندس الصيانة`

The approved role vocabulary is:
- مدير النظام
- مدير الصيانة
- مهندس الصيانة
- مشرف الصيانة
- الفني
- مسؤول الصيانة

Do not automatically equate `أدمن` with مدير النظام or map spelling/label variants to an approved role. The intended mapping must be verified account by account. Preserve each original role value and record the mapping decision, evidence, approver, effective date, and rollback value.

Previously verified site assignment aggregates were:
- 3 of 9 canonical site IDs.
- 5 of 9 display-name-only values.
- 1 of 9 unmatched values.
- Two display names were ambiguous due to duplicate normalized names.

Do not auto-map the five display-name values or infer the unmatched value. Reconcile each account against authoritative HR/organization records through an approved process, without putting personal account details in this public repository document.

## 7. Implementation acceptance requirements (future)

When implementation is separately authorized:
- Encode the approved matrix as server-side action policies.
- Resolve actor role and site memberships from trusted persisted data.
- Resolve record site/assignment from trusted records, never client JSON.
- Test all six roles against all 12 legacy collections and related attachments.
- Test direct API requests that bypass the UI.
- Test cross-site and unassigned-record denial.
- Test approval separation, self-escalation prevention, disabled users, expired sessions, and audit events.
- Verify the policy at the database boundary (RLS/privileges) without locking out required service paths.
- Run all tests against synthetic fixtures in a schema-compatible isolated environment.
- Preserve the legacy data contract until reconciliation and rollback are proven.
- Obtain explicit, change-specific approval before any production role, membership, Auth, RLS, GRANT/REVOKE, SQL, or deployment change.

## 8. Change record

Documentation/design only. No production rows, account roles, site memberships, SQL, Auth identities, RLS, grants, API handlers, Netlify settings, deployments, merges, or application code were changed.
