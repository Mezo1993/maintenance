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

## Addendum — sequences, function EXECUTE, and default privileges

A further read-only catalog pass examined sequence ACLs, routine ACLs, schema USAGE, and per-owner default ACLs.

### Sequences

There are 12 sequences in `public`. Both `anon` and `authenticated` have `USAGE`, `SELECT`, and `UPDATE` on all 12. No grant option was observed. This is an additional privilege-surface concern; sequence privileges are separate from table privileges and do not by themselves grant table-row access.

### Security-definer routine

The only `SECURITY DEFINER` routine found in `public` is `public.rls_auto_enable()`:
- owner: `postgres`
- `search_path=pg_catalog`
- EXECUTE is granted to `PUBLIC`, `anon`, `authenticated`, and `service_role`
- no grant option observed

This routine is the previously identified event-trigger function registered on `ddl_command_end`; it is not an ordinary application RPC in the inspected configuration. No direct invocation was attempted. The broad EXECUTE ACL should be reviewed and narrowed only after understanding event-trigger ownership and PostgreSQL/Supabase operational requirements. The ACL finding is not evidence that arbitrary callers can invoke the event-trigger function as a normal RPC.

### Default privileges for future objects

Read-only `pg_default_acl` inspection found schema-specific defaults in `public` for two object owners: `postgres` and `supabase_admin`. For both owners, the defaults include:
- tables (`r`): broad DML and structural privileges for `anon`, `authenticated`, and `service_role`, including DELETE/TRUNCATE/MAINTAIN
- sequences (`S`): SELECT/UPDATE/USAGE for those roles
- functions (`f`): EXECUTE for those roles

These defaults apply to future objects created by the corresponding owner in the specified schema, subject to PostgreSQL default-privilege semantics. They do not retroactively change existing objects. This means a remediation that only revokes current table grants can regress when new objects are created unless the default ACL configuration is also addressed. Do not change defaults blindly; first identify migration/object ownership and Supabase-managed expectations.

### Schema USAGE

The inspected roles have USAGE on `public`, `auth`, `storage`, and `graphql_public`. Schema USAGE alone is not equivalent to access to every object; object-level ACLs and RLS still govern access.

### Risk and next steps

- **Confirmed:** 12 public sequences grant anon/authenticated USAGE, SELECT, UPDATE.
- **Confirmed:** `rls_auto_enable()` is SECURITY DEFINER and EXECUTE is granted to PUBLIC/anon/authenticated/service_role; event-trigger context remains important.
- **Confirmed:** schema-specific default ACLs for postgres and supabase_admin broadly grant privileges on future tables, sequences, and functions.
- **Not established:** external exploitation or arbitrary direct invocation of the event-trigger function.
- **Required remediation scope:** current table grants, sequence grants, function EXECUTE ACLs, schema USAGE review, and default privileges must be treated as separate workstreams with ownership-aware testing.

No SQL writes, ACL changes, function calls, migrations, or production changes were made.

## Corrective addendum — SECURITY DEFINER event-trigger function and Supabase platform defaults

This addendum supersedes any earlier wording in this report that implied the `rls_auto_enable()` routine was definitely not exposed as an RPC. A fresh Supabase Security Advisor result explicitly flags it as callable by `anon` and `authenticated` at `/rest/v1/rpc/rls_auto_enable`. The function ACL and SECURITY DEFINER status are confirmed.

### Function definition and event-trigger context

Read-only catalog inspection confirms:
- signature: `public.rls_auto_enable()`
- return type: `event_trigger`
- language: PL/pgSQL
- SECURITY DEFINER: true
- owner: `postgres`
- `search_path=pg_catalog`
- body calls `pg_event_trigger_ddl_commands()` and attempts to enable RLS on newly created public tables
- enabled event trigger: `ensure_rls`, event `ddl_command_end`, tags `CREATE TABLE`, `CREATE TABLE AS`, `SELECT INTO`

The advisor's RPC exposure finding must be taken seriously. However, the catalog also confirms this is an event-trigger-returning routine whose body depends on event-trigger context. No direct invocation was attempted, so **successful arbitrary RPC execution is not established**. The advisor identifies an exposed EXECUTE surface; whether a direct RPC call can execute successfully in this event-trigger context remains unverified. Do not probe by invoking it on production. Review its exposure with Supabase guidance/support or reproduce safely in an isolated project first.

### Default-privilege ownership correction

Supabase's current API security documentation distinguishes user-managed defaults from platform-managed defaults. The observed `pg_default_acl` rows include owners `postgres` and `supabase_admin`. The `supabase_admin` role is an internal platform role; its default ACLs must not be treated as customer-managed settings or changed blindly. The supported customer remediation guidance concerns defaults for `postgres`, while actual per-object grants and platform-managed defaults must be interpreted separately.

Therefore:
- retain the observation that broad `supabase_admin` default ACL entries exist in catalog metadata;
- do not recommend changing `supabase_admin` defaults;
- assess `postgres` defaults separately against the current project rollout and Supabase documentation;
- do not assume the existence of a `supabase_admin` default ACL means the customer should alter it.

### Current Data API exposure verification limitation

The connected project metadata does not expose the Data API dashboard's enabled/exposed-schema settings. A read-only attempt to inspect PostgREST runtime settings through SQL returned NULL for the selected settings, which is not proof that the Data API is disabled or that schemas are unexposed. The 24-hour PostgREST log stream contained 140 records, but its path field was only `/`; it did not provide request-level table/RPC paths. Therefore actual endpoint reachability remains unverified.

### Documentation references checked

- Supabase, Securing your API: https://supabase.com/docs/guides/api/securing-your-api
- Supabase changelog, Breaking Change: Tables not exposed to Data and GraphQL API automatically (2026-04-28): https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically

No function invocation, SQL write, ACL change, Data API setting change, or production modification was made.

## Addendum — ownership mapping for applying the correct default-ACL scope

Fresh read-only catalog inventory confirms:
- all 14 public base tables are owned by `postgres`;
- all 12 public sequences are owned by `postgres`;
- the only public SECURITY DEFINER routine found in this inspection is `public.rls_auto_enable()`, also owned by `postgres`.

This confirms that the customer-owned `postgres` default ACL entries are directly relevant to future objects created by `postgres` in `public`. The separate `supabase_admin` default ACL entries remain platform-managed and must not be altered by the project owner. Existing object grants must still be remediated individually; changing defaults does not retroactively change current tables or sequences.

No SQL writes or ACL changes were made.

## Fresh access-path correlation — browser → Netlify → Supabase Data API

Re-fetched the current remediation-branch source files `maintenance-site/app.js`, `maintenance-site/netlify/functions/data.js`, and `maintenance-site/netlify.toml`.

### Confirmed request chain

1. Browser bundle calls `/.netlify/functions/data`:
   - GET: `fetch(url, { cache: "no-store" })` with the collection key in the query string; no Authorization header is present.
   - POST: `fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: ... })`; no Authorization header is present.
2. Netlify handler accepts GET/POST and checks only a fixed key allowlist and array shape. It does not validate a user session, bearer token, trusted principal, application role, site membership, or record-level access.
3. Netlify handler forwards requests to `/rest/v1/app_storage` using only the project's publishable key in the `apikey` header. It does not send a user JWT in `Authorization`.
4. The handler returns the stored `value` array to the browser and permits any origin via `Access-Control-Allow-Origin: *`.
5. The allowlist includes `users` as well as equipment, work orders, PM plans, purchase requests, transfers, sites, spare parts, activity log, invoices, accessories, readings, and per-record invoice/spare-part image keys.

### Security consequence

A publishable key is not a privileged secret and does not authenticate an individual employee. With no user Authorization JWT, the PostgREST request is made under the anonymous role context. Production catalog checks previously confirmed:
- RLS is disabled on all 14 public tables, including `app_storage`;
- `anon` has SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, and MAINTAIN privileges on those tables.

Therefore, **the current source code establishes a serious anonymous-access path to the allowlisted `app_storage` collections through the Netlify function**, with no employee identity or role/site boundary. GET for the `users` collection returns its complete stored array, which includes a credential-related field in the legacy record shape; this review did not read or reproduce any credential values and does not establish whether they are plaintext or securely hashed. POST accepts a complete array for an allowed key, so unauthorized modification/overwrite is also a serious risk. The allowlist limits keys but is not an authorization control.

This is stronger than a generic concern about possible Data API exposure: the current source explicitly calls the Data API from the server function and the production database grants support the anonymous role. However, we did not send a live HTTP request or test exploitation. The exact deployed Netlify artifact still has not been matched to this repository commit, so this is a confirmed source-and-database configuration path, not proof that the currently deployed artifact is byte-for-byte identical.

### CORS and key interpretation

- `Access-Control-Allow-Origin: *` does not itself bypass server-side authorization, but the handler currently has no server-side user authorization to protect.
- The publishable key is expected to be client-visible and is not a service-role secret. Its presence is not itself a secret leak.
- The risk comes from the anonymous database role's broad grants, disabled RLS, and the unauthenticated Netlify proxy.

### Required containment design (not applied)

- Do not immediately revoke `anon` grants or enable RLS on production: that could break all current application reads/writes and cause user downtime.
- First build and test a backward-compatible authenticated server boundary in an isolated environment, with trusted Supabase Auth verification, legacy identity mapping, server-derived six-role/site/record authorization, narrow operations, concurrency controls, and full test coverage.
- Then prepare a separate, approved production containment/release plan with recovery proof, a short verification window, rollback steps, and data integrity checks.
- Until then, treat the endpoint and its allowlisted collections as high-risk; avoid sharing the function URL or any data extracts. Do not perform live probing against production without a separately approved test plan.

### Supabase documentation basis

Supabase's current API security guidance explains that Data API access requires both PostgreSQL grants and RLS: grants determine whether a role can access an object, and RLS controls which rows that role can access. It warns that granted tables without RLS can be accessed by matching Data API roles. It also describes publishable keys as API keys, not employee identity tokens.

References:
- https://supabase.com/docs/guides/api/securing-your-api
- https://supabase.com/docs/guides/getting-started/api-keys

No production requests, SQL writes, grants/revokes, RLS changes, Auth changes, Netlify settings, deployment, or merge were performed.
