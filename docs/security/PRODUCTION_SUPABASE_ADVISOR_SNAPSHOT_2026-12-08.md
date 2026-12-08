# Production Supabase advisor snapshot

**Date:** 2026-12-08  
**Project:** Main workshop 360 (`ccypshhswmzsyevprzyt`)  
**Project status:** ACTIVE_HEALTHY  
**Database:** PostgreSQL 17.6.1  
**Method:** Read-only project metadata and Supabase issue checks.

## Current advisor results

### Security

- **14 critical findings:** `rls_disabled_in_public`, one for each public table:
  `app_storage`, `attendance`, `employees`, `equipment`, `equipment_transfers`, `preventive_maintenance_plans`, `purchase_requests`, `roles`, `sites`, `spare_parts`, `suppliers`, `users`, `work_order_parts`, and `work_orders`.
- **1 warning finding:** `anon_security_definer_function_executable`, concerning `public.rls_auto_enable()`.
- **1 warning finding:** `authenticated_security_definer_function_executable`, concerning the same function.
- Both function warnings are advisor findings, not proof that the function can successfully be invoked as an ordinary RPC. The function was previously inspected as an event-trigger-returning function and the trigger is attached to DDL events. No RPC probe was performed.

### Performance and health

- Performance checks completed with no advisor issues returned.
- Health checks completed with no advisor issues returned.

These clean advisor categories do not negate the missing foreign-key indexes identified in the schema metadata audit. Advisor coverage and real query-plan performance are not equivalent.

## Interpretation

The production project is currently reported healthy at the project-status level, but its security advisor still reports 14 critical RLS findings and two warning types for one SECURITY DEFINER function. An ACTIVE_HEALTHY infrastructure status must not be interpreted as a secure application configuration.

## Action status

No remediation SQL, RLS changes, grants/revokes, function changes, migrations, data modifications, API probes, PR merges, or deployments were performed.

## References

- Supabase RLS guide: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase database linter: https://supabase.com/docs/guides/database/database-linter
- Related project audit: `PRODUCTION_TABLE_AND_SEQUENCE_PRIVILEGE_EXPOSURE_AUDIT_2026-12-08.md`
- Related function audit: `SUPABASE_PRODUCTION_EVENT_TRIGGER_AND_SECURITY_DEFINER_AUDIT_2026-12-08.md`
