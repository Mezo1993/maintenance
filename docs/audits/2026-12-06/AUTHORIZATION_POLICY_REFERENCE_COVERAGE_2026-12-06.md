# Authorization policy reference coverage review — 2026-12-06

## Scope

Static review of:
- `maintenance-site/netlify/functions/lib/authorization-policy.js`
- `maintenance-site/test/authorization-policy.test.js`

Branch: `maintenance/security-remediation-2026-12-06`

No live API calls, user records, production database, or credentials were accessed.

## Coverage result

The `ACTION` constant contains 61 action identifiers. A static cross-check found:
- All 61 action identifiers are included in at least one role's `ROLE_ACTIONS` set.
- All 61 action identifiers are referenced at least once in the policy test file.
- The six exact approved Arabic role names are represented and have a test asserting their exact values.
- The technician-specific assignment guard includes work-order read/execute/update, wait recording, technical completion, PM execution, transfer evidence, and spare-part use.
- The spare-part-use assignment guard has explicit allow/deny tests for assigned technician, another technician, missing assignment, and cross-site scope.
- Unknown roles/actions and malformed actor context have fail-closed tests.
- Global system-administration actions are tested separately from site-scoped operational reads.

## Important limitation

This is **reference/test presence coverage**, not a complete truth-table proof:
- A test mentioning an action does not prove every role/action combination is correct.
- The tests do not yet exhaustively enumerate every action against all six roles and all relevant site/assignment conditions.
- The helper remains disconnected from the live Netlify data handler.
- Actor identity, role, site membership, work-order assignment, and resource scope must come from trusted server-side lookups; the helper itself cannot establish their authenticity.

## Release consequence

The policy helper is useful as a design reference and unit-tested decision function, but it is not production enforcement. Before integration, generate a complete approved role/action matrix from the signed-off business rules, test every role/action pair and relevant context, and wire it only after verified identity and trusted resource lookups exist in an isolated environment.

No production schema, RLS, grants, accounts, data, deployment, or PR merge was changed.
