# Inventory, Purchasing, and Stock-Control Workflow Recheck — 2026-12-08

## Scope
Read-only review of production legacy collections and current `main` frontend source. No production writes, schema changes, permission changes, merges, or deployments.

## Current data snapshot
- Spare parts: 97 records.
- Purchase requests: 24 records.
- Invoices: 51 records.
- Work orders: 30 records.
- Spare-part quantity values: no zero or negative quantities found in the latest scan.
- No spare-part or work-order record contains a `workorder_id` / `sparepart_id` association linking actual stock consumption to a work order.
- Prior audits found 45 spare-part records without equipment_id; this may represent general stock and is not automatically an error.
- Prior audits found invoice totals missing on 25 of 51 invoices; this is a data completeness issue, not a reason to recalculate or overwrite old invoice totals.

## Confirmed application behavior
### Stock records
- Spare-part records are stored in the legacy `spareparts` collection.
- The form requires a name and positive quantity.
- Equipment selection is presented as optional in validation despite a UI message suggesting equipment selection.
- On every save, the frontend recomputes VAT and total using a fixed 15% rate from quantity × unit price. An unrelated edit can therefore overwrite historical VAT/total values.
- Generic collection CRUD saves a replacement array and exposes generic deletion without a stock-ledger relationship guard.

### Purchase requests
- Purchase requests are stored separately from stock and invoices.
- The form captures item, quantity, equipment, PO number, priority, date, status, and notes.
- No explicit approval actor and approval timestamp are captured in the inspected form.
- The expiry display is calculated from request_date (or last_modified_at fallback) plus three calendar months; it does not itself cancel or change the request status.
- If request_date is absent, an edit can set/fallback to the current date and affect the displayed expiry.
- There is no confirmed automated conversion from an approved purchase request into a received stock movement.

### Invoice and receiving workflow
- Invoice header and spare-part rows are saved to separate collections in separate writes.
- A failure between writes can leave an invoice header without its associated stock rows, or stock rows without a complete header.
- Image payload storage and parent invoice/part records are also separate writes, as documented in the image lifecycle audit.
- No immutable receipt or stock movement ledger was found.

### Work-order parts consumption
- The current work-order form has no parts selection or consumption fields.
- No visible linkage exists between work orders and spare-part stock deductions.
- The normalized `work_order_parts` table exists but has no operational rows and is not used by the current frontend workflow.

## Risks and classification
| Finding | Classification |
|---|---|
| No zero/negative spare-part quantities in current snapshot | Confirmed snapshot |
| No work-order-linked stock consumption in current frontend/data model | Confirmed functional gap |
| No movement ledger for receipt, issue, return, adjustment, and count | Confirmed functional gap |
| VAT/total recomputed on every spare-part save | Confirmed code behavior; historical-value integrity risk |
| Invoice and stock records saved separately | Confirmed partial-write risk |
| Purchase request expiry is display logic, not automatic cancellation | Confirmed code behavior |
| Missing approval actor/time | Confirmed UI/data capture gap |
| 25 invoice totals absent in prior snapshot | Confirmed data completeness gap; recheck before migration |
| Whether external ERP/accounting records provide authoritative amounts | Not verified |

## Safe remediation proposal (not executed)
1. Preserve all existing invoice, part, and request records.
2. Do not recalculate historical invoice totals or VAT without source documents and explicit approval.
3. Define a stock movement ledger with receipt, issue to work order, return, adjustment, and physical count events.
4. Require every movement to have actor, timestamp, site, source document, quantity, unit, and reason.
5. Define transactional receipt and work-order consumption so header, detail, and inventory balance cannot partially diverge.
6. Define approval transitions and capture approver identity/time; do not reassign current roles.
7. Separate catalog identity from stock-by-site balances; resolve duplicate part numbers with human review.
8. Define negative-stock policy and concurrent issue protection server-side.
9. Validate tax rate and rounding policy per transaction; preserve historical values.
10. Test with synthetic data in a genuinely separate environment. Existing test project mirrors production data and is not safe for synthetic testing.
11. Verify restorable backups and obtain explicit approval before production schema or workflow changes.

## Change status
No database writes, source changes, role changes, merges, or deployments were made.
