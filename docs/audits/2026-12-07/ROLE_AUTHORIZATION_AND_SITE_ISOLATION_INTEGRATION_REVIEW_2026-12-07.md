# Role authorization and branch/site isolation integration review — 2026-12-07

## Scope and evidence

Read-only revalidation of the remediation branch:
- `maintenance-site/netlify/functions/data.js` (blob `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`)
- `maintenance-site/netlify/functions/lib/auth-boundary.js` (blob `810e493e9fcf9832ce8bb2191d90021101db652a`)
- `maintenance-site/netlify/functions/lib/authorization-policy.js` (blob `69ce22ebf20e7774c4dcbd6c7ce7d08b903359f1`)
- `maintenance-site/app.js` (blob `72a7cabe725e9f655039fb8e670748b1e2c273a8`)
- `maintenance-site/test/authorization-policy.test.js` (blob `0e9086b012516036e481e25a7ff90fe6d519a44e`)
- Existing production role catalogue and user/site reconciliation reports.

This is a source-level review of the remediation branch, not a live deployment test. No production SQL or business row values were queried in this review.

## Executive finding

**Confirmed critical integration gap:** the live-style Netlify collection handler remains unauthenticated and collection-scoped. It does not call the design-stage authentication or authorization helpers. Therefore, the existence and passing unit tests of those helpers do not provide effective API authorization or branch/site isolation.

This is not evidence that an attacker has exploited the issue. It is a confirmed missing control in the inspected source.

## Confirmed findings

### 1. Handler does not enforce authenticated identity or role/site scope

- `data.js` handles GET and POST for the 12 allowlisted collections and per-record invoice/spare-part image keys.
- GET returns the complete JSON value for a collection key.
- POST accepts an array and upserts the collection value.
- The handler does not verify a Supabase Auth bearer token, resolve a trusted application principal, or check role, site membership, record ownership/assignment, or action-level authorization.
- CORS is wildcard and the allowed request headers list only `Content-Type`; `Authorization` is not listed.
- No server-side record filtering, expected-version compare-and-swap, or idempotency contract is implemented.

### 2. Authentication and authorization helpers are design-stage only

- `auth-boundary.js` requires injected token verification and trusted principal resolution and validates an approved role and site ID array.
- `authorization-policy.js` defines the six approved role names and an action-oriented policy prototype.
- Neither helper is imported or called by `data.js`.
- The frontend bundle does not establish that the browser sends a bearer token to this handler; earlier source review confirmed its GET/POST calls omit Authorization.
- The helper contract is not yet an operational security boundary.

### 3. Unit tests prove policy helper behavior only

- Tests cover role labels, selected role/action outcomes, technician assignment constraints, exclusive global admin/security actions, complete resource-site matching, and fail-closed missing site scope.
- Tests call the pure `authorize()` function with synthetic in-memory actor/resource objects.
- They do not exercise the Netlify handler, Supabase Auth verification, principal lookup, actual legacy record adapters, database RLS, or deployed Netlify runtime.
- Passing tests must not be reported as proof that the application currently enforces these permissions.

### 4. Six-role vocabulary and current production data are not aligned

Approved roles:
1. مدير النظام
2. مدير الصيانة
3. مهندس الصيانة
4. مشرف الصيانة
5. الفني
6. مسؤول الصيانة

Previously verified production aggregates showed four legacy role labels: `أدمن`, `فني`, `مسؤول صيانة`, and `مهندس الصيانة`. The approved roles مدير النظام and مشرف الصيانة are absent from that legacy catalogue. The browser's legacy role map recognizes five labels and does not include مشرف الصيانة. The helper's six-role vocabulary cannot safely be applied to legacy values without an explicit, reviewed mapping.

No account or role mapping is inferred or changed in this review.

### 5. User/site membership values require reconciliation

The previous aggregate-only production review found:
- 3 of 9 user site assignments match canonical site IDs.
- 5 match a site display name only.
- 1 matches neither a canonical ID nor a site display name.
- Two users' display-name-only assignments are ambiguous because the display name occurs for more than one site.

These values cannot be converted by fuzzy matching or automatic display-name substitution. Operational access must fail closed until each mapping is verified without changing the original stored value prematurely.

### 6. The current policy is a prototype, not an approved final permission matrix

The helper provides a useful action-based starting point, including technician assignment checks and global system-administration actions. However:
- It does not yet map every current UI operation and API collection/record operation to an approved action.
- Resource site IDs and technician assignment are caller-supplied function arguments; a future handler must derive them from trusted database records, never accept them from request JSON.
- The full business decision matrix for read/create/update/delete/approve and company/branch/site scope still needs owner review.
- A single generic collection GET/POST endpoint cannot safely enforce record-level permissions without introducing narrower validated commands and trusted record resolution.

## Risk classification

| Finding | Classification | Operational impact |
|---|---|---|
| No Auth verification or principal resolution in handler | Confirmed defect | Requests are not bound to an authenticated application identity |
| No role/action enforcement in handler | Confirmed defect | UI restrictions do not protect API operations |
| No server-side site filtering | Confirmed defect | Collection-level data may cross intended site boundaries |
| Legacy role vocabulary mismatch | Confirmed compatibility/security risk | Incorrect grants/denials if mapped implicitly |
| Noncanonical/ambiguous user site values | Confirmed data-mapping issue | Safe site scoping cannot be inferred for all users |
| Helper tests do not cover integration | Confirmed test-scope limitation | Green unit tests may be mistaken for production security |
| Actual deployed handler parity | Unverified | Must compare deployment artifact/config before release |

## Required safe remediation sequence

1. Preserve the existing live collection model and all record IDs/unknown fields; do not rewrite or normalize data as a prerequisite.
2. Recover/prove the frontend source and reproducible build before changing browser login or request code.
3. Define and approve the six-role action matrix for every resource and operation, including company/branch/site scope and approval boundaries.
4. Reconcile each existing account's legacy role and site assignment individually using a documented, reversible mapping; retain original values and provenance.
5. Establish an isolated environment that matches the current legacy `app_storage` shape and uses synthetic fixtures. The existing normalized empty test project is not a drop-in staging copy.
6. Implement verified Supabase Auth token checking and trusted Auth-subject-to-existing-user resolution on the server.
7. Implement server-derived record/site/assignment scope and narrow operation endpoints; do not trust role, user ID, site IDs, or assignment claims from request payloads.
8. Add concurrency protection and idempotency for writes, and preserve multi-collection business operations through transactional server-side commands where feasible.
9. Add handler-level integration tests, cross-site negative tests, all-six-role tests, and browser tests against the isolated environment.
10. Verify backup restoration and rollback, then seek separate explicit approval before any production account, schema, RLS, GRANT/REVOKE, Netlify, deployment, or migration changes.

## Changes made

Documentation only. No runtime code, SQL, schema, RLS, grants, users, roles, site assignments, Auth identities, production data, Netlify settings, merge, or deployment changes.
