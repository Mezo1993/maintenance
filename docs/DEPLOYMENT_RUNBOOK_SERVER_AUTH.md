# Server-auth deployment runbook (CANDIDATE – nothing here is deployed)

Branch: `maintenance/server-auth-candidate-2026-12-09` (derived from `maintenance/security-remediation-2026-12-06`).
Not merged, not deployed. `maintenance-site/app.js` and `maintenance-site/netlify/functions/data.js` are untouched.

## Contents
- `server-auth-candidate/` – `auth.js` + `data.js` functions, libs, 13 tests (`node --test server-auth-candidate/test/*.test.js`).
- `frontend-candidate/` – reconstructed UI source + fixes, build script, UI/integration test harness (Playwright, synthetic data).
- `docs/audits/2026-12-09/` – patch vs reconstructed source and test results.

## Environment variables (Netlify, set by the owner – never in chat/git)
`MAINTENANCE_ENV` (test|production), `SUPABASE_URL` (must match the env's project ref), `SUPABASE_SERVICE_KEY`, `SESSION_SECRET` (>=32 chars), `ALLOWED_ORIGIN`.
Config is rejected if the environment and project ref disagree.

## Order (requires owner approval at each step)
1. Deploy to the **test** site/project first (`maintenance-test`), set env, run storage test with a real service key, smoke-test UI.
2. Production: set env -> deploy functions + candidate bundle -> owner smoke test (login, small edit).
3. Only then Phase B: enable RLS + revoke `anon`/`authenticated` on all 14 public tables (script prepared separately).
4. Remove the static root `data.js` (publishable key) from publishing.

## Rollback
Redeploy the previous Netlify deploy (instant rollback in Netlify UI). Data is unchanged by the app deploy; Phase B rollback = re-grant `anon` privileges / disable RLS.

## Open items
- Owner must pick the account to become مدير الصيانة (deletion is restricted to that role).
- Storage layer untested against real PostgREST (no service key available to me).
- Existing branch tests that assert the old `data.js` remain valid because that file is untouched.

## Test site (created 2026-12-09)
Netlify project `maintenance-test-auth-2026`, branch `maintenance/server-auth-candidate-2026-12-09`, root `netlify.toml`
publishes `deploy-test/` (candidate bundle + index.html) with functions from `server-auth-candidate/netlify/functions`.
`deploy-test/app.js` is the built candidate bundle (sha256 prefix 70ab37080f669d77). Owner sets env vars in the Netlify UI.
