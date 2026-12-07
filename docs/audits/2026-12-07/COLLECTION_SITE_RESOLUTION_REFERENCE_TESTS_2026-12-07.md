# Collection site-resolution reference tests — 2026-12-07

## Scope

Added a pure design-stage resolver at:
- `maintenance-site/netlify/functions/lib/site-resolution.js`
- `maintenance-site/test/site-resolution.test.js`

This helper is **not imported by, or connected to, the live Netlify data handler**. It has no network access and performs no database reads/writes. It accepts relationship maps and canonical site IDs from a future trusted server-side caller.

## Contract covered

The resolver returns one of:
- `single_site`: one canonical site ID resolved.
- `multi_site`: transfer requiring authorization across source and destination.
- `global_restricted`: sites catalogue and activity log require separate global permissions.
- `unresolved`: missing, unknown, malformed, or dangling relationship.
- `conflict`: linked resource site differs from the record/header site.

Collection behavior:
- Equipment requires an exact canonical site ID.
- Work orders, PM plans, purchase requests, spare parts, and readings resolve through trusted equipment first; if no equipment link exists, they require a valid direct site ID. Conflicting direct and linked site values are rejected.
- Accessories require a valid direct site; optional equipment association must agree.
- Invoices require a valid header site and every equipment ID in `equipment_ids` must exist and belong to that same site.
- Transfers require valid source and destination IDs plus a resolvable equipment or accessory. Both endpoints are returned for authorization; the helper intentionally does not infer transfer lifecycle state or compare a historical source with the asset's current location.
- Users require an exact canonical site ID; legacy display-name mapping is not performed.
- Sites and activity log are treated as restricted global resources, not ordinary operational rows.
- Unknown collections and malformed contexts fail closed.

## Tests and CI

GitHub Actions push run:
- Run ID: `47756171151`
- Job: `data-function`
- Result: success
- Test summary: **124 passed, 0 failed**
- `node --check maintenance-site/app.js`: passed.

The tests cover canonical IDs, missing/dangling equipment, linked-site conflicts, accessory consistency, invoice equipment association, transfer endpoints and multi-site scope, global-restricted collections, and malformed/unknown contexts.

## Important limitations

- These are pure unit tests with synthetic data; they do not prove production Auth, Netlify handler authorization, Supabase RLS, or record-level API enforcement.
- The helper assumes its relationship maps and valid site IDs are loaded from trusted persisted data. If a caller constructs these maps from request JSON, the security boundary is defeated.
- It does not authorize roles/actions. The existing `authorization-policy.js` must be called separately using the trusted actor and every site returned by this resolver.
- It does not solve unresolved production data: 10 purchase requests, 45 spare-part records, 25 invoice headers, 6 user site assignments, 2 transfer source sites, and 109 activity-log rows require separate reconciliation/policy treatment.
- Transfer source/destination lifecycle history is incomplete in the current data; do not treat the helper's multi-site result as proof that a transfer is valid or complete.

## Safety decision

The helper remains disconnected from runtime. PR #1 remains Draft. No production data, schema, RLS, grants, Auth users, site memberships, Netlify settings, merge, or deployment changed.
