# Production Table Grants and Anonymous Write Privilege Revalidation — 2026-12-07

## Executive finding

**Confirmed critical security configuration gap:** a fresh read-only query against `information_schema.role_table_grants` found that both `anon` and `authenticated` have the full listed table privilege set on all 14 public tables. This includes destructive privileges such as `DELETE` and `TRUNCATE`.

This is a database privilege fact, not proof that an unauthenticated party has successfully accessed, changed, or deleted production data. Actual reachability depends on the Data API exposure/configuration, keys, network controls, and request paths. The finding must nevertheless be treated as urgent because RLS is disabled on the same 14 tables and the live application currently uses a public/publishable Supabase key through its data handler.

## Evidence and method

- Project: `ccypshhswmzsyevprzyt`.
- Query source: `information_schema.role_table_grants`.
- Filter: schema `public`; grantees `anon`, `authenticated`, `service_role`.
- Read only table name, grantee, and aggregated privilege names.
- No row data, credentials, or application records were read.
- No grants/revokes or other changes were made.

## Observed result

For each of the 14 public tables, both `anon` and `authenticated` were reported with:

`DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE`

Tables:
1. `app_storage`
2. `attendance`
3. `employees`
4. `equipment`
5. `equipment_transfers`
6. `preventive_maintenance_plans`
7. `purchase_requests`
8. `roles`
9. `sites`
10. `spare_parts`
11. `suppliers`
12. `users`
13. `work_order_parts`
14. `work_orders`

`service_role` also has the same listed privileges, which is expected for a highly privileged service role but requires secret-handling discipline.

This finding complements the previously verified 14 `rls_disabled_in_public` Security Advisor errors. With RLS disabled, row-level policies are not providing isolation on these tables. Table grants and RLS are separate controls; both must be designed.

## Risk classification

- **Confirmed:** `anon` and `authenticated` have broad table privileges, including write and destructive privileges, on all 14 public tables.
- **Confirmed:** RLS is disabled on all 14 tables.
- **Not established:** that a specific external caller used these grants, that data was exfiltrated, or that any destructive request succeeded.
- **Requires verification:** actual production Data API exposure and route reachability for each table; project API configuration and network controls were not conclusively inspected in this review.
- **Operational risk:** blanket revocation can break the existing application and service paths, especially while the legacy Netlify data handler still reads/writes `app_storage`.

## Immediate containment design — not executed

1. Verify the exact deployed Data API exposure, allowed schemas, API key types, and whether the public key can address these tables directly. Use read-only configuration inspection and controlled non-mutating probes only.
2. Inventory all legitimate clients and service paths, including Netlify functions and any admin/reporting processes.
3. Define a per-table privilege matrix for `anon`, `authenticated`, and `service_role`, including sequence privileges and function EXECUTE grants.
4. Build and test a compatible authenticated server-side access path in an isolated legacy-compatible environment.
5. Apply least-privilege changes table-by-table only after tests prove required application behavior and an approved rollback path exists.
6. Enable RLS table-by-table with policies based on trusted principal and canonical site/resource relationships; do not apply blanket policies.
7. Verify denied direct API reads/writes and allowed application flows for all six roles.
8. Obtain explicit approval before any production `REVOKE`, `GRANT`, RLS policy, SQL, Auth, or deployment change.

## Why no immediate REVOKE was run

The application currently uses a legacy collection-based `app_storage` contract and its Netlify data handler lacks verified Supabase Auth integration. Revoking anon access or enabling RLS without a tested replacement could immediately break production reads/writes. A blind revoke could also conceal data dependencies or interrupt concurrent operations.

No permission change is authorized by this audit. This report is a priority-one remediation blocker, not permission to alter production.

## Change record

Read-only privilege metadata query and documentation only. No production rows, grants, revokes, RLS, policies, Auth users, functions, schema, indexes, backups, Netlify settings, deployment, or merge changed.

## Addendum — direct ACL expansion check

A follow-up read-only catalog query expanded table ACL entries using `aclexplode`. It confirms the same direct grants and additionally surfaces PostgreSQL 17's `MAINTAIN` table privilege for both `anon` and `authenticated` on the public tables. The effective listed privilege set is therefore:

`DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE`

No grant option was observed for these entries. The ACL expansion query filtered for `PUBLIC`, `anon`, `authenticated`, and `service_role`; the returned rows showed direct `anon` and `authenticated` grants, not a separate `PUBLIC` grant. This does not reduce the severity of the direct role grants.

No privileges were changed.
