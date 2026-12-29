# Phase 3 — version fence, real CAS test, separation checklist (prepared 2026-12-28; NOTHING here has been applied)

## 1. Version fence against the OLD published server writing a negative quantity
The old server accepts `type:"adjust"` with a negative `qty` and never checks the balance (`maintenance-site/.../stock-guard.js` lines 81-83).
Layers, strongest first:
1. **Service-key fence with the deployment (no SQL, needs approval).** CORRECTION of an earlier statement: rotating the key under the SAME variable name does
   not fence anything, because an old function version reads the same variable and would simply use the new key. The working design: the new code reads
   `SUPABASE_SERVICE_KEY_V2` (implemented in `config.js`, tested; falls back to `SUPABASE_SERVICE_KEY` only when V2 is absent). After the new deployment is live and
   verified, the OLD key is revoked/rotated in Supabase and `SUPABASE_SERVICE_KEY` is left pointing at the revoked key; any old or rolled-back function version
   then fails with 401 instead of writing. Users, sessions (`SESSION_SECRET` is separate) and data are untouched. The weekly-backup secret
   (`BACKUP_SUPABASE_SERVICE_KEY`) must be updated to the new key at the same time. Cost: an emergency code rollback also needs `SUPABASE_SERVICE_KEY` repointed
   to a valid key (a deliberate act). Not done: needs the owner's approval.
2. **Database trigger (needs SQL approval).** `sql-proposed/negative_ledger_guard.up.sql` / `.down.sql`. Rejects a write to `stockledger` that introduces a
   negative line (by `move_id`) that the stored value did not already contain. Legacy negative lines remain valid; other keys are untouched.
   Tested ONLY on a throwaway local PostgreSQL (pg-lab T5): old positive write OK, old negative write refused, new server unaffected, legacy line kept,
   CAS still has one winner, rollback script restores the previous behaviour.
   Known side effect: an INSERT of a brand-new `stockledger` row that contains a legacy negative line is also refused, so restoring a backup into an empty
   table requires running the `.down.sql` first. Never restore an old backup over current data (standing rule).
3. **Detection.** `tools/audit-negative-balances.cjs` (read-only, input = JSON from a decrypted backup, output = ids and numbers only) after every deploy.
4. **Netlify branch/preview deploys** must not hold the production service key (scope check outstanding).

## 2. Real PostgREST CAS test (maintenance-test only)
Script: `server-auth-candidate/test/lab/real-cas.cjs`. Cases C1-C7 (single-row success, zero rows, 20 parallel PATCH x30 rounds, storage.put parallel,
resend with an old token, insert race, anon refused). `--selftest` runs the identical cases against the local PostgreSQL shim (8/8 passed).
Real mode needs `CAS_TEST_PROJECT_REF=fjmjvehivjcodevqhihe`, `CAS_HOST=fjmjvehivjcodevqhihe.supabase.co`, `CAS_SERVICE_KEY` (the TEST project's key, set by the
owner in his own shell; never pasted in chat), optional `CAS_ANON_KEY`. It refuses any other host and the production ref. It only ADDS rows whose key starts with
`zz_cas_lab_<run>_`; it updates/deletes no other row and deletes nothing. Adding those rows is still a data change in the test project -> needs approval.
Things the run must answer: the exact status/body for a zero-row PATCH (the code assumes 200 + `[]`; any other shape makes `put()` throw `storage_write_failed`),
and that a token read back with `+00:00` and microseconds is matched after URL-encoding.

## 3. Proving maintenance-test is separate from production
1. Project refs differ: test `fjmjvehivjcodevqhihe`, production `ccypshhswmzsyevprzyt`; the test project is not a branch of production.
2. Key fingerprints (first 8 hex of SHA-256 of each service key) differ; keys are never printed.
3. Netlify: the test site (`maintenance-test-auth-2026`) has `SUPABASE_URL` = the test project and `MAINTENANCE_ENV=test`; the production site points to production.
4. No webhook / pg_net / cron / edge function / foreign data wrapper in the test project references the production ref or URL.
5. Test data is synthetic (no real user names, workshops or balances); row counts differ from production.
6. The script itself hard-fails on any host except the test project.

## 4. Existing negative balances (read-only)
Run `tools/audit-negative-balances.cjs` on a locally decrypted weekly backup (or on a read-only export the owner approves). Compare `updated_at` of every key before/after
to prove nothing changed. If anything is found, correction is by NEW additive records (reversal/receipt through the A' design) only, after separate approval.

## 5. Rollback
Code is uncommitted, so nothing to undo remotely. After a future deploy: redeploy the published version `6b1aab513d8415f0c01fccb5` (and restore the old service key
only if layer 1 was used, accepting the old server's hazard knowingly). Trigger rollback = `sql-proposed/negative_ledger_guard.down.sql`.
