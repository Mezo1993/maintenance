# Status delta — authorization/site-isolation acceptance test plan (2026-12-07)

## Completed

Added:
- `docs/testing/2026-12-07/AUTHORIZATION_AND_SITE_ISOLATION_ACCEPTANCE_TEST_PLAN_2026-12-07.md`

The plan defines synthetic test fixtures and 36 site-resolution scenarios, role/action positive and negative tests, technician assignment tests, administrator global-action tests, and future isolated API integration tests.

## Newly identified helper-design defects

The test design exposed three concrete gaps in the current reference helpers:

1. Transfer scope resolution validates source/destination IDs and asset existence but does not confirm the asset's current site equals the declared source site. Add this check before the resolver is used by any API.
2. Purchase request and spare-part scope resolution does not validate all requester, part, stock-location, supplier, and work-order relationships.
3. Technician assignment checks cover only a hard-coded subset of actions. Every technician command needs an explicit assignment-bound/site-bound classification.

Also recorded the missing global read-only oversight permission for the system administrator and the lack of a dedicated self-profile action.

These findings concern design-stage helper modules, not proven live exploit paths; the helpers are not wired into the current handler.

## Actions not taken

No test code was added or executed. No production data, schema, RLS, grants, Auth users, roles, memberships, Netlify settings, deployment, or merge was changed.

## Test evidence boundary

Latest previously verified code CI remains run `47756860300` (132 passed, 0 failed, 0 skipped) on code commit `9ca5e00b041b2c56c1d7c2af38dbd10ce540251d`. New document is not a test run and does not expand that result.

Production remains **NOT READY** for merge/deployment. PR #1 remains Draft.
