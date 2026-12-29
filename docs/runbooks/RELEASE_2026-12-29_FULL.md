# RELEASE 2026-12-29 — single comprehensive release (PREPARED, NOT DEPLOYED, NOTHING COMMITTED)

Base: `b4d9299` (== production branch `release/production-2026-12-10`, Netlify deploy `6b1aab513d8415f0c01fccb5`). Everything below is in the working tree only.

## A. What is in the release (nothing from earlier phases is excluded)
| Area | Files (published tree = `maintenance-site/`) |
|---|---|
| Server-side auth, warehouse/stock workflow, workshops, components, push, owner dashboard, weekly backup, RLS Phase B | already in base `b4d9299`; kept (the 93 tests of the base suite pass unchanged on the new code) |
| Phase 1/2: role policy, work-order close action, server-owned closing fields, financial redaction (technician/supervisor) | `lib/role-policy.js` (new), `lib/financial-policy.js` (new), `lib/legacy-guard.js`, `lib/handlers.js` |
| Phase 3: monotonic CAS stamp, op_id idempotency, A-prime debits (`stockissues` writeoff/reversal), credit-only ledger, `stockmeta` (archive/delete/rev), `partial` writes | `lib/storage.js`, `lib/stock-guard.js`, `lib/handlers.js`, `lib/owner-stats.js` |
| Hardening (this round): canonical no-op compare, durable item-op markers + self-heal, archive-vs-request cancel, owner stock-integrity warning, `SUPABASE_SERVICE_KEY_V2` | `lib/stock-guard.js`, `lib/handlers.js`, `lib/owner-stats.js`, `lib/config.js` |
| Browser bundle (built from `frontend-candidate/src`, byte-identical rebuild of the base proven) | `app.js` |
| Tooling (not shipped to the site) | `scripts/restore-backup.js`, `server-auth-candidate/tools/audit-negative-balances.cjs`, `.github/workflows/server-tests.yml`, `docs/runbooks/**` |
| Tests | `server-auth-candidate/test/**` (incl. pinned copy of the OLD published server in `test/fixtures/old-published-server`), `frontend-candidate/tests/**` |
Not changed: `index.html`, `sw.js` (network-first, so the new bundle is picked up at once), `_headers`, `manifest`, icons, `netlify.toml`, `MAINTENANCE_SYSTEM_MASTER.md`, `deploy-test/` (test site content, not synced — decide separately).

## B. Verified preservation
* Base build: `git archive HEAD` -> build == `maintenance-site/app.js` (sha256 f4e25ca8...), so the only bundle differences are the intended source edits.
* Base server tests (93, from HEAD) pass unchanged on the new code; shipped functions are byte-identical to the tested candidate (`diff -r`).
* The same full suite passes when run against the shipped tree (re-run at the end of this round, see the final report).

## C. Order of work AFTER your explicit approval (do not run before)
0. Preconditions in section F.
1. Manual backup: GitHub -> Actions -> "Weekly backup" -> Run workflow. Download the artifact, decrypt locally with the passphrase, run `node server-auth-candidate/tools/audit-negative-balances.cjs` on a rows->object conversion (read-only) and keep the file. Do NOT proceed if the export fails.
2. `git checkout -b release/full-2026-12-29` (from main at b4d9299).
3. `git add` ONLY these paths (never `-A`): `maintenance-site server-auth-candidate frontend-candidate scripts docs .github/workflows/server-tests.yml` then `git status` and `git diff --cached --stat`; scan: `git diff --cached | grep -Ei "service_role|eyJ[A-Za-z0-9_-]{20,}|sb_secret|BEGIN (RSA|PRIVATE)"` must be empty.
4. `git commit` (message: "release: full 2026-12-29 (phases 1-3, hardening)"), with the attribution lines required by the session.
5. `git push -u origin release/full-2026-12-29`; the new workflow runs the server suite on the PR. Open a PR to `main`; wait for green.
   WARNING: a Netlify deploy preview of this branch uses the site's environment variables (the production service key unless scoped). Do not log in to a preview with real accounts until the key scoping check (F5) is done.
6. Merge (fast-forward or squash, as you prefer) to the branch Netlify publishes for production; confirm in Netlify which branch that is.
7. Netlify builds; record the new deploy id. Smoke (read-only): login as owner, owner dashboard loads and shows no "سلامة المخزون" warning, stock page loads, an old browser tab still works for reading.
8. One controlled functional check by you with a real storekeeper (a small receipt then reverse it with the new reversal) — only if you want it; no automatic write to production data is done by me.
9. Only after 7 is stable and with your approval: fence (section D).
10. Run the audit tool again on a fresh backup after one working day.

## D. Closing the old-server negative-write hole (each needs your approval)
* Service-key fence (no SQL): set `SUPABASE_SERVICE_KEY_V2` = new key in Netlify and in the `BACKUP_SUPABASE_SERVICE_KEY` GitHub secret; redeploy; verify; THEN revoke the old key in Supabase and leave `SUPABASE_SERVICE_KEY` pointing at the revoked value. See `PHASE3_FENCE_AND_REAL_CAS_2026-12-28.md` (corrected).
* Optional DB trigger: `sql-proposed/negative_ledger_guard.up.sql` / `.down.sql` (tested on a local throwaway PostgreSQL only).
* Rotate `SESSION_SECRET` only if you accept that every user must log in again (tokens last 8 h anyway); it does not affect the fence.

## E. Rollback that keeps new data
* Code only: Netlify -> Deploys -> publish `6b1aab513d8415f0c01fccb5` (and, if the fence was applied, point `SUPABASE_SERVICE_KEY` at a valid key first). Data is NOT touched: new records (`stockmeta`, write-offs, `ops`, `item_ops`, `rev`) stay and the old server keeps working on top of them (test: "CODE ROLLBACK keeps all data written by the new version").
* While the old code is live, negative ledger writes are possible again: run the audit tool after the rollback.
* Never restore a backup over current data. `scripts/restore-backup.js` refuses a non-empty target and has `--only-missing` (inserts absent keys only, never updates/deletes). It is for a lost/empty database only.
* Remove the trigger with `negative_ledger_guard.down.sql` if it was installed.

## F. Preconditions still open (blocking)
1. Your approval of this release and of the order in C.
2. Real CAS test on `maintenance-test` (`test/lab/real-cas.cjs`): the project is currently INACTIVE (paused) and the sandbox has no network route / no test key. Needs: your decision to resume the test project, running the script from your machine with the TEST key, and approval to add `zz_cas_lab_*` rows. Until it passes, the zero-row response shape of PostgREST is an assumption (code expects 200 + `[]`).
3. Fence approval (D).
4. Check of the real negative balances on the fresh backup (C1).
5. Netlify branch/preview key scoping.
6. Decision on `deploy-test/` and on the CI workflow.
