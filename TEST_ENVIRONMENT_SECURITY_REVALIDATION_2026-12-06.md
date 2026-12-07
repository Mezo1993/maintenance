# Test environment security revalidation — 2026-12-06

## Scope and method

Read-only metadata revalidation of Supabase project `fjmjvehivjcodevqhihe` (maintenance-test) using catalog privilege checks and the Supabase Security Advisor. No SQL writes, DDL, grants, revokes, policies, Auth changes, seed data, or application requests were performed.

## Confirmed current state

- Project status: `ACTIVE_HEALTHY`; PostgreSQL 17.12.
- All 14 inspected `public` tables have row-level security enabled (`relrowsecurity=true`).
- None of those tables has FORCE ROW LEVEL SECURITY (`relforcerowsecurity=false`).
- For every inspected public table, the `anon` and `authenticated` roles lack SELECT, INSERT, UPDATE, and DELETE table privileges.
- The Security Advisor reports 14 `rls_enabled_no_policy` informational findings: RLS is enabled, but no policies exist on the 14 public tables.

## Interpretation

This confirms the test project is not a drop-in application test environment for ordinary `anon` or `authenticated` Data API access. The missing grants and missing policies intentionally/operationally prevent those roles from exercising table access; do not interpret a passing unit test or a successful privileged connector query as proof of end-user access.

The project may still be useful for controlled schema/policy experiments, but it needs a separately reviewed test access model before end-to-end auth/RLS tests. Do not add broad grants or permissive policies merely to make tests pass. Build explicit synthetic identities and site fixtures, then validate positive and negative cases under the actual intended roles.

## Production comparison

Production remains a separate project and must not inherit test settings blindly. The latest production Security Advisor revalidation reports 14 public tables with RLS disabled and two SECURITY DEFINER advisor warnings for `public.rls_auto_enable()`. Production changes remain blocked pending reviewed identity/site mapping, policy tests, backup/restore proof, and explicit approval.

## Evidence limitations

- This revalidation did not inspect application rows, credentials, image payloads, or user identities.
- It did not test HTTP/PostgREST behavior, JWT authentication, service-role behavior, SQL function invocation, or RLS bypass paths.
- It did not verify every possible table privilege such as TRUNCATE, REFERENCES, or TRIGGER in this pass.
- Advisor INFO findings are not proof of a vulnerability; they accurately describe RLS enabled without policies.
- No production or test data was changed.

## Next safe gate

Create a dedicated isolated test access model using synthetic users and site memberships, then verify each role's allowed and denied operations through authenticated requests. Keep production untouched until the matrix passes and rollback/backup requirements are met.
