# Supabase production and test security revalidation — 2026-12-06 (latest read-only pass)

## Scope and method

Direct read-only inspection of the connected Supabase projects on 2026-12-06:
- Production: ccypshhswmzsyevprzyt — Main workshop 360
- Test: fjmjvehivjcodevqhihe — maintenance-test

Actions performed:
- Read project status/version and Supabase Security Issues.
- Executed SELECT-only catalog queries for public-table RLS flags, table privileges, Auth counts, public SECURITY DEFINER functions, public RLS policy count, and event-trigger registration.
- No application rows or user profile/password payloads were read.
- No SQL mutation, DDL, DML, grants, RLS changes, Auth changes, function invocation, deployment, or migration was performed.

## Project health

| Property | Production | Test |
|---|---|---|
| Project status | ACTIVE_HEALTHY | ACTIVE_HEALTHY |
| PostgreSQL | 17.6.1.166 | 17.12.0.002 |
| Region | ap-northeast-2 | ap-northeast-1 |
| Public tables | 14 | 14 |
| RLS enabled | 0 | 14 |
| RLS disabled | 14 | 0 |
| Public RLS policies | 0 | Not queried in this pass |
| anon table privileges | Broad access on all 14 tables | 0 table/privilege entries |
| authenticated table privileges | SELECT/INSERT/UPDATE/DELETE on all 14 tables | 0 table/privilege entries |
| Auth users / identities / sessions | 0 / 0 / 0 | Not queried in this pass |

## Production — confirmed findings

### 1. RLS disabled across all public tables

The SELECT-only catalog query confirmed relrowsecurity=false and relforcerowsecurity=false for all 14 public tables:
- app_storage
- attendance
- employees
- equipment
- equipment_transfers
- preventive_maintenance_plans
- purchase_requests
- roles
- sites
- spare_parts
- suppliers
- users
- work_order_parts
- work_orders

The same query confirmed that both anon and authenticated have SELECT, INSERT, UPDATE, DELETE, and TRUNCATE table privileges on every one of those 14 tables.

Supabase Security Issues independently returned 14 critical rls_disabled_in_public findings.

Meaning: the database currently has no RLS row boundary for these tables, while Data API roles have table privileges. This is a confirmed exposure risk, not proof that a specific person has accessed or changed records.

### 2. No Supabase Auth identities currently exist

Read-only catalog counts returned:
- auth.users: 0
- auth.identities: 0
- auth.sessions: 0

This confirms the existing client-side username/password login has not yet been migrated to Supabase Auth identities.

### 3. SECURITY DEFINER event-trigger function

The current catalog confirms:
- public.rls_auto_enable() exists.
- It is SECURITY DEFINER.
- search_path is fixed to pg_catalog.
- Its return type is event_trigger.
- EXECUTE privilege checks return true for anon, authenticated, and public.
- Event trigger ensure_rls is enabled for ddl_command_end and references this function.

The function definition shows it loops over DDL commands tagged CREATE TABLE / CREATE TABLE AS / SELECT INTO, and attempts to enable RLS on newly created tables in public. It is not retroactive and does not create row policies.

The function was not invoked. The fact that EXECUTE privilege checks are true does not prove ordinary RPC invocation succeeds for an event-trigger return type; no invocation or exploit test was attempted.

Supabase Security Issues currently reports two warnings for anonymous/authenticated execution of this SECURITY DEFINER function.

### 4. Supabase Security Issues result

Production security issues returned:
- 14 critical RLS-disabled findings.
- 1 warning for anon execute on public SECURITY DEFINER function.
- 1 warning for authenticated execute on the same function.

Test project security issues returned no findings in this check. This does not mean the test project is a complete application test environment: all 14 public tables currently have RLS enabled and no table privileges for anon/authenticated, so the legacy app cannot be assumed to work there.

## Immediate risk classification

| Finding | Classification | Evidence |
|---|---|---|
| Public tables have RLS disabled | Confirmed critical configuration issue | Catalog + Supabase Security Issues |
| anon/authenticated have broad table privileges | Confirmed privilege exposure | Catalog privilege checks |
| Auth users/identities/sessions are zero | Confirmed migration gap | Catalog counts |
| RLS auto-enable SECURITY DEFINER is executable by public roles | Confirmed privilege warning; RPC exploitability not tested | Catalog + Supabase Security Issues |
| Actual unauthorized access or malicious modification | Not established | No live exploit test and no audit evidence reviewed |

## Safety decision

Do not attempt a blanket RLS enablement or blanket revoke on production:
- The existing application uses a shared app_storage collection model.
- Operational records for multiple sites are stored in shared arrays.
- The current app relies on a legacy endpoint that does not authenticate end users or filter by site.
- Enabling RLS without a tested access model or revoking current grants could interrupt the live application.
- Adding broad authenticated policies would not solve the role/site boundary and could preserve the exposure.

Before a production change, the project requires a verified Auth identity mapping, site membership model, server-side API boundary, table-specific least-privilege grants, tested RLS policies, concurrency-safe migration/cutover, backup/restore evidence, and a rollback plan that preserves writes made after the backup.

## Current Supabase product documentation note

Supabase documentation distinguishes grants (whether a role can reach a table) from RLS (which rows it can access). It explicitly warns that a granted table without RLS can be accessed by roles with matching Data API grants. The current architecture must address both layers together. See:
- https://supabase.com/docs/guides/api/securing-your-api
- https://supabase.com/docs/guides/database/postgres/row-level-security

Supabase's 2026-04-28 changelog also announced that tables would no longer be exposed automatically to the Data and GraphQL APIs by default, with enforcement across projects from 2026-10-30. This does not remove the existing explicit grants observed on the current production tables.

## Explicit non-actions

No table rows, user profiles, passwords, image data, or business records were read. No SQL/DDL/DML/GRANT/REVOKE/RLS/Auth/Storage/Edge Function changes were made. No function was invoked. No production deployment or migration occurred.
