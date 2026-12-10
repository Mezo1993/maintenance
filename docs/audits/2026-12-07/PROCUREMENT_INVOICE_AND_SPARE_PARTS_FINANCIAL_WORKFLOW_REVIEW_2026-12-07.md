# Procurement, Invoice, and Spare-Parts Financial Workflow Review

**Date:** 2026-12-07  
**Scope:** Current browser bundle procurement/invoice/parts logic and prior documented API persistence boundaries  
**Artifact:** `maintenance-site/app.js` blob `72a7cabe725e9f655039fb8e670748b1e2c273a8`  
**Classification:** Confirmed client-side behavior and consistency risks; no production record values accessed or modified

## 1. Executive summary

The source inspection confirms the UI performs important financial and procurement decisions in the browser and persists related records through separate collection writes.

Confirmed:
1. Invoice line subtotal, VAT, and total are calculated in the browser. VAT is hard-coded to 15% in the current bundle.
2. Invoice creation first writes an optional invoice image to storage, then writes the invoice collection, then writes the spare-parts collection. These are not one atomic operation.
3. Invoice and spare-part collections are explicitly preflighted before the two writes, but the preflight is not a transaction and cannot prevent a failure/race between subsequent writes.
4. Purchase-request expiry is calculated client-side as three calendar months after `request_date` (or fallback `last_modified_at`), and alerting is suppressed for three terminal status strings.
5. The three-month date calculation uses JavaScript `Date.setMonth`, which can overflow at month-end dates (for example, adding three months to a date near the 29th–31st when the target month is shorter). The exact displayed expiry may therefore differ from a business rule intended as “same day three months later” or “end of target month”.
6. Spare-part catalogue summaries are derived from purchase requests and received spare-part rows; these summaries are not a stock ledger and do not themselves prove on-hand, reserved, issued, returned, or adjusted quantities.

## 2. Invoice arithmetic and validation boundary

The bundle defines:
- unit line subtotal = quantity × unit price, rounded to two decimals;
- line VAT = 15% of the rounded line subtotal, rounded to two decimals;
- invoice subtotal = sum of line subtotals;
- invoice VAT = sum of line VAT amounts;
- invoice total = subtotal + VAT.

These values are computed in browser JavaScript before persistence. This means:
- browser-side values can be altered by a client and are not an authoritative financial control;
- the server handler must independently validate numeric types, finite values, non-negative quantity/price, rounding policy, VAT rate/effective date, and totals;
- line-level rounding versus invoice-level rounding must be an explicit accounting rule;
- VAT exemption/zero-rating/other tax treatments are not represented by the single hard-coded rate in the inspected calculation helper.

No conclusion is made that the current stored invoices are wrong. No production invoice amounts were read for this review.

## 3. Multi-collection invoice creation and partial failure

The invoice creation routine:
1. generates an invoice ID;
2. optionally stores the invoice image;
3. calculates line values;
4. constructs an invoice header with invoice number, supplier, date, site, equipment IDs, subtotal, VAT, total, and audit fields;
5. constructs spare-part receipt rows referencing the invoice ID;
6. preflights the invoice and spare-part collections;
7. saves the invoice collection;
8. saves the spare-parts collection;
9. updates local UI state and activity log.

The two collection saves are independent. A failure after step 7 can leave an invoice header without all receipt rows; a failure after image storage but before successful header save can leave an unreferenced stored image. A failure during the second write can leave an incomplete invoice/receipt aggregate.

Preflight snapshot checks reduce some stale-write risks but are not an atomic transaction or a cross-collection compare-and-swap.

**Decision:** Treat invoice header + receipt lines + image reference as one logical aggregate in the future API design. Use a narrow server-side command with transactionality, idempotency, expected versions, and a clear failure/reconciliation result. Do not retrofit client-side retries or delete orphan images without a reviewed reconciliation policy.

## 4. Purchase-request expiry behavior

The browser helper chooses:
- `request_date`, falling back to the date portion of `last_modified_at`;
- expiry by cloning the parsed date and applying `setMonth(currentMonth + 3)`;
- remaining days by ceiling the difference against the browser's current clock.

Alerting is suppressed when status equals one of the current terminal labels: `مكتمل`, `تم التسليم`, or `ملغي`.

Risks/decisions needed:
- Confirm whether three months is a formal company procurement SLA or a UI convenience.
- Define whether “three months” means calendar months, 90 days, or a configured validity period.
- Define month-end behavior explicitly (clamp to target month's last day vs overflow vs fixed-day duration).
- Define which statuses stop expiry and whether approval/PO issuance should stop the timer.
- Use a trusted server timestamp/timezone for authoritative alerts and reports, not a user's browser clock.
- Decide how edits to `request_date` should affect expiry; fallback to `last_modified_at` can shift the apparent start when the original date is absent.

This review does not change any existing request date or status.

## 5. Spare-parts catalogue versus inventory ledger

The catalogue aggregation combines:
- request rows by normalized part name;
- received spare-part rows by normalized part name;
- equipment references;
- purchase quantity totals;
- latest available unit price.

This is useful as a catalogue/summary view, but it is not a complete stock ledger. It does not by itself establish:
- opening balance;
- receipt/issue/return/adjustment transaction history;
- reserved quantity;
- available quantity;
- warehouse/bin location;
- costing method and valuation;
- work-order consumption linkage;
- approval and actor attribution for stock adjustments.

The UI should not present purchase totals as available stock unless a separate verified ledger calculation exists. The underlying legacy rows and other stock workflows require metadata/behavior review before asserting that no ledger exists elsewhere.

## 6. Required next design and tests

1. Define authoritative invoice calculation and rounding rules, including tax categories and effective dates.
2. Validate all financial inputs and recompute totals server-side.
3. Add integration tests simulating failure after image storage, after invoice header save, and during receipt-line save.
4. Make invoice/receipt creation one transactional server command with idempotency and version conflict handling.
5. Define orphan-image reconciliation with parent-reference checks; never delete images based only on age or count.
6. Confirm purchase-request validity policy and month-end calculation with procurement owners.
7. Add deterministic tests for month ends, leap years, timezone boundaries, missing request dates, and terminal statuses.
8. Distinguish catalogue, procurement history, and on-hand stock in reporting; introduce ledger semantics only after legacy data mapping and approval.
9. Reconcile invoice equipment/site ownership for invoices linked to equipment across more than one site.

## 7. Classification

| Finding | Classification | Significance |
|---|---|---|
| Invoice VAT/subtotal/total calculated in browser | Confirmed implementation boundary | Server must independently validate authoritative financial values |
| Invoice image/header/receipt lines saved separately | Confirmed consistency risk | Partial aggregate or orphan image possible after failure |
| Three-month expiry is client-side and month-overflow prone | Confirmed calculation behavior; policy needs confirmation | Alert dates may not match intended procurement rule |
| Catalogue purchase totals treated as stock availability | Not established | Must not infer available balance from catalogue totals |
| Historical invoice financial correctness | Not assessed | No invoice values were read |

## 8. Non-actions

No production row values were queried for this review. No SQL, migration, schema, RLS, grants, Auth, user/role/site assignment, runtime code, UI, tests, CI, storage object, Netlify setting, deployment, or PR merge occurred.
