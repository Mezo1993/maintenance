# Production Supabase Security Recheck — 2026-12-08

## Scope and method
- Project: ccypshhswmzsyevprzyt (Main workshop 360).
- Read-only Supabase Security Advisor and catalog/privilege SQL checks.
- No endpoint calls, RPC calls, credential reads, writes, DDL, grants, RLS changes, or user-data exports were performed.

## Current findings
### Public tables and RLS
- Public ordinary tables: 14.
- RLS enabled: 0.
- RLS disabled: 14.
- Security Advisor: rls_disabled_in_public, critical, affected_count 14.

### Effective table privileges for anon
Effective has_table_privilege checks show anon has SELECT, INSERT, UPDATE, DELETE, and TRUNCATE on all 14 public tables (14/14 for each privilege).

### SECURITY DEFINER event-trigger function
Catalog recheck for public.rls_auto_enable():
- prosecdef = true (SECURITY DEFINER).
- Return type: event_trigger.
- Registered as a PostgreSQL event trigger.
- EXECUTE privilege reports true for anon and authenticated.
- Security Advisor currently reports one warning for each role.

Important interpretation: PostgreSQL event-trigger functions are not ordinary RPC functions and cannot be invoked as normal SQL functions/RPC calls. The Advisor's generic /rest/v1/rpc/rls_auto_enable description is not proof that an ordinary REST RPC invocation succeeds. No RPC call was attempted. This object still deserves controlled privilege review, but no exploitability claim is made from this check.

### Operational storage metadata
- app_storage rows: 56.
- One row has key users; one row has key activitylog.
- Users collection contains 9 records; all 9 contain a password field with a non-empty value, verified using aggregate predicates only.
- No password values, usernames, or activity records were selected or exposed.

## Assessment
- Critical RLS and broad anon privilege exposure remains unchanged and confirmed.
- This supports the previously documented P0 unauthenticated data read/write risks when combined with the current public data-function behavior.
- No evidence of actual exploitation or data modification was obtained.
- No backup or restore readiness was established by this read-only recheck.

## Required safety gate before remediation
Do not apply blanket RLS enablement or revoke grants in production as an isolated quick fix. The live frontend currently depends on the legacy app_storage access path, and abrupt privilege changes may interrupt the application. First design and test a replacement authenticated API, exact role/site policies, legacy data compatibility, concurrent-write handling, and rollback/catch-up procedures in an isolated environment. Require a verified recoverable backup and explicit approval before production changes.

## Change status
Read-only. No production data, schema, policies, grants, functions, users, or deployment settings were changed.