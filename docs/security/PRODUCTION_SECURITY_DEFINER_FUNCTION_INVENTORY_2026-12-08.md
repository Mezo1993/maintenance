# Production SECURITY DEFINER Function Inventory — 2026-12-08

## Scope
- Production project ccypshhswmzsyevprzyt.
- Read-only pg_proc catalog inspection and effective EXECUTE privilege checks.
- No function was invoked; no function body, secret, or application row was read; no grants or schema objects were changed.

## Inventory
Security-definer functions found outside pg_catalog/information_schema:
- pgbouncer.get_auth(p_usename text): SECURITY DEFINER; anon/authenticated EXECUTE false; owner supabase_admin; fixed empty search_path setting.
- public.rls_auto_enable(): SECURITY DEFINER; anon EXECUTE true; authenticated EXECUTE true; owner postgres; search_path=pg_catalog; return type event_trigger; registered as an event trigger.
- storage.protect_active_lifecycle_states(): SECURITY DEFINER; anon/authenticated EXECUTE false; owner supabase_storage_admin; search_path=pg_catalog.
- storage.reconcile_lifecycle_state(target_bucket_id text, policy_changed boolean): SECURITY DEFINER; anon/authenticated EXECUTE false; owner supabase_storage_admin; search_path=pg_catalog.
- storage.wake_lifecycle_state(): SECURITY DEFINER; anon/authenticated EXECUTE false; owner supabase_storage_admin; search_path=pg_catalog.
- vault.create_secret(new_secret text, new_name text, new_description text, new_key_id uuid): SECURITY DEFINER; anon/authenticated EXECUTE false; owner supabase_admin; fixed empty search_path setting.
- vault.update_secret(secret_id uuid, new_secret text, new_name text, new_description text, new_key_id uuid): SECURITY DEFINER; anon/authenticated EXECUTE false; owner supabase_admin; fixed empty search_path setting.

## Counts by schema
- auth: 4 functions, 0 SECURITY DEFINER.
- extensions: 55 functions, 0 SECURITY DEFINER.
- graphql_public: 1 function, 0 SECURITY DEFINER.
- pgbouncer: 1 function, 1 SECURITY DEFINER, 0 executable by anon/authenticated.
- public: 1 function, 1 SECURITY DEFINER, 1 executable by anon/authenticated.
- realtime: 19 functions, 0 SECURITY DEFINER.
- storage: 24 functions, 3 SECURITY DEFINER, 0 executable by anon/authenticated.
- vault: 5 functions, 2 SECURITY DEFINER, 0 executable by anon/authenticated.

## Interpretation
- public.rls_auto_enable remains the only SECURITY DEFINER function in this inventory for which anon/authenticated have EXECUTE.
- Its return type is event_trigger and it is registered as an event trigger. PostgreSQL event-trigger functions are not ordinary callable SQL/RPC functions. No REST/RPC invocation was attempted; ordinary RPC reachability is not established by EXECUTE privilege alone.
- Supabase Security Advisor's generic warning remains a reason to review the grant configuration, but this audit does not claim the function can be invoked through PostgREST.
- Managed Storage/Vault/PgBouncer functions had no anon/authenticated EXECUTE privilege in the effective checks. Their definitions were not modified.
- search_path settings were observed, not changed. The public function uses pg_catalog; managed functions use their own configured settings.

## Remediation boundary
Do not revoke EXECUTE or alter this event trigger as a quick fix without checking its DDL-trigger purpose and migration behavior. Any privilege or function change requires explicit approval, verified recoverable backup, test-environment validation, and a rollback plan.

## Change status
Read-only inventory. No production changes and no function invocations.