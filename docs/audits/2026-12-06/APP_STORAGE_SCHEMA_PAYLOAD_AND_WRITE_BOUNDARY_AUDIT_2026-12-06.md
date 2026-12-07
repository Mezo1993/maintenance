# app_storage schema, serialized payload size, and write-boundary audit — 2026-12-06

## Scope

Direct read-only inspection of production `public.app_storage` metadata and catalog structure.

Queries returned:
- Column names/types/nullability/defaults.
- Primary key and indexes.
- JSON array item counts.
- `octet_length(value::text)` for serialized JSON text size.
- `pg_column_size(value)` for database storage size.
- `updated_at` timestamps.
- Aggregate image-key counts and sizes.

No JSON record contents, user values, passwords, image payloads, or business record fields were selected or inspected. No writes, DDL, DML, permission changes, or application changes were performed.

## Confirmed schema

`public.app_storage` currently has:
- `key text NOT NULL`
- `value jsonb NOT NULL`
- `updated_at timestamptz NOT NULL DEFAULT now()`
- Primary key: `app_storage_pkey (key)`
- Only listed index: unique B-tree primary-key index on `key`

The primary key enforces one row per storage key. The current endpoint nevertheless uses an upsert, so concurrent whole-array updates can overwrite one another even though duplicate keys cannot coexist.

## Current serialized payload sizes

Sizes below are JSON text bytes computed from `octet_length(value::text)`; they are not HTTP packet sizes and exclude HTTP headers/TLS framing.

| Key | Items | JSON text bytes | Last updated (UTC) |
|---|---:|---:|---|
| equipment | 967 | 419,278 | 2026-10-27 11:28 |
| spareparts | 97 | 35,065 | 2026-12-06 05:45 |
| pmplans | 212 | 31,408 | 2026-09-29 14:58 |
| activitylog | 109 | 18,347 | 2026-12-06 05:45 |
| invoices | 51 | 16,175 | 2026-12-06 05:45 |
| workorders | 30 | 9,227 | 2026-09-29 14:58 |
| purchaserequests | 24 | 5,686 | 2026-10-05 06:44 |
| users | 9 | 1,918 | 2026-10-27 11:47 |
| sites | 17 | 1,509 | 2026-10-27 11:46 |
| transfers | 5 | 1,016 | 2026-10-08 05:44 |
| roles | 4 | 87 | 2026-09-29 14:58 |

The `accessories` and `readings` keys were not present in this snapshot.

## Image payload metadata

There are 45 separate image keys:
- Total serialized JSON text: 9,069,339 bytes (~8.65 MiB).
- Largest image-key JSON value: 308,479 bytes.
- Smallest image-key JSON value: 68,487 bytes.
- Aggregate database storage size reported by pg_column_size: 9,069,519 bytes.

Only aggregate size metadata was read; no image data was returned.

## Engineering implications

1. The current app writes complete JSON arrays per collection. The largest observed collection payload is the equipment array at ~419 KB serialized JSON. Any future request-body limit must be selected above this observed payload plus safe headroom, and validated against actual Netlify request limits and browser serialization behavior.
2. Image writes are separate from collection writes and currently represent about 8.65 MiB of serialized JSON across 45 keys. Backups and migration parity must include these separate keys, not just the collection arrays.
3. The single primary key prevents duplicate rows for the same collection key, but does not prevent lost updates: two clients can read the same array, independently append changes, and the later whole-array upsert can overwrite the earlier change.
4. `updated_at` is a last-write timestamp, not an expected-version token. It does not provide compare-and-swap semantics, an idempotency key, or a transaction across collections and images.
5. No database-side schema constraint was observed for allowed key names, JSON array shape, payload semantics, per-record IDs, or site ownership. The Netlify allowlist is currently the only application-level key gate visible in the reviewed handler, and it is not an authorization boundary.
6. Some collection timestamps are older than others. This snapshot alone cannot determine whether older collections are dormant, unchanged, or being edited through a different path. Do not delete or prune any collection based on timestamp age.

## Recommended safe design (not implemented)

- Introduce authenticated server-side writes only after verified Auth identity and trusted role/site resolution exist.
- Replace full-array blind writes with versioned compare-and-swap or transactional row-level operations.
- Give each logical user operation a stable idempotency key.
- Use atomic parent/child/image metadata workflows, or explicit staging plus reconciliation where object storage is involved.
- Enforce body-size limits only after observing actual production payloads and rehearsing maximum-size writes in a separate environment.
- Keep attachment bytes in a dedicated, access-controlled storage design in a later approved migration, with SHA-256 parity checks and no automatic orphan deletion.
- Capture deltas during migration so new writes are not lost between baseline snapshot and cutover.

## Safety status

Read-only metadata/catalog inspection only. No user or business payload contents were read. No production writes, SQL mutations, schema changes, RLS/grant changes, Auth changes, function calls, or deployments occurred.
