# Deployment Boundary and Production API Activity Revalidation — 2026-12-07

## Scope and safety

Read-only revalidation of the current GitHub remediation branch, the production Supabase project, available project logs, CI workflow triggers, and integration availability. No production rows or credentials were queried. No SQL writes, schema changes, grants, RLS policies, Auth changes, Netlify settings, merge, or deployment were performed.

## Confirmed current state

### GitHub branch and pull request

- Repository: `Mezo1993/maintenance`.
- Branch: `maintenance/security-remediation-2026-12-06`.
- Branch head at inspection: `44e13b6b39508abccab3c0293a789eb3c3a4d43e`.
- PR #1 targets `main`, is open, Draft, and not merged; 134 changed files were reported.
- The latest head commit message is `docs: update status with prioritized security plan`; its only changed file is `docs/status/PROJECT_REMEDIATION_STATUS_2026-12-07.md`.

### GitHub Actions

- The branch contains one workflow: `.github/workflows/data-function-tests.yml`.
- It runs on `pull_request` and pushes to the remediation branch only when at least one configured path changes.
- The configured path filters cover selected runtime/test files and selected root-level legacy design documents. They do **not** include `docs/status/**`, `docs/audits/**`, or `docs/architecture/**`.
- The current head commit changes only `docs/status/PROJECT_REMEDIATION_STATUS_2026-12-07.md`, which is outside the workflow path filters. Therefore a missing run for this documentation-only commit is expected and is not evidence of a failed CI run.
- Direct workflow-run lookups for the exact head SHA returned no runs for either `pull_request` or `push`.
- The workflow itself only runs `node --check maintenance-site/app.js` and `node --test maintenance-site/test/*.test.js`. It does not build the frontend, run browser integration tests, verify Supabase Auth/API integration, produce a deploy artifact, or deploy.

### Supabase production project

- Project `ccypshhswmzsyevprzyt` is currently `ACTIVE_HEALTHY` on PostgreSQL 17.6.1.166.
- The current Security Issues check completed and reports 14 critical `rls_disabled_in_public` findings, one for each public table.
- No policy, grant, RLS, schema, function, or data change was made. Do not attempt a blanket RLS or grant change without table-specific policies, isolated integration tests, rollback preparation, and explicit approval.

### Production API activity — aggregate logs only

- The unified Supabase log query (default last-24-hour window) returned 1,376 `edge_logs`, 140 `postgrest_logs`, 72 `pgbouncer_logs`, and 17 `postgres_logs`.
- Aggregating edge gateway logs by request path, method, and response status returned 1,376 requests to `GET /rest/v1/app_storage` with HTTP 200.
- This is evidence that the Supabase Data API endpoint was actively receiving successful GET requests during the queried log window.
- The aggregate does **not** identify the caller, prove whether requests were anonymous or authenticated, identify the deployed frontend/Netlify function version, or prove unauthorized access. No IP addresses, request IDs, user identities, row contents, or credentials were retrieved.
- No `function_edge_logs` source appeared in the returned source summary for this log window. This is not evidence about Netlify function logs; Supabase's log stream does not establish Netlify deployment history.

## Netlify deployment verification boundary

- No connected Netlify integration/action was available in this session. Plugin discovery for Netlify did not return a Netlify connector.
- Repository files and GitHub Actions status cannot prove the live Netlify site’s production branch, base directory, build command, deploy contexts, environment-variable configuration, deployed commit, or deployed function/frontend artifact.
- No Netlify production setting or deployment was inspected or changed. Exact production artifact provenance remains **unverified**.

## Risk interpretation

1. **Confirmed current exposure condition:** Supabase reports 14 public tables without RLS.
2. **Confirmed live activity:** successful GET traffic to `/rest/v1/app_storage` exists in the last-24-hour aggregate.
3. **Not established:** caller identity, anonymous-vs-authenticated status, exploitation, data extraction, or which Netlify deployment generated the traffic.
4. **Confirmed CI limitation:** documentation-only updates under `docs/status/**` do not match the workflow path filters and therefore do not trigger this workflow.
5. **Release blocker:** PR #1 remains Draft and must not be merged or deployed as a complete security remediation.

## Next safe actions

1. Obtain read-only access to the correct Netlify team/site and verify production deploy metadata plus function artifact identity.
2. Correlate a known, controlled application request with Netlify function logs and Supabase request metadata without exposing user data.
3. Review whether documentation paths should trigger a lightweight documentation/markdown validation workflow; keep runtime CI separate.
4. Continue backup/restore proof and legacy-compatible isolated testing before any production security change.

## Change record

This report is documentation only. No application code, production data, SQL, Auth, role/site membership, RLS/grants, Netlify settings, deployment, merge, or CI workflow was changed.


## Additional Netlify evidence from GitHub Checks (latest remediation head)

A later read-only inspection of GitHub check-runs for the current remediation head `317721fc171be05edf785131e077f4bfa46942bc` found three checks posted by the Netlify GitHub App for project `spontaneous-buttercream-cd05d2` and deploy identifier `6b165c14d867759351c81cdd`:

- Redirect rules — completed, conclusion `neutral`, output title `Deploy canceled`.
- Header rules — completed, conclusion `neutral`, output title `Deploy canceled`.
- Pages changed — completed, conclusion `neutral`, output title `Deploy canceled`.

All three checks point to the same Netlify deploy detail URL:
`https://app.netlify.com/projects/spontaneous-buttercream-cd05d2/deploys/6b165c14d867759351c81cdd`.

Interpretation:
- This is direct GitHub check evidence that the Netlify-associated deploy for this commit was canceled; it is not a successful deployment.
- The checks are neutral/canceled, not a failed application test. They do not explain why the deploy was canceled.
- Attempting to open the Netlify deploy detail page through the available public web reader returned an access error. No Netlify connector was available, so deploy logs, cancellation actor/reason, production-vs-preview context, and deployed artifact remain unverified.
- Do not retry or trigger a deployment until the existing Netlify deploy log and cancellation reason are reviewed.

This evidence supersedes the earlier statement that no Netlify-related evidence was visible: GitHub does expose Netlify App check metadata, but not the private deploy details/logs.
