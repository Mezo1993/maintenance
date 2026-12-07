# Production and test Supabase revalidation — 2026-12-06 (read-only)

## Scope

Fresh read-only revalidation of Supabase production project `ccypshhswmzsyevprzyt` (Main workshop 360) and test project `fjmjvehivjcodevqhihe`. Checked project health/version, Supabase issue/advisor output, public table metadata, migration history, Edge Function inventory, RLS/policy/privilege catalogs, Auth counts, Storage metadata, and event-trigger metadata.

No SQL writes, DDL, migrations, grants, revokes, RLS changes, policies, Auth changes, Storage changes, Edge Function deployment, application data changes, or production deployment were performed.

## Project status

| Item | Production | Test |
|---|---|---|
| Project status | ACTIVE_HEALTHY | ACTIVE_HEALTHY |
| PostgreSQL | 17.6.1 | 17.12.0 |
| Project region | ap-northeast-2 | ap-northeast-1 |
| Recorded Supabase migrations | none returned | none returned |
| Edge Functions | none returned | none returned |

An empty Supabase migration-history response does not prove that no schema changes ever occurred; it means no migration records were returned by the migration inventory. The current schema must remain the source of truth until a reliable baseline is created.

## Production security state

- 14 public base tables.
- RLS enabled: 0/14; FORCE RLS: 0/14.
- Public RLS policies: 0.
- Earlier fresh privilege catalog check confirmed `anon` and `authenticated` each hold SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, and TRIGGER on all 14 public tables (196 role/table/privilege entries).
- Supabase issue scan reports 14 critical `rls_disabled_in_public` findings.
- Issue scan also reports warnings for `public.rls_auto_enable()` as SECURITY DEFINER executable by anon and authenticated.
- Function metadata: `rls_auto_enable()` returns `event_trigger`, SECURITY DEFINER, fixed `search_path=pg_catalog`; it is attached to enabled `ensure_rls` event trigger for `ddl_command_end` with tags CREATE TABLE, CREATE TABLE AS, SELECT INTO.
- Seven event triggers exist in the database, including platform GraphQL/pg_cron/pg_net/PostgREST hooks and `ensure_rls`. Do not change platform-owned triggers.
- The advisor's RPC wording and EXECUTE ACL are confirmed metadata. Ordinary PostgREST RPC invocation was not attempted and is not asserted as proven.
- Supabase Storage currently has zero buckets and zero objects.
- Supabase Auth currently has zero users, identities, and sessions.
- No Supabase Edge Functions were returned.

Production operational data remains in `public.app_storage`, not the empty normalized target tables. The last exact live inventory found 56 app_storage rows: 11 JSON collection keys and 45 separate image keys. It included 967 equipment, 30 work orders, 212 PM plans, 97 spare-part records, 24 purchase requests, 17 sites, 9 users, 5 transfers, 51 invoices, 109 activity entries, and 4 role records. Some collections were actively updated during that earlier inventory. Do not infer the live arrays are static or use table-estimated row counts as authoritative counts.

## Test project state

- 14 public tables; RLS enabled on all 14; FORCE RLS on 0.
- No public RLS policies.
- `anon` and `authenticated` lack SELECT, INSERT, UPDATE, and DELETE privileges on all 14 tables.
- Security Advisor reports 14 informational `rls_enabled_no_policy` findings.
- Performance advisor also reports 18 foreign keys without covering indexes (same schema family as production).
- This test project is not yet a working end-to-end application environment for ordinary Data API roles. No broad grants or permissive policies were added.
- The test schema contains normalized tables but they must not be treated as a complete mirror of live `app_storage`.

## Performance findings

Production advisor reports 18 foreign keys without covering indexes. The listed constraints include:
- attendance: employee_id, related_wo_id
- employees: site_id
- equipment: site_id
- equipment_transfers: equipment_id, from_site_id, to_site_id
- preventive_maintenance_plans: equipment_id
- purchase_requests: part_id, requested_by, supplier_id
- spare_parts: site_id
- users: role_id, site_id
- work_order_parts: part_id
- work_orders: assigned_to, equipment_id, reported_by

These are performance recommendations, not proof of current slow queries. Index design must consider actual query patterns, existing indexes, table sizes, write overhead, and duplicate/covering indexes. No indexes were created.

## Confirmed interpretation and gates

1. Production remains exposed at the database privilege/RLS layer; however, do not attempt a live exploit or abruptly revoke privileges. The deployed Netlify data function and browser currently use a legacy access path, so an uncoordinated revoke could immediately break live users.
2. Do not enable RLS on production tables until policies and a compatible authenticated server path are designed, tested with positive and negative site-scope cases, and deployment/rollback sequencing is approved.
3. The `app_storage` JSON-array model cannot be safely isolated by simple key-level RLS because collections contain records from multiple sites. Record filtering and atomic version-checked writes are required in an authenticated server boundary.
4. The empty Auth inventory means no existing Supabase Auth identities are available to map yet. Preserve the nine legacy business users and perform account-by-account identity/recovery reconciliation; do not mass-create or reset accounts.
5. The absence of Storage buckets confirms image payloads are not currently stored in Supabase Storage. Existing image data is held in separate `app_storage` keys; preserve it during any future transition.
6. No Edge Functions are currently listed; do not assume any server-side auth gateway exists there.
7. Build a documented baseline migration from the live schema before introducing migration automation. Do not replay speculative DDL.

## Next safe work

- Keep the legacy production data path intact while building a parallel authenticated API prototype in an isolated environment.
- Create synthetic identities and explicit site memberships; test all six approved roles and cross-site denial.
- Design atomic compare-and-write semantics and image/parent-record consistency before replacing full-array writes.
- Review the 18 FK index candidates against actual query plans and existing indexes; propose, test, and benchmark in isolation before any production index DDL.
- Verify actual Netlify base directory, build/deploy context, environment variables, published commit, and deployed function artifact through the Netlify account or deployment evidence.
- Only after parity, negative security tests, backup/restore proof, and explicit approval should any production cutover be planned.

## Evidence limitations

- This was catalog/advisor metadata review, not penetration testing.
- No production HTTP endpoint was invoked, no JWT or account was tested, and no RPC call to `rls_auto_enable()` was attempted.
- No Netlify settings or deployed commit were accessible through the currently connected app tools.
- No data payloads, passwords, image bytes, or user PII were inspected in this revalidation.


## Latest project-health/security recheck — 2026-12-06 19:31 Arabia Standard Time

Read-only recheck through the connected Supabase project tools:
- Production project `ccypshhswmzsyevprzyt`: `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.166, region `ap-northeast-2`.
- Test project `fjmjvehivjcodevqhihe`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.002, region `ap-northeast-1`.
- Production Security Issues check completed and still reports **14 critical `rls_disabled_in_public` findings**, one for each public table: `app_storage`, `attendance`, `employees`, `equipment`, `equipment_transfers`, `preventive_maintenance_plans`, `purchase_requests`, `roles`, `sites`, `spare_parts`, `suppliers`, `users`, `work_order_parts`, and `work_orders`.
- This is a current advisor finding, not evidence that any particular unauthorized access occurred.
- No SQL, DDL, DML, grant, RLS, Auth, storage, function, or deployment operation was performed during this recheck.

**Operational decision remains unchanged:** do not enable RLS or revoke privileges as an isolated change while the current browser/data-function path has no verified end-user authentication and the app stores cross-site collections in JSON arrays. First implement and test the authenticated, site-filtering API and a compatible migration/cutover plan in isolation; obtain separate explicit approval before production changes.


## Latest project-health and branch verification — 2026-12-06 20:15 Arabia Standard Time

A further read-only recheck was completed:
- Production project remains `ACTIVE_HEALTHY` on PostgreSQL 17.6.1.166; test project remains `ACTIVE_HEALTHY` on PostgreSQL 17.12.0.002.
- Production Security Issues still reports **14 critical RLS-disabled findings** across the 14 public tables listed above.
- The current remediation branch head at the time of inspection was `87db39a854198e3fa742963b899c9c4630c52ef8`. PR #1 was open, draft, and unmerged, with 42 changed files.
- Latest GitHub Actions run `47677889493` completed successfully. Its job log confirms `node --check maintenance-site/app.js` passed and **94 tests passed, 0 failed, 0 skipped**.
- The attachment failure/recovery matrix is a documented test plan; it is not evidence that production image payloads have been hashed, copied, restored, or validated. No image payload was read.
- The current CI tests are isolated Node.js tests. They do not prove live Auth, RLS, site isolation, transactional compare-and-write, attachment recovery, browser workflows, or deployed Netlify behavior.
- No production SQL, DDL, DML, grants, RLS, Auth, Storage, function deployment, merge, or Netlify deployment was performed.

**Decision:** production remains a no-go for cutover or security enforcement until an authenticated server boundary, verified account/site mapping, transactional concurrency control, and a complete attachment backup/restore rehearsal are proven in an isolated environment. This is not a waiver of the existing critical findings; it avoids a blind production lockout while those controls are built and tested.
