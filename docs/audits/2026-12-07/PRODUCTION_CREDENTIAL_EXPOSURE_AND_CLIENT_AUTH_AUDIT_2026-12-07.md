# Production credential exposure and client-side authentication audit — 2026-12-07

## Severity and classification

**Critical security finding requiring urgent controlled remediation.**

The evidence establishes that production application storage contains a non-empty `password` field for all nine user records; the production `app_storage` table currently has RLS disabled and grants SELECT to both `anon` and `authenticated`; and the reviewed browser application performs credential comparison locally.

No password values, usernames, user IDs, or other identifying values were retrieved or included in this report.

## Evidence collected

### Production database — read-only aggregate and metadata queries

1. The `users` collection contains 9 records.
2. All 9 records contain a non-empty `password` field.
3. Aggregate-only format checks found that none of the 9 values matched common bcrypt, Argon2, or scrypt encodings. This does **not** prove plaintext: a different hash or encoding remains possible. No values or lengths were selected.
4. Current catalog inspection of `public.app_storage` confirmed:
   - `relrowsecurity = false`
   - `anon` has table SELECT privilege
   - `authenticated` has table SELECT privilege
5. The `app_storage` table contains the full JSON collections, including `users`.

### Application source — remediation branch

The reviewed `maintenance-site/app.js` login component finds a user by directly comparing the entered username and password with `users` collection properties in the browser. The users collection is loaded by the client application.

The reviewed Netlify `data.js` handler exposes collection GET and does not visibly verify a bearer token or resolve a trusted principal before returning the requested collection.

The source review is of the remediation branch. The exact deployed Netlify artifact was not independently verified byte-for-byte in this audit.

## Security conclusion

This is a confirmed high-severity exposure of authentication verifier material to a role that has public table read privileges, compounded by client-side authentication. Whether the stored values are plaintext or a custom verifier is not established; that uncertainty does not make the design safe.

Because the public `app_storage` table is readable by `anon` and RLS is disabled, the table's entire JSON value is within the anon role's database read scope, subject to the active Data API exposure configuration. The reviewed client code also consumes the `users` collection and compares credentials locally.

No attempt was made to retrieve credentials through the Data API, and no actual unauthorized access or exploitation is claimed.

## Immediate containment options — require owner approval

Do not apply an isolated blanket RLS enablement or revoke grants: the live application currently depends on the same table and may stop working.

Recommended controlled sequence:
1. Verify the deployed frontend/function artifacts and current Data API exposure without retrieving credential values.
2. Prepare a parallel Supabase Auth migration and trusted server-side user-to-auth identity mapping, retaining all existing user records and business relationships.
3. Define a safe password transition. If existing values cannot be migrated securely as password verifiers, use a controlled password reset/invitation flow. Never export or email existing passwords.
4. Implement server-side authenticated access and least-privilege row/operation authorization in an isolated environment.
5. Validate all six approved roles, site scope, account status, and legacy compatibility with synthetic tests.
6. Switch authentication through a monitored, reversible staged release.
7. Only after the new path is verified, remove public read access to credential-bearing legacy data and protect the remaining storage according to the approved authorization model.
8. Review access logs for potential unauthorized reads using an approved time window; logs may not prove absence of access.

## Explicit non-actions

- No password values or hashes were selected, displayed, copied, or exported.
- No password reset, account change, Auth operation, SQL write, RLS change, GRANT/REVOKE, schema change, migration, Netlify setting, merge, or deployment was performed.
- Existing users and business data remain untouched.

## Required decision

This finding should take priority over cosmetic UI work and noncritical enhancements. Approval is required before any production containment or account migration action. The first safe next action is a read-only verification of the deployed artifacts and Data API exposure, followed by a staged remediation plan.


## Additional current Security Advisor confirmation

A fresh read-only Supabase Security Issues check on 2026-12-07 reports:
- `rls_disabled_in_public`: **critical**, 14 affected public tables. The list includes `app_storage`, `users`, `roles`, `sites`, `equipment`, `work_orders`, `equipment_transfers`, and other operational tables.
- `anon_security_definer_function_executable`: warning, 1 function (`public.rls_auto_enable()`).
- `authenticated_security_definer_function_executable`: warning, 1 function (`public.rls_auto_enable()`).

The function was not invoked and no grants or event triggers were modified. These advisor findings reinforce that the issue is broader than the JSON `users` collection. Do not blanket-enable RLS or revoke privileges without an application-wide staged policy plan, because this could disrupt production.


## Additional client bootstrap finding

A further source inspection of the browser bootstrap shows that its initial effect calls `Promise.all` for all 12 core collections — including `users`, equipment, work orders, PM plans, purchase requests, transfers, sites, spare parts, activity log, invoices, accessories, and readings — before the component renders the login screen. The local login check occurs only after this data load.

Combined with the unauthenticated collection GET in the reviewed handler and the production `anon` SELECT grant/RLS-disabled state, this means the reviewed architecture has no server-side confidentiality boundary around those collections. If the reviewed source matches the deployed artifact and the Data API is exposed as configured, a visitor need not pass the UI login to request collection data. The deployed artifact and Data API exposure settings still require read-only verification; no direct credential or operational-record retrieval was attempted.
