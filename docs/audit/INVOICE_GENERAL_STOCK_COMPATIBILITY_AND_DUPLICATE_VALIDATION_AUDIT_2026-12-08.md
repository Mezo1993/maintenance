# Invoice Form Compatibility with General Stock and Duplicate Number Validation — 2026-12-08

## Evidence
Static inspection of `maintenance-site/app.js` on `main`:
- SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Invoice entry component: `Xh`
- Production snapshot previously audited: 51 invoices and 97 spare-part records; 45 spare-part records have no equipment_id.

No production rows or invoice contents were changed or exposed in this report.

## 1. Equipment link is mandatory in invoice part form
The invoice form validates every populated part row with a requirement that:
- part name is present;
- quantity is greater than zero;
- equipment_id resolves to an equipment option.

This makes equipment association mandatory for invoice line items in the current UI.

The existing inventory model includes spare-part rows without equipment_id. Such rows may represent general warehouse stock not yet assigned to a specific asset. The current invoice form therefore cannot naturally represent all valid stock-receipt scenarios.

The absence of equipment_id does not by itself prove a row is general stock; individual rows require business-context review.

## 2. Invoice number validation
The form checks only that invoice_no is not blank. No duplicate check is visible in the inspected form before invoking the save callback.

A previous read-only production inventory found three duplicate invoice-number groups. This is not proof that those duplicates are invalid: they may be supplier-specific, branch-specific, or legacy duplicates. The application currently has no visible namespace rule in this form to distinguish them.

## 3. Compatibility and operational risk
- New general-stock purchases may be blocked by mandatory equipment selection.
- Users may work around the restriction by selecting an arbitrary equipment, creating a false equipment relationship.
- Duplicate invoice numbers may be added without warning.
- Existing duplicate groups must not be auto-merged, renumbered, or deleted.
- The invoice header and spare-part lines are still saved through separate collection writes, as previously documented; partial persistence remains possible.

## 4. Classification
| Finding | Classification |
|---|---|
| Every populated invoice part requires an equipment selection in the UI | Confirmed source behavior |
| 45 existing spare-part rows have no equipment_id | Confirmed prior production snapshot |
| All 45 rows are definitely general stock | Not established |
| Invoice number is checked for non-empty only in this form | Confirmed source behavior |
| Three duplicate invoice-number groups exist | Confirmed prior production snapshot |
| Duplicate invoice numbers are necessarily invalid | Not established |

## 5. Safe design proposal (not implemented)
1. Support an explicit stock destination/type: general warehouse stock or equipment-specific assignment, without inventing an equipment link.
2. Keep equipment_id optional only for the general-stock case, with explicit validation of the chosen destination.
3. Define invoice-number uniqueness scope with the business (e.g. supplier, branch, fiscal year) before adding validation or a database constraint.
4. Surface duplicate warnings during entry but do not reject legacy data or auto-correct it.
5. Keep invoice header and lines linked through a transactional server-side operation in the future architecture.
6. Preserve existing IDs and references; no bulk backfill or reassignment.
7. Test general stock, equipment-specific purchases, duplicate suppliers' numbering, and partial-failure behavior with synthetic fixtures.

## 6. Change status
No production data, schema, source, permission, merge, or deployment changes.
