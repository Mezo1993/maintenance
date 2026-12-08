# Purchase Request to Receipt and Inventory Reconciliation Audit — 2026-12-08

## Scope and evidence
Read-only inspection of `maintenance-site/app.js` on `main`:
- SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Production legacy collections previously checked: 24 purchase requests, 97 spare-part rows, 51 invoice headers.
- No request, invoice, stock, or user records were changed.

## 1. Purchase request lifecycle in the UI
The request form:
- creates a request ID and defaults request date to today;
- defaults status to `مقدم`;
- defaults priority to `عادي`;
- validates a non-empty part name and quantity greater than zero;
- optionally copies a part number from the catalog;
- supports repeating a request for the same item.

The status options include:
- `مقدم`
- `تم الموافقة`
- `تم التسليم`
- `مكتمل`
- `ملغي`

The record has a PO number field, but the form does not require a PO number when status becomes approved or delivered. There is no separate approval actor, approval timestamp, receiver identity, or receiving document field in the inspected form.

## 2. Expiry logic is a display calculation
The expiry helper:
- uses `request_date`, or falls back to the date portion of `last_modified_at`;
- adds three calendar months;
- marks active requests as expired or due soon;
- suppresses the expiry warning for statuses treated as terminal.

This is a UI calculation. It does not itself change the request status, issue a cancellation event, or create an inventory receipt.

If a legacy request has no request_date, the fallback to last_modified_at makes the displayed expiry depend on a mutable modification timestamp rather than the original request date. This can shift the displayed deadline after edits.

## 3. No demonstrated request-to-stock posting
The parts catalog aggregates request history and purchase/receipt history from separate collections. Its purchased quantity is calculated from spare-part rows, not from request quantities or request status.

No automatic operation was found in the inspected request component that, when status changes to `تم التسليم` or `مكتمل`:
- creates a spare-part stock row;
- increments inventory;
- links a receipt transaction to the request;
- checks delivered quantity against requested quantity;
- prevents duplicate receipt posting.

This is a confirmed workflow gap in the inspected frontend path. It does not prove that staff never record receipts manually through the invoice/parts screen.

## 4. Operational risks
- A request can be marked delivered/completed without a system-generated stock movement.
- A separate invoice/parts entry can be created without a request reference, making reconciliation manual.
- The same delivery could be recorded twice in separate paths unless staff reconcile manually.
- Request expiry labels may be mistaken for automatic cancellation although they are only computed labels.
- Approval and receiving accountability cannot be reliably reconstructed from the fields in the request form alone.

## 5. Classification
| Finding | Classification |
|---|---|
| Five request statuses are available | Confirmed source behavior |
| Request validation requires item name and positive quantity | Confirmed source behavior |
| PO number is not mandatory in the inspected validation | Confirmed source behavior |
| Expiry is calculated from request_date or last_modified_at | Confirmed source behavior |
| Expiry helper does not change status or post stock | Confirmed source behavior |
| Request status change automatically creates stock receipt | No such frontend operation found |
| No manual reconciliation exists outside this code | Not established |

## 6. Safe target workflow (not implemented)
1. Preserve current request, invoice, and spare-part records and identifiers.
2. Define request approval separately from purchasing and receiving; record actor and timestamp for each transition.
3. Model partial receipts, including received quantity, date, receiver, supplier document, and remaining quantity.
4. Link each receipt to its originating request and invoice where applicable.
5. Post inventory through an idempotent server-side movement transaction; never simply overwrite a stock total.
6. Prevent over-receipt unless explicitly authorized; allow partial delivery.
7. Make expiry a reminder unless the business explicitly approves a cancellation policy; do not silently cancel.
8. Keep historical dates immutable and separate created_at/updated_at from business request_date.
9. Reconcile legacy requests and invoices manually using supporting documents before backfilling links.
10. Test partial delivery, repeat delivery, duplicate invoice, cancellation, and concurrent receiving with synthetic data only.

## 7. Change status
No production data writes, schema changes, permission changes, code changes, merges, or deployments.
