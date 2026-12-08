# Equipment, Work-Order, PM and Transfer Referential Integrity Recheck — 2026-12-08

## Scope and method
Read-only aggregate checks against production `public.app_storage` and static review of the transfer UI in `maintenance-site/app.js` on `main`.
- Project: `ccypshhswmzsyevprzyt`
- Source SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Snapshot date: `2026-12-08`

No record values identifying individuals were retrieved. No writes, schema changes, permissions changes, merges, or deployments were performed.

## 1. Equipment identity and site references
The operational `equipment` collection contains 967 records:
- 967 have an equipment ID.
- 967 distinct equipment IDs; no duplicate ID rows in this snapshot.
- All 967 have a non-empty `site_id`.

## 2. Work-order and PM references
- `workorders`: 30 records; all have an equipment ID and work-order ID; all 30 work-order IDs are distinct; no equipment reference points to a missing equipment record.
- `pmplans`: 212 records; all have an equipment ID; no PM equipment reference points to a missing equipment record.

These checks establish referential presence only. They do not validate whether the assigned site or historical attribution is correct.

## 3. Transfer record completeness
The operational `transfers` collection contains 5 records:
- All 5 have an equipment ID that resolves to an existing equipment record.
- All 5 have a destination site reference; none of the non-empty destination references failed the current site lookup.
- 2 records have no `from_site_id`.
- 2 records have no `transfer_date`.
- The source/destination fields in the stored records are `from_site_id`, `to_site_id`, and the date field is `transfer_date`.

The two missing source/date values are confirmed data gaps. No attempt was made to identify or reconstruct their historical values.

## 4. Transfer UI behavior and historical risk
The current transfer form:
- Defaults `transfer_date` to the current date for a new transfer.
- Defaults `from_site_id` for a non-manager user to that user's current site.
- On save, if `from_site_id` is empty, derives it from the accessory's current site or the equipment's current `site_id`.
- If `transfer_date` is empty, fills it with the current date.
- Requires an equipment/accessory and a destination site, but does not require the source site or date in the explicit validation function.

This behavior is convenient for new transfers but is unsafe as an automatic historical repair rule: editing an old incomplete transfer may populate the source from the equipment's current site and the date from today, neither of which proves the original transfer's source or date. The generic save path can therefore make an old record look complete without restoring its true history.

## 5. Classification
| Finding | Classification |
|---|---|
| 967 equipment IDs are present and unique in the current snapshot | Confirmed snapshot |
| All equipment records have a site reference | Confirmed snapshot |
| All 30 work orders resolve to existing equipment | Confirmed snapshot |
| All 212 PM plans resolve to existing equipment | Confirmed snapshot |
| Two of five transfers lack source site and date | Confirmed snapshot |
| Transfer UI may infer missing historical source/date from current context when saved | Confirmed source behavior |
| Historical source/date for the two records | Unknown; requires documentary evidence |

## 6. Safe recommendations — not implemented
1. Do not bulk-fill the two incomplete transfer records.
2. Before editing either record, verify the original transfer evidence (signed form, movement register, or contemporaneous log).
3. Separate defaults for newly created transfers from validation rules for historical edits.
4. For existing incomplete transfers, require explicit user confirmation and evidence when correcting source/date; retain prior values and record who corrected them, when, and why.
5. Add server-side validation and conflict-safe writes before relying on these controls; current generic API protections are documented separately.
6. Preserve all existing records and test any future correction flow in an isolated synthetic environment before production approval.

## 7. Change status
- Production data writes: none.
- SQL DDL/DML or migrations: none.
- RLS/GRANT/REVOKE changes: none.
- Application source changes: none.
- Merge/deployment: none.
