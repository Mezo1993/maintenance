# SECURITY DEFINER event-trigger revalidation — 2026-12-07

## Scope and safety

Read-only catalog inspection of `public.rls_auto_enable()` and its event trigger in production project `ccypshhswmzsyevprzyt`.

No function invocation, DDL, SQL writes, privilege changes, RLS changes, or deployment was performed.

## Confirmed function metadata

- Schema/name: `public.rls_auto_enable()`
- Argument list: empty
- Return type: `event_trigger`
- Language: PL/pgSQL
- `SECURITY DEFINER`: true
- Owner: `postgres`
- Function setting: `search_path=pg_catalog`
- ACL includes EXECUTE for `PUBLIC`, `anon`, `authenticated`, and `service_role`.

## Confirmed event-trigger metadata

- Event trigger name: `ensure_rls`
- Event: `ddl_command_end`
- Enabled state: origin/enabled
- Tags: `CREATE TABLE`, `CREATE TABLE AS`, `SELECT INTO`
- Handler: `public.rls_auto_enable()`

The inspected function definition iterates over DDL commands and attempts to enable RLS on newly created ordinary/partitioned tables in schema `public`. It does not create policies and is not a retroactive repair of existing tables.

## Risk interpretation

**Confirmed:** this is a privileged SECURITY DEFINER event-trigger function with broad EXECUTE ACL entries, and it is attached to an enabled DDL event trigger.

**Not established by this inspection:** a callable PostgREST RPC path, direct invocation by `anon` or `authenticated`, or a practical exploit. Its special `event_trigger` return type and event-trigger registration are material context; the EXECUTE ACL alone must not be presented as proof of an externally invocable endpoint.

The pinned `search_path` is a positive hardening property. The function's actual event-trigger behavior and privilege surface still warrant careful review.

## Safe next steps

- Do not call the function or create test DDL in production.
- In an isolated project, establish whether the API layer exposes this special-return-type function and whether ordinary SQL invocation is rejected by PostgreSQL.
- Review whether the EXECUTE ACL should be narrowed as part of a separately approved privilege-hardening change.
- Preserve the event trigger's intended future-table protection only if it remains part of the approved database design.
- Do not alter the function, trigger, ACL, or production schema without explicit approval and a tested rollback.

## Evidence boundary

All observations are from PostgreSQL catalog metadata and the stored function definition, read-only on 2026-12-07. No invocation test was performed.
