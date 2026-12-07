# Production normalized-vs-legacy live data revalidation — 2026-12-07

## Scope and safety

Read-only metadata and aggregate-count revalidation against the production Supabase project `ccypshhswmzsyevprzyt` on 2026-12-07.

- No business-record payloads were selected.
- No usernames, names, emails, user IDs, site IDs, password values, or password hashes were selected.
- No SQL writes, schema changes, grants, RLS changes, Auth changes, deploys, or merges were performed.
- This is a point-in-time inventory; production data may continue changing.

## Exact production counts

A read-only `count(*)` query returned:

| Table | Exact rows |
|---|---:|
| `public.roles` | 4 |
| `public.users` | 1 |
| `public.sites` | 1 |
| `public.app_storage` | 56 |

The public schema inventory reports 14 application tables with RLS disabled. The security implications and staged remediation constraints are documented separately; this report does not propose enabling RLS without tested policies.

## Legacy collection counts

A read-only aggregate over selected `app_storage` JSON arrays returned:

| Key | Array items | Last updated (UTC) |
|---|---:|---|
| `roles` | 4 | 2026-09-29 14:58:16.183+00 |
| `users` | 9 | 2026-10-27 11:47:52.678+00 |
| `sites` | 17 | 2026-10-27 11:46:01.771+00 |
| `equipment` | 967 | 2026-10-27 11:28:07.918+00 |
| `workorders` | 30 | 2026-09-29 14:58:12.065+00 |
| `pmplans` | 212 | 2026-09-29 14:58:13.152+00 |
| `spareparts` | 97 | 2026-12-06 05:45:45.793+00 |
| `invoices` | 51 | 2026-12-06 05:45:43.084+00 |
| `purchaserequests` | 24 | 2026-10-05 06:44:14.029+00 |
| `transfers` | 5 | 2026-10-08 05:44:36.960+00 |
| `activitylog` | 109 | 2026-12-06 05:45:47.554+00 |

The `app_storage` table currently contains 56 rows in total. The inventory above lists the 11 core collection keys only; it does not enumerate the 45 image-key rows.

## Normalized role catalog metadata

A read-only metadata-only query returned four normalized role rows:

- `مدير الصيانة`
- `مهندس صيانة`
- `مسؤول صيانة`
- `فني`

Each row currently has an empty JSON object in `permissions` (`{}`). The normalized catalog therefore does not itself express the approved six-role matrix: `مدير النظام` and `مشرف الصيانة` are not present in this four-row catalog. This is a catalog observation only; no account or role was added, renamed, or remapped.

## Confirmed interpretation

1. The relational `public.users` and `public.sites` tables do not currently contain the same number of records as the legacy application collections (1 vs 9 users; 1 vs 17 sites).
2. The legacy `app_storage` collections remain the materially populated operational dataset for equipment, work orders, PM plans, spare parts, invoices, purchase requests, transfers, and activity history.
3. A migration or cutover based only on normalized tables would omit legacy operational data and is not acceptable.
4. Equal role counts (4) do not prove role records, IDs, permissions, or user assignments are synchronized. A separate identity/role/site reconciliation is required.
5. `updated_at` values are point-in-time metadata, not a concurrency token or proof of a safe snapshot. Whole-array writes still require a verified concurrency/idempotency design and live-delta reconciliation.

## Required next steps — design/read-only until separately approved

- Preserve the complete `app_storage` collections and all image keys as migration inputs.
- Reconcile legacy-to-relational users, roles, and sites using verified stable identifiers; do not infer a site ID from a display name where ambiguous.
- Inspect the exact foreign-key and payload mapping before any migration design is finalized.
- Build a non-production rehearsal with a live-delta strategy, duplicate detection, and explicit reconciliation totals.
- Do not backfill, delete, truncate, alter RLS/grants, or switch application reads/writes without explicit approval and a tested rollback plan.

## Evidence boundary

The counts and timestamps above came from read-only aggregate SQL and Supabase schema metadata. They do not establish that records are synchronized, that the app uses normalized tables, or that the latest backup is restorable. Those remain separate verification tasks.
