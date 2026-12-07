# Controlled authentication migration plan — 2026-12-07

## Objective

Replace the browser-side username/password comparison and public-readable credential-bearing `users` collection without losing any existing user account, role, site assignment, or business record, and without interrupting active production use.

This is a design and sequencing document only. No implementation or production change is authorized by this document.

## Current confirmed constraints

- Production `app_storage` contains 9 user records with a non-empty `password` field. Values were not retrieved.
- Production `app_storage` currently has RLS disabled and `anon` SELECT privilege.
- The browser source compares submitted credentials against the client-loaded `users` array.
- The Netlify data handler allows collection GET without visible bearer-token verification.
- Current user records use four distinct role labels in the inspected aggregate: `أدمن`, `فني`, `مسؤول صيانة`, `مهندس صيانة`. The six approved role model is not yet fully represented in the current user set.
- Existing account model is username/password only. No email/phone recovery channel has been verified for these accounts.
- The existing auth-boundary and six-role authorization modules are design-stage only and not wired to the handler.
- Supabase password authentication supports email or phone identities; it does not provide a native username-only password sign-in flow. Official guide: https://supabase.com/docs/guides/auth/passwords

## Design principles

1. Preserve the existing `users` business records and stable `user_id` values.
2. Never return password fields or password verifiers to the browser.
3. Use Supabase Auth for identity/session issuance only after choosing a valid identity and recovery model.
4. Map each Auth subject to one existing application `user_id` through a trusted server-side mapping.
5. Keep role, active status, and site membership in trusted server-side records. Never trust `user_metadata` or request JSON for authorization.
6. Do not migrate role aliases or reassign roles automatically. Resolve legacy aliases explicitly against the six approved roles with owner review.
7. Preserve all operational data and existing site relationships.
8. Keep legacy authentication and the current app contract available during a measured compatibility window, but do not keep public password material readable after cutover.
9. Do not disable legacy reads before every active client is moved to the new path and rollback has been tested.
10. Never export, email, log, or place existing passwords into source control, reports, tickets, or test fixtures.

## Identity-model decision required

The current account identifier is a username, but Supabase password Auth expects an email address or phone number. Before implementation, the owner must choose one supported path:

### Option A — verified employee email
- Associate each existing username with a verified company email.
- Use Supabase Auth email/password or email OTP.
- Recovery and account ownership can use the verified mailbox.
- Requires an approved and maintained email mapping for every account.

### Option B — verified employee phone
- Associate each username with a verified phone number.
- Use Supabase Auth phone/password or OTP.
- Requires SMS provider configuration, cost review, and a reliable phone update/recovery process.

### Option C — server-side username authentication
- Keep username as the login identifier but move verification entirely to a dedicated server-side authentication service using a modern password hash and short-lived signed sessions.
- Requires a carefully designed password-hashing implementation, rate limiting, lockout/abuse controls, CSRF/session handling, revocation, recovery, and independent security review.
- This is more custom security responsibility and should not be preferred unless email/phone identity is not feasible.

Do not invent synthetic email addresses or silently map usernames to fake phone numbers. Such aliases can create unusable recovery and account-ownership problems.

## Staged execution plan

### Stage 0 — evidence and containment preparation (read-only)
- Verify deployed Netlify function and browser bundle versions.
- Verify Supabase Data API exposure settings for `public`.
- Inspect schema/columns and policies without selecting credentials.
- Review recent API and database logs for access patterns to `app_storage` and the `users` key; define a bounded period and redact all identifiers.
- Confirm a recent restorable production backup and document the restore path.
- Prepare an incident/credential rotation communication plan.

### Stage 1 — isolated identity mapping
- Choose Option A, B, or C.
- Create an isolated test identity mapping using synthetic test users only.
- Map Auth subject to existing `user_id` without altering the current production user collection.
- Implement token verification through Supabase Auth's verified user lookup, not local JWT decoding.
- Resolve role, active state, and site membership from trusted database rows.
- Reject disabled accounts, unknown roles, malformed scope, and mismatched mappings.
- Never place service-role/secret keys in browser code.

### Stage 2 — authorization and API
- Introduce a new API route alongside the legacy handler.
- Require verified bearer sessions for protected actions.
- Use the exact six approved roles and explicit action/resource scope.
- Enforce site membership and record-level ownership/assignment on the server and in database policies.
- Remove `password` and any password verifier from every API response and client collection.
- Keep a restricted administrative read path for account management; no general users-collection read.

### Stage 3 — synthetic and failure testing
- Test login, logout, refresh, expiry, revoked sessions, disabled users, and password reset.
- Test each of the six roles across all action categories and cross-site attempts.
- Test missing/forged request-body role, user ID, and site IDs.
- Test concurrent logins, token refresh, API retry, and user deactivation.
- Confirm all existing business records still resolve to the same application user IDs.
- Verify that no browser response, export, log, or error contains credential material.

### Stage 4 — controlled pilot
- Pilot with a designated noncritical account and explicitly approved scope.
- Do not reset or migrate all users at once.
- Monitor sign-in success/failure, authorization denials, API errors, and business workflows.
- Maintain a tested rollback that restores the old login path only for a strictly limited window and never re-exposes password material.

### Stage 5 — production cutover
- Requires explicit owner approval, tested backup/restore, verified pilot, and release checklist.
- Migrate users in controlled batches.
- Require password reset/re-enrollment if existing verifiers cannot be safely migrated.
- Keep each existing `user_id`, role assignment, and site assignment unchanged unless separately approved.
- Verify each migrated user and key business workflows after each batch.
- Once all clients and accounts have moved, remove the legacy password field and public read path through an approved, non-destructive data transition.
- Only then apply least-privilege RLS/grants for the new access model, after proving compatibility with every application path.

## Rollback and data preservation

- No deletion of legacy user records or business records.
- Do not restore an old full database backup over newer live data.
- Rollback should switch application routing/configuration to the last verified compatible release, not rewind production records.
- If account migration partially succeeds, preserve completed Auth mappings and reconcile remaining accounts individually; never recreate all users blindly.
- Keep an immutable migration ledger with counts and non-sensitive stable references only.

## Explicit approval gates

Owner approval is required before:
- changing Auth providers or settings;
- creating, linking, disabling, or resetting production Auth accounts;
- modifying user role/site mappings;
- writing any production SQL;
- enabling RLS, adding policies, or changing GRANT/REVOKE;
- changing Netlify environment variables or deploying a new handler;
- switching production login or retiring legacy authentication.

## Current status

**Planning only.** No user was changed, no password was read or exported, no Auth user was created, no SQL write or policy change was executed, and no deployment was performed.
