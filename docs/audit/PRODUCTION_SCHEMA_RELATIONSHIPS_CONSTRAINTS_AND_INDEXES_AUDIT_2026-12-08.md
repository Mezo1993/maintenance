# Production schema relationships, constraints, and indexes audit

**Date:** 2026-12-08  
**Environment:** Supabase production project `ccypshhswmzsyevprzyt`  
**Method:** Read-only metadata inspection and SELECT queries. No schema, data, privilege, or application changes were made.

## Executive summary

The production `public` schema contains 14 tables. The normalized operational tables were previously observed with zero rows; the legacy `app_storage` table contains 56 rows and remains the active data store according to the application and prior audits.

The normalized schema has primary keys and 19 declared foreign-key relationships. The current index inventory contains primary-key indexes, a unique index on `users.username`, and a unique index on `equipment.barcode`. Only one foreign-key referencing column has a matching leading index: `work_order_parts.wo_id`, covered by the composite primary key `(wo_id, part_id)`. The other 18 foreign-key relationships have no matching index on their referencing columns.

This is a potential performance concern, not evidence of broken referential integrity. PostgreSQL does not automatically create indexes on referencing columns when foreign keys are declared.

## Confirmed schema facts

### Tables and data placement

- 14 tables are present in `public`.
- `app_storage` has 56 rows at the time of the prior production count.
- The normalized tables (`sites`, `roles`, `users`, `equipment`, `equipment_transfers`, `work_orders`, `preventive_maintenance_plans`, `spare_parts`, `work_order_parts`, `suppliers`, `purchase_requests`, `employees`, `attendance`) were previously counted at zero rows.
- The normalized schema must not be treated as the authoritative operational data store until a separately approved migration and reconciliation proves otherwise.

### Foreign-key relationships

The schema declares 19 foreign-key constraints:

- `users.role_id -> roles.role_id`
- `users.site_id -> sites.site_id`
- `equipment.site_id -> sites.site_id`
- `equipment_transfers.equipment_id -> equipment.equipment_id`
- `equipment_transfers.from_site_id -> sites.site_id`
- `equipment_transfers.to_site_id -> sites.site_id`
- `work_orders.equipment_id -> equipment.equipment_id`
- `work_orders.reported_by -> users.user_id`
- `work_orders.assigned_to -> users.user_id`
- `preventive_maintenance_plans.equipment_id -> equipment.equipment_id`
- `spare_parts.site_id -> sites.site_id`
- `work_order_parts.wo_id -> work_orders.wo_id`
- `work_order_parts.part_id -> spare_parts.part_id`
- `purchase_requests.part_id -> spare_parts.part_id`
- `purchase_requests.requested_by -> users.user_id`
- `purchase_requests.supplier_id -> suppliers.supplier_id`
- `employees.site_id -> sites.site_id`
- `attendance.employee_id -> employees.employee_id`
- `attendance.related_wo_id -> work_orders.wo_id`

All listed foreign-key constraints were reported as validated.

### Primary and unique constraints

- Every normalized entity table has a primary key.
- `work_order_parts` has a composite primary key `(wo_id, part_id)`.
- `app_storage` has primary key `(key)`.
- `users.username` is unique.
- `equipment.barcode` is unique.
- No CHECK or EXCLUDE constraints were found in the public schema during this inspection.

### Index coverage of foreign-key columns

The index inspection found one referencing-column coverage case:
- `work_order_parts.wo_id` is the leading column of the composite primary-key index `(wo_id, part_id)`.

The following 18 relationships have no matching index beginning with the referencing column:
- `attendance.employee_id`
- `attendance.related_wo_id`
- `employees.site_id`
- `equipment.site_id`
- `equipment_transfers.equipment_id`
- `equipment_transfers.from_site_id`
- `equipment_transfers.to_site_id`
- `preventive_maintenance_plans.equipment_id`
- `purchase_requests.part_id`
- `purchase_requests.requested_by`
- `purchase_requests.supplier_id`
- `spare_parts.site_id`
- `users.role_id`
- `users.site_id`
- `work_order_parts.part_id`
- `work_orders.assigned_to`
- `work_orders.equipment_id`
- `work_orders.reported_by`

## Interpretation and risk

1. **Potential performance risk — missing referencing-side indexes.** Joins and lookups using these relationships may become more expensive as normalized tables grow. Parent-row deletes/updates can also require scans of referencing tables. Current normalized tables were empty at the last row-count inspection, so no production performance impact has been measured.
2. **Schema/application divergence.** The application currently operates on JSON collections in `app_storage`, while normalized tables are empty. The existence of normalized constraints does not mean the live application benefits from them.
3. **Limited validation constraints.** No CHECK constraints were found for quantities, status domains, date order, or numeric ranges. This is an improvement candidate only; existing data semantics and application behavior must be understood before defining constraints.
4. **No automatic data cleanup.** Foreign keys protect only rows written to the normalized tables. They do not validate legacy IDs embedded inside JSON values in `app_storage`.

## Recommendations — not executed

- Do not add indexes solely from this metadata report. First capture representative query plans and expected table growth after a separately approved normalized-data transition.
- If normalized tables become operational, prioritize indexes based on actual joins, site-scoped filtering, work-order assignment, equipment history, and attendance queries.
- Before adding CHECK or UNIQUE constraints, profile existing data, define accepted business states, and test on a truly isolated synthetic environment. The current test project contains production-matching data and is not a synthetic sandbox.
- Maintain the legacy JSON store and normalized schema as distinct data domains until an approved, reconciled migration plan exists.
- Do not attempt to backfill, migrate, deduplicate, or delete data based on this audit.

## Safety and scope

This was a metadata-only, read-only audit. No INSERT, UPDATE, DELETE, TRUNCATE, DROP, ALTER, GRANT, REVOKE, RLS change, migration, API write, PR merge, or deployment was performed. No production data values were exported into this report.

## Status

- Confirmed: table inventory, declared primary/foreign/unique constraints, validated foreign keys, current index definitions, and index coverage as reported by PostgreSQL metadata.
- Not established: real query latency impact, future table growth, whether missing constraints are business-rule defects, or whether the normalized schema is intended to replace `app_storage`.
- Next audit: inspect sequences/identity defaults and table ownership/privilege boundaries; continue static application-to-schema mapping without changing production.
