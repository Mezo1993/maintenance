# Supabase Security and Performance Advisor Revalidation — 2026-12-07

## Scope and safety

Fresh read-only revalidation of the production Supabase project `ccypshhswmzsyevprzyt` using project status, Security Advisor, Performance Advisor, branch listing, and a metadata-only PostgreSQL catalog query. No application rows or credentials were queried. No SQL writes, DDL, grants, RLS changes, Auth changes, branch creation, restore, or deployment were performed.

## Project status

- Project name: `Main workshop 360`.
- Status: `ACTIVE_HEALTHY`.
- PostgreSQL: 17.6.1.166.
- Region: `ap-northeast-2`.
- Supabase development branch listing for the production project returned zero branches.
- The absence of Supabase branches does not establish whether the separate normalized test project is active; that project remains a separate environment and was previously found not to match the legacy `app_storage` contract.

## Security Advisor — fresh result

Observed at `2026-12-07T07:13:13.365Z`:

1. **14 ERROR findings: `rls_disabled_in_public`** — one for each of:
   - `public.sites`
   - `public.roles`
   - `public.users`
   - `public.equipment`
   - `public.equipment_transfers`
   - `public.work_orders`
   - `public.preventive_maintenance_plans`
   - `public.spare_parts`
   - `public.work_order_parts`
   - `public.suppliers`
   - `public.purchase_requests`
   - `public.employees`
   - `public.attendance`
   - `public.app_storage`

2. **Two WARN findings** about `public.rls_auto_enable()`:
   - `anon_security_definer_function_executable`
   - `authenticated_security_definer_function_executable`

### Metadata clarification for rls_auto_enable

A metadata-only catalog query confirmed:
- `prokind = 'f'` (function).
- `prosecdef = true` (SECURITY DEFINER).
- `search_path=pg_catalog`.
- ACL includes EXECUTE for `anon`, `authenticated`, `service_role`, and owner.
- It is registered as an event-trigger function: `ensure_rls`, event `ddl_command_end`, for tags `CREATE TABLE`, `CREATE TABLE AS`, and `SELECT INTO`.

This is an event-trigger function, not an ordinary business RPC function. No attempt was made to call it through SQL or REST. The advisor's warning identifies the broad EXECUTE ACL, but does not by itself prove that an ordinary PostgREST RPC invocation can successfully invoke an event-trigger-only function. Treat this as a confirmed over-broad privilege metadata finding requiring controlled review, not as proof of a working exploit.

The event trigger does not retroactively enable RLS on the 14 existing tables; the current Advisor findings confirm those tables remain unprotected by RLS.

**No blanket RLS enablement, function ACL change, revoke, or function alteration was attempted.** Those changes could break the live application and must follow table-by-table access design and isolated integration tests.

## Performance Advisor — fresh result

Observed at `2026-12-07T07:13:13.422Z`:

- 18 INFO findings: foreign keys without a covering index.
- Findings by table:
  - `attendance`: 2
  - `employees`: 1
  - `equipment`: 1
  - `equipment_transfers`: 3
  - `preventive_maintenance_plans`: 1
  - `purchase_requests`: 3
  - `spare_parts`: 1
  - `users`: 2
  - `work_order_parts`: 1
  - `work_orders`: 3

These are performance recommendations, not confirmed application failures. Before adding indexes, review actual query predicates, join patterns, table sizes, existing indexes, write volume, and the normalized production schema's relationship to the live legacy application. Index DDL on production requires explicit approval and a change/rollback plan.

## Backup and recovery boundary

The currently available Supabase project metadata/advisor/branch tools did not establish:
- whether a sufficiently recent production backup exists;
- whether point-in-time recovery is enabled and within retention;
- whether a restore has been rehearsed successfully;
- whether restored data can be reconciled with writes accepted after the backup timestamp.

No restore or backup operation was initiated. Backup/restore readiness remains an explicit release blocker until independently evidenced.

## Risk classification

| Finding | Classification | Required treatment |
|---|---|---|
| 14 public tables without RLS | Confirmed security configuration gap | Table-by-table RLS and GRANT design; synthetic integration tests; explicit production approval |
| SECURITY DEFINER function broad EXECUTE ACL | Confirmed privilege metadata concern | Review event-trigger semantics and intended callers; do not assume RPC exploitability |
| 18 unindexed foreign keys | Performance recommendations | Query/workload review before any index DDL |
| No development branches on production project | Confirmed environment fact | Does not replace isolated legacy-compatible test environment |
| Backup restore readiness | Unverified | Obtain backup/PITR evidence and successful restore rehearsal |

## Next safe sequence

1. Verify current backup/PITR configuration and restore evidence through authorized project-level backup controls; do not initiate a restore.
2. Build a table-by-table security access map for the normalized tables and the legacy `app_storage` endpoint, including service-role paths and all six approved roles.
3. Validate RLS and function privilege changes in an isolated environment that matches the actual production contract.
4. Evaluate the 18 index recommendations against real query plans and workload; do not create them blindly.
5. Obtain explicit approval before production SQL, RLS, GRANT/REVOKE, function ACL, index, Auth, or deployment changes.

## Change record

Read-only inspection and documentation only. No production data, schema, RLS, GRANT/REVOKE, function, index, Auth, backup, restore, branch, Netlify, merge, or deployment change.
