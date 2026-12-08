# EQUIPMENT, ACCESSORY AND TRANSFER LIFECYCLE PERMISSION AUDIT — 2026-12-08

## Scope
Read-only static review of `maintenance-site/app.js` on main commit `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`. Reviewed equipment merge component `Bh`, shared CRUD component `Bl`, equipment/accessory/transfer page configuration, site-scope filters, and transfer post-save handler `iv`.

No production requests, SQL writes, code edits, user changes, merges, or deployments were performed.

## Confirmed frontend permissions

### Equipment
- Equipment page uses `canEdit: fl` (role level >=1), so level-1+ roles receive shared CRUD add/edit/delete.
- The equipment form includes `site_id` only when `W` (level >=3) is true. Lower-level users are defaulted to their own site on new records and cannot see the site field in the normal form.
- The equipment merge/import panel is rendered only when `W` is true.
- Merge matches existing equipment by normalized name/name-or-equipment_id, not by a guaranteed immutable source identifier. For matched records it fills selected empty fields and repairs selected malformed values; it does not replace every populated field.
- For new equipment, merge assigns `site_id` by explicit site_id or site-name/alias match. If it cannot resolve the site name, the new record can be created with an empty site_id.
- Merge preview is shown before the user clicks execute. Execution writes new/updated site list first, then writes the full equipment collection as a separate operation. There is no single database transaction or atomic multi-collection commit.
- The merge handler does not visibly perform comprehensive duplicate-ID, duplicate-serial/barcode, or complete relationship validation before saving. Prior JSON-import audit contains broader matching and validation findings.

### Accessories
- Accessories page uses `canEdit: fl` (level >=1), enabling shared CRUD add/edit/delete.
- `equipment_id` association is editable to level-1+ users.
- `site_id` is included in the form only for level-3+ users. Lower-level new records default to the current user's site.
- Site filtering is based on accessory `site_id`; the accessory's linked equipment is a separate field. No server-side cross-site relationship validation is present in the reviewed application endpoint.

### Transfers
- Transfer page uses `canEdit: fl` (level >=1), enabling generic add/edit/delete.
- Form fields include equipment or accessory, source site, destination site, transfer date, and reason.
- Validation requires an equipment or accessory and a destination site, but does not visibly require source site to equal the asset's current site, destination to differ from source, or an approval/verification step.
- Source site is editable in the generic form. If missing, `onBeforeSave` derives it from the current accessory/equipment site. If transfer date is missing, it fills today's date, including when editing an old incomplete transfer. This can misstate historical information; two incomplete legacy transfers were previously identified, and their true dates/source sites remain unverified.
- The shared CRUD saves the transfer collection first, then calls `onAfterSave` (`iv`). The handler updates equipment site and accessory site in separate full-collection writes. There is no transaction spanning transfer record, equipment, and accessory.
- If the transfer record write succeeds but a subsequent asset/accessory update fails, the transfer may already be persisted while the form reports a save error. If equipment update succeeds and accessory update fails in a transfer containing both, the state can be partially updated.
- For edits, the same callback can change current asset location based on the edited transfer's destination. No immutable historical event or explicit reversal workflow is visible.

## Site filtering
- Below level 3, transfer records are visible if source site, destination site, linked equipment site, or linked accessory site matches the user's site.
- At level 3+, site filters are bypassed.
- These are client-side filters only. They are not authorization boundaries. The previously documented public endpoint and broad database grants allow bypass of UI-only restrictions.

## Findings and classification
1. **Confirmed design gap:** generic CRUD allows level-1+ users to edit and delete transfer history, without a separate approval or correction/reversal workflow.
2. **Confirmed integrity risk:** transfer record and current asset location are persisted through sequential, non-transactional writes.
3. **Confirmed historical-data risk:** missing transfer dates are silently replaced with today's date on save; missing source site can be inferred from the current asset location, which may not be the historical source.
4. **Confirmed frontend restriction only:** equipment/accessory site field is hidden below level 3, but no server-side enforcement exists.
5. **Confirmed import validation gap:** unmatched site mapping can yield a newly merged equipment record with blank site_id; existing matching relies on normalized name.
6. **Not established:** that any of these paths caused actual production data loss or that a user has altered transfer history improperly.

## Recommendations (not implemented)
- Preserve transfer records as append-only events; correct errors through a separately authorized reversal/correction event rather than editing/deleting prior history.
- Enforce asset ownership, source/destination site authorization, and role/action permissions server-side.
- Commit transfer event and asset/accessory location updates atomically, or use a durable workflow with idempotency and reconciliation.
- Do not infer missing historical dates or source sites during editing; require documentary evidence or retain an explicit unknown value.
- Strengthen merge preview with immutable-key matching, duplicate/relationship/site validation, and a safe unresolved-record queue.
- Keep the six approved role names and site scope explicit; do not infer business authority solely from numeric role levels.

## Status
Audit/documentation only. No source code or production data changed. No SQL writes, role changes, merge, or deployment.
