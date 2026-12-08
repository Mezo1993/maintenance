# Supabase Non-Public Schema View and Privilege Exposure Review — 2026-12-08

## Scope
- Production project ccypshhswmzsyevprzyt.
- Read-only catalog, schema-usage, and privilege metadata queries.
- No view rows, query statistics, Vault secrets, or application data were read.
- No API calls, schema changes, or permission changes were performed.

## Findings
1. No views or materialized views were found in public or storage schemas.
2. The extensions schema contains two views: pg_stat_statements and pg_stat_statements_info.
3. anon and authenticated both have USAGE on extensions, and anon has SELECT on both views.
4. The vault schema contains a decrypted_secrets view, but anon and authenticated do not have USAGE on vault and anon does not have SELECT on that view.
5. The database session did not expose pgrst.db_schemas or pgrst.db_extra_search_path values (both returned null). The actual Supabase Data API exposed-schema configuration was therefore not verified.

## Assessment
- No public-schema view that bypasses RLS was identified in this snapshot.
- The extensions views have database-level grants to anon, but whether they are reachable through the Supabase Data API depends on the configured exposed schemas. That configuration was not available to this read-only SQL session, so API exposure is unconfirmed.
- Do not infer that pg_stat_statements data is publicly reachable from schema grants alone.
- Vault decrypted_secrets is not granted to anon through the checked schema/table privileges; no secret values were accessed.

## Recommended follow-up
1. Verify the Data API exposed-schema allowlist in the Supabase dashboard before treating extensions as API-accessible.
2. If extensions is not intentionally exposed, retain it outside the exposed schema list and review whether anon/authenticated need USAGE/SELECT at all.
3. Keep vault outside exposed schemas and preserve its restrictive grants.

## Change status
Read-only metadata review. No production data, schema, functions, policies, grants, secrets, or deployments were changed.