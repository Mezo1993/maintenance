# Generic CRUD Deletion and Referential Integrity Guard Audit — 2026-12-08

## Evidence
Static source inspection of `maintenance-site/app.js` on `main`:
- SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Shared CRUD component: `Bl`
- Shared save path: `El`
- Shared delete callback: `onDelete`

No delete action was executed. No production records were changed.

## 1. Confirmed generic delete behavior
The shared CRUD component handles deletion by:
1. filtering the selected record out of the in-memory collection using its ID;
2. writing the remaining full collection array through the generic save function;
3. updating local React state;
4. recording a client-side activity-log entry.

The delete callback contains no entity-specific reference checks before removing the row.

The generic list component may ask the user to confirm a delete action, but confirmation is not referential-integrity validation and does not prevent deletion of a record with dependent records.

## 2. Affected entity categories
The shared component is used for multiple collections, including:
- equipment;
- work orders;
- preventive maintenance plans;
- purchase requests;
- transfers;
- spare parts;
- sites;
- users;
- accessories;
- readings (where exposed through the relevant view).

The exact dependency impact differs by entity. For example:
- deleting equipment may leave work orders, transfers, spare parts, PM plans, accessories, or readings with stale equipment references;
- deleting a site may leave equipment, users, invoices, spare parts, or transfers with stale site references;
- deleting a purchase request may remove its request history even if later purchasing records were associated operationally outside a formal FK;
- deleting a user may remove the visible account record while historical activity entries still contain only a display name.

No database foreign-key protection is established for the legacy JSON collections in `app_storage`.

## 3. Classification and limitations
| Finding | Classification |
|---|---|
| Generic delete filters selected ID and saves remaining full array | Confirmed source behavior |
| Generic delete performs no entity-specific dependency check | Confirmed source behavior |
| Delete confirmation (if shown) is sufficient integrity protection | False |
| Every entity currently has dependent records | Not established |
| A past deletion has caused data loss | Not established |
| Legacy JSON references are protected by relational FKs | Not established; legacy app_storage is JSON |

## 4. Risk
A user with frontend edit/delete controls may remove a parent record while child records continue to refer to its ID. The resulting condition may appear as missing equipment/site/user links in reports, detail screens, and filters. The whole-array write and concurrent-edit risks documented elsewhere also apply to deletes.

This is a design risk, not evidence of an actual deletion incident.

## 5. Safe remediation proposal (not implemented)
1. Replace destructive delete for operational entities with archive/soft-delete and an explicit reason.
2. Add entity-specific dependency checks and clear user-facing impact previews.
3. Protect equipment/site/user master records from deletion while referenced; use retirement/deactivation workflows.
4. Preserve historical records and foreign identifiers when retiring an asset or site.
5. Move integrity enforcement to authenticated server-side transactions; client checks alone are insufficient.
6. Introduce explicit FK constraints only after a carefully reviewed legacy-data reconciliation and a separate migration approval.
7. Ensure activity events are server-authenticated, immutable, and include stable actor IDs and record IDs.
8. Test deletion attempts with linked and unlinked synthetic fixtures; verify no child references are lost.
9. Do not bulk-repair existing unmatched references without authoritative evidence.

## 6. Change status
No production data writes, schema/permission changes, code edits, merges, or deployments.
