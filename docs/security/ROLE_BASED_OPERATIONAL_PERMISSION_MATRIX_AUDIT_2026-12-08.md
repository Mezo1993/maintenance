# ROLE-BASED OPERATIONAL PERMISSION MATRIX AUDIT — 2026-12-08

## Scope and method
Read-only static review of `maintenance-site/app.js` on `main`, commit `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`. No database writes, user changes, source edits, merges, or deployments were performed.

This report records frontend behavior only. It does not treat UI checks as authorization because the current data endpoint has no authenticated server-side role or site enforcement, as documented in the separate API security findings.

## Confirmed role mapping
The current `ho()` mapping is:
- `فني`: level 0
- `مسؤول صيانة`: level 1
- `مهندس صيانة`: level 2
- `مدير الصيانة`: level 3
- `أدمن`: level 4
- Any other role name: defaults to level 0.

The approved business role set contains six roles: مدير النظام، مدير الصيانة، مهندس الصيانة، مشرف الصيانة، الفني، مسؤول الصيانة. The current code has no explicit mapping for مدير النظام or مشرف الصيانة. It also uses أدمن rather than the approved name مدير النظام. Do not automatically equate those names without an approved role mapping.

## Frontend permission thresholds
Derived variables:
- `fl = level >= 1`
- `W = level >= 3`
- `Ao = level >= 4`
- `zu = W`
- `Jt = level >= 2`

Observed page/component behavior:
- Equipment, work orders, preventive plans, purchase requests, spare parts, accessories, and transfers use `canEdit: fl`. Thus all levels from 1 upward receive the shared CRUD editor, including its generic add/edit/delete behavior.
- Spare-parts invoice listing is rendered read-only; however, spare-parts rows themselves are editable through the inventory CRUD page. The invoice list is an aggregate view, not a separate invoice approval workflow.
- Purchase requests use the same generic CRUD editor for all level-1+ roles. No separate approval/receipt permission gate is passed to that editor.
- Transfers use the same generic CRUD editor for all level-1+ roles. No distinct transfer approval role or maker-checker control is visible in this page invocation.
- Site administration page is available at level 3+ and passes `canEdit: true`.
- User administration page is available at level 3+ and passes `canEdit: true`; a separate view filter hides level-4 users from non-admins, but managers can administer the other visible accounts. The separate user-administration audit contains the detailed field-level evidence.
- Reports page is available through navigation; export capability is gated by `Jt` (level 2+). The reports component receives `isManager: W`.
- The invoices table itself passes `canEdit: false`; this does not provide a controlled invoice lifecycle, and linked spare-parts records remain editable in their own CRUD page.

## Site scope behavior
For levels below 3, the frontend filters most records to the current user's site. At level 3+, `W` becomes true and the frontend bypasses those site filters for equipment, work orders, preventive plans, purchase requests, spare parts, accessories, and transfers. This is a broad manager-wide scope, not a configurable list of authorized branches/sites.

This is only frontend filtering. The data endpoint and database grants do not enforce identity, role, or site scope; users can bypass client-side restrictions through direct API access. See the separate P0 unauthenticated data access and overwrite reports.

## Operational interpretation
1. The current matrix cannot accurately implement the six approved roles.
2. Level-1+ roles receive broad CRUD access across operational collections rather than action-specific permissions.
3. Approval, receipt, execution, and independent verification are not separated from ordinary editing in the reviewed purchase-request and transfer interfaces.
4. Level-3 users gain company-wide frontend visibility and editing scope, plus site and user administration.
5. Level-2+ users gain report export capability.
6. Unknown role labels silently fall back to technician-level permissions, which can cause unexpected denial and conceals role configuration errors.

## Classification
- **Confirmed design gap:** missing explicit mappings for مدير النظام and مشرف الصيانة; unknown roles default to level 0.
- **Confirmed frontend permission breadth:** shared CRUD gates are level-based and do not distinguish create/update/delete/approve/receive.
- **Confirmed frontend scope behavior:** level 3+ bypasses site filters.
- **Critical boundary limitation:** these frontend controls are not server-side security controls; API and database exposure is separately documented.
- **Not established:** that any user has misused these permissions or that an unauthorized modification has occurred.

## Recommended design (not implemented)
Before changing permissions, approve a role/action/site matrix for the six canonical roles. Then design server-enforced permissions and site scope at the database/API boundary, with explicit separation for request creation, approval, purchasing/receipt, work execution, closure verification, and user administration. Preserve existing user assignments until a reviewed mapping and migration plan are approved.

## Change and production status
Audit only. No code or database changes, no role/user changes, no SQL writes, no deployment, and no branch merge.
