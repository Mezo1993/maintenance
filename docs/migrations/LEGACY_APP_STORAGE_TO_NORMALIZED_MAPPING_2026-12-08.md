# Legacy app_storage to Normalized Schema Mapping
**Audit date:** 2026-12-08  
**Target:** Production Supabase project `ccypshhswmzsyevprzyt`  
**Scope:** Read-only inventory and relationship analysis. This document does not authorize or perform a migration.

## 1. Executive finding

The operational records are currently stored in `public.app_storage.value` as JSON arrays. The normalized relational tables exist, but the operational tables inspected below are empty. A migration that reads only normalized tables would omit the current operating dataset.

Production snapshot observed during this audit:
- `app_storage`: 56 rows.
- Legacy collections: equipment 967, workorders 30, pmplans 212, purchaserequests 24, transfers 5, sites 17, users 9, spareparts 97, invoices 51, activitylog 109, roles 4.
- Normalized reference tables: sites 1, roles 4, users 1.
- Normalized operational tables: equipment, equipment_transfers, work_orders, preventive_maintenance_plans, spare_parts, work_order_parts, suppliers, purchase_requests, employees and attendance: 0 rows each.

Counts are a point-in-time observation; production data may change while this document is being reviewed.

## 2. Legacy collection inventory

The field names below were obtained from JSON object-key aggregation. Occurrence counts are not field-value disclosure.

| Legacy collection | Records | Observed fields | Candidate normalized destination |
|---|---:|---|---|
| `equipment` | 967 | `equipment_id, asset_no, barcode, name, desc, type, model, plate, condition, status, purchaseYear, purchaseValue, site_id, last_modified_at, last_modified_by` | `equipment` |
| `workorders` | 30 | `wo_id, equipment_id, type, priority, status, reported_by, opened_at, description, cost` | `work_orders` |
| `pmplans` | 212 | `pm_id, equipment_id, interval_days, last_done_at, next_due_at, notes` | `preventive_maintenance_plans` |
| `purchaserequests` | 24 | `pr_id, part_name, equipment_id, quantity, notes, request_date, requested_by, status, received_date` | `purchase_requests`, but requires reconciliation of free-text `part_name` and absent supplier/part references |
| `transfers` | 5 | `transfer_id, equipment_id, from_site_id, to_site_id, transfer_date, reason, last_modified_at, last_modified_by` | `equipment_transfers` |
| `sites` | 17 | `site_id, site_name, barcode_prefix, last_modified_at, last_modified_by` | `sites`; legacy site count and normalized reference table differ |
| `users` | 9 | `user_id, full_name, username, password, role_name, site_id, last_modified_at, last_modified_by` | `users` plus `roles`; identity and credential transition must be designed separately |
| `spareparts` | 97 | `part_id, part_no, part_name, brand, country, equipment_id, qty, price, total, vat, received_date, invoice_id, invoice_image, image_key, notes, site_id, last_modified_at, last_modified_by` | `spare_parts`; invoice/image data needs a separate preservation strategy |
| `invoices` | 51 | `invoice_id, invoice_no, date, supplier, subtotal, vat, total, equipment_ids, site_id, image, image_key, last_modified_at, last_modified_by` | No direct invoice table is present in the normalized schema; preserve as a first-class entity or retain legacy archive until approved design exists |
| `activitylog` | 109 | `id, at, by, by_name, action, section, record` | No normalized audit-log table is present; do not discard or flatten this history |

Sensitive legacy user fields are intentionally not copied into this report. The existence of a `password` property on the 9 legacy user records does not establish its storage format or permit direct transfer to `password_hash`.

### Separately stored image payloads\n\nThe 56-row `app_storage` inventory also contains 45 dedicated image keys in addition to the 11 collection keys: 42 invoice-image keys (`invimg-*`) and 3 spare-part-image keys (`spimg-*`). Each of these 45 values is a one-element JSON array containing a string with a `data:image/...;base64,` prefix. These are substantial image payloads, not disposable cache rows. A separate read-only relationship check confirmed all 42 invoice image keys are referenced by 42 invoice records and all 3 spare-part image keys are referenced by 3 spare-part records; there are zero unreferenced image payload keys and zero missing payload matches for these references. The legacy invoice `image` field and spare-part `invoice_image` field had zero non-empty inline values in this snapshot. Preserve every payload and its key-to-record relationship during any future migration. The normalized database schema has no invoice table and Supabase Storage was previously observed to have no buckets or objects; do not assume these images have been moved elsewhere.\n\n## 3. Normalized schema observed

| Table | Columns (observed) | Legacy mapping notes |
|---|---|---|
| `sites` | `site_id, site_name, barcode_prefix, location` | Legacy records do not expose a `location` field in the observed key inventory; 17 legacy records versus 1 normalized row |
| `roles` | `role_id, role_name, permissions` | Four normalized role rows; canonical six-role model must be reconciled without auto-renaming users |
| `users` | `user_id, full_name, username, password_hash, role_id, site_id, is_active` | Legacy role is text; credentials and role/site mappings require controlled transition |
| `equipment` | `equipment_id, barcode, name, type, site_id, manufacturer, model, purchase_date, status, meter_reading, notes` | Candidate mapping exists, but legacy fields such as asset number, plate, condition and purchase value have no obvious direct target |
| `work_orders` | `wo_id, equipment_id, type, priority, status, reported_by, assigned_to, opened_at, closed_at, description, resolution` | Legacy collection lacks observed `assigned_to`, `closed_at` and `resolution` fields |
| `preventive_maintenance_plans` | `pm_id, equipment_id, frequency_type, interval_value, last_done_at, next_due_at, is_flexible` | Legacy `interval_days` can potentially map to an interval, but cadence semantics need validation |
| `equipment_transfers` | `transfer_id, equipment_id, from_site_id, to_site_id, transfer_date, reason` | Closest structural match |
| `spare_parts` | `part_id, part_number, name, unit, site_id, current_stock, min_stock, unit_cost` | Legacy quantity and price need unit/cost interpretation; image/invoice linkage needs preservation |
| `purchase_requests` | `pr_id, part_id, quantity, requested_by, supplier_id, status, request_date, approval_date, received_date` | Legacy `part_name` is not a stable foreign key; supplier and approval date are not observed in legacy field inventory |
| `work_order_parts` | `wo_id, part_id, quantity_used` | No matching legacy collection observed |
| `suppliers` | `supplier_id, name, contact_info` | Legacy invoice supplier is text; do not auto-create suppliers without deduplication rules |
| `employees` | `employee_id, full_name, job_title, site_id, hire_date` | No dedicated legacy employee collection observed |
| `attendance` | `attendance_id, employee_id, date, check_in, check_out, regular_hours, overtime_hours, related_wo_id` | No dedicated legacy attendance collection observed |

## 4. Relationship integrity checks

Read-only aggregate checks were performed against current legacy arrays. No record values or personal identifiers are included.

### Equipment references

| Source | Reference count / records checked | Missing reference | Non-matching reference |
|---|---:|---:|---:|
| Work orders | 30 | 0 | 0 |
| PM plans | 212 | 0 | 0 |
| Transfers | 5 | 0 | 0 |
| Spare parts | 97 | 45 | 0 |
| Purchase requests | 24 | 7 | 3 |
| Invoice equipment links | 28 equipment references across 26 invoices | 0 | 0 |

Interpretation:
- The 45 spare-part records without an equipment reference may be general stock; this is not automatically an error.
- Seven purchase requests have no equipment reference, and three non-empty references do not match the current equipment collection. They require business classification, not automatic repair.

### Site references

The legacy sites collection has 17 records and 14 distinct non-empty site identifiers. All 967 equipment site references match the distinct legacy site list.

| Source | Site references checked | Missing reference | Non-matching reference |
|---|---:|---:|---:|
| Equipment | 967 | 0 | 0 |
| Invoices | 51 | 0 | 25 |
| Spare parts | 97 | 0 | 45 |
| Users | 9 | 0 | 6 |
| Transfer source/destination endpoints | 10 | 2 | 0 |

There are 76 non-matching site references in total: 25 invoice records, 45 spare-part records and 6 user records. Two transfer records lack a source-site reference. The user and financial/inventory references must be reconciled against historical site identity and business records before any migration.

### User roles

The legacy user collection contains role labels that do not all match the approved canonical role names. In particular, the historical labels `أدمن` and `مهندس صيانة` must not be silently renamed or mapped. Resolve role equivalence with an explicit reviewed mapping, preserving the original value and audit trail.

## 5. Data-preservation and migration constraints

1. Treat `app_storage` as the current operational source until a verified replacement is deployed and reconciled.
2. Do not migrate by truncating or overwriting any collection/table. Do not use destructive synchronization.
3. Preserve stable legacy identifiers and maintain explicit old-ID-to-new-ID mapping tables or an equivalent auditable crosswalk.
4. Preserve invoices and image bytes/references. The normalized schema currently has no invoice table, and the database Storage inventory was previously observed empty; images currently associated with JSON records must not be assumed to exist in Storage.
5. Preserve activity history. A migration that omits `activitylog` is incomplete.
6. Never copy legacy credential values into a new authentication system without a documented credential assessment and controlled enrollment/reset plan.
7. Handle new writes during migration using a designed dual-write/change-capture or short controlled cutover with reconciliation. A one-time snapshot alone is unsafe while the application remains live.
8. Before any production write: verify a recent backup and a successful isolated restore, establish a data freeze/capture strategy, test idempotency and rollback, and obtain explicit approval.
9. Test role and cross-site isolation for all six approved roles before enabling RLS or changing grants. Do not apply blanket RLS without policies and end-to-end tests.

## 6. Recommended next audit steps (no writes)

- Inspect the application code paths that read and write each collection and confirm the exact semantics of optional fields and identifiers.
- Classify the 76 site mismatches using aggregate-only reports, then review individual mappings only in an authorized secure workflow.
- Determine whether missing equipment references in spare parts and purchase requests are valid general-stock cases or data-quality issues.
- Define a complete target model for invoices, activity history, image storage, stock movements, and technician work details before creating migrations.
- Produce a field-by-field transformation specification and reconciliation queries before any migration is proposed.

## 7. Change log

- 2026-12-08: Created from read-only production metadata, JSON key-frequency aggregation, relationship aggregate checks, and normalized schema inspection.
- No production data, schema, permissions, RLS policies, users, or application deployment were changed by this audit.
