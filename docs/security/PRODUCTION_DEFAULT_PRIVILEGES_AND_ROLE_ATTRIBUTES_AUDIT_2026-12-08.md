# Production default privileges and role attributes audit

**Date:** 2026-12-08  
**Environment:** Supabase production project `ccypshhswmzsyevprzyt`  
**Method:** Read-only catalog queries; no privilege changes.

## Executive summary

The public schema has default ACL entries for objects created by both `postgres` and `supabase_admin`. These defaults grant broad table and sequence privileges to `anon` and `authenticated`, and grant function EXECUTE to those roles. This is a confirmed configuration risk for future objects, not proof that every future object will be reachable or that data has been accessed.

The role attributes inspection confirms that `anon` and `authenticated` do not have BYPASSRLS, while `service_role` does. `anon` and `authenticated` have USAGE but not CREATE on the inspected exposed schemas.

## Confirmed findings

### Default privileges in public

For objects created by `postgres`, the public default ACL includes:
- Tables: broad privileges for `anon`, `authenticated`, and `service_role` (ACL code `arwdDxtm`).
- Sequences: SELECT, UPDATE, USAGE for those roles (ACL code `rwU`).
- Functions: EXECUTE for those roles.

For objects created by `supabase_admin`, the public default ACL also includes:
- Tables: broad privileges for `anon`, `authenticated`, and `service_role`.
- Sequences: SELECT, UPDATE, USAGE for those roles.
- Functions: EXECUTE for those roles.

The ACL metadata was queried from `pg_default_acl`; no changes were made.

### Role attributes

| Role | Login | Superuser | Create role / DB | BYPASSRLS |
|---|---:|---:|---:|---:|
| anon | No | No | No | No |
| authenticated | No | No | No | No |
| service_role | No | No | No | Yes |
| authenticator | Yes | No | No | No |
| postgres | Yes | No | Yes | Yes |

The `service_role` BYPASSRLS attribute is a privileged capability. Its key must remain server-side and must never be embedded in browser code or exposed to end users.

### Schema privileges

The inspected roles `anon` and `authenticated` have USAGE but not CREATE on `public`, `auth`, `storage`, and `extensions`. This does not remove the table, sequence, or function privileges described above.

## Interaction with the RLS event trigger

A prior audit confirmed a public SECURITY DEFINER event-trigger function named `rls_auto_enable()` and an event trigger named `ensure_rls` for table-creation DDL events. The function enables RLS on newly created tables in the public schema.

Important distinctions:
- RLS enablement is not the same as defining policies.
- A table with RLS enabled and no applicable policies generally denies access through roles subject to RLS.
- Default ACL grants may still exist even when RLS blocks row access.
- Existing tables are not retroactively protected by a create-table event trigger.
- The exact behavior for every object-creation path should be verified before relying on it as a control.

## Risk assessment

1. **Confirmed configuration risk — permissive defaults.** Future public tables, sequences, and functions created by the inspected owner roles may inherit broad API-role privileges unless defaults are changed or object ACLs are explicitly corrected.
2. **Critical privileged-key handling requirement.** `service_role` bypasses RLS. Its secret must remain exclusively in trusted server-side execution contexts.
3. **No CREATE privilege for API roles.** This is a positive boundary, but does not offset broad DML/EXECUTE grants on objects they can access.
4. **No incident conclusion.** Catalog metadata does not prove misuse or unauthorized access.

## Recommendations — not executed

- Design an explicit least-privilege default ACL model for future public objects.
- Decide which objects should be exposed through the Data API and grant only the minimum required privileges.
- Keep RLS enabled on exposed tables and define tested, role- and site-scoped policies before application use.
- Review function EXECUTE grants individually, especially SECURITY DEFINER functions.
- Keep service-role credentials only in trusted server-side secrets.
- Test object creation under each relevant owner role in a separate synthetic project before any production change.
- Coordinate any default-privilege changes with the authentication transition; do not apply isolated REVOKE statements while the current application depends on the existing API path.

## Safety

No `ALTER DEFAULT PRIVILEGES`, `GRANT`, `REVOKE`, RLS change, function change, migration, data write, PR merge, or deployment was performed.

## Status

- Confirmed: public default ACLs for postgres and supabase_admin; inspected role attributes; schema USAGE/CREATE results.
- Not established: whether every possible object creation path fires the existing event trigger, or whether external gateway controls exist.
- Next: review project-wide exposure settings and database API surface, without probing production endpoints or changing configuration.
