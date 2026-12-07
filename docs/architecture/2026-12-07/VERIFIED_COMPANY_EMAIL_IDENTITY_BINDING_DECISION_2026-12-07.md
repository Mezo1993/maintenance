# Verified company-email identity binding — design decision — 2026-12-07

## Decision recorded

The owner confirmed that company email addresses can be associated with employee accounts. Adopt **verified company email** as the preferred identity channel for the controlled authentication migration.

This decision authorizes design and isolated synthetic testing only. It does not authorize production account creation, email collection/import, Auth changes, password resets, role changes, SQL writes, RLS/grant changes, or deployment.

## Target account model

Keep the existing application account as the canonical business identity:
- Preserve existing application `user_id`.
- Preserve username as the employee-facing identifier where operationally useful.
- Preserve current role, active status, branch/site assignments, and audit references.
- Add a trusted server-side mapping from the existing application `user_id` to the verified Supabase Auth subject (`auth.users.id`).
- Store the verified company email as the Auth identity/contact attribute; do not copy password material into application tables.
- Never expose email-to-user mappings or Auth metadata through public collection endpoints.

Authentication flow:
1. Employee enters their existing username and password, or an approved email-based sign-in identifier if the UX decision changes.
2. The application resolves the username to the corresponding verified Auth email through a trusted server-side lookup. This lookup must not disclose whether arbitrary usernames exist.
3. Supabase Auth performs password verification and issues the session.
4. The API validates the session with a trusted Auth verification call.
5. The API maps the verified Auth subject to the existing application `user_id`.
6. Authorization loads role, account status, and site memberships from trusted server-side records, never from browser-supplied fields or editable user metadata.
7. The browser receives only the minimum profile and permissions required for the current UI. It never receives password hashes/verifiers or the full users collection.

## Email ownership and verification

- Only company-controlled, employee-specific mailboxes are eligible.
- An email address must be verified before it is linked to a production account.
- One verified email must map to at most one active employee account unless an explicitly approved exception exists.
- Shared departmental mailboxes are not suitable for individual identity.
- The owner or designated administrator validates employee-to-email ownership through an approved HR/IT source; the application must not infer email addresses from usernames.
- Do not upload a spreadsheet containing employee personal details into source control or audit logs.
- Email changes require re-verification and an auditable administrative process.

## Migration approach

1. **Inventory:** prepare a private controlled roster outside Git containing only the minimum mapping fields needed. Never include passwords.
2. **Test:** use synthetic accounts in the isolated Supabase test project. Verify duplicate-email rejection, unverified-email rejection, disabled-account denial, username lookup privacy, recovery, expiry, logout, and session revocation.
3. **Pilot:** link one explicitly selected noncritical production account only after a separate explicit approval, verified backup/restore, and tested rollback.
4. **Batch migration:** process small approved batches. Preserve every existing application `user_id`; write an auditable mapping and verify sign-in plus business workflows for each account.
5. **Cutover:** only after all active users and clients support the new flow, stop loading the legacy `users` collection before login and retire password material from public application storage through an approved non-destructive transition.
6. **Hardening:** only after compatibility proof, enable least-privilege RLS/policies and restrict grants across affected tables. Avoid blanket RLS changes.

## UX and recovery

- Recommended login UX: employee can continue using their familiar username; the server privately resolves it to the verified Auth email.
- Provide password reset through verified company email.
- Avoid revealing whether a username or email exists in reset responses.
- Require rate limiting and abuse monitoring for username lookup, login, and reset endpoints.
- Define a documented support process for employees who lack a company mailbox or have changed employment status.

## Decisions still required before production implementation

- Who is the authoritative source of employee email ownership (HR, IT directory, or another approved register)?
- Whether all nine current accounts have individual company mailboxes.
- Whether employees retain username entry at the login screen (recommended) or enter company email directly.
- Who is authorized to approve account linking and email changes.
- The production pilot account and migration window.

## Explicit safety boundary

No production account was created or linked. No email addresses were read or collected. No password was read, exported, or changed. No production Auth, database, role, site-membership, RLS/grant, Netlify, merge, or deployment change was made.
