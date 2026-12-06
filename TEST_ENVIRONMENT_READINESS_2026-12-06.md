# Test environment readiness review — 2026-12-06

**Environment:** Supabase project `maintenance-test`  
**Project ref:** `fjmjvehivjcodevqhihe`  
**Review type:** Read-only metadata/catalog inspection  
**Status:** Active project, but not a production clone and not ready for account/data migration rehearsal.

## 1. Project health

- Project status: `ACTIVE_HEALTHY`
- PostgreSQL: 17.12.0.002
- Region: `ap-northeast-1`
- Database metadata calls succeeded.

## 2. Public schema inventory

The project exposes the same broad set of 14 public table names reviewed in the prior audit:
`app_storage`, `attendance`, `employees`, `equipment`, `equipment_transfers`, `preventive_maintenance_plans`, `purchase_requests`, `roles`, `sites`, `spare_parts`, `suppliers`, `users`, `work_order_parts`, and `work_orders`.

The table listing returned zero rows for every table. No business data was read or inserted.

Important observed schema fields include:
- `users.password_hash`, `role_id`, `site_id`, and `is_active`;
- `work_orders.assigned_to`, `reported_by`, `equipment_id`, `status`, `resolution`;
- `equipment.barcode` and `site_id`;
- `spare_parts.current_stock` and `site_id`;
- `app_storage(key, value, updated_at)`.

These columns describe the empty test schema only. They do not prove that the production application currently uses these normalized tables as its source of truth.

## 3. RLS and grants — read-only catalog result

- RLS is enabled on all 14 public tables.
- The catalog query returned zero policies in `pg_policies` for schema `public`.
- The table-privilege query returned grants for `service_role`, but no table privileges for `anon` or `authenticated` on the inspected public tables.
- With RLS enabled and no policies, ordinary roles without BYPASSRLS should be denied by default; the service role is privileged and must remain server-only.

This is materially safer as an empty isolated database baseline than production's previously verified state, but it is not evidence that the application's authenticated user flows work. No test requests were sent as anon/authenticated, and no live RLS behavior was probed.

## 4. Migrations, functions, and event triggers

- Supabase migration history tool returned an empty list.
- Supabase Edge Functions listing returned no functions.
- Catalog inspection found no public/private application functions.
- Event triggers returned were Supabase-managed platform triggers only; no application `ensure_rls` trigger or project-specific application trigger was observed.

The empty migration history alongside an existing 14-table schema means the test schema's provenance is not established by the migration registry. Do not assume it can be recreated or safely reset from migration files.

## 5. Why this is not yet a production clone

1. Every table is empty; no current production records, app_storage arrays, dynamic image keys, or attachments are present.
2. Production's operational source of truth was confirmed to be 56 rows in `app_storage` at the last inspection, while normalized production operational tables were empty. Test `app_storage` is also empty.
3. Production's Auth inventory was zero at the last inspection; this test review did not create or map any Auth users.
4. The test schema contains a normalized `users.password_hash` column, but this does not represent or prove the legacy browser collection's current password handling.
5. No migration history was returned, so the origin/reproducibility of the test schema is unverified.
6. No backup restore, binary attachment restore, or production-to-test parity verification has been performed in this review.

Therefore this project may support carefully designed synthetic policy experiments after its schema provenance is understood, but it is not a safe rehearsal target for production data cutover or account migration yet.

## 6. Read-only review of the current Netlify data handler

The branch handler `maintenance-site/netlify/functions/data.js` currently:
- allowlists collection keys and dynamic invoice/spare-part image keys;
- validates JSON and requires array values on POST;
- uses a public/publishable Supabase API key from server code;
- does not verify an end-user bearer token/session;
- does not derive a trusted user ID, role, or site membership;
- accepts GET/POST for the allowed collections without server-side identity or site authorization;
- uses wildcard CORS;
- replaces a complete collection array on POST, without an atomic expected-version check.

The key in use is a publishable/public key, not a service-role key. Its presence is not itself a secret leak. The security issue is that a public credential plus an unauthenticated endpoint currently reaches collection data, while production grants/RLS at the last verified inspection allowed broad access. Do not rotate or replace keys without a coordinated client/server migration plan.

The allowlist is only input-surface containment; it does not establish authentication, authorization, or site isolation.

## 7. Safe next steps

1. Obtain the exact schema provenance for `maintenance-test` and compare its DDL against the current production schema metadata, without copying production rows.
2. Preserve the test project as-is; do not reset, drop, truncate, or apply migrations until provenance and backup/rollback implications are understood.
3. Use synthetic fixtures only in a separately reviewed test harness. Never import production users, credentials, app_storage arrays, or attachments into this empty test project as part of an exploratory test.
4. Implement and unit-test an authentication/session-verification adapter independently of the live endpoint, with a mock verified identity provider and explicit rejection tests.
5. Only after the user approves a specific test-schema change, add synthetic identities/membership fixtures and exercise RLS policies in this isolated project.
6. Do not merge/deploy the handler or enable production RLS/grant changes until the authentication and site-scope design passes negative tests and rollback rehearsal.

## 8. Explicit non-actions

This review used project metadata, table listings, migration listings, function listings, and read-only catalog SELECT queries only. No SQL DDL/DML, migrations, grants, policies, Auth users, functions, project reset, production connection, or deployment was executed.
