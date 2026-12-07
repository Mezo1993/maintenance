# GitHub Branch Protection and CI Guardrail Review — 2026-12-07

## Scope

Read-only review of GitHub Actions workflow metadata/content, main branch metadata, repository rulesets, Actions artifacts, and current remediation PR state. No repository settings or code were changed by this review.

## Confirmed findings

### 1. Main branch protection is disabled

GitHub branch metadata for `main` reports:
- `protected: false`
- `protection.enabled: false`
- required status-check enforcement is `off`
- no required status-check contexts are configured

The repository rulesets endpoint returned an empty list.

**Classification:** Confirmed repository governance gap. GitHub currently does not enforce branch protection or required CI status checks for `main` through the inspected branch-protection/ruleset mechanisms.

**Risk:** A direct push or merge may bypass required review and CI gates if the user's repository permissions allow it. This inspection does not establish that any unauthorized push or merge occurred.

**Recommendation (not applied):** Before production code changes are considered releasable, agree on a protection policy requiring pull requests, at least one independent approval where practical, dismissal of stale approvals after new commits, and required passing CI checks. Keep emergency/admin bypass restricted and documented. Validate the policy against the actual contributor workflow before enabling it.

### 2. Actions workflow is enabled but narrowly scoped

- Workflow: `.github/workflows/data-function-tests.yml`
- GitHub workflow ID: `442907065`
- State: `active`
- It runs for selected path changes on PRs and pushes to the remediation branch.
- Documentation directories `docs/status/**`, `docs/audits/**`, and `docs/architecture/**` are not included in its path filters.
- A documentation-only commit under those paths will not trigger this workflow.
- Jobs run Node 24, syntax-check `maintenance-site/app.js`, and run `node --test maintenance-site/test/*.test.js`.
- It does not build the frontend, run browser/E2E tests, prove live Supabase Auth integration, create a deploy artifact, or deploy.

### 3. No Actions artifacts found

The repository Actions artifacts listing returned zero artifacts. This is consistent with the inspected workflow not publishing a build/deployment artifact; it does not prove anything about Netlify's own deploy artifact store.

### 4. Remediation PR remains unmerged

At review time PR #1 remained open, Draft, and not merged. The remediation branch is not the production `main` branch. No merge or deployment was performed.

## Classification and decision boundary

- Confirmed defect/gap: main branch protection and required checks are disabled.
- Confirmed limitation: CI workflow is not a frontend build, E2E, live integration, or deployment pipeline.
- Unknown: whether Netlify has independent deploy approvals, branch restrictions, or deploy protections.
- Not established: any unauthorized repository change or production compromise.

## Proposed safe next steps

1. Decide a GitHub branch protection policy and explicitly approve enabling it.
2. Add a separate lightweight documentation validation workflow (Markdown/link/reference checks) if desired, without expanding runtime tests to every docs edit.
3. Design actual build and integration test gates only after frontend source/build provenance and an isolated legacy-compatible test environment are established.
4. Obtain Netlify read-only access to inspect independent production deploy controls and artifact provenance.

## Change record

Read-only review. No GitHub settings, workflow files, source code, Supabase configuration/data, Netlify settings, deployment, or PR merge was changed.
