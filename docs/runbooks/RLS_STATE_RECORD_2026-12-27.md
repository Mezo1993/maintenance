# Production RLS / table-privilege state record — 2026-12-27

Evidence-based record. **No SQL in this file is a statement that was executed; none is a rollback script.**
Project: Supabase production `ccypshhswmzsyevprzyt` (`Main workshop 360`).

## 1. State BEFORE the change (proven by the repository)

Source: `docs/audits/2026-12-07/PRODUCTION_PUBLIC_SCHEMA_RLS_AND_GRANT_REVALIDATION_2026-12-07.md`
(read-only metadata queries on 2026-12-07, committed on `main`).

| Item | Value |
|---|---|
| Public ordinary tables | 14 |
| RLS | disabled on 14/14, zero policies in schema `public` |
| `anon` table privileges | SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER on all 14 tables |
| `authenticated` table privileges | the same 7 privileges on all 14 tables |
| Event trigger | `ensure_rls` / `public.rls_auto_enable()` documented in `docs/status/PROJECT_REMEDIATION_STATUS_2026-12-07.md` |

## 2. State AFTER the change (proven by a read-only catalog query on 2026-12-27)

Query read `pg_class`, `pg_policies` and `information_schema.role_table_grants` only (no table rows).

| Item | Value |
|---|---|
| Public ordinary tables | 14 (`app_storage`, `attendance`, `employees`, `equipment`, `equipment_transfers`, `preventive_maintenance_plans`, `purchase_requests`, `roles`, `sites`, `spare_parts`, `suppliers`, `users`, `work_order_parts`, `work_orders`) |
| RLS | enabled on 14/14, not forced |
| Policies in `public` | 0 on every table |
| `anon` / `authenticated` table grants | none on any of the 14 tables |
| `app_storage` definition | `key text` primary key, `value jsonb not null`, `updated_at timestamptz not null default now()`; no triggers; only index is the primary key |
| Supabase migration history | empty (`list_migrations` returned `[]`): the change was applied as direct SQL, so Supabase holds no migration record of it |

The application keeps working because the server uses the service key, which bypasses RLS.

## 3. NOT verified (do not guess)

- The exact SQL text that was executed, and when. No commit in GitHub and no Supabase migration contains it (the earlier local commit `52bbf19` was never pushed and is lost with the old sandbox).
- Whether grants other than table grants were touched (schema USAGE, sequences, functions, default privileges, FORCE ROW LEVEL SECURITY).
- Current negative balances in stock data (production data was deliberately not read).
- Netlify branch-deploy / deploy-preview settings and per-context scoping of the service key (the connector `get-project` result does not expose them).

## 4. Rollback position

- Restoring the broad `anon`/`authenticated` grants or disabling RLS would **re-open a confirmed critical exposure** and is not needed by the application (service key bypasses RLS). It is therefore not a recommended rollback path.
- If a change ever has to be reverted, a statement set must be **derived from section 1, rehearsed on the `maintenance-test` project first, and approved explicitly by the owner**. This file intentionally contains no such script.
- Data rollback never restores an old backup over current data. Backups (`.github/workflows/weekly-backup.yml`, all `app_storage` rows, encrypted) are for catastrophic loss only and are applied only by a separate owner decision.

## 5. Backup evidence

`Weekly backup` workflow is active on `main`; GitHub Actions shows successful runs on 2026-12-10 (manual), 12-11, 12-18 and 12-25 (scheduled).
