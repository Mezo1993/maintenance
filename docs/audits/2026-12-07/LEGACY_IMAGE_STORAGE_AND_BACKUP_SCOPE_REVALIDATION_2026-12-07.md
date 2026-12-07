# Legacy Image Storage and Backup Scope Revalidation — 2026-12-07

## Scope

Read-only source inspection of the current remediation branch and aggregate-only SQL queries against production `ccypshhswmzsyevprzyt`. No image contents, full object keys, invoice details, user data, or credential values were selected.

## Confirmed production schema and aggregate counts

`public.app_storage` columns:
- `key` text
- `value` jsonb
- `updated_at` timestamptz

Aggregate query grouped keys into image-key families and measured JSONB storage size without reading image values:

| Key family | Rows | JSONB bytes |
|---|---:|---:|
| `invimg-*` | 42 | 8,386,658 |
| `spimg-*` | 3 | 682,861 |
| Other | 11 | 76,662 |

The two image-key families total 45 rows and 9,069,519 JSONB bytes (about 8.65 MiB). All 45 image-key family values are JSON arrays. No individual key suffix, JSON value, or image bytes were returned.

Separate aggregate counts showed `auth.users=0`, `storage.buckets=0`, and `storage.objects=0`.

## Source-level behavior in current GitHub branch

The current `maintenance-site/app.js` bundle:
- Uses the same Netlify data endpoint `/.netlify/functions/data` to GET a key and POST a JSON value.
- Implements a legacy image migration helper that reads existing invoice/spare-part image data URLs, writes them under `invimg-<invoice_id>` and `spimg-<part_id>` keys via the normal collection data API, then updates parent collection records to carry `image_key` references.
- Includes a helper that loads an image key from the same data endpoint.
- Does not reference `supabase.storage`, `storage.from`, `FileReader` for Supabase Storage upload, or Supabase Storage APIs in the inspected bundle.
- The Netlify data function handles the `app_storage` table.

This strongly supports the conclusion that the legacy application's image payloads are stored as JSONB values in `public.app_storage`, rather than in Supabase Storage. This is source-level evidence for the branch artifact, not proof that the currently deployed Netlify artifact is byte-identical.

## Backup implications

1. A complete PostgreSQL database export of the production database must preserve `public.app_storage.value` JSONB values, including all 45 image-key rows and their referenced image payloads.
2. A dump that omits `app_storage`, excludes table data, filters keys, or truncates large values is not a valid application recovery backup.
3. Supabase Storage currently has zero buckets and zero objects; a separate Storage API object export is not currently indicated by these counts.
4. Recheck the actual deployed frontend and Netlify function before finalizing the recovery runbook, because current GitHub source and deployed artifact identity remain unverified.
5. Validate a restored copy by comparing aggregate row counts, key-family counts, JSONB byte totals, referential/key resolution counts, and representative image rendering in an isolated environment. Do not export or expose image bytes in reports.
6. Preserve all non-image application collections and future concurrent writes. Do not restore an older backup over production without a write-reconciliation plan.

## Correction to prior recovery inventory

The earlier finding of zero Supabase Storage buckets/objects is correct, but it must not be interpreted as absence of application images. The images are represented by JSONB values in `public.app_storage` under legacy image-key rows. The database dump is therefore the primary image recovery artifact for the currently observed implementation.

## Change record

Read-only source inspection and aggregate-only SQL. No app data, image values, files, Storage, Auth, schema, permissions, backup, restore, Netlify, merge, or deployment changes.
