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
