# Collection-to-site resolution inventory — 2026-12-07

## Scope and evidence

Static source review only, against remediation branch `maintenance/security-remediation-2026-12-06`:
- `maintenance-site/app.js` blob `72a7cabe725e9f655039fb8e670748b1e2c273a8`
- `maintenance-site/netlify/functions/data.js` blob `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`

The browser bundle loads all 12 allowlisted collections with `Promise.all(Sl(...))`. The handler returns a complete array for a requested collection; site filtering described below is performed in the browser. This report does not inspect live record contents and does not assert current counts or the proportion of records with missing fields.

## Site-resolution matrix

| Collection | Current client-side site source / resolver | Static finding and safe server-side requirement |
|---|---|---|
| `sites` | Global site catalogue keyed by `site_id`; labels use `site_name` | Reference catalogue, not an operational resource collection. Access to manage it must be a separate privileged action. |
| `equipment` | Direct `equipment.site_id` | Best-defined direct relationship. Server must validate site ID against canonical site records and prohibit arbitrary site reassignment except an approved transfer flow. |
| `workorders` | `equipment_id` → equipment `site_id`; fallback to `workorder.site_id` | Linked equipment takes precedence. Historical work orders without a resolvable equipment or valid own site are unscoped and must be quarantined/denied pending reconciliation, never defaulted. Earlier metadata-only production inventory found no `site_id` on the 30 then-inspected work orders; that snapshot must be refreshed before migration. |
| `pmplans` | Shared resolver: linked equipment site first, then own `site_id` | Equipment relation is the primary source; fallback must be checked for consistency. Missing/ambiguous links are unresolved. |
| `purchaserequests` | Same linked-equipment-first resolver, then own `site_id` | UI permits requests with a part name/quantity and does not require an equipment link; direct `site_id` is therefore essential. Records lacking both cannot be safely scoped. |
| `spareparts` | Same linked-equipment-first resolver, then own `site_id` | UI requires equipment selection for a new individual part, but historical/imported rows still require validation. Do not assume every existing record is complete. |
| `accessories` | Direct `accessory.site_id`; optional equipment relation exists | Client filters by direct site. The equipment relation can be used as a consistency check, not silently substituted where it conflicts. |
| `transfers` | Either `from_site_id` or `to_site_id`, plus linked equipment site or linked accessory site | A transfer spans two sites. Client includes a row if any one of those values matches the current site. That is not sufficient for write authorization: validate source and destination memberships and action permissions independently; asset/accessory origin must match persisted current location. |
| `readings` | Shared linked-equipment-first resolver, then own `site_id` | Readings are equipment-scoped in the UI. Server must resolve equipment to site and validate any redundant `site_id`; unknown equipment is unresolved. |
| `invoices` | Invoice header includes `site_id` and an `equipment_ids` array; related spare-part records separately carry `invoice_id` and `equipment_id` | Header-to-equipment associations are arrays, not independent line objects. Validate every referenced equipment against the header site; authorize image keys through the owning invoice/part, not by key format alone. Fresh metadata revalidation is documented separately. |
| `users` | Direct `user.site_id` in current UI | Represents one site per user in the legacy client, while the target design requires explicit membership sets and potentially multiple sites. Do not convert display names or infer memberships. A future mapping table must support many-to-many membership without changing current users prematurely. |
| `activitylog` | UI displays `at`, `by_name`, `section`, `action`, `record`; no site field used by the activity-log view | No reliable site resolver is evident. Treat as global restricted audit data until a trusted event-to-resource relationship exists. Do not filter by a display name or user-supplied text. |

## Cross-cutting confirmed source findings

### 1. All collections are fetched before UI filtering

The browser startup loads all 12 collections through the data endpoint. Functions such as `Ol`, `Oo`, `qo`, and `Do` filter arrays for rendering only. They do not protect the API response. Therefore, even a correctly functioning UI site filter is not a server-side confidentiality boundary.

### 2. Shared resolver semantics are not uniform authorization

The current shared resolver is effectively:

```js
site = equipment_id && equipment[equipment_id]?.site_id
       ? equipment[equipment_id].site_id
       : record.site_id
```

This is used for work orders, PM plans, purchase requests, spare parts, and readings. It does not reject a conflicting record-level `site_id`; it simply prefers the equipment site. Future server logic must detect conflicts and deny/quarantine rather than silently choose one.

### 3. Transfers require two-site checks

The current transfer view filter accepts a transfer if the actor's site matches any source, destination, equipment, or accessory site value. This is a visibility convenience, not a safe authorization rule for approval, handover, receipt, or final location update. Each transition must verify the actor's permission and membership for the relevant side, and verify the asset's persisted location.

### 4. Role bypass is broader than the approved target policy

The current bundle's legacy rank logic grants all-site view bypass at rank 3 or above; its legacy map assigns that rank to maintenance manager and rank 4 to admin. The approved project policy is that managers and engineers are restricted to explicitly authorized sites unless separately granted membership. This mismatch is already documented in the role audit; this inventory reconfirms it in the site-filter call path. It is a client-side design gap, not proof of an exploit by a particular account.

### 5. Single-site user field is not the target membership model

The current client reads one `user.site_id` and compares it with the selected site. The target model requires explicit site membership sets. Existing legacy display-name values, duplicates, and unmatched assignments must be reconciled with immutable IDs; no automatic conversion is safe.

## Unresolved classification requiring fresh metadata-only checks

The source cannot establish how many production records fall into these categories:
- missing `site_id`;
- missing or dangling `equipment_id` / `accessory_id`;
- linked equipment site conflicting with a record's own site;
- transfer with missing source/destination or source not matching current asset location;
- invoice header site conflicting with a line's equipment site;
- duplicate or malformed resource IDs;
- audit events with no resolvable resource.

A new metadata-only production query should report counts by category and collection, not expose business values, usernames, credentials, raw identifiers, or image payloads. It must be read-only. No query was run as part of this source-only report.

## Required safe resolution model

1. Define a canonical resolver per collection, with typed outcomes: `resolved(site_id)`, `multi_site(source,destination)`, `global_restricted`, `unresolved(reason)`, or `conflict(reason)`.
2. Resolve through trusted persisted relationships; never trust request-body site claims.
3. Deny or quarantine unresolved/conflicting records pending reviewed reconciliation.
4. For transfers, authorize each lifecycle action against the appropriate source/destination site and persisted asset location.
5. For invoices, validate the header and every line/equipment association and image ownership.
6. For activity log and site/user administration, define separate global permissions and audit controls.
7. Only after resolver coverage and synthetic tests are complete, design a backward-compatible server API. Do not enable production RLS or revoke grants as a shortcut.

## Decision

This inventory is **static-source confirmed** for client behavior and data relationships, not a live production row audit. It creates no authorization implementation. The existing data handler remains unauthenticated and returns whole collections; PR #1 must remain Draft. No database rows, schema, RLS, grants, Auth users, site memberships, Netlify settings, merge, or deployment were changed.


### Correction from fresh production metadata revalidation (2026-12-07)
The invoice structure description above was corrected after a read-only inspection of aggregate field names: invoice headers use an `equipment_ids` array; spare-part rows separately reference `invoice_id` and `equipment_id`. See `PRODUCTION_COLLECTION_SITE_METADATA_REVALIDATION_2026-12-07.md` for current aggregate counts and unresolved site references. No records were changed.
