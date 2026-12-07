# Production collection/site metadata revalidation — 2026-12-07

## Scope and safety

Read-only aggregate SQL against production project `ccypshhswmzsyevprzyt`. Project status at check: `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.166.

The queries used only counts, field-presence checks, reference-existence checks, and aggregate comparisons. They did not return record values, names, raw site IDs, user identifiers, credentials, image payloads, or business descriptions. No production data or configuration was modified.

This is a point-in-time metadata audit. It is not a full semantic validation of every record or a live authorization test.

## Current collection counts

| Collection | Records |
|---|---:|
| equipment | 967 |
| workorders | 30 |
| pmplans | 212 |
| purchaserequests | 24 |
| transfers | 5 |
| sites | 17 |
| spareparts | 97 |
| activitylog | 109 |
| invoices | 51 |
| users | 9 |
| accessories | 0 |
| readings | 0 |

Counts are derived from the latest stored array per key. The empty accessory and readings arrays were present but had no records.

## Findings

### 1. Equipment and equipment-derived records

- Equipment: 967/967 have a non-empty `site_id`; all 967 match a current `sites.site_id`. Equipment IDs were present and unique in this aggregate check.
- Work orders: 30/30 have an `equipment_id`; no dangling equipment references were found. None had a direct `site_id` in the inspected snapshot, so site resolution depends on the linked equipment.
- PM plans: 212/212 have an `equipment_id`; no dangling equipment references were found. None had a direct `site_id`, so they depend on linked equipment.
- Readings: zero records currently.
- Accessories: zero records currently.

For work orders and PM plans, the equipment relationship currently provides a resolvable site path. The server must still resolve it from persisted data and reject later changes that conflict with that relationship.

### 2. Purchase requests

- 24 records total.
- 17 have an `equipment_id`; 3 of those references do not resolve to an existing equipment record.
- 7 have neither `equipment_id` nor `site_id`.
- Therefore 10/24 cannot currently be safely assigned to a site from the inspected fields (7 with neither field plus 3 dangling equipment references).
- No record was repaired or assigned to a guessed site.

This is a confirmed site-resolution gap requiring reviewed reconciliation before enforcing site-scoped access for this collection.

### 3. Spare parts

- 97 records total; all 97 have a `site_id`.
- 52 have an `equipment_id`, and those 52 site values match existing site IDs; no dangling equipment reference was found in the aggregate check.
- 45 have no `equipment_id`; their `site_id` values do not match any current site ID, site name, or recorded site alias.
- Thus 45/97 are not safely resolvable to a current site from the inspected relationships. Their values may reflect legacy identifiers or stale mappings, but no interpretation is assumed.

### 4. Invoices and their equipment associations

- 51 invoice headers; all have a non-empty `site_id`.
- 26 invoices have an `equipment_ids` array, containing 28 equipment references in total.
- All 28 equipment references resolve; all 28 linked equipment sites agree with their invoice header site.
- 25 invoice headers have a `site_id` that does not match a current site ID, site name, or recorded alias. These are not repaired or inferred.
- Invoice image references exist as header fields; image keys must be authorized through the owning invoice record and its resolved site, not merely because the key matches the allowed namespace.

The current invoice structure is a header with an `equipment_ids` array; individual spare-part rows separately reference `invoice_id` and `equipment_id`. It is not accurate to model the header as a simple set of independent line objects.

### 5. Users and site memberships

- 9 user records have a non-empty legacy `site_id`.
- 3 values match a current site ID exactly.
- 5 values match a current site display name only.
- 1 value matches neither a current site ID nor display name.
- The current sites catalogue has 17 unique site IDs but 16 distinct normalized display names, confirming at least one duplicate display name.

The five display-name matches cannot be converted automatically to IDs because display names are not immutable identifiers and duplicates exist. The unmatched assignment remains unresolved. No user mapping or membership was changed.

### 6. Transfers

- 5 transfer records.
- All 5 have a valid destination site ID.
- 3 have a valid source site ID; 2 have no source site.
- None of the 5 has a `status` or `stage` field.
- In the aggregate comparison, current equipment location matched the recorded destination for all five; the source matched current equipment location for none of the five. This may reflect completed historical movement, but the absence of lifecycle status prevents a reliable interpretation.
- Do not infer that any transfer is approved, completed, pending, or invalid from these fields alone.

This collection needs lifecycle-state reconciliation and source/destination history before implementing transfer authorization.

### 7. Activity log

- 109 records.
- No `site_id`, `equipment_id`, `accessory_id`, `from_site_id`, or `to_site_id` fields were present in the aggregate field check.
- The log therefore cannot be securely site-filtered using its current record shape. Treat it as restricted global audit data until a trusted resource relationship exists.

## Summary of site-resolution readiness

| Collection | Current site resolution |
|---|---|
| equipment | Resolved: 967/967 exact site IDs |
| workorders | Resolved through equipment: 30/30 |
| pmplans | Resolved through equipment: 212/212 |
| purchaserequests | Unresolved: 10/24 |
| spareparts | Unresolved: 45/97 |
| invoices | Unresolved headers: 25/51; 28 equipment links across 26 headers are consistent |
| transfers | Destination present for 5/5; source missing for 2/5; lifecycle state absent for 5/5 |
| users | Exact IDs 3/9; display-name only 5/9; unmatched 1/9 |
| activitylog | No resource/site relationship in current shape: 109/109 |
| accessories | Empty |
| readings | Empty |
| sites | 17 unique IDs; 16 distinct names |

These classifications are based only on the fields inspected. They do not authorize a data repair or permission change.

## Required next actions (design/reconciliation only)

1. Build a review-only reconciliation report for the 10 unresolved purchase requests, 45 spare-part records, 25 invoice headers, 6 non-exact user site assignments, and 2 transfers missing source site. Show only masked/internal review references in a controlled environment; do not auto-update production.
2. For transfer records, inspect the lifecycle semantics and related timestamps in a separately authorized, privacy-conscious review before interpreting source/destination differences.
3. Define an approved resolution decision for each ambiguous record with reviewer, evidence, and audit trail.
4. Keep activity log global and restricted until a trustworthy resource reference is designed.
5. Create synthetic tests for all resolved/unresolved/conflicting cases before integrating server-side authorization.
6. Revalidate counts immediately before any future migration because production data may continue changing.

## Decision

**No production writes, SQL DDL, migrations, RLS/grant changes, Auth changes, site/user membership changes, Netlify settings changes, merge, or deployment were performed.** PR #1 remains Draft. The unresolved records must not be silently assigned, discarded, or made inaccessible by an abrupt policy rollout.
