# Equipment Accessories and Inter-Site Transfers Audit — 2026-12-08

## Scope and evidence
Read-only recheck of production `app_storage` and current frontend source on `main`.
- Frontend SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Production project: `ccypshhswmzsyevprzyt`
- Collections checked: `equipment`, `sites`, `transfers`, `accessories`

No data, schema, permission, source, merge, or deployment changes were made.

## 1. Latest collection snapshot
- Equipment: 967 records.
- Sites: 17 records.
- Transfers: 5 records.
- Accessories: no `app_storage` row exists for key `accessories` (not merely an empty array).

The five transfer records include two records missing at least one of `from_site_id` or `to_site_id`. All five identify either an equipment or accessory, but the accessory collection itself is currently absent.

## 2. Frontend behavior
### Accessories
The UI has an accessories page backed by `storageKey: "accessories"`, with fields for:
- name
- serial/code
- optional equipment link
- current site (shown for broad roles)
- status
- notes

It supports generic collection CRUD. The page can therefore appear in the application while the corresponding production collection is absent and loads as empty. This is a real UI/data mismatch, not evidence that historical accessories were deleted.

### Transfers
The transfer form allows an equipment or accessory, from-site, to-site, transfer date, and reason. The source:
- requires at least one equipment/accessory identifier and a destination site;
- fills a missing from-site from the current accessory/equipment location when it can resolve one;
- fills a missing transfer date with the current date;
- saves the transfer collection, then invokes a separate post-save callback for the current asset location.

The generic CRUD component saves the transfer array first and awaits the post-save callback afterward. This is not one atomic transaction. A failure in the second step can leave a transfer event recorded while the asset's current location was not updated, or vice versa if later retries/manual edits diverge.

## 3. Historical data cautions
Earlier forensic review identified:
- three transfer records with complete source/destination/date data;
- two records with missing source site and/or transfer date;
- one transferred equipment whose current site differs from the recorded transfer destination;
- two other equipment records whose current site differs from the destination in their transfer row.

These differences may represent later unrecorded movements or incomplete history. They are not sufficient evidence to overwrite current locations or rewrite transfer history.

## 4. Site isolation and audit implications
Transfer visibility uses a dedicated filter that can consider source site, destination site, and current equipment/accessory site. This is useful operationally but does not replace server-side authorization. Current asset location and historical transfer location must remain distinct concepts.

The accessories collection has no `site_id` or equipment relationship data to inspect because the collection row is absent. Do not infer that no accessories exist outside this legacy store or external records.

## 5. Findings and classification
| Finding | Classification |
|---|---|
| 967 equipment, 17 sites, 5 transfers | Confirmed current snapshot |
| Accessories key absent from production app_storage | Confirmed current snapshot |
| Accessories UI is implemented against that key | Confirmed frontend behavior |
| Two transfers have incomplete from/to site fields | Confirmed prior detailed snapshot; verify each record before remediation |
| Transfer and asset location are separate writes | Confirmed code-level consistency risk |
| Current location differs from some recorded destinations | Confirmed prior forensic comparison; reason unresolved |
| Accessory records never existed | Not established |
| Any particular transfer record is incorrect | Not established |

## 6. Safe remediation proposal (not executed)
1. Preserve the five transfer records and all 967 equipment records unchanged.
2. Reconcile the two incomplete transfers using signed transfer documents or other authoritative evidence.
3. Reconcile location differences as possible subsequent movements; never infer and overwrite.
4. Decide whether accessories are currently managed in another system or whether the absent collection means the feature is unused.
5. If accessory tracking is required, define the business identity, serial uniqueness, equipment attachment lifecycle, and site ownership before introducing data.
6. Design transfer creation and asset-location update as a single server-side transactional operation with idempotency and audit identity.
7. Use effective-dated asset-location history so historical reports do not use current site as a substitute for past site.
8. Enforce role and site authorization server-side before allowing transfer, accessory edits, or location changes.
9. Test only in a synthetic isolated environment; the existing test project contains production-matching data.
10. Obtain explicit approval before any production data or schema change.

## 7. Change status
No production writes, DDL, RLS/GRANT changes, source changes, merges, or deployments.
