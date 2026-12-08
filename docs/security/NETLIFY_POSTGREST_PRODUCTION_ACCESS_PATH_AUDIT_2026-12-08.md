# Netlify–PostgREST Production Access Path Audit
Date: 2026-12-08
Scope: read-only review of repository source on `main`, the safe-containment branch handler, and current production Supabase security findings. No live endpoint requests, writes, SQL DDL, grants, or deployments were performed.

## Executive result

**Confirmed code-level weakness:** the current `main` browser application calls `/.netlify/functions/data` directly for collection reads and writes. The browser sends no Authorization header or user/session credential. The Netlify function forwards a Supabase publishable key and accepts caller-supplied collection keys and whole-array values. It does not authenticate a caller or authorize a role, company, branch, or site scope.

This is a confirmed missing control in the inspected source, not proof of successful exploitation or proof that the currently deployed Netlify site is using this exact commit.

## Evidence inspected

- `maintenance-site/app.js` on main, SHA `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`.
  - Browser GET: `fetch(`${yo}?key=...`, {cache:"no-store"})`.
  - Browser POST: `fetch(yo,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key,value})})`.
  - No Authorization header or browser session credential is attached to either request.
- `maintenance-site/netlify/functions/data.js` on main, SHA `24b75e0fc5a4a455b907b8d4f3900f0a6a06a479`.
  - CORS origin is `*`.
  - GET accepts any nonempty key and reads `app_storage`.
  - POST accepts a key and array and upserts the complete value for that key.
  - No caller authentication, role check, site-scope check, payload byte cap, or per-record schema validation.
  - Errors from Supabase and outer exceptions may be returned to the caller.
- `maintenance-site/netlify.toml` on main contains only functions and publish-directory configuration; this file alone does not establish the actual Netlify dashboard environment or deployed headers.
- Safe-containment branch `maintenance/safe-containment-2026-12-08`, handler SHA `d1f580c1d72c1835a202f90df6096392be64bc65`.
  - Adds environment/project-ref validation, collection/image-key allowlisting, malformed JSON handling, and sanitized upstream errors.
  - Still has wildcard CORS and no caller authentication, role authorization, branch/site scope enforcement, payload size cap, record schema validation, or atomic concurrency control.
  - It remains a code branch; no evidence here establishes that it is deployed.
- Production Supabase Security Issues were freshly read on 2026-12-08:
  - 14 critical `rls_disabled_in_public` findings.
  - One affected SECURITY DEFINER function is flagged for anon execution and the same function is separately flagged for authenticated execution.
  - Function: `public.rls_auto_enable()`.
  - The linter reports the RPC route as executable. Earlier catalog review found it is an event-trigger function; no HTTP/RPC probe was performed, so actual invocation behavior remains unverified.

## Important distinction: database API exposure settings

A read-only query of PostgreSQL settings for `pgrst.db_schemas`, `pgrst.db_anon_role`, `pgrst.openapi_mode`, and `pgrst.db_extra_search_path` returned NULL for each setting. This does **not** establish that the Data API is disabled or that `public` is not exposed; managed PostgREST settings may not be readable through these SQL settings. The Supabase linter independently identifies all 14 public tables as exposed-schema RLS findings. Exact dashboard Data API exposure settings and current deployed API behavior remain unverified.

## Role architecture observations

Catalog metadata confirms:
- `anon` and `authenticated` are non-login roles and do not have BYPASSRLS.
- `service_role` has BYPASSRLS and must never be placed in browser code.
- `authenticator` is a login role and is a member of anon, authenticated, and service_role.
- `postgres` has BYPASSRLS and broad administrative memberships.
These role attributes do not supply application-level authorization by themselves.

## Risk classification

### Confirmed
1. Browser requests to Netlify carry no authenticated user identity.
2. Netlify function does not authenticate or authorize callers.
3. The production handler's collection GET accepts arbitrary keys.
4. The production handler's POST can replace a complete collection by key.
5. Wildcard CORS is configured in both inspected handlers.
6. Production Supabase currently reports 14 critical RLS-disabled tables and two warning checks for anon/authenticated execution of one SECURITY DEFINER function.

### Not established
1. Whether the current Netlify production deployment exactly matches repository main.
2. Actual Netlify environment-variable values, branch deploy settings, deploy context, redirect rules, and dashboard-added headers.
3. Actual Data API exposed-schema dashboard configuration.
4. Whether any unauthorized party has accessed or modified production data.
5. Whether the event-trigger SECURITY DEFINER function can actually be invoked through RPC.

## Safe remediation direction (design only; no changes made)

1. Establish deployed provenance first: deployed commit, Netlify site/context, function bundle version, environment variable names (never values), redirects and response headers.
2. Design real user authentication and server-side session verification before permitting collection access.
3. Define authorization using the six approved roles and company/branch/site scope; enforce it in a trusted server/database layer, not only the UI.
4. Replace arbitrary collection key access with explicit per-resource operations and validated schemas.
5. Replace whole-array writes with record-level, concurrency-safe operations and explicit conflict handling; preserve legacy records throughout transition.
6. Plan RLS policies from the verified access matrix and test them on an isolated synthetic environment. The existing test project contains production-matching data and must not be treated as synthetic.
7. Review the SECURITY DEFINER event-trigger function and its grants with a safe test strategy before any production change.
8. Add request-size limits, rate limits, restrictive CORS where applicable, sanitized errors, and audit trails tied to authenticated server-verified identities.

## Change and production safety status

- No production data changed.
- No SQL writes, DDL, migrations, GRANT/REVOKE, or RLS changes.
- No API probing or write tests against production.
- No Netlify deployment, Git merge, or PR merge.
- No secrets or service-role keys included in this report.
