# Production RLS and table-grant revalidation — 2026-12-07 05:01 UTC

## Scope and safety

Fresh read-only inspection of the production Supabase project. The checks queried table metadata, the Security Advisor, and aggregate table privileges only. No business rows, credentials, Auth identities, or image payloads were read. No SQL other than SELECT was executed.

No DDL, RLS, GRANT/REVOKE, function, trigger, Auth, application, Netlify, or production setting was changed.

## Current project state

- Production project status: ACTIVE_HEALTHY.
- PostgreSQL: 17.6.1.166.
- Public schema: 14 application tables.
- app_storage: 56 rows at the time of the current table inventory.
- All 14 public tables currently report rls_enabled = false.

## Current Security Advisor findings

The current Security Advisor observed:

1. rls_disabled_in_public: ERROR, count 14. All 14 public application tables have RLS disabled.
2. anon_security_definer_function_executable: WARN, count 1. The advisor identifies public.rls_auto_enable() as executable by anon through the Data API.
3. authenticated_security_definer_function_executable: WARN, count 1. The same function is identified as executable by authenticated.

The advisor observation timestamp was 2026-12-07T05:01:17.738Z.

The advisor warning identifies a callable SECURITY DEFINER function and should be treated as a priority review item. This metadata finding does not establish that a malicious invocation occurred or that an exploitable effect was demonstrated. No RPC invocation was attempted.

## Fresh aggregate table-grant query

A read-only aggregate query against information_schema.role_table_grants confirmed that both anon and authenticated have each of the following privileges on all 14 inspected public tables:

- SELECT: 14/14
- INSERT: 14/14
- UPDATE: 14/14
- DELETE: 14/14
- TRUNCATE: 14/14
- REFERENCES: 14/14
- TRIGGER: 14/14

This is a metadata-level privilege finding. Combined with disabled RLS, it is a critical exposure requiring controlled containment. It does not prove that every endpoint or network path is reachable in every context.

## Operational decision

Do not run the Security Advisor's blanket RLS-enable SQL or blanket privilege revocation as an immediate fix. The current application still depends on legacy app_storage collections, and no production-ready Auth identity mapping, server-side site authorization, or tested table policies have been implemented. A blanket change could break live application reads and writes.

Required sequence remains:

1. Verify a recent restorable backup and separately verify image/attachment coverage.
2. Reconcile all existing legacy user identities, roles, and site assignments without copying passwords or guessing ambiguous site names.
3. Build and test the authenticated server boundary and trusted site resolution in an isolated environment.
4. Prove same-site allow and cross-site deny for all six approved roles and all sensitive operations.
5. Rehearse a reversible production containment change with explicit monitoring and rollback.
6. Obtain separate owner approval before any production SQL, RLS, grants, Auth, or deployment change.

## Evidence boundaries

- Confirmed now: 14/14 public tables have RLS disabled; the aggregate grants above are present; the Security Advisor reports the listed warnings.
- Not confirmed: direct unauthorized data extraction, malicious RPC invocation, exploitation, or a particular attacker.
- Not performed: production writes, RPC probing, account changes, policy changes, grants, migration, merge, or deployment.