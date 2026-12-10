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


## Features added 2026-12-10 (candidate, test site only)
- Role «أمين المستودع» (rank-1 in legacy parity; cannot write work orders/equipment). Parts-issue workflow: request -> engineer approval ->
  storekeeper issue (stock decremented only by the issue record itself) -> return/close. Collections: `stockitems`, `stockledger` (append-only),
  `stockissues`, `notifications` (server-generated), `pushsubs` (server-only). Nothing is ever deleted; no negative stock.
- In-app notification bell (120 s polling, only while the page is visible) and installable PWA (`manifest.webmanifest`, `sw.js`; data requests are never cached).
- Phone/PC push via Web Push, no dependencies (verified against the RFC 8291 test vector). Optional env: `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY` (Secret), `VAPID_SUBJECT`. Generate with `node server-auth-candidate/scripts/generate-vapid.js` on your own machine; use a different pair per site.
  iPhone requires the app to be installed to the Home Screen first (iOS 16.4+).
- WhatsApp: deferred (needs an official provider account).
- No existing data is modified: new keys only; `app_storage` rows for existing collections are untouched.

## Workshops (2026-12-10, candidate, test site only)
- Warehouse per workshop (الميكانيكا / العمرات / التبريد): `stockitems.warehouse` (immutable once set), requests carry one warehouse, a storekeeper whose user record has
  `workshop` set can only touch that warehouse (unset = all). Users get an optional `workshop` field (also used for «العمرات» staff).
- Engines / gearboxes: collection `components` (identity = kind + serial, unique across ALL sites, normalised). Append-only history built by the server (actor/time never
  taken from the client). States: في الورشة -> جاهز -> مركّب -> (received back) ...; مستبعد is final and needs a reason. One engine and one gearbox per machine.
  Part swaps between two components are recorded on both. Overhaul work orders are separate WOs (`type: عمرة`, `component_id`, `workshop`) per machine.
  Staff whose `workshop` is «العمرات» see/handle components from all sites; owning sites still see where their unit is. Read-only `equipmentindex` (id/name/type/site/status) for the picker.
- Tests: server 238 total (components 5, workflow 7, push 4); UI e2e: stock 15, components 13, login/integration 15.

## Owner dashboard and weekly backup

- «لوحة المالك» tab (مدير النظام only) reads the virtual key `ownerstats` (read-only, never returns record contents or credentials).
- Weekly backup: `.github/workflows/weekly-backup.yml` (Fridays 03:00 UTC, also manual "Run workflow").
  Repository secrets the OWNER must create himself (never paste them in chat): `BACKUP_SUPABASE_URL`, `BACKUP_SUPABASE_SERVICE_KEY`, `BACKUP_PASSPHRASE` (long random; keep a copy outside GitHub — without it the backup cannot be opened).
- The repository is public: the export is encrypted on the runner and only the `.enc` artifact (90 days) is kept. Never commit exports.
- Restore: `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in backup-DATE.json.enc -out backup.json` then re-insert rows into `app_storage` (planned with the owner; never overwrite production without approval).
