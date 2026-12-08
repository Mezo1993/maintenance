# Equipment and Asset Lifecycle, Relationship, and Deletion Safety Audit — 2026-12-08

## Scope
Read-only review of `maintenance-site/app.js` on `main` and current production `app_storage` summaries. No source edits, SQL writes, schema changes, permission changes, merges, or deployments.

Source SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
Production project: `ccypshhswmzsyevprzyt`

## 1. Current equipment UI fields
The equipment form currently defines:
- `name` (displayed as asset code)
- `desc`
- `type`
- `model`
- `plate`
- `barcode`
- `status`
- `condition`
- `site_id` (shown conditionally for broad-scope users)
- `purchaseYear`
- `purchaseValue`

The inspected form does not expose dedicated fields for manufacturer, serial number, warranty start/end, warranty provider, or structured document attachments. Some data may exist in free-form/legacy fields or elsewhere, but this form does not establish management of those lifecycle attributes.

The equipment list shows code/name, description, type, status, technical condition, and site. A row action opens an equipment summary. This audit does not claim the summary has no other details without a separate complete component review.

## 2. Production equipment snapshot
Read-only query results:
- 967 equipment records.
- 0 missing `equipment_id`.
- 0 duplicate `equipment_id` groups.
- 0 missing `site_id`.
- 0 missing `status`.

These are snapshot facts, not a guarantee that all values are semantically valid or that site references resolve correctly. Earlier audits found site-reference mismatches and those must remain unresolved pending authoritative reconciliation.

## 3. Relationship integrity snapshot
Current legacy collections:
- Work orders: 30; 0 equipment references unmatched against the equipment collection.
- Transfers: 5; 0 equipment references unmatched.
- Spare parts: 97; 0 unmatched non-empty equipment references. 45 spare-part records have no `equipment_id`, which may be legitimate general stock and must not be treated as corruption.
- Accessories: no `accessories` collection row was returned in the current app_storage key check; earlier inventory review also found the key absent. The application loads an empty collection when absent.

The successful reference checks establish that existing non-empty references in these three collections resolve to current equipment IDs at the time of this query. They do not prove that every relationship is historically correct.

## 4. Deletion and update behavior
Equipment is rendered through the generic collection CRUD component. The generic delete callback:
- Filters the selected equipment record out of the local equipment array.
- Sends the entire replacement collection through the generic save path.
- Does not perform equipment-specific checks for linked work orders, transfers, spare parts, readings, or accessories before deletion.

No equipment-specific soft-delete/archive behavior or relationship-preservation guard was identified in the inspected component wiring. This is a confirmed code-level risk: an authorized user can reach the generic delete path, and related legacy records may remain with references to an equipment ID that is no longer in the equipment collection. This is not evidence that any such deletion has occurred.

The generic whole-array replacement path also carries the previously documented concurrent-update risk.

## 5. Transfer lifecycle
Earlier code review confirmed that a transfer is saved to the transfers collection and the equipment's current site is updated in a separate write. These operations are not one atomic transaction. A partial failure can therefore leave a transfer record and current equipment location inconsistent, or update one without the other.

Earlier forensic review found historical transfer inconsistencies for several equipment IDs. Do not overwrite these historical values or infer undocumented subsequent transfers.

## 6. Asset identity and lifecycle gaps
Confirmed form-level gaps:
- No dedicated serial-number field in the equipment form.
- No warranty lifecycle fields in the equipment form.
- No structured document/attachment lifecycle in the equipment form.
- No visible asset retirement/decommission workflow distinct from the status value `سكراب`.
- No equipment-specific delete guard despite relationships to other collections.
- Transfer and equipment-location writes are separate operations.

A barcode field exists, but this does not by itself establish device authentication or an IoT identity. Future sensors must use independent device credentials and should not reuse an equipment barcode as an authentication secret.

## 7. Security context
The production API and public-table security issues documented in earlier reports also apply to equipment records. In particular, current client-side role/site filters do not constitute server-side authorization. Production RLS remains disabled on all 14 public tables in the latest metadata scan. No RLS or privilege changes were made.

## 8. Classification
| Finding | Classification |
|---|---|
| 967 equipment records with nonempty unique IDs, site IDs, and statuses | Confirmed snapshot |
| Work-order/transfer/spare-part nonempty equipment references resolve | Confirmed snapshot |
| 45 spare-part records have no equipment link | Confirmed snapshot; may be general stock |
| Equipment form lacks dedicated serial/warranty/document fields | Confirmed UI gap |
| Generic equipment deletion has no relationship guard | Confirmed code-level data-integrity risk |
| Transfer record and equipment site update are separate writes | Confirmed consistency risk |
| Some site references may be historically incorrect | Known unresolved issue; do not auto-correct |
| Whether equipment deletions have occurred historically | Unknown |
| Whether external asset registers hold warranty/serial documents | Not verified |

## 9. Safe remediation proposal (not executed)
1. Keep equipment records and current legacy collection intact.
2. Replace physical deletion with an archive/retirement workflow only after defining retention and access rules.
3. Add relationship-aware validation for equipment deletion/retirement and preserve all historical work orders, transfers, parts, and readings.
4. Design atomic transfer handling with a transaction or server-side operation that writes both the transfer event and current location consistently.
5. Define authoritative site history and effective dates before reconciling past transfers.
6. Design additive asset fields for serial number, warranty, manufacturer, lifecycle state, and document metadata only after the current data model and external records are reviewed.
7. Do not treat barcode as a device credential.
8. Build and test on a separate synthetic environment; the current test project contains production-matching data and is not synthetic.
9. Before production changes, verify a restorable backup, prepare a reversible migration, reconcile data, and obtain explicit approval.

## 10. Change status
- Production data writes: none.
- Production schema/permissions changes: none.
- Production source edits: none.
- PR merges/deployments: none.
