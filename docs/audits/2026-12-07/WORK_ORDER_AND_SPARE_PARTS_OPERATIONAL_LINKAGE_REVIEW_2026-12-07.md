# Work-order and spare-parts operational linkage review — 2026-12-07

## Scope

Read-only inspection of the compiled browser application on branch `maintenance/security-remediation-2026-12-06`, especially the work-order, purchase-request, invoice, spare-parts, and generic collection-editor configurations. This review is limited to the inspected client bundle and does not establish the full deployed artifact or every possible manual process.

No production endpoint or database write was performed. No business records, credentials, or image payloads were read.

## Confirmed source findings

### Work orders

- Work orders are managed through the generic collection editor and persisted as one full `workorders` collection.
- The inspected editor validates that an equipment ID is selected.
- The visible editable fields in the inspected configuration are equipment, type, fault category, description, status, and priority.
- The pre-save hook sets an opening timestamp and sets/clears `closed_at` based on whether status is `مكتمل`.
- No technician/assignee field, work-order parts relation, consumed quantity, labor hours, completion checklist, or explicit repair-action field was found in the inspected work-order configuration.
- A bundle-wide literal search found no `workorder_id`, `technician_id`, `assigned_to`, `used_qty`, or `issued_qty` references. This supports a missing visible linkage in this bundle; it does not prove that no external/deployed integration exists.

### Spare parts and procurement

- Spare-parts records are managed through the generic editor as one `spareparts` collection; the inspected record fields include part identity, quantity, unit price, VAT/total, brand/country, equipment association, invoice reference, and image reference.
- Purchase requests are separately persisted in `purchaserequests`; their editor records requested part, quantity, equipment, priority, status, date, and related request metadata.
- Invoice creation links each received part row to an invoice ID and may link it to equipment, but the reviewed code does not link those rows to a work-order ID.
- No stock issue, stock return, reservation, or consumption transaction tied to a work order was found in the inspected bundle. The quantity field is a record attribute, not evidence of a controlled stock ledger.

### Transactional distinction

The above work-order and purchase-request editors each use the generic one-collection save path. The invoice-to-spareparts relationship remains a multi-collection sequence and its partial-commit risks are documented in the separate multi-step transaction review.

## Classification

- **Confirmed functional gap in inspected UI source:** no visible work-order assignment or work-order-to-parts/labor linkage was identified.
- **Confirmed source behavior:** work-order completion is represented by status and a timestamp in the generic editor.
- **Not established:** whether a different deployed bundle, external process, or later source tree provides these capabilities.
- **Not established:** whether quantity is intended as on-hand stock, received quantity, or an aggregate; no authoritative movement ledger was found in the inspected UI path.

## Recommended target requirements (not implemented)

1. Preserve existing work-order records and IDs; add future assignment and execution details through a backward-compatible, reviewed migration only after schema/source recovery and approval.
2. Model work-order material usage as immutable issue/return movements with quantity, unit, store/site, part, work order, actor, timestamp, and reversal linkage; never silently overwrite historical quantity.
3. Link received invoice lines to purchase/receipt provenance and stock movements without assuming every existing spare-part row represents current on-hand balance.
4. Record technician assignment and reassignment history, work performed, labor duration, completion evidence, and supervisor acceptance as distinct events.
5. Enforce site scope and permissions on the server/database, not only in client filters.
6. Test duplicate submission, concurrent stock issue, insufficient balance, partial receipt, return/reversal, work-order closure, and audit failure in an isolated schema-compatible environment.

## Operational boundary

No schema, runtime, role, site assignment, production data, SQL, RLS, grants, Auth, Netlify, deployment, or PR merge changes were made. These requirements are design recommendations only.
