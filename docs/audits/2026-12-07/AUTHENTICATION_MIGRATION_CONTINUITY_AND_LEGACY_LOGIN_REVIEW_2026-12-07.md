# Authentication migration continuity and legacy login dependency review — 2026-12-07

## Scope and evidence
Read-only source and design review of branch `maintenance/security-remediation-2026-12-06`, including:
- `maintenance-site/app.js` (current compiled browser bundle, 314,841 characters at review)
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/netlify/functions/lib/auth-boundary.js`
- `maintenance-site/test/auth-boundary.test.js`
- `docs/architecture/2026-12-07/CONTROLLED_AUTHENTICATION_MIGRATION_PLAN_2026-12-07.md`
- `docs/architecture/2026-12-07/VERIFIED_COMPANY_EMAIL_IDENTITY_BINDING_DECISION_2026-12-07.md`

No production credential values, email addresses, or user-specific records were read. No code, database, Auth, Netlify, or deployment changes were made.

## Confirmed current login dependencies
1. The compiled browser bundle's login component searches the in-memory `users` array using exact `username` and `password` equality, then passes the matched user object to the app login callback.
2. Application startup concurrently requests all 12 collections before login, including `users`, equipment, work orders, PM plans, purchasing, transfers, sites, spare parts, activity log, invoices, accessories, and readings.
3. The user-management table definition exposes `username`, `password`, full name, role label, and site field in its editable field configuration. A separate export sanitizer removes known credential-related keys, but this does not protect the normal collection response or login path.
4. The current data function returns the complete requested collection and does not visibly validate a bearer session. The browser's current collection calls omit Authorization.
5. The function allowlist includes `users`; therefore removing anonymous access to the users collection without first replacing the current login path would break the existing login flow.
6. `auth-boundary.js` is explicitly design-stage and not wired into `data.js`. Its verifier and principal resolver are injected dependencies, not a configured Supabase Auth integration.
7. The auth-boundary tests use synthetic identities and mocked verifier/resolver functions. They test helper behavior, not real Supabase sessions, actual principal storage, browser login, or the live Netlify handler.
8. The migration plan already requires a private username-to-verified-email resolver, stable legacy user IDs, staged compatibility, and no credential export. This review confirms those are hard dependencies, not optional refinements.

## Critical migration continuity risks
- **Split authentication:** creating Auth users before switching browser and API paths leaves the legacy local comparison active; Auth accounts would not by themselves protect application data.
- **Premature users-read restriction:** revoking the existing users collection read before the new login resolver and account recovery path are deployed would prevent employees from signing in.
- **Pre-login data exposure:** the browser requests operational collections before any login decision. Hiding the UI after load does not provide confidentiality.
- **Credential field lifecycle:** the normal user collection and user-edit form include a password field. Sanitizing one export path is insufficient; every API response, edit, log, and administrative flow must be inventoried and tested.
- **Session continuity is unproven:** this review found no `localStorage` or `sessionStorage` references in the current bundle. No verified Auth session persistence, refresh, revocation, logout, or session-expiry integration is present in the inspected source path. This is a source-level observation, not proof about external browser state or deployed code.
- **No verified source/build recovery:** the current app is minified and the repository lacks the verified readable source/build pipeline needed for a safe login UI migration. Do not hand-edit the bundle.
- **Test environment mismatch:** the isolated Supabase project is an empty normalized relational schema, not a populated legacy `app_storage` staging clone. It cannot yet prove this migration end to end.

## Required safe sequencing
1. Recover the true frontend source and reproducible build before changing login UI.
2. Establish a private, owner-approved account reconciliation process using verified company mailboxes; actual email mappings must remain outside Git.
3. Implement and test a server-side username resolver against synthetic users only. Responses must be generic and must not reveal whether a username exists.
4. Implement a separate authenticated API route that verifies Supabase access tokens with the trusted Auth service and resolves the existing application user ID, role, active state, and site scope server-side.
5. Move browser startup behind successful session establishment; prove unauthenticated startup makes zero operational collection requests.
6. Remove credential fields from all general API responses and ordinary user-edit/export paths; provide a narrow privileged account-administration path if required.
7. Test login, refresh, expiry, revocation, logout, disabled accounts, recovery, duplicate mapping, all six roles, site boundaries, owner two-account separation, and every existing business workflow using synthetic legacy-compatible fixtures.
8. Only after compatibility evidence, backup/restore verification, pilot approval, and explicit owner authorization should production users be migrated in small batches and legacy access be retired.

## Release blockers reaffirmed
- No production Auth identities or mappings exist; no account changes are authorized.
- Actual employee/company mailbox ownership and approval authority are not reconciled.
- No compatible populated staging environment or live Auth/API E2E test exists.
- Exact deployed Netlify/browser artifact is not matched to this branch.
- Backup and restore readiness remains unverified.
- Production RLS/grants changes remain unsafe until the replacement login/API path is proven.

## Classification
- **Confirmed defect:** browser-side credential comparison against a pre-login client-loaded users collection.
- **Confirmed defect:** current generic data handler is not connected to the auth boundary and does not enforce authenticated access.
- **Confirmed design gap:** session lifecycle and end-to-end authentication migration have not been implemented or verified.
- **Operational risk:** prematurely restricting users or app_storage access would interrupt employee login and live operations.
- **Not established:** exact deployed artifact behavior, actual credential encoding, successful external exploitation, or the existence/absence of external browser session mechanisms.

## Change and safety statement
Documentation-only review. No credentials or employee email addresses were read/exported. No production rows were modified. No Auth users, passwords, roles, site memberships, SQL, RLS, grants, Netlify settings, merges, or deployments were changed.
