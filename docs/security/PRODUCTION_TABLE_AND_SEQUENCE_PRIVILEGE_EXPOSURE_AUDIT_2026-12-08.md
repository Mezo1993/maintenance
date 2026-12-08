# Production table and sequence privilege exposure audit

**Date:** 2026-12-08  
**Environment:** Supabase production project `ccypshhswmzsyevprzyt`  
**Method:** Read-only PostgreSQL catalog queries. No privilege or schema changes were performed.

## Executive finding

All 14 tables in the `public` schema are owned by `postgres`. Their ACLs explicitly include broad table privileges for both `anon` and `authenticated`. The 12 public sequences also grant `anon` and `authenticated` read/use/update sequence privileges. At the same time, all 14 public tables have RLS disabled and `pg_policies` reports no policies in the schema.

This is a **confirmed critical access-control exposure**. It does not prove that an attacker has accessed or modified data, but it means database-level row isolation is not currently protecting these tables from roles granted broad access.

## Confirmed metadata

### Tables

The following 14 public tables have owner `postgres` and ACL entries granting `anon` and `authenticated` broad table privileges:

- `app_storage`
- `attendance`
- `employees`
- `equipment`
- `equipment_transfers`
- `preventive_maintenance_plans`
- `purchase_requests`
- `roles`
- `sites`
- `spare_parts`
- `suppliers`
- `users`
- `work_order_parts`
- `work_orders`

The ACL privilege codes observed include the table-level privileges represented by `arwdDxtm` for `anon` and `authenticated`. This includes read, insert, update, delete, truncate, references, trigger, and the PostgreSQL 17 MAINTAIN privilege.

### Sequences

All 12 public sequences are owned by `postgres` and grant `anon` and `authenticated` the `rwU` sequence privileges (SELECT, UPDATE, USAGE):

- `attendance_attendance_id_seq`
- `employees_employee_id_seq`
- `equipment_equipment_id_seq`
- `equipment_transfers_transfer_id_seq`
- `preventive_maintenance_plans_pm_id_seq`
- `purchase_requests_pr_id_seq`
- `roles_role_id_seq`
- `sites_site_id_seq`
- `spare_parts_part_id_seq`
- `suppliers_supplier_id_seq`
- `users_user_id_seq`
- `work_orders_wo_id_seq`

### RLS and policies

- RLS is disabled on all 14 public tables.
- No policies are present in `pg_policies` for schema `public`.
- Supabase Security Advisor previously reported 14 critical `rls_disabled_in_public` findings.
- The public `rls_auto_enable()` SECURITY DEFINER function remains a separate finding documented in `SUPABASE_PRODUCTION_EVENT_TRIGGER_AND_SECURITY_DEFINER_AUDIT_2026-12-08.md`.

## Risk interpretation

1. **Critical — database access boundary is not enforced by RLS.** Roles with table grants are not constrained by row-level policies because RLS is disabled.
2. **Critical — broad write capabilities.** The ACLs include direct mutation privileges, including DELETE and TRUNCATE, for API roles. This is a capability exposure, not evidence that destructive operations have occurred.
3. **Elevated — sequence manipulation.** API roles can use and update sequence values. This is broader than required for many application flows and should be reviewed with the future authorization design.
4. **Application impact.** The current app uses the `app_storage` API path. Revoking grants or enabling RLS without a complete server-side authentication and policy transition may immediately break existing reads/writes.
5. **No incident conclusion.** These catalog results do not reveal whether unauthorized access has happened. No penetration test, destructive probe, or API mutation was performed.

## Safe remediation sequence — proposed, not executed

1. Preserve the current production state and establish a verified, restorable backup before any sensitive change. Current project backup/restore readiness remains unverified.
2. Complete the server-side authentication and authorization transition design. Do not rely on client-side role checks.
3. Define policies by the six approved roles and the company/branch/site scope. Include SELECT, INSERT, UPDATE, and DELETE semantics separately; UPDATE policies must include both `USING` and `WITH CHECK`.
4. Review whether sequences need direct API-role privileges after the data access path is redesigned.
5. Test the complete transition in a truly isolated synthetic project. The current test project contains production-matching data and must not be treated as synthetic.
6. Run role-by-role positive and negative tests, including cross-site denial, unauthenticated denial, user/role administration, and all application write workflows.
7. Only after explicit approval, execute a staged production change with a rollback plan and post-change verification.

## Prohibited actions not taken

No `GRANT`, `REVOKE`, `ALTER TABLE`, RLS enablement, policy creation, migration, data write, deletion, API write probe, PR merge, or deployment was performed.

## Status

- Confirmed: ownership, ACLs, sequence ACLs, RLS state, and empty public policy inventory at inspection time.
- Not established: whether the API roles have been abused, whether any external gateway adds additional controls, or the exact effective reachability of every operation through the deployed application.
- Priority: resolve this exposure through a planned authentication/authorization transition, not an isolated emergency privilege revocation that could break production.
