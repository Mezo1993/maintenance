# Production Security Review Addendum — 2026-12-06

**Status:** Read-only verification; no production changes made  
**Repository:** `Mezo1993/maintenance`  
**Branch:** `maintenance/security-remediation-2026-12-06`  
**Scope:** PostgreSQL metadata only; no application records, credentials, or attachment payloads were read.

## 1. Fresh privilege verification

A fresh read-only query of `information_schema.role_table_grants` confirmed that **both `anon` and `authenticated` have seven table privileges on every one of the 14 public tables**:

- `SELECT`
- `INSERT`
- `UPDATE`
- `DELETE`
- `TRUNCATE`
- `REFERENCES`
- `TRIGGER`

That is 98 grant entries per role and 196 role/table/privilege entries in total. The presence of `TRUNCATE` is an additional high-impact privilege beyond ordinary CRUD and must be explicitly included in the containment design. No destructive operation was executed.

The same read-only inspection returned **no policies** in `pg_policies` for schema `public`.

Both roles also have `USAGE` on all 12 public sequences. The query did not establish additional sequence privileges beyond USAGE.

## 2. Current RLS state

The current Supabase Security Issues report still reports 14 critical `rls_disabled_in_public` findings. The verbose table inventory independently reports `rls_enabled=false` for all 14 public tables.

This remains a critical authorization exposure. The inspection did not make anonymous API calls or attempt to read/write production business records. It therefore does not establish whether an external party has accessed or modified data.

**Do not run the Advisor's blanket RLS-enable SQL.** Enabling RLS without tested policies can block the current application, and `app_storage` stores multi-site records in whole JSON arrays, so a row policy on its single collection row cannot provide record-level site isolation.

## 3. Reassessment of `public.rls_auto_enable()`

Fresh metadata and function-definition inspection confirmed:

- Function owner: `postgres`
- `SECURITY DEFINER`: true
- Fixed function `search_path`: `pg_catalog`
- Return type: `event_trigger`
- Attached event trigger: `ensure_rls`
- Event trigger enabled state: `O` (enabled for origin/local events)
- The function iterates DDL commands and attempts to enable RLS on newly created tables in `public`; exceptions are caught and logged.
- Its ACL includes EXECUTE for PUBLIC, `anon`, `authenticated`, and `service_role`.

Supabase Security Issues currently emits two warnings saying `anon` and `authenticated` can execute this SECURITY DEFINER function. **Interpret this finding carefully:** the function returns PostgreSQL's special `event_trigger` type and is registered as an event-trigger routine. It is not an ordinary scalar/table RPC function that can be called directly as a normal PostgREST RPC endpoint. The Advisor warning is therefore not, by itself, proof that an anonymous caller can invoke the function through `/rpc`.

The event trigger does execute automatically for matching DDL events. Its behavior, owner, fixed search path, exception handling, and event-trigger registration should be reviewed before any DDL changes. Do not disable the event trigger or alter the function/grants as part of this read-only phase. The current evidence does **not** justify describing this as a confirmed remotely invocable exploit.

## 4. Updated risk classification

| Finding | Classification | Evidence |
|---|---|---|
| RLS disabled on 14 public tables | Confirmed critical | Current table metadata and Supabase Security Issues |
| No policies on public tables | Confirmed | Current `pg_policies` query returned zero rows |
| anon/authenticated have SELECT/INSERT/UPDATE/DELETE on all 14 tables | Confirmed critical | Current role table grants |
| anon/authenticated also have TRUNCATE, TRIGGER, REFERENCES on all 14 tables | Confirmed high impact | Current role table grants |
| anon/authenticated have USAGE on 12 public sequences | Confirmed | Current sequence grants |
| Data endpoint has no visible authentication, role authorization, or site-scope enforcement | Confirmed code defect | Inspected branch handler and application bundle |
| `rls_auto_enable()` has SECURITY DEFINER and broad EXECUTE ACL | Confirmed metadata | Current `pg_proc` ACL/config and function definition |
| Direct anonymous RPC invocation of `rls_auto_enable()` | Not established; likely Advisor false positive for ordinary RPC | Function return type is `event_trigger`; it is attached to a database event trigger |

## 5. Required next actions (design / isolated testing only)

1. Preserve this evidence and re-check it before any production change because the project remains live.
2. Confirm backup/PITR status and perform a restore into an isolated project; an encrypted archive listing is not restore proof.
3. Build and test the authenticated server compatibility path against a sanitized clone while retaining the legacy data representation.
4. Design RLS policies from the actual foreign-key graph and the six approved roles/site assignments.
5. In the isolated clone, test the exact minimum grants needed. Specifically test and remove unnecessary `TRUNCATE`, `TRIGGER`, and `REFERENCES` privileges from client roles only after proving the replacement application works.
6. Do not change production RLS, grants, policies, event triggers, function ACLs, Auth accounts, Netlify secrets, or deployment without a separate explicit approval.

## 6. Change safety statement

No SQL write, DDL, DML, GRANT, REVOKE, RLS change, event-trigger change, account change, data migration, merge, or deployment was performed during this review. All production queries used for this addendum were SELECT-only metadata queries.


## 7. Separate test project verification

The connected Supabase account currently lists a separate project named `maintenance-test` (`fjmjvehivjcodevqhihe`), status `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.002. A read-only verbose inventory showed:

- The same 14 public table names and broadly matching relational structure.
- All 14 test tables have RLS enabled.
- No RLS policies exist on those tables.
- All 14 tables report zero rows, including `app_storage`.
- No Supabase development branches are currently listed for this project.

This project is **not a restored production clone** and contains no operational dataset at the time of inspection. It is useful as an empty schema-level sandbox, but it cannot prove migration parity, legacy login compatibility, attachment preservation, or existing-user/site authorization. The production project is PostgreSQL 17.6.1.166 while the test project is 17.12.0.002; both are PostgreSQL 17, but version differences should be noted in test evidence.

No test-project writes, policies, migrations, or seed data were created during this inspection.


## 8. GitHub test evidence scope

A successful GitHub Actions run (`47647427620`) exists for the earlier branch commit `9dc6ee547c46e83ac8c17f5b198b46af15103201`. A subsequent comparison from that commit to the current branch shows later changes to both data-function copies and to `maintenance-site/test/data-function.test.js`. Therefore, the earlier green run **does not prove that the current expanded test suite passes**. The later commits in this continuation were documentation-only, but the code/test changes that occurred after the successful run still require a fresh CI run before the branch is considered verified.

No manual production or test-project request was used to compensate for the missing CI evidence.


## 9. Latest point-in-time verification — 2026-12-06 15:45 +03:00

A further read-only verification was performed against production project `ccypshhswmzsyevprzyt`. It used metadata queries and exact aggregate row counts only; no business record contents, credentials, hashes, or image payloads were selected.

### 9.1 Exact public table counts

Exact `COUNT(*)` results at this inspection time:

| Table | Rows |
|---|---:|
| `app_storage` | 56 |
| `roles` | 4 |
| `sites` | 1 |
| `users` | 1 |
| `attendance` | 0 |
| `employees` | 0 |
| `equipment` | 0 |
| `equipment_transfers` | 0 |
| `preventive_maintenance_plans` | 0 |
| `purchase_requests` | 0 |
| `spare_parts` | 0 |
| `suppliers` | 0 |
| `work_order_parts` | 0 |
| `work_orders` | 0 |

These are exact counts at the query time, not estimates. The live application dataset remains in the 56 `app_storage` rows; the empty normalized tables are not a source from which to reconstruct the operational application. Counts can change while production is live.

### 9.2 RLS and grants re-confirmed

The same query independently reconfirmed `relrowsecurity=false` and `relforcerowsecurity=false` on all 14 public tables.

For both `anon` and `authenticated`, the current table grants include all seven privileges on every public table: `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, and `TRIGGER` (98 grant entries per role; 196 total). This is broader than ordinary CRUD. In particular, `TRUNCATE` is a high-impact destructive capability. No such operation was attempted or executed.

The `public.rls_auto_enable()` metadata remains: SECURITY DEFINER, owner `postgres`, fixed `search_path=pg_catalog`, event-trigger return type, ACL includes PUBLIC/anon/authenticated/service_role, and enabled event trigger `ensure_rls`. This remains a hardening concern; direct external invocation through ordinary RPC is not established.

### 9.3 Storage and deployment-adjacent database inventory

- `storage.buckets` returned no rows.
- `storage.objects` exact count returned 0.
- This does not mean the application has no images: the current application stores image payloads in the JSON values of `app_storage` dynamic keys. Those payloads were not read.
- Production Supabase Edge Functions inventory returned none.
- Supabase migration history inventory returned no migration entries.
- No changes were made to any of these objects.

### 9.4 Scope and safety

All SQL statements in this verification were SELECT-only. No anonymous runtime probing, business-row reads, DML, DDL, GRANT, REVOKE, RLS/policy change, function/event-trigger change, account operation, restore, merge, or deployment was performed.

### 9.5 Current branch test status

The current isolated Node test suite contains 14 test cases. GitHub Actions run `47652575268`, executed against branch commit `373ed9e36bef072e542a0e87e1af9a8770746fd0`, completed successfully: **14 passed, 0 failed**. The subsequent commit adding section 9.6 changed only this documentation file; the handler copies and test file were unchanged. The result therefore verifies the current code/test files, but does not test browser runtime, live Netlify, Supabase authorization, or production workflows.


### 9.6 Supabase Auth baseline

A separate aggregate-only SELECT returned:

- `auth.users`: 0 rows
- `auth.identities`: 0 rows
- `auth.sessions`: 0 rows

No Auth user, identity, or session records were read. This confirms that the current production application accounts are not represented in Supabase Auth at the time of this check. The legacy application account collection remains in `app_storage`; the normalized `public.users` table has one row, while the aggregate `app_storage` collection inventory records nine application users. Do not assume these are directly mappable without a controlled ID/role/site reconciliation.

**Migration consequence:** enabling a Supabase Auth-only login path now would not authenticate the existing application users. Account provisioning, secure activation/reset, stable ID mapping, role/site mapping, and a staged compatibility bridge are prerequisites. No Auth account was created or modified.


### 9.7 Current app_storage collection and attachment-key inventory

A follow-up SELECT-only query inspected only each row's key, JSON type, array length, stored byte size, and update timestamp. No JSON payload, user record, credential, or image data was selected.

The 56 rows are composed of:

| Key group | Keys | Aggregate stored bytes |
|---|---:|---:|
| Application collection keys | 11 | 76,662 |
| Invoice image keys (`invimg-*`) | 42 | 8,386,658 |
| Spare-part image keys (`spimg-*`) | 3 | 682,861 |
| **Total** | **56** | **9,146,181** |

The 11 collection keys and current JSON array lengths are:

| Collection | Array items |
|---|---:|
| `activitylog` | 109 |
| `equipment` | 967 |
| `invoices` | 51 |
| `pmplans` | 212 |
| `purchaserequests` | 24 |
| `roles` | 4 |
| `sites` | 17 |
| `spareparts` | 97 |
| `transfers` | 5 |
| `users` | 9 |
| `workorders` | 30 |

All 56 values are JSON arrays at this inspection time; each image key contains one array item. The application collection keys account for 11 rows, while the remaining 45 rows are separately keyed image payloads. Aggregate stored bytes are PostgreSQL column-size measurements, not exported file sizes.

**Important preservation consequence:** the absence of Supabase Storage buckets/objects does not mean attachments are absent. The live application has at least 45 separately keyed image records in `app_storage`, with approximately 9.07 MB of aggregate PostgreSQL value storage across those image-key rows. Any backup, clone, migration, or future Storage transition must preserve both collection rows and every dynamic image key, and must verify exact key/count/byte parity without exposing payloads. Do not migrate or delete these rows as part of the current audit.

The timestamps show ongoing production writes: `activitylog`, `invoices`, and `spareparts` were updated on 2026-12-06; image keys include updates through 2026-12-03. These timestamps are point-in-time evidence only and can change.

### 9.8 Safety and next design constraint

This was an aggregate-only SELECT review. No writes, locks, exports, payload reads, migrations, or deployment actions were performed.

Before any future data migration, design a concurrency-safe snapshot/delta or transactional cutover method. A one-time export of whole JSON arrays is insufficient because production writes may continue during extraction and can be overwritten by a stale full-array save. The isolated validation must include dynamic image keys and byte-for-byte or cryptographic payload parity, while keeping the production app online. No production migration is authorized by this finding.


### 9.9 Browser authentication and collection-loading code trace

A read-only source inspection of the current branch's deployed browser bundle (`maintenance-site/app.js`) traced the login and startup flow:

1. On application startup, the browser issues parallel GET requests for all 12 allowlisted collections, including `users`, before the login screen is shown.
2. The login component compares the entered username and password directly against `users` records in browser memory (`username === input` and `password === input`). This is client-side authentication, not a trusted server authentication boundary.
3. The complete users collection is therefore delivered to an unauthenticated browser as part of normal startup. The code's users management UI also includes a password field in its user form definition.
4. The Netlify data function does not validate a session or JWT and accepts GET/POST for every allowlisted key. It forwards the request using a publishable key. Its allowlist limits key names but does not establish who is making the request or what site/operation they may access.
5. The browser save helper performs a read-before-write comparison for ordinary saves, then POSTs the entire array. This is a best-effort stale-state guard, not an atomic compare-and-swap: two clients can both read the same version, both pass the comparison, and the later full-array POST can overwrite the earlier write. The special bypass flag skips the pre-write comparison for selected flows.
6. The browser's post-write verification compares array length, not a server-side version token or full persisted content. Equal-length but different content is not detected by that check.

**Classification:** confirmed critical architectural defects in the inspected branch code; this is not evidence that a particular account or record has been accessed by an attacker. The code trace did not make live unauthenticated requests or retrieve user/password payloads.

**Immediate implication:** the previous branch hardening (removing the hardcoded fallback account and validating allowed storage keys) is only a narrow containment improvement. It does not make the application authenticated or site-isolated. Do not describe the current branch as a completed security fix and do not deploy it as such.

### 9.10 Required compatibility-bridge sequencing

The safest next implementation step is not a UI-only login change or a direct Supabase Auth cutover. Build a separately testable server-side bridge that can:

- authenticate a user before returning any application collection;
- return a minimal safe user profile, never the full user/password collection;
- derive role and site assignments from trusted server-side records, not request parameters;
- enforce per-operation and per-site authorization before reads and writes;
- preserve legacy IDs and existing data while account mapping is reconciled;
- introduce versioned/atomic mutation semantics (or record-level operations) so concurrent clients cannot overwrite an entire stale collection;
- keep a narrowly controlled, temporary compatibility path for existing sessions/workflows during isolated testing.

The current normalized `users` table has one row and Supabase Auth has zero users at the last production check, so neither is ready to replace the nine legacy application users without an explicit reconciliation and account-activation plan. No account data was read for this code trace.

### 9.11 Code-review safety and scope

This was a read-only GitHub source inspection. No application code was changed in this section, and no production endpoint was called. The next code changes should be limited to isolated bridge prototypes and tests on this branch, with no production credentials, live data, merge, or deployment. The existing production browser application must remain untouched until a separately approved rollout plan exists.


## Fresh revalidation — 2026-12-06

A further read-only Supabase check confirms the production project is active, the live operational data remains in 56 `app_storage` array rows (11 collections +45 image keys), and the normalized operational tables remain empty. Current counts remain 967 equipment items, 212 PM plans, 30 work orders, 97 spare parts, 51 invoices, 24 purchase requests, 17 sites, 9 app users, and 5 transfers. Supabase Auth users, identities, and sessions remain 0.

Security Advisor again reports 14 critical public-table RLS-disabled findings. Catalog inspection confirms RLS and FORCE RLS are false for all 14 tables, and `anon` plus `authenticated` each have seven privileges (SELECT/INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER) on every table.

Security Advisor now explicitly warns that `public.rls_auto_enable()` is callable by `anon` and `authenticated` through the PostgREST RPC route. Read-only catalog inspection confirms it is a `SECURITY DEFINER` event-trigger function, owned by postgres, fixed search_path `pg_catalog`, with EXECUTE granted to PUBLIC, anon, authenticated, service_role, and postgres. The active `ensure_rls` event trigger calls it on DDL command end for CREATE TABLE / CREATE TABLE AS / SELECT INTO. The function enables RLS on new public tables but does not create policies and does not retroactively enable RLS on existing tables.

No direct RPC invocation was attempted; successful invocation/exploitability is not established by the warning alone. Do not invoke the function, alter the event trigger, or change ACLs without a separately approved and tested plan. No production writes, DDL, GRANT/REVOKE, RLS change, or account change occurred.


### Qualification on RPC invocation

The production server is PostgreSQL 17. PostgreSQL's official documentation explains that the special return type `event_trigger` marks a function to be invoked as an event trigger: https://www.postgresql.org/docs/17/event-trigger-definition.html#EVENT-TRIGGER-DEFINITION. Therefore, the Advisor's RPC-route warning and the broad EXECUTE ACL establish a privilege-review issue, but do not by themselves prove that an ordinary PostgREST RPC call can successfully execute this event-trigger function. No invocation was attempted. Successful direct RPC execution remains unverified and must not be tested against production.
