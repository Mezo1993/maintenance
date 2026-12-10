# Employee account lifecycle and administration source review — 2026-12-07

## Scope
Read-only inspection of the current branch's compiled browser bundle `maintenance-site/app.js`. No credential values or production user records were accessed. No runtime, database, Auth, role, site, Netlify, or deployment changes were made.

## Confirmed source observations
1. The login component locates a user by comparing the entered username and password to the in-memory user collection. The inspected predicate does not check an active/disabled account flag.
2. The user administration screen uses the generic collection editor with `canEdit: true`. Its editable fields include `username`, `password`, `full_name`, `role_name`, and `site_id`.
3. The inspected user form does not define an explicit `is_active` / account-status field. This is a UI/source observation only; it does not establish that no such attribute exists in every stored legacy record.
4. No dedicated password-change or password-reset flow was identified in the inspected bundle. Password is exposed as a field in the generic user editor.
5. The top-bar logout action calls the local React state setter with a null user. No Auth signOut/revocation/session invalidation call is present in that inspected action.
6. No `localStorage` or `sessionStorage` token/session persistence references were found in the inspected bundle. This does not rule out browser-managed cookies or behavior in a different deployed artifact.
7. The UI's role vocabulary and admin checks are still legacy-specific. The current bundle derives role rank from four labels and uses that rank for UI behavior. This is not the approved six-role server-side authorization model.

## Implications and risks
- A future authenticated design must enforce active/disabled status on the server for every request, not only hide a user in the UI.
- Account administration must be separated from ordinary user profile editing. Passwords must never be returned by the general collection API or stored in ordinary app user records as authentication secrets.
- Password changes/resets must be delegated to the trusted Auth provider; administrative actions should trigger provider-side revocation/session policy as appropriate and create an auditable event without recording secrets.
- Logout must revoke or terminate the Auth session according to the provider's supported semantics, clear client state, and ensure protected API requests fail afterward.
- Role and site membership changes must be controlled server-side, audited, and effective on subsequent requests. Do not trust cached role/site values embedded in a browser user object.
- Existing user records and IDs must remain intact during transition. A new identity mapping must be one-to-one and independently verified; never use a mass reset or infer mailbox mappings.

## Safe target account lifecycle contract
1. **Provision:** administrator-approved invitation to a verified company mailbox; create one Auth identity and bind it privately to one stable legacy application user ID.
2. **Activate:** account becomes usable only after verified invitation/ownership and server-side active-state approval.
3. **Authenticate:** generic login failure responses; server verifies Auth session and resolves trusted user, role, and site scope.
4. **Authorize:** every API command checks current active status, role, action, record, and site scope server-side.
5. **Change password:** user-driven secure Auth flow; never read or write password fields through the legacy users collection.
6. **Disable:** server-side inactive state plus provider-side session/token revocation policy; preserve all operational records and identity mappings.
7. **Logout:** provider sign-out/session termination, local state clearing, then verify protected API access is denied.
8. **Recover:** verified company-mailbox recovery with rate limiting, audit event, and no disclosure of account existence.
9. **Audit:** record actor, target application user ID, action, timestamp, outcome, and correlation ID; never log passwords, access tokens, recovery codes, or private email mappings.

## Classification
- **Confirmed source defect:** local login does not check an account-active flag in its matching predicate.
- **Confirmed source design gap:** password is part of the generic user administration form; no dedicated Auth password lifecycle was identified.
- **Confirmed source design gap:** logout clears local user state only; no central session termination is invoked in the inspected action.
- **Confirmed compatibility constraint:** current UI role checks use legacy role labels, not the approved six-role policy.
- **Unverified:** whether any records contain an active-state attribute; exact behavior of the deployed artifact; any external cookie/session behavior.

## Change statement
Documentation-only. No application user, password, Auth identity, role, site membership, database object, RLS/grant, Netlify setting, merge, or deployment was changed.
