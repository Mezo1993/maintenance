# Deletion, Recovery, and Live Referential-Integrity Recheck — 2026-12-08

## Scope and safety
Read-only recheck of current production legacy collections and the current application bundle on `main`.
- App SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Production project: `ccypshhswmzsyevprzyt`
- No deletes, restores, updates, SQL writes, schema changes, permission changes, merges, or deployments were performed.

## 1. Confirmed deletion implementation
The generic list component `dc` displays a confirmation prompt, then invokes the supplied `onDelete` callback. The shared CRUD component `Bl` implements that callback by:
1. Filtering the selected ID out of the local collection array.
2. Sending the entire remaining collection array through `il(storageKey, array)`.
3. Updating local UI state.
4. Calling the activity logger.

There is no entity-specific dependency check in this delete callback. The confirmation dialog is not a dependency guard. The delete operation is a destructive full-collection replacement, not a soft delete.

The generic CRUD component is used for equipment, work orders, PM plans, purchase requests, spare parts, transfers, sites, users, accessories, and readings where rendered. Therefore, the same deletion semantics apply to several master and transactional collections.

## 2. Recovery / recycle-bin capability
A focused search of the current application bundle found no implementation terms or fields for restore, undo-delete, archive, `deleted_at`, `is_deleted`, or a recycle-bin workflow in the shared CRUD path. This establishes that the inspected generic UI path has no built-in restore mechanism. It does not establish whether an external database backup or manual export exists; that remains a separate operational backup question.

## 3. Current production relationship snapshot
Read-only aggregate results:
- Equipment: 967; all 967 have a non-empty site reference and all 967 site references resolve to a current site record.
- Work orders: 30 equipment references; 0 unresolved.
- PM plans: 212 equipment references; 0 unresolved.
- Transfers: 5 asset references; 0 unresolved equipment references.
- Spare parts: 52 non-empty equipment references; 0 unresolved. The remaining spare-part records without an equipment reference may represent general stock and are not classified as orphans.
- Purchase requests: 17 non-empty equipment references; **3 unresolved** against the current equipment collection.
- No unresolved equipment references were found in work orders, PM plans, or transfers in this snapshot.

The three unresolved purchase-request references are an existing integrity exception requiring forensic mapping. They may reflect historical deletion, a legacy identifier mismatch, or an invalid reference. This query alone cannot distinguish those explanations. Do not delete, rewrite, or guess the intended equipment IDs.

## 4. Impact of deleting parent records
The current code has no pre-delete guard for:
- Equipment referenced by work orders, PM plans, transfers, spare parts, purchase requests, and other operational collections.
- Sites referenced by equipment, users, and site-scoped transactions.
- Users referenced historically by activity events or operational attribution fields.

Because the legacy collections are JSON arrays in `app_storage`, the generic delete path does not benefit from relational foreign-key cascade/restrict behavior. A parent record can therefore disappear while child JSON records retain its identifier. No automatic cascade, tombstone, or restore mapping was identified in the reviewed UI path.

## 5. Risk classification
| Finding | Classification |
|---|---|
| Generic delete removes an item and rewrites the whole collection | Confirmed source behavior |
| No entity-specific dependency validation in generic delete | Confirmed source defect |
| No soft-delete / recycle-bin / restore in the inspected generic path | Confirmed UI limitation |
| 3 purchase requests currently reference equipment IDs not found in equipment | Confirmed current data exception; cause unknown |
| Existing 967 equipment site references resolve | Confirmed snapshot only |
| Any historical deletion caused the 3 unresolved purchase request references | Not established |
| A historical deletion incident or recoverable backup artifact exists | Not established |

## 6. Recommended safe target design — not implemented
1. Default to archive/retire rather than physical delete for equipment, sites, users, and operational records.
2. Show a dependency preview before any exceptional deletion, with counts and record categories; block deletion when historical/operational references exist.
3. Keep immutable IDs and preserve historical references after retirement.
4. Implement restore only from a verified tombstone/event history or a controlled backup recovery workflow; do not restore an old full snapshot over live data.
5. Enforce relationship checks server-side and transactionally, not only in the browser.
6. Investigate the three unresolved purchase-request references using authoritative historical exports/documents and audit evidence; leave them unchanged until mapped.
7. Add isolated tests for deletion of linked and unlinked records, concurrent updates, restore, and partial write failures.
8. Before any production implementation, verify a current recoverable backup and prepare a concurrency-safe rollback plan.

## 7. Verification status
This report is documentation only. No production or application changes were made. The existing reports `GENERIC_CRUD_DELETE_AND_REFERENTIAL_INTEGRITY_GUARD_AUDIT_2026-12-08.md` and `EQUIPMENT_ASSET_LIFECYCLE_RELATIONSHIP_AND_DELETION_SAFETY_AUDIT_2026-12-08.md` remain the prior baseline; this report adds the current aggregate recheck and explicit recovery-path review.
