# Production data-model and live-storage reconciliation snapshot — 2026-12-06

## Scope

Read-only snapshot of the production Supabase schema and row counts on 2026-12-06. No row payloads were read. Queries used COUNT(*) and JSON metadata aggregation only. No writes, DDL, DML, migration, or permission changes.

## Current production row counts

| Table | Rows |
|---|---:|
| app_storage | 56 |
| roles | 4 |
| sites | 1 |
| users | 1 |
| equipment | 0 |
| work_orders | 0 |
| equipment_transfers | 0 |
| preventive_maintenance_plans | 0 |
| spare_parts | 0 |
| work_order_parts | 0 |
| suppliers | 0 |
| purchase_requests | 0 |
| employees | 0 |
| attendance | 0 |

Counts are a point-in-time snapshot and may change while the live application is used.

## app_storage inventory

The 56 rows currently comprise:
- 11 core collection keys.
- 42 invoice-image keys.
- 3 spare-part-image keys.
- 0 unrecognized/other keys in this classification.

Collection item counts:
| Collection key | Items |
|---|---:|
| equipment | 967 |
| pmplans | 212 |
| activitylog | 109 |
| spareparts | 97 |
| invoices | 51 |
| workorders | 30 |
| purchaserequests | 24 |
| sites | 17 |
| users | 9 |
| transfers | 5 |
| roles | 4 |
| accessories | key not present in this snapshot |
| readings | key not present in this snapshot |

The collection allowlist in the current Netlify function includes accessories and readings, but their keys were not present in this point-in-time inventory. This does not prove that the application never used them or that the feature is unused.

## Interpretation

1. The live operational payload is predominantly held in the legacy app_storage JSON collections, not in the normalized relational tables.
2. The normalized tables for equipment, work orders, PM, spare parts, suppliers, purchasing, attendance, and employees currently have zero rows in this snapshot. The roles/sites/users normalized tables have 4/1/1 rows respectively.
3. A normalized schema and a large legacy JSON store coexist. This must be treated as a dual-model migration risk until exact source-of-truth and synchronization rules are documented.
4. A migration that reads only normalized tables would omit the active operational dataset.
5. A migration that copies app_storage arrays without stable identity mapping, duplicate detection, attachment reconciliation, and write catch-up could lose or duplicate live records.
6. Existing equipment IDs/barcodes and relationships in app_storage must be preserved exactly; no new identifiers should replace them.
7. The 45 image-key rows are stored separately from the collection arrays and must be included in any backup, restore, migration parity, and rollback verification.
8. Since writes may continue during a migration, a static snapshot alone is insufficient. A safe migration requires change capture or repeated delta reconciliation and a controlled cutover window.

## Required migration evidence before implementation

- A field-by-field source-to-target mapping for all 11 populated collection keys.
- Stable identity and uniqueness rules for every equipment, user, work order, PM plan, transfer, invoice, part, request, and site.
- Parent/child mapping and FK resolution without changing existing business identifiers.
- Exact handling for missing optional collections (accessories/readings) and unknown future keys.
- Byte-level SHA-256 verification for all 45 image objects and proof that every parent reference resolves.
- Baseline plus delta capture while users continue writing.
- Counts, canonical content hashes, relationship checks, duplicate checks, and business-level reconciliation at each rehearsal.
- A rollback/catch-up method that does not restore an older snapshot over newer writes.

## Safety status

No production data was changed. No record payloads, names, passwords, or image bytes were read. No migration was started. No normalized table was populated or reset. No production permissions or policies were changed.
