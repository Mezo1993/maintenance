# Production-to-test public data restore rehearsal

**Date:** 2026-12-07  
**Status:** Completed for `public` data only  
**Production:** `ccypshhswmzsyevprzyt` (`Main workshop 360`)  
**Isolated test:** `fjmjvehivjcodevqhihe` (`maintenance-test`)

## Objective

Validate that the production PostgreSQL archive can restore the legacy and normalized `public` data into the isolated test project without changing production, then verify table row counts and selected integrity metadata.

## Backup evidence

- A direct-connection custom-format PostgreSQL archive was created on 2026-12-07.
- A full archive-read verification using `pg_restore --file=/dev/null` passed.
- Two local backup copies were verified to have the same SHA-256:
  `39563092320bda785972c80cb26b9cad6a9e42e1ca39503356da21bc3dab1612`.
- The archive contains sensitive production-derived information. It must remain in protected local backup storage and must not be committed to GitHub, emailed, or uploaded into this repository.

## Restore execution

The operator ran `pg_restore` against the isolated test project with the following safety scope:

- `--data-only`
- `--schema=public`
- `--no-owner`
- `--no-privileges`
- `--exit-on-error`
- `--single-transaction`

The command returned:

```text
RESTORE RESULT: SUCCESS
```

No `--clean`, `--if-exists`, `DROP`, or `TRUNCATE` option was used. Production was not the restore target and was not modified.

Auth users/identities/sessions, Storage schema metadata, Vault secrets, and binary Storage objects were deliberately excluded. Only data entries in `public` were restored into the already-existing test schema.

## Row-count verification

Read-only `COUNT(*)` queries were executed against all 14 public tables in both production and test.

| Table | Production rows | Test rows |
|---|---:|---:|
| `app_storage` | 56 | 56 |
| `roles` | 4 | 4 |
| `sites` | 1 | 1 |
| `users` | 1 | 1 |
| `attendance` | 0 | 0 |
| `employees` | 0 | 0 |
| `equipment` | 0 | 0 |
| `equipment_transfers` | 0 | 0 |
| `preventive_maintenance_plans` | 0 | 0 |
| `purchase_requests` | 0 | 0 |
| `spare_parts` | 0 | 0 |
| `suppliers` | 0 | 0 |
| `work_order_parts` | 0 | 0 |
| `work_orders` | 0 | 0 |

All 14 row counts matched.

## Integrity and access metadata

- 19 public foreign-key constraints were present and validated in both environments.
- In the test project, all 14 public tables had RLS enabled.
- The test project had zero public RLS policies at the time of inspection.
- The inspected test-project table-grant metadata showed no direct table grants to `anon` or `authenticated`.
- `service_role` remains privileged; its secret must never be included in browser bundles or public documentation.
- Spot checks for `roles`, `sites`, and `users` showed sequence values greater than the corresponding maximum IDs. This was not an exhaustive sequence audit.

## What this proves — and does not prove

**Proven by the evidence above:**
- The selected public-data archive restore completed successfully.
- All 14 public table row counts matched between production and test immediately after restore.
- The inspected foreign-key constraints were validated in both environments.

**Not proven:**
- Byte-for-byte equality of every row, column, JSON value, or embedded image.
- Successful restoration of Auth identities, Vault secrets, Supabase Storage metadata, or binary file objects.
- A complete application-level restore, login, RLS, role/site authorization, or end-to-end workflow test.
- That the test project's current RLS configuration is a complete policy set.

The legacy `public.app_storage` table contains 56 production-derived records and must be treated as sensitive. It includes application collection data and image-related records; do not expose this test project to untrusted users.

## Changes explicitly not performed

- No production SQL writes or schema changes.
- No RLS policy or GRANT/REVOKE changes in either project.
- No Auth account creation, linking, or password changes.
- No application source changes, Netlify configuration changes, PR merge, or deployment.
- No deletion, truncation, or recreation of tables.

## Recommended next gate

Keep the test project isolated. Before using it for broader testing, design dedicated synthetic test identities and explicit test policies. Preserve this production-derived dataset as a protected restore baseline; do not invite untrusted testers or make it publicly accessible.
