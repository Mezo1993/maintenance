# Supabase Production Event Trigger and SECURITY DEFINER Audit — 2026-12-08

## Scope
Read-only inspection of the current production project `ccypshhswmzsyevprzyt` on 2026-12-08.

Reviewed:
- current Supabase Security Issues (critical and warning)
- database functions and event triggers
- migration history metadata
- Edge Functions inventory
- current RLS state

No SQL writes, DDL, grants/revokes, migrations, function deployments, or API probes were performed.

## 1. Current security issues

### Critical: RLS disabled on 14 public tables
The current Security Issues result reports 14 critical findings for:
`app_storage`, `attendance`, `employees`, `equipment`, `equipment_transfers`, `preventive_maintenance_plans`, `purchase_requests`, `roles`, `sites`, `spare_parts`, `suppliers`, `users`, `work_order_parts`, and `work_orders`.

This is consistent with the prior production audit. The Supabase issue description explicitly warns that these public tables are exposed to the `anon` and `authenticated` roles when RLS is disabled and grants exist. Do not apply the suggested blanket ENABLE RLS SQL: without complete policies it can block current application access, while incomplete policies can preserve overbroad access.

### Warning: public SECURITY DEFINER function
The advisor reports one SECURITY DEFINER function in the exposed `public` schema:
`public.rls_auto_enable()`.

The function:
- is owned by `postgres`
- is marked SECURITY DEFINER
- sets `search_path = pg_catalog`
- returns the special `event_trigger` type
- has EXECUTE privilege reported for `anon` and `authenticated`

Its definition iterates over DDL commands and enables RLS on newly created tables in schema `public`, for CREATE TABLE / CREATE TABLE AS / SELECT INTO commands. It catches and logs failures.

A database event trigger named `ensure_rls` is enabled for `ddl_command_end` and those DDL tags, and references this function.

### Important qualification
The Supabase linter describes the function as callable through `/rest/v1/rpc/rls_auto_enable`. However, this is an event-trigger function returning the special `event_trigger` type, not an ordinary RPC business function. PostgreSQL restricts event-trigger functions to invocation by event triggers. No HTTP RPC call was made, so actual PostgREST behavior was not tested.

Therefore:
- **Confirmed:** broad EXECUTE grants are present and the function is SECURITY DEFINER in the exposed schema; the advisor flags it.
- **Confirmed:** the function is used by an enabled DDL event trigger to automatically enable RLS on newly created public tables.
- **Not confirmed:** that an anonymous client can successfully invoke the function through PostgREST RPC or trigger DDL through it.
- **Not established:** exploitation or unauthorized DDL execution.

The `search_path=pg_catalog` setting is a positive hardening measure. The function's DDL-trigger purpose is consistent with the observed auto-RLS behavior, but it does not automatically enable RLS on existing tables, explaining why the 14 existing tables can remain unprotected.

## 2. Migration and Edge Function inventory
- Supabase migration metadata currently returns no recorded migrations.
- Supabase Edge Functions inventory is empty.
- This is consistent with the previously observed absence of a Supabase-hosted telemetry/API function, but does not prove no external service exists.
- No database migrations were applied.

## 3. Extensions
The project has a large set of available extensions, but only a small subset are actually installed in schemas (including `plpgsql`, `pg_stat_statements`, `uuid-ossp`, `pgcrypto`, and `supabase_vault`). The extension catalog includes powerful modules such as `http`, `dblink`, `file_fdw`, `pg_net`, `pg_cron`, `pgsodium`, and inspection/maintenance extensions. Availability in the catalog is not evidence that an extension is installed or exposed to application roles. No extension was enabled or changed in this audit.

## 4. Classification and priority
1. **Critical confirmed:** 14 public tables remain with RLS disabled.
2. **High / needs validation:** the linter flags `public.rls_auto_enable()` as public-executable SECURITY DEFINER. Its special event-trigger return type means the claimed RPC path requires a controlled verification; do not assume either exploitability or harmlessness.
3. **Operational gap:** no migration history is visible in Supabase metadata, so schema changes may have been made manually or tracked outside Supabase. This must be reconciled before future schema work.
4. **No Edge Functions found:** no Supabase Edge Function implementation is currently registered in this project.

## 5. Safe next steps — not executed
1. Verify whether `/rpc/rls_auto_enable` rejects direct invocation using an isolated non-production environment or a controlled read-only-safe test; do not probe production without explicit approval.
2. Review ownership, EXECUTE grants, event-trigger ownership, and event-trigger execution privileges with the database owner before deciding whether any privilege adjustment is appropriate.
3. Design RLS policies for all six approved roles and company/branch/site scope before enabling RLS on existing tables.
4. Reconstruct and version the actual schema baseline outside production before creating migration history; do not blindly baseline or replay migrations.
5. Keep the event trigger's automatic RLS behavior in the documented schema lifecycle; test new table creation in an isolated environment.
6. Reconfirm backups and a recoverable rollback plan before any future permission or DDL change.

## 6. Safety status
No data or schema was changed. No function or event trigger was modified. No grants/revokes, RLS changes, migrations, or API calls were made. Existing users, records, and application behavior were not intentionally affected.
