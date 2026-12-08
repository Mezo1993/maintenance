# User administration role-scope and privilege-boundary review — 2026-12-08

## Classification
Confirmed frontend authorization gap. No unauthorized action was executed and no evidence of exploitation was found.

## Source evidence
- Current inspected main source: `maintenance-site/app.js`, SHA `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`.
- Role map: technician 0, maintenance coordinator 1, maintenance engineer 2, maintenance manager 3, admin 4.
- The page is rendered under `O==="users" && zu`, where `zu=W` and `W=Tu>=3`. Thus maintenance managers and admins can open it.
- The shared CRUD invocation sets `canEdit:true`.
- Its view filter is `s=>Ao||ho(s)<4`: admins can see all users; non-admin managers see every user whose role level is below 4.
- User form fields include username, password, full name, role name, and site.
- Role choices are technician, maintenance coordinator, maintenance engineer, maintenance manager, plus admin only when `Ao||!fv`; `fv` means at least one existing user has role `أدمن`. In the observed production snapshot, one admin exists, so a maintenance manager is not offered the admin role in the dropdown.
- Generic CRUD supports creating, editing, and deleting visible users and writes the full users collection. Its server endpoint has no authenticated identity/role/site authorization (documented separately as P0).

## Finding
The maintenance manager role can access user administration and create/edit/delete users below the admin level. It can edit usernames, passwords, names, roles up to maintenance manager, and site assignments. The UI hides existing admin accounts from a maintenance manager and, when an admin exists, does not offer the admin role in the role selector. Therefore this review does **not** establish a direct UI path for a maintenance manager to promote an account to admin under the observed data condition.

Nevertheless, the current frontend grants a maintenance operations role broad user-lifecycle powers that should be explicitly assigned and limited according to the approved six-role matrix. It also permits changing site assignment and credentials for other users, without a dedicated approval or audit workflow.

## Risks
- A maintenance manager can create or modify other non-admin accounts, including role and site assignments.
- A compromised maintenance-manager session could alter multiple user records through the generic UI.
- The frontend restrictions are not security boundaries because the unauthenticated data endpoint and database grants remain broadly permissive.
- Changes to a user's role/site/password do not invalidate already-open sessions or browser state, as documented in the user lifecycle audit.
- No proof that any such unauthorized change has occurred.

## Recommended design (not implemented)
1. Reserve user creation, role assignment, credential reset, disabling, and deletion to `مدير النظام`, unless the business explicitly approves granular delegated permissions.
2. If delegated administration is needed, define separate capabilities (view users, create user, edit profile, assign role, reset credentials, deactivate) and limit each by site/company scope.
3. Enforce all decisions server-side with authenticated identity and database RLS; never rely on hiding rows or dropdown options.
4. Add active/disabled state, session revocation/versioning, and immutable server-side audit events in a separately approved design.
5. Test all six approved roles, including attempts to modify a higher-privilege account and change a user's site.

## Safety status
- Read-only source inspection only.
- No user data or passwords were read from production.
- No SQL writes, RLS/GRANT changes, user/role changes, source-code edits, merges, or deployments.
- Documentation-only report; no remediation authorized.
