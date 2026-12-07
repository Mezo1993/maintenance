# Controlled Authentication Migration Architecture — 2026-12-07

## Status
Design and read-only verification only. This document does not authorize or perform database, Auth, Netlify, production, merge, or deployment changes.

## Current evidence refreshed
- Production Supabase project `ccypshhswmzsyevprzyt`: `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.166.
- Test Supabase project `fjmjvehivjcodevqhihe`: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.002.
- Test project currently has 14 public tables, all 14 report RLS enabled, and all 14 report zero rows.
- Test schema has normalized relational tables including `users(username, password_hash, role_id, site_id, is_active)`, `roles`, `sites`, and normalized equipment/work-order/inventory entities. This differs from the production legacy `app_storage` JSON-collection model and contains no representative live data. It is therefore not yet a drop-in end-to-end staging copy.
- No test Auth users or test data were created.
- Current branch frontend still loads all 12 operational collections before presenting login and compares username/password locally against the loaded users array.
- Current Netlify data handler still has no session verification or server-side authorization. The pure helper modules are not wired into the handler.

## Authentication design decision (proposed; not implemented)

### 1. Keep the user-facing login contract
The login screen may continue to accept the existing username and password, avoiding an unnecessary retraining change. The browser must stop loading the users collection and must never receive password hashes, legacy password fields, or the username-to-email directory.

### 2. Private username-to-Auth identity resolution
Recommended logical mapping (not yet a selected physical schema):
- normalized username (unique)
- existing legacy application user ID (unique)
- Supabase Auth user UUID (unique)
- verified company email address (unique)
- mapping status / activation metadata
- created/updated audit metadata

This mapping must live in a server-only configuration or a non-exposed private data store. It must not be stored in a public collection, browser bundle, user-editable Auth metadata, Git, or logs. The physical storage choice requires a separate review:
- A private schema/table is more maintainable and centrally auditable, but requires approved schema work, secret server-side access, RLS/grant review, and a backup/rollback plan.
- Netlify environment variables avoid a schema migration but become operationally difficult to manage as the employee population changes; they still require secret handling and a controlled update process.

Do not use `user_metadata` as an authorization source. Do not trust browser-provided email, role, application user ID, or site membership.

### 3. Login flow
1. Browser sends only username and password to a dedicated login endpoint over HTTPS.
2. Server normalizes username and resolves the private mapping.
3. Server submits the mapped verified email and supplied password to Supabase Auth's password grant using the project's publishable key. This does not require placing a service-role key in the browser.
4. Return only the Auth session material needed by the client; never return the mapped email or mapping record.
5. Unknown username and wrong password return the same public error shape. Add bounded input validation, rate limiting, abuse controls, and redacted logs.
6. A successful login does not yet grant operational data access; the data API independently verifies the session and resolves the trusted application principal.

Supabase's current password-based Auth guide (updated 2026-12-03) documents email/password sign-in using `signInWithPassword()`. For this architecture, the server may use the equivalent Auth password-token endpoint; implementation must be checked against the current Supabase API documentation and the deployed project configuration.

### 4. Authenticated API contract
Every protected request:
- Requires a well-formed Bearer access token.
- Verifies it against Supabase Auth (e.g. trusted `auth.getUser(token)` call); never decode JWT payload locally and treat it as identity.
- Resolves the verified Auth UUID to one active legacy application user and trusted role/site assignments.
- Checks permission for the requested action and collection, then checks record/site scope.
- Derives actor identity from the verified mapping; rejects conflicting identity fields in request JSON.
- Uses explicit approved application origins for CORS and allows Authorization only for those origins.
- Returns no-store responses and generic errors without leaking token, email, password, mapping, or internal authorization detail.

The browser must not load any operational collection before a valid session exists. The API must not return the complete users collection to ordinary users. User-account administration should use narrowly scoped server operations rather than exposing the users collection as a generic array.

### 5. Two owner accounts
The owner's system-administrator and maintenance-engineer accounts must have:
- two distinct verified company email addresses;
- two distinct Supabase Auth UUIDs;
- two distinct existing application user IDs;
- independent role and site scope;
- separate audit attribution and sessions.

No automatic privilege inheritance, account linking, shared session, or email disclosure is permitted. The owner has approved the separate-email decision but has not supplied/approved actual mailbox addresses or authorized account creation.

### 6. Multi-site authorization
The six approved role names remain exactly:
- مدير النظام
- مدير الصيانة
- مهندس الصيانة
- مشرف الصيانة
- الفني
- مسؤول الصيانة

Role is not a substitute for site scope. Each request needs both:
1. action permission for the role; and
2. a valid scope decision for the target record(s).

Resources with ambiguous/missing site ownership (including historical transfers and global activity logs) must fail closed or be handled through separately approved explicit global permissions. Do not auto-map unresolved legacy users or site labels. Cross-site transfers require a deliberate source-and-destination permission model, not a single-site shortcut.

### 7. Legacy compatibility and data safety
- Keep legacy collection IDs and record fields unchanged during the first authentication rollout.
- Do not rewrite all collections into normalized tables as part of the login fix.
- Preserve read compatibility until new authenticated API parity is demonstrated.
- Introduce concurrency/version checks and idempotency in a separate, independently tested change. Authentication must not be combined with a broad rewrite of the save model.
- Invoice metadata, image uploads, spare-part records, and transfer lifecycle operations need explicit multi-step consistency design.
- No cleanup/deletion of legacy credentials or orphaned files until a verified migration and retention decision exists.

## Test and release gates (all required)
1. **Source gate:** readable source (not only minified bundle), pinned dependencies/lockfile, handler contract, route inventory, and deployment build command identified.
2. **Identity gate:** synthetic mappings cover all six roles, inactive accounts, unknown usernames, duplicate mapping prevention, owner two-account isolation, and generic login errors.
3. **API gate:** missing/expired/revoked token, malformed bearer, resolver failure, role escalation, forged userId/role/siteIds, unauthorized collection, cross-site read/write, global audit read, and transfer from/to site tests.
4. **Startup gate:** unauthenticated browser makes zero requests for users/equipment/work orders/other operational collections; successful session triggers only permitted data loading.
5. **Compatibility gate:** all existing workflows and record formats verified against a sanitized snapshot or isolated synthetic fixtures; no production write tests.
6. **Concurrency gate:** stale writes, simultaneous writes, retries, duplicate requests, and partial invoice/image/transfer failures are tested separately.
7. **Deployment gate:** deployed Netlify artifact SHA matches reviewed source; preview/staging deployment validated; rollback package and backup restore readiness confirmed.
8. **Production approval gate:** explicit owner approval for each required schema, Auth, secret, RLS/grant, Netlify, merge, and deployment change.

## Blocking decisions / unknowns
- Actual company email addresses and mailbox verification process are not yet supplied/approved.
- Physical mapping storage (private schema/table vs managed Netlify secret configuration) is not selected.
- Current deployed Netlify artifact and environment configuration are not matched to the branch.
- Test project schema is not a representative copy of the production legacy app_storage model.
- No end-to-end Auth/API staging test has been executed.

## Conclusion
Proceed next with source/deployment inventory and an isolated synthetic test harness design. Do not implement the production login cutover yet. The current test project is healthy but empty and structurally different; it needs an approved staging strategy before it can validate compatibility. No database, Auth, user, role, membership, RLS, grant, Netlify, merge, or deployment changes were made for this review.


## Relationship to existing approved design references
This document consolidates, rather than replaces, the existing branch design references:
- `AUTH_IDENTITY_AND_SITE_MEMBERSHIP_SCHEMA_DESIGN.md` remains the detailed conceptual identity/membership schema and role-scope reference. Its one-to-one Auth UUID ↔ legacy business user ID mapping is the canonical identity invariant.
- `AUTH_ACCOUNT_RECONCILIATION_TEMPLATE.md` remains the intentionally blank nine-account reconciliation register. Do not fill it with production account details in Git.
- `BROWSER_UI_SOURCE_RECOVERY_AND_BUILD_GATE.md` remains the frontend source recovery/reproducible-build gate. Historical JSX is a reference candidate only, not a verified replacement for the shipped bundle.
- `NETLIFY_DEPLOYMENT_PATH_AND_API_BOUNDARY_AUDIT.md` remains the Netlify configuration and endpoint boundary reference.

The username-to-email lookup needed to preserve the current username login UX is a separate private login index/lookup concern. It must resolve only after a verified account reconciliation and must not change the canonical one-to-one Auth UUID ↔ legacy user ID mapping. Whether email is stored in that private lookup or resolved by a server-side Auth administration lookup remains an implementation choice; no physical schema is selected by this design.
