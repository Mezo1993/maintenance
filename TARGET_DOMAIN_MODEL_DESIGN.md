# Target maintenance domain model — conceptual design

**Date:** 2026-12-06  
**Status:** Architecture proposal only; no SQL, migrations, tables, or production changes  
**Compatibility baseline:** Existing live `app_storage` collections remain authoritative until a separately approved cutover.

## 1. Purpose and evidence boundary

This model describes a future normalized domain for the live multi-site maintenance system. It is not a claim that these tables or fields currently exist.

Confirmed current production state at the latest read-only inventory:
- 56 rows in `public.app_storage`: 11 collection keys and 45 separate image keys.
- Current collection counts: activitylog 109, equipment 967, invoices 51, pmplans 212, purchaserequests 24, roles 4, sites 17, spareparts 97, transfers 5, users 9, workorders 30.
- The normalized operational tables inspected at that time were empty. Do not use them as a source for reconstructing existing business data.
- Production inventory is time-sensitive; recapture it before any migration because users continue writing.

Known current source fields are documented in the security transition design. This document distinguishes source fields from target capabilities that require new data and must not be fabricated during migration.

## 2. Domain boundaries

### Organization and access
- `sites`: existing site identities and display names; resolve ambiguous legacy IDs/names before linking records.
- `business_users`: preserve each existing legacy `user_id`; profile and active status, but no plaintext password or password hash in application-facing records.
- `user_auth_mappings`: one-to-one trusted Supabase Auth subject mapping, introduced only after identity verification.
- `user_site_memberships`: explicit primary, additional, and time-bounded temporary access.
- `site_engineer_assignments`: effective-dated assignment of the responsible maintenance engineer per site.
- `roles`: exactly the six approved role names; do not infer roles from numeric UI levels.

### Asset register
- `equipment`: stable asset ID, existing asset number and barcode, name/description/type/model/plate, purchase details, current condition/status, and authoritative site relationship.
- `equipment_lifecycle_events`: append-only received/commissioned/operational/under-maintenance/temporarily-stopped/out-of-service/in-transfer/retired events with actor, time, reason, and evidence.
- `equipment_documents`: private document metadata and object references, with access derived from the asset/site.
- Optional future telemetry entities are specified separately in `FUTURE_EQUIPMENT_TELEMETRY_ARCHITECTURE.md`; do not create them during this core migration.

### Maintenance execution
- `maintenance_requests`: intake/complaint records, reporter, affected asset, site resolved from asset, priority assessment, status, duplicate links, and one-to-many work-order links.
- `work_orders`: work authorization and operational status, linked to equipment and request(s), with explicit assignee/team and scope.
- `work_order_cycles`: each execution/reopen cycle, preserving earlier closure snapshots and the reason/actor/time for reopening.
- `work_order_assignments`: assignment and reassignment history, including prior/new technician, actor, reason, and timestamp.
- `work_order_events`: append-only state transitions, waits, suspensions, resume events, cancellations, approvals, and closure events.
- `work_order_execution`: diagnosis, fault cause, work done, post-repair test, final equipment state, actual labor time, and evidence.
- `work_order_parts`: parts actually consumed/returned, quantity, unit cost snapshot, warehouse transaction reference.
- `work_order_attachments`: private attachment metadata and parent relationship; preserve existing image keys during initial migration.

### Preventive maintenance
- `pm_plans`: asset/class applicability, plan identity, frequency/interval, due logic, and approval state.
- `pm_tasks` and `pm_checklist_items`: explicit steps, order, acceptance criteria, required readings, and safety controls.
- `pm_schedules`: planned due instances and assigned site/team/person.
- `pm_executions`: actual completion, measurements, checklist outcomes, labor, defects found, and resulting corrective request/work order.
- `pm_plan_revisions`: versioned changes to intervals/checklists and approval history.

Current source evidence only confirms `pm_id`, `equipment_id`, and `notes` for the current PM collection. Do not fabricate historical intervals, checklists, or completed PM results.

### Inventory and procurement
- `warehouses`: one independent warehouse per site as the approved operating model; do not create a central shared balance.
- `inventory_items`: part identity/catalogue and unit of measure, separated from site stock balance.
- `inventory_balances`: derived/current balance per warehouse and item; never edited directly by ordinary users.
- `inventory_transactions`: immutable receipt, issue, return, transfer, count, and correction ledger; quantity delta, before/after, actor, approver, reason, timestamp, and source document.
- `inventory_adjustment_requests`: proposed count/correction and manager approval; no direct balance mutation.
- `suppliers`: vendor master with qualification, commercial, technical, and service-quality assessments separated by responsible role.
- `purchase_requests`: request, technical review, maintenance approval, external financial approval if required, supplier, order, receipt, and evidence.
- `purchase_request_events`: approval/rejection/revision/receipt history.
- `invoices` and `invoice_lines`: invoice header and individual purchased items; retain invoice images and their original references.

Current source collections include spare parts, invoices, purchase requests, and transfers. Current source fields are not sufficient to infer a complete stock ledger, warehouse receipt history, or approval trail. Do not invent these transactions from current quantity values.

### Equipment transfers
- `equipment_transfer_requests`: source/destination site, asset, reason, requester, status.
- `equipment_transfer_approvals`: final approval/rejection by maintenance manager.
- `equipment_transfer_handover`: source-site release actor/time and condition.
- `equipment_transfer_receipts`: destination-site acceptance actor/time and condition.
- `equipment_transfer_events`: append-only lifecycle and audit history.

The asset's authoritative site changes only after approved transfer and destination receipt. Preserve stable asset ID/barcode. Legacy transfer rows must be retained as legacy records; do not fabricate missing approval or receipt events.

### Audit, notification, and reporting
- `audit_events`: server-generated actor, action, entity, entity ID, site, timestamp, correlation ID, and minimal before/after evidence under a defined retention policy.
- `notifications`: recipient, channel, event, delivery state, retry metadata, and read status.
- Reporting views/materialized aggregates must derive from authorized underlying records and never bypass site scope.

The existing browser activity log is not tamper-resistant and is capped at 500 records; do not treat it as a complete audit trail.

## 3. Relationship map

```mermaid
erDiagram
  SITES ||--o{ EQUIPMENT : hosts
  BUSINESS_USERS ||--o{ USER_SITE_MEMBERSHIPS : receives
  SITES ||--o{ USER_SITE_MEMBERSHIPS : scopes
  BUSINESS_USERS ||--o{ SITE_ENGINEER_ASSIGNMENTS : assigned
  SITES ||--o{ SITE_ENGINEER_ASSIGNMENTS : served_by
  EQUIPMENT ||--o{ MAINTENANCE_REQUESTS : reported_for
  MAINTENANCE_REQUESTS ||--o{ WORK_ORDERS : generates
  EQUIPMENT ||--o{ WORK_ORDERS : serviced_by
  WORK_ORDERS ||--o{ WORK_ORDER_CYCLES : has
  WORK_ORDERS ||--o{ WORK_ORDER_ASSIGNMENTS : assigned_through
  WORK_ORDERS ||--o{ WORK_ORDER_EVENTS : records
  WORK_ORDERS ||--o{ WORK_ORDER_PARTS : consumes
  SITES ||--o{ WAREHOUSES : owns
  WAREHOUSES ||--o{ INVENTORY_BALANCES : holds
  INVENTORY_ITEMS ||--o{ INVENTORY_BALANCES : stocked_as
  INVENTORY_ITEMS ||--o{ INVENTORY_TRANSACTIONS : moved_as
  WORK_ORDERS ||--o{ WORK_ORDER_PARTS : uses
  EQUIPMENT ||--o{ PM_PLANS : maintained_by
  PM_PLANS ||--o{ PM_SCHEDULES : schedules
  PM_SCHEDULES ||--o{ PM_EXECUTIONS : performed_as
  EQUIPMENT ||--o{ EQUIPMENT_TRANSFER_REQUESTS : transferred
  EQUIPMENT_TRANSFER_REQUESTS ||--o{ EQUIPMENT_TRANSFER_EVENTS : tracks
```

This is a conceptual map, not an executable migration schema. It omits some many-to-many join details and must be normalized against the verified production payload shapes and approved business rules.

## 4. Critical integrity rules

1. Equipment site is authoritative for maintenance scope; do not trust a client-supplied `site_id` for a work order.
2. A work order and its equipment, request, consumed parts, and attachments must satisfy compatible site/warehouse constraints.
3. A technician may update execution only while assigned to the relevant work order and within authorized site scope.
4. A supervisor may assign/close but cannot open/reopen; maintenance manager and maintenance engineer may open/close/reopen; system administrator has oversight only for work-order lifecycle.
5. Only maintenance manager gives final equipment-transfer approval and inventory count-adjustment approval.
6. Transfer does not update equipment site until destination receipt is accepted.
7. Stock changes are generated by ledger transactions; balances are not manually overwritten.
8. Reopening creates a new execution cycle; prior closure remains immutable.
9. PM plan revisions do not rewrite prior executions.
10. No hard-delete path for operational assets, work orders, transfers, approvals, inventory movements, or audit history. Use explicit cancellation/retirement/reversal events.
11. Global role authority (account/role/security administration) is separate from operational site membership.
12. All authorization must be enforced server-side and by RLS where applicable; UI visibility is not an access boundary.

## 5. Migration mapping principles

- Preserve every existing business identifier and barcode exactly.
- Map existing records only when a deterministic identity match exists.
- Keep original source key, record ID, and a compatibility copy of unrecognized fields until reviewed.
- Preserve original invoice/spare-part image key names and exact bytes.
- Keep the legacy transfer, PM, and work-order records even when they lack fields required by the future workflow.
- Do not synthesize request records, work-order assignments, PM executions, stock transactions, approvals, handovers, receipts, or audit events that are not present in source evidence.
- Report unresolved site references and duplicate display names; do not guess.
- Use additive shadow targets and online catch-up as specified in `ONLINE_DATA_MIGRATION_AND_CUTOVER_PLAN.md`.
- Compare IDs, field digests, relationships, and image hashes before any cutover.

## 6. Implementation order

1. Verify the current source schema and payload shapes with a fresh read-only inventory.
2. Complete identity and site-membership reconciliation.
3. Establish authentication and trusted server authorization.
4. Implement versioned writes and reliable audit/change capture.
5. Build asset/site and maintenance request/work-order foundations.
6. Add inventory ledger and warehouse model.
7. Add PM execution and procurement/transfer lifecycle.
8. Add attachments, notifications, reports, and role-specific interfaces.
9. Validate RLS and negative cross-site tests.
10. Rehearse migration and cutover on a verified isolated clone.
11. Seek separate approval for each production change window.

## 7. Explicit non-actions

No SQL, schema, table, view, index, trigger, RLS policy, grant, API, migration, production/test data, or deployment was created or changed. This document is a target model proposal only.
