# Production RLS and privilege revalidation — 2026-12-07

## Scope
Read-only metadata and Security Advisor inspection of Supabase production project `ccypshhswmzsyevprzyt`. No table rows or credential values were queried by the aggregate privilege check. No SQL writes, grants, policies, Auth changes, or deployment actions were performed.

## Current project state
- Project status: `ACTIVE_HEALTHY`
- PostgreSQL: 17.6.1.166
- Inspection date: 2026-12-07

## Aggregate catalog result
A fresh aggregate query over public ordinary tables returned:
| Metric | Current result |
|---|---:|
| Public tables with RLS disabled | 14 |
| Public tables with RLS enabled | 0 |
| Public tables where anon has SELECT | 14 |
| Public tables where authenticated has SELECT | 14 |
| Public RLS policies | 0 |

The result is current catalog evidence. It establishes a broad exposure condition at the database privilege/policy layer; it does not prove that a particular actor has accessed or extracted data.

## Supabase Security Advisor
Current security checks completed and reported:
- **Critical:** `rls_disabled_in_public`, 14 affected tables:
  `app_storage`, `attendance`, `employees`, `equipment`, `equipment_transfers`, `preventive_maintenance_plans`, `purchase_requests`, `roles`, `sites`, `spare_parts`, `suppliers`, `users`, `work_order_parts`, `work_orders`.
- **Warning:** `anon_security_definer_function_executable`, one affected function `public.rls_auto_enable()`.
- **Warning:** `authenticated_security_definer_function_executable`, same function `public.rls_auto_enable()`.

Advisor documentation:
- RLS disabled: https://supabase.com/docs/guides/database/database-linter?lint=0013_rls_disabled_in_public
- anon can execute SECURITY DEFINER: https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable
- authenticated can execute SECURITY DEFINER: https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable

The function was not invoked. Its body, search_path, side effects, and intended use require separate source/catalog review before any action.

## Risk classification
- **Confirmed critical configuration finding:** all 14 public tables are RLS-disabled and SELECT is granted to anon and authenticated.
- **Confirmed warning requiring investigation:** `public.rls_auto_enable()` is executable by anon and authenticated while SECURITY DEFINER.
- **Not established:** actual exploitation, data exfiltration, or whether every row is exposed through every possible API path. Do not state these as facts without a controlled exposure test and deployed API verification.

## Required containment sequence (design only)
1. Verify exact deployed Netlify artifact and API behavior without writing production data.
2. Review `public.rls_auto_enable()` definition, owner, privileges, search_path, and side effects read-only. Do not call it.
3. Complete authenticated API and six-role/site authorization model.
4. Build a representative isolated environment with synthetic data and test negative/positive RLS cases.
5. Design table-by-table RLS policies and grants; avoid blanket enable/revoke changes that may lock out the live application.
6. Validate every legacy read/write path and rollback behavior before proposing a production change.
7. Obtain explicit owner approval for each SQL/RLS/grant operation and confirm a current restorable backup before execution.

## Explicit non-actions
No `ALTER TABLE`, `CREATE POLICY`, `GRANT`, `REVOKE`, function execution, Auth user changes, row reads, row writes, or production deployment occurred during this revalidation.


## Read-only inspection of `public.rls_auto_enable()`
Catalog inspection of the function and event-trigger registration found:
- Function signature: `public.rls_auto_enable()`
- Owner: `postgres`
- `SECURITY DEFINER`: true
- Function setting: `search_path=pg_catalog`
- ACL includes EXECUTE for `anon`, `authenticated`, `service_role`, and owner.
- It is registered as enabled event trigger `ensure_rls` for `ddl_command_end`, limited to `CREATE TABLE`, `CREATE TABLE AS`, and `SELECT INTO`.
- Its body attempts to enable RLS on newly created tables in `public`, and logs failures.

This clarifies the advisor warning: the function is an event-trigger function, not an ordinary application RPC. The current evidence does **not** establish that an anon/authenticated caller can successfully invoke it through PostgREST; no invocation was attempted. The enabled DDL event trigger appears intended to enable RLS on newly created public tables, but it does not retroactively enable RLS on existing tables. The existing 14-table RLS-disabled finding remains confirmed.

The EXECUTE grants to anon/authenticated are unnecessary-looking exposure and should be reviewed, but do not revoke them or alter the event trigger without a tested change plan and explicit approval. The configured `search_path=pg_catalog` is a positive hardening detail; it does not remove the advisor's ACL warning.
