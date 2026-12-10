# Role-policy acceptance gap review — 2026-12-07

## Scope
Read-only review of:
- `maintenance-site/netlify/functions/lib/authorization-policy.js`
- `maintenance-site/netlify/functions/lib/site-resolution.js`
- `maintenance-site/test/authorization-policy.test.js`
- The six-role and operational workflow requirements recorded for this project.

No role assignments, account data, production policy, API code, database, or deployment was changed.

## Confirmed implementation coverage
- All six approved Arabic role labels are represented exactly in the policy module.
- The policy defines 61 action constants; static comparison confirms each action is granted to at least one role. This checks internal reachability only, not completeness against every business requirement.
- The tests cover separation of duties for work-order opening/closing/reopening, technician task assignment, manager-only transfer and inventory approval, spare-parts and purchase-request workflows, preventive maintenance, site isolation, and global role/security administration.
- The helper remains design-stage and disconnected from the live Netlify handler.

## Gaps and decisions requiring product-owner confirmation

### 1. Global oversight for the system administrator
**Evidence:** the system administrator has global account/role/security actions, but ordinary operational reads still require an explicit site membership. The policy denies operational reads with no site membership, including for the system administrator.

**Why it matters:** the approved role definition includes general oversight. It is not yet explicit whether that means:
- global read-only operational dashboards and reports across all sites, with sensitive fields appropriately restricted; or
- administration of the platform only, with operational visibility granted through explicit site memberships.

**Safe proposal:** define a separate, read-only global oversight permission if global dashboards are intended. Do not make the administrator a global operational editor and do not bypass record-level audit controls. Keep operational writes site-scoped.

### 2. Audit-log scope is not yet modeled consistently
**Evidence:** the authorization policy grants site-scoped `AUDIT_READ` to operational roles, and technician audit reads are assignment-limited. The site resolver classifies the `activitylog` collection as global-restricted because its current record shape has no trustworthy resource/site relationship.

**Why it matters:** the policy describes an audit-read capability, but the current data model cannot reliably filter the activity log by site/resource. Exposing the whole activity log to satisfy this permission would cross site boundaries.

**Safe proposal:** distinguish security audit (system-admin only) from resource-linked operational history. Derive each event's site from a trusted resource relationship, or expose history through a resource-scoped endpoint. Keep unresolvable/global events restricted.

### 3. Operational reads are broader than specific resource reads in the policy vocabulary
**Evidence:** `OPERATIONAL_READ` is a broad action; technician access is narrowed by an assigned-user check in the helper. Other operational roles are constrained only by the supplied resource site IDs.

**Why it matters:** future API endpoints must map each operation to a concrete action and resource resolver. A generic collection read must not be treated as one authorized operation over mixed-site rows.

**Safe proposal:** maintain an endpoint-to-action catalogue and require record-level authorization for every returned/changed record. Keep collection-wide reads disabled until the adapter can filter every row safely.

### 4. Assignment model is not yet evidenced in production
**Evidence:** technician checks require `assignedToUserId` supplied to the helper, but the helper does not load or authenticate assignment data. The current whole-array API has no trusted task assignment resolver.

**Why it matters:** a caller must never be allowed to submit its own assignment claim. The live API cannot currently prove that a technician is assigned to a work order or PM task.

**Safe proposal:** load assignment from trusted persisted state on the server and test reassignment/revocation races. Do not use client-provided `assigned_to` as proof.

## Decision matrix

| Topic | Current state | Next safe decision |
|---|---|---|
| Six approved role labels | Present | Preserve |
| 61 action constants | Each granted somewhere | Check business completeness, not just code reachability |
| System-admin global oversight | Ambiguous; operational reads need site membership | Confirm whether global read-only oversight is required |
| Operational audit history | Policy exists; activitylog resolver is global-restricted | Design resource-linked history |
| Technician assignment | Helper gate exists; trusted source not integrated | Establish server-side assignment resolver |
| API enforcement | Helpers disconnected | No production integration until Auth/site/record contract is proven |

## Claude-assisted work that is appropriate
Claude can inspect the local repository and produce a read-only trace of:
1. Every screen/report/dashboard visible to the system administrator and the data it expects.
2. Every use of `activitylog` and the event fields available to link each event to a resource.
3. Every work-order/PM assignment field, its write paths, and whether reassignment is audited.
4. The exact current frontend source/build provenance, without restoring historical source or changing shipped files.

Claude must not edit files, run SQL, change Supabase/Auth/RLS/grants, modify Netlify, commit, push, merge, or deploy during this audit. Return file paths, function names, line ranges, and evidence only. Redact all credentials, personal data, production record identifiers, and site identifiers.

## Release status
Production remains NOT READY for merge/deployment. PR #1 remains Draft. No production action is authorized by this report.
