# Site master-data role authorization gap review — 2026-12-08

## Classification
Confirmed frontend authorization-design gap; production impact depends on current deployed bundle and API behavior. No exploitation or unauthorized site mutation was tested or observed.

## Evidence
- Reviewed `maintenance-site/app.js` on `main`, commit/blob SHA `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0` (314,781 characters).
- Role mapping assigns level 3 to `مدير الصيانة` and level 4 to `أدمن`; `zu` is assigned from `W`, where `W = Tu >= 3`.
- The site-management view is rendered when `O === "sites" && zu`.
- The site editor is instantiated with `storageKey:"sites"` and `canEdit:true`, with no additional per-action role predicate or site-scope filter in that component invocation.
- The shared CRUD component supports add/edit/delete through full-collection persistence (delete behavior is separately documented in the generic CRUD deletion audit).
- The six approved roles define broad system administration for `مدير النظام`; `مدير الصيانة` is responsible for maintenance operations, plans, requests and reports. The current UI grants both level-3 maintenance managers and level-4 admins access to site master-data editing.

## Finding
The frontend grants site master-data create/edit/delete UI capability to every user at role level 3 or higher, including `مدير الصيانة`, rather than reserving administrative site-master changes for the approved system-administration role or an explicitly approved delegated permission. The site view also passes the complete sites collection without a site-level view filter.

This is a confirmed frontend role-gating mismatch. It is not proof that any user has changed site records improperly. The production API has no server-side identity, role, or site authorization, which is a separately documented critical issue; therefore frontend gating alone would not secure this operation.

## Risks
- A maintenance manager can alter the shared site master list through the current UI.
- Site changes can affect user/site references and the interpretation of equipment, work orders, transfers, and historical records.
- The generic delete flow replaces the whole collection and has no soft-delete/restore guard; refer to the existing deletion and concurrency audits.
- Because authorization is not enforced by the server/database, hiding the UI would not be a sufficient remediation.

## Recommended design (not implemented)
1. Confirm the business-approved delegation model for site creation, renaming, deactivation, and deletion.
2. Keep `مدير النظام` as the default owner of site-master administration unless an explicit delegation is approved.
3. Separate site actions (read/create/update/deactivate) instead of one generic `canEdit` flag.
4. Enforce role and company/site scope at the authenticated server/database boundary, with RLS policies designed for the actual organization model.
5. Prefer deactivation/archival with referential checks over destructive deletion; preserve historical site attribution.
6. Add tests proving each of the six approved roles can perform only its authorized site actions.

## Change and safety status
- Read-only source inspection only.
- No database writes, migrations, grants, RLS changes, user/role changes, or production requests.
- No application source files changed.
- No branch merge or deployment.
- This report is documentation only and does not authorize remediation.
