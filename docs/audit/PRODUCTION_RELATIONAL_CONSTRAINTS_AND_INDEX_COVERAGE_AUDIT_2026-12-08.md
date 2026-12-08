# Production Relational Constraints and Index Coverage Audit — 2026-12-08

## Scope and method
- Production project ccypshhswmzsyevprzyt.
- Read-only pg_constraint, pg_index, and catalog checks across public ordinary tables.
- No row values were read; no DDL, index creation, constraint changes, or data changes were performed.

## Confirmed schema inventory
- 14 public ordinary tables.
- Every table has one primary-key constraint.
- Valid indexes: 16 total; invalid indexes: 0.
- Additional UNIQUE constraints/indexes beyond primary keys exist only on equipment.barcode and users.username.
- No CHECK constraints were found in the public tables.
- 18 foreign-key constraints were found; all were validated and non-deferrable.
- No public table has a user-defined non-internal row trigger.

## Foreign-key relationship map
- attendance.employee_id -> employees.employee_id
- attendance.related_wo_id -> work_orders.wo_id
- employees.site_id -> sites.site_id
- equipment.site_id -> sites.site_id
- equipment_transfers.equipment_id -> equipment.equipment_id
- equipment_transfers.from_site_id -> sites.site_id
- equipment_transfers.to_site_id -> sites.site_id
- preventive_maintenance_plans.equipment_id -> equipment.equipment_id
- purchase_requests.part_id -> spare_parts.part_id
- purchase_requests.requested_by -> users.user_id
- purchase_requests.supplier_id -> suppliers.supplier_id
- spare_parts.site_id -> sites.site_id
- users.role_id -> roles.role_id
- users.site_id -> sites.site_id
- work_order_parts.part_id -> spare_parts.part_id
- work_order_parts.wo_id -> work_orders.wo_id
- work_orders.assigned_to -> users.user_id
- work_orders.equipment_id -> equipment.equipment_id
- work_orders.reported_by -> users.user_id

## Delete/update behavior
- All 18 foreign keys use the default NO ACTION behavior for ON DELETE and ON UPDATE (catalog code a).
- No ON DELETE CASCADE, SET NULL, or SET DEFAULT actions were found.
- This helps prevent automatic cascading deletion of referenced parent records, but can make parent deletion fail while child rows exist. Application-level soft-delete/archive behavior remains absent from the previously inspected generic CRUD path.

## Index coverage
- Each table has its primary-key index.
- equipment has an additional unique index on barcode.
- users has an additional unique index on username.
- No separate indexes were found on foreign-key columns such as site_id, equipment_id, employee_id, part_id, wo_id, assigned_to, or supplier_id.
- PostgreSQL does not automatically create indexes on referencing foreign-key columns. This is a potential join and parent-update/delete performance concern as normalized data volume grows, not proof of current slow queries.
- Existing normalized tables were previously found to contain little or no operational data compared with app_storage. Prioritize index decisions only after measuring actual query plans and expected workload; do not create indexes blindly.

## Important architecture distinction
The relational schema contains normalized foreign keys, but the current application still uses app_storage as its operational data source for most live collections. Referential constraints on normalized tables do not validate JSON references stored inside app_storage arrays. The two data paths must not be treated as equivalent.

## Assessment
- No invalid indexes or unvalidated foreign keys were found in the inspected public schema.
- Structural gaps: no CHECK constraints, no secondary indexes for FK columns, and no table triggers.
- The lack of FK indexes is a future performance/design concern; the absence of CHECK constraints means application-level validation is not backed by equivalent database checks in these tables.
- No evidence of data corruption was established by this catalog review.

## Change status
Read-only. No production data, schema, indexes, constraints, triggers, grants, policies, or deployments were changed.