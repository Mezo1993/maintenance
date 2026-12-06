# Live app_storage source-to-target mapping matrix

**Date:** 2026-12-06  
**Status:** Field-mapping proposal based on the documented static source inventory and latest read-only collection inventory. Not a migration script.  
**Source of truth:** Production `public.app_storage` remains authoritative.  
**No action:** No source payload was changed or copied.

## 1. Scope and confidence

The latest documented production inventory contains 11 collection keys and 45 separately keyed images (56 `app_storage` rows total). Collection counts at that inspection were:

| Source key | Records | Proposed target | Mapping confidence |
|---|---:|---|---|
| `sites` | 17 | `sites` | Medium — legacy IDs/names need reconciliation |
| `users` | 9 | `business_users` + Auth mapping later | Medium — identities and memberships unresolved |
| `roles` | 4 | Approved role catalogue / role mapping | Low — current four entries do not equal approved six-role model |
| `equipment` | 967 | `equipment` + lifecycle events only where evidenced | Medium — asset identifiers known; historical event detail may be absent |
| `workorders` | 30 | `work_orders` + legacy status/event snapshot | Low/Medium — assignment and closure evidence incomplete |
| `pmplans` | 212 | `pm_plans` legacy records | Low — only PM ID, equipment ID, notes confirmed |
| `spareparts` | 97 | `inventory_items` / site stock opening balance after review | Low — quantity is not a stock movement ledger |
| `invoices` | 51 | `invoices` + `invoice_lines` | Medium — line/header fields known; image refs need integrity check |
| `purchaserequests` | 24 | `purchase_requests` | Medium — current status does not prove approval history |
| `transfers` | 5 | `equipment_transfer_requests` legacy records | Low — no verified approval/handover/receipt sequence |
| `activitylog` | 109 | `legacy_activity_records` or restricted audit archive | Low — browser-generated, capped, not tamper-resistant |

The 45 image keys comprise 42 invoice images and 3 spare-part images. Exact payloads were not read during the metadata inventory; preserve keys and verify byte hashes during any later approved rehearsal.

## 2. Collection field mapping

### sites → sites

Confirmed source fields:
- `site_id`
- `site_name`
- optional aliases

Mapping:
- Preserve `site_id` exactly as the legacy external identifier.
- Store display name and aliases separately.
- Create an internal stable target ID only if needed; retain a unique legacy-ID mapping.
- Resolve duplicate names and mixed ID/name references before linking equipment, users, requests, spare parts, invoices, purchases, or transfers.
- Never match by display name alone where duplicate names exist.

Unresolved:
- Which field values are canonical IDs versus display names in each dependent collection.
- Whether aliases are unique or historically reused.
- Whether site records were renamed or merged; no merge history may be fabricated.

### users → business_users and later Auth mapping

Confirmed source fields:
- `user_id`
- `username`
- `password` (legacy sensitive field)
- `full_name`
- `role_name`
- `site_id`

Mapping:
- Preserve `user_id` exactly as the business account identifier.
- Preserve username/full name/legacy role label for reconciliation.
- Do not copy `password` into normalized business profile, logs, fixtures, browser API responses, or ordinary exports.
- Do not convert legacy password values into Supabase Auth identities automatically.
- Resolve account identity, recovery channel, active status, exact approved role, primary site, and additional/temporary memberships manually before account-by-account Auth invitation/reset.
- Preserve the legacy `site_id` field during compatibility period; do not assume it represents every authorized site.

Unresolved:
- Account-to-human identity and recovery verification.
- Role mapping from the four current `roles` entries and five labels observed in shipped UI to the six approved roles.
- Duplicate usernames, disabled/locked state, additional sites, and temporary assignments.

### roles → role catalogue and explicit role mapping

Current source count: 4 records. The approved operating model has six exact role names:
1. مدير النظام
2. مدير الصيانة
3. مهندس الصيانة
4. مشرف الصيانة
5. الفني
6. مسؤول الصيانة

Mapping:
- Keep original role records as legacy reference.
- Create explicit reviewed mapping entries; never infer a missing supervisor role or silently map unknown labels to technician.
- Store authorization policy separately from display label and UI numeric level.
- Do not change assigned users until reconciliation and approval.

Unresolved:
- Exact four role record payloads and their relationship to user.role_name.
- Whether legacy role records are used at all by the shipped client.

### equipment → equipment and legacy lifecycle snapshot

Confirmed source fields:
- `equipment_id`
- `name`
- `desc`
- `type`
- `model`
- `plate`
- `purchaseYear`
- `purchaseValue`
- `asset_no`
- `barcode`
- `status`
- `condition`
- `site_id`

Mapping:
- Preserve `equipment_id`, `asset_no`, and `barcode` exactly; enforce uniqueness only after checking current duplicates and null/empty values.
- Preserve all source descriptive and purchase fields, including unknown extra fields.
- Resolve `site_id` to canonical site relation using verified ID/name mapping.
- Preserve current `status` and `condition` as legacy state snapshots; map to new lifecycle vocabulary only with a reviewed translation table.
- Do not create historical lifecycle events for transitions not recorded in the source.

Unresolved:
- Serial number and warranty details are not in the confirmed field list.
- No verified acquisition/commissioning/retirement event history.
- Asset/site integrity must be checked against the current full payload.

### workorders → work_orders and legacy work-order snapshot

Confirmed source fields from shipped source inventory:
- `wo_id`
- `equipment_id`
- `type`
- `fault_category`
- `description`
- `status`
- `priority`
- `opened_at`
- `closed_at`

Separately, latest documented production object metadata observed 30 records with:
- `wo_id`, `equipment_id`, `type`, `description`, `status`, `priority`, `opened_at`, `reported_by`, `cost`
- none had `closed_at`, `site_id`, `fault_category`, or explicit technician assignment.

This discrepancy must remain visible; the static source field inventory and production record sample are not interchangeable.

Mapping:
- Preserve every `wo_id` and `equipment_id` relationship.
- Derive target site from the verified equipment relationship, not from a new fabricated work-order site.
- Preserve source status/priority/description/opened_at and any observed reported_by/cost.
- Treat absent closed_at/assignment/diagnosis/labor/test/closure actor as unknown, not as zero, empty historical proof, or inferred from current status.
- Add a legacy snapshot row or compatibility payload so unmodeled fields are not lost.
- Do not invent maintenance request records for existing work orders unless a source request ID exists.

Unresolved:
- Whether the discrepancy is due to sparse record shapes, static bundle capability, or earlier data versions.
- Actual current values and valid status vocabulary.
- Historical assignments, close approvals, cycles, waits, suspensions, and attachments.

### pmplans → pm_plans legacy records

Confirmed source fields:
- `pm_id`
- `equipment_id`
- `notes`

Mapping:
- Preserve `pm_id`, `equipment_id`, and notes exactly.
- Associate equipment and site only through verified asset relation.
- Do not infer frequency, interval, due date, checklist, assignment, completion, or approval from notes alone.
- Store as legacy plan records until an authorized PM-plan enrichment workflow captures new details.

Unresolved:
- Whether the 212 records are all active plans, history, or mixed.
- Any schedule/interval data hidden in free-text notes.

### spareparts → inventory catalogue and site stock

Confirmed source fields:
- `part_id`
- `part_name`
- `part_no`
- `qty`
- `price`
- `vat`
- `total`
- `brand`
- `country`
- `equipment_id`
- `invoice_id`
- `received_date`
- `site_id`
- image references

Mapping:
- Preserve `part_id`, part number/name, brand/country, unit price/tax/total, source invoice and equipment references.
- Resolve `site_id` to a verified site and later warehouse; never centralize all balances.
- Treat `qty` as a legacy quantity snapshot, not as evidence of all receipts/issues/returns.
- Do not generate fake inventory transactions to explain the current quantity.
- If an opening balance is approved, record it as a clearly labeled migration opening-balance transaction with source record, actor/approval, timestamp, and reconciliation evidence—not as fabricated historical movements.
- Preserve image-key references.

Unresolved:
- Unit of measure, stock reservation, reorder levels, batch/serial/expiry, and movement history.
- Whether `qty` means available, received, or current on-hand quantity.

### invoices → invoice headers, lines, and image references

Confirmed source fields:
- Header: `invoice_no`, `supplier`, `date`, `image`, `site_id`, `equipment_id`
- Line items: `part_name`, `part_no`, `qty`, `price`, `brand`, `country`, `equipment_id`

Mapping:
- Preserve invoice number, supplier text, date, source site/equipment references, and every line item.
- Retain the original raw header and line fields during normalization.
- Do not infer supplier master identity from display text alone.
- Preserve the original image key and exact bytes; verify its digest before/after any approved copy.
- Do not assume one invoice has only one equipment if line-level equipment references vary.

Unresolved:
- Currency, tax breakdown, payment state, supplier FK, and invoice line identifiers.
- Exact relationship between the 42 invoice image keys and 51 invoice records; verify refs, do not infer a one-to-one match.

### purchaserequests → purchase_requests

Confirmed source fields:
- `pr_id`
- `po_number`
- `part_name`
- `part_no`
- `quantity`
- `priority`
- `status`
- `equipment_id`
- `request_date`
- `expiry`
- `site_id`

Mapping:
- Preserve `pr_id`, PO number, part identity text, quantity, priority, status, dates, and source asset/site references.
- Resolve site and equipment references.
- Treat status as a current snapshot, not proof of who approved or when.
- Do not synthesize approval, supplier, receiving, or financial events absent from source.

Unresolved:
- Requester, reviewer, approver, supplier identity, receipt details, unit price/currency, and approval history.

### transfers → equipment transfer legacy records

Confirmed source fields:
- `transfer_id`
- `equipment_id`
- `accessory_id`
- `from_site_id`
- `to_site_id`
- `transfer_date`
- `reason`

Mapping:
- Preserve transfer ID and all source/destination/asset/accessory references.
- Resolve both sites explicitly.
- Preserve as a legacy transfer record.
- Do not fabricate manager approval, source handover, destination receipt, acceptance condition, or approval actor.
- Future transfers use the full request → manager approval → source handover → destination receipt lifecycle. Existing asset site must not be rewritten merely because a legacy transfer row exists.

Unresolved:
- Current transfer completion state and whether equipment.site_id was changed by the old UI.
- Whether `accessory_id` references an extant accessories collection (no accessories key was present in latest inventory).

### activitylog → restricted legacy activity archive

Confirmed source fields:
- `id`
- `at`
- `by`
- `by_name`
- `section`
- `action`
- `record`

Mapping:
- Preserve each available record and original timestamp/actor text.
- Label it as legacy browser-generated activity, not tamper-proof audit evidence.
- Do not promote actor text to a trusted Auth UUID without identity reconciliation.
- Preserve records even though the legacy client previously capped the live array at 500; the current snapshot contained 109.
- New audit events must be server-generated and append-only.

Unresolved:
- Completeness, clock accuracy, actor authenticity, and whether `record` contains sensitive fields requiring restricted access.

### Dynamic image keys → private attachment objects

Current inventory:
- 45 dynamic image keys: 42 invoice and 3 spare-part image keys.

Mapping:
- Preserve exact legacy key names.
- Record parent type/ID, byte length, SHA-256, MIME type if verified, and migration status.
- Verify each parent reference and ensure no image key is orphaned or incorrectly shared.
- Keep source images untouched through shadow migration and rollback window.
- Do not rely on clipboard export as a complete image backup.

Unresolved:
- Exact encoded format, decoded byte size, dimensions, image hash, and parent mapping; these require a separately approved payload-level inspection or restore rehearsal.

## 3. Mandatory discrepancy register

| ID | Discrepancy / uncertainty | Required resolution |
|---|---|---|
| M-01 | Four source role rows vs six approved roles | Explicit human-reviewed mapping |
| M-02 | Five role labels in UI vs six approved roles | Reconcile all users and UI logic |
| M-03 | User site_id mixes IDs/names | Canonical site mapping per user |
| M-04 | Duplicate site names / unmatched legacy site value | Resolve with owner evidence |
| M-05 | Work-order source field list vs production object metadata differs | Inspect full current payload shapes read-only |
| M-06 | PM source only confirms ID/equipment/notes | No schedule/checklist history assumed |
| M-07 | Spare-part qty has no movement ledger | Approved opening-balance methodology |
| M-08 | Transfer rows lack approval/handover/receipt evidence | Preserve as legacy; future workflow only |
| M-09 | 45 image keys vs 51 invoices and 97 parts | Verify exact parent references and hashes |
| M-10 | Accessories/readings keys absent in latest inventory | Recheck before migration; don't synthesize |
| M-11 | Activity log is browser-generated and capped | Preserve as legacy, new server audit separately |
| M-12 | Some operational target tables are empty | Never treat empty target as source data |

## 4. Required pre-migration extraction package

Before any approved copy:
1. Re-read every current source key and capture exact counts, source timestamp/version, canonical digest, and ID set.
2. Inspect all record shapes and optional field distributions without exposing password values or image payloads in logs.
3. Produce a duplicate/null identifier report for each collection.
4. Produce FK-like reference reports for site, asset, invoice, user, transfer, PM, and image links.
5. Produce exact image key → parent reference → byte count → SHA-256 reconciliation.
6. Produce a redacted user identity/role/site reconciliation report; never include password/hash values.
7. Resolve all blocking mismatches with a human-approved mapping table.
8. Keep the source unchanged; run the mapping only against a verified isolated clone with synthetic or approved protected test data.

## 5. Explicit non-actions

No production values or image payloads were copied or changed. No SQL, DDL, migration, target table, index, policy, grant, Auth account, endpoint, or deployment was created. This matrix is a planning artifact only.


## 5. Fresh production metadata-only inventory — 2026-12-06

A new read-only SQL inventory was executed against production after the previous snapshot. The query returned only `key`, JSON type, array length, and `updated_at`; it did not select record payloads, passwords, or image bytes.

- Total `app_storage` rows: **56**.
- Every value is a JSON array.
- 11 collection keys + 45 separate image keys (42 invoice-image keys and 3 spare-part-image keys).
- Collection counts revalidated:
  - `activitylog`: 109
  - `equipment`: 967
  - `invoices`: 51
  - `pmplans`: 212
  - `purchaserequests`: 24
  - `roles`: 4
  - `sites`: 17
  - `spareparts`: 97
  - `transfers`: 5
  - `users`: 9
  - `workorders`: 30

The latest `updated_at` values in this result were on 2026-12-06 for `activitylog`, `spareparts`, and `invoices` (approximately 05:45 UTC). This confirms these collections were updated on the current date; it does not establish whether further writes occurred after this query.

**No values or images were changed.** This inventory is not a migration baseline: a true baseline still requires a consistent snapshot boundary, canonical value digests, record-ID/reference reconciliation, and decoded image byte hashes. Repeat the inventory immediately before any approved migration because the system remains live.
