# Owner decision: separate email identities for two administrative accounts — 2026-12-07

## Decision confirmed by owner

The owner confirmed the following account model:

- Each employee has one individual account.
- The owner (system administrator) will maintain two separate application accounts:
  1. **مدير النظام** (System Administrator)
  2. **مهندس الصيانة** (Maintenance Engineer)
- The owner chose **two separate company email addresses**, one for each of these accounts.

These are two distinct authentication identities and two distinct application accounts, even though they are used by the same person. Do not merge them, share one Auth identity between them, or infer that one account may inherit the other's permissions.

## Required identity and authorization behavior

- Each of the two accounts must map to its own verified company mailbox and its own Supabase Auth user identity.
- Each Auth subject maps server-side to exactly one existing application account/user ID.
- The two accounts retain separate usernames, passwords/credentials, roles, active status, and audit attribution.
- The system must authorize each session using the role and site scope belonging to the selected account, not the human operator's other account.
- Do not grant the Maintenance Engineer account system-administrator capabilities.
- Do not expose the relationship between the two accounts to ordinary users or place it in browser-controlled metadata.
- Keep both accounts' audit events distinguishable by application user ID and Auth subject.
- A company-controlled mailbox must be individually accessible and verified. Do not use shared departmental mailboxes or fabricated aliases.
- If a mailbox is later changed, require re-verification and an auditable administrative process.

## Supabase identity constraint

Supabase Auth email identities are distinct users; an email address is not a safe way to represent two independent role accounts. Therefore, use two distinct verified email addresses for these two accounts. Keep the existing application user IDs stable and link each independently after ownership verification.

## Read-only test-environment revalidation — 2026-12-07

Project `maintenance-test` (`fjmjvehivjcodevqhihe`) was inspected read-only:

- Project status: `ACTIVE_HEALTHY`.
- Public relational tables: 14.
- Public tables with RLS enabled: 14.
- Public tables with at least one RLS policy: 0.
- Supabase Auth users: 0.
- The inspected normalized `public.users` table is empty and has a `password_hash` column; the test project is not populated with production users or operational records.

Interpretation:

- This project is isolated and currently has no Auth test identities.
- RLS being enabled with zero policies is not an end-to-end authorization test environment; it is a restrictive baseline that may reject application requests.
- The test schema is normalized and does not reproduce the production legacy `app_storage` collection model. Do not assume it is a faithful clone of production.
- No synthetic users, Auth identities, policies, grants, SQL writes, migrations, or application changes were created in this inspection.

## Approval boundary

This decision authorizes documentation and design only. It does **not** authorize:

- collecting or recording the actual email addresses in GitHub;
- creating or linking Auth users in either project;
- changing passwords, roles, usernames, account status, or site memberships;
- SQL writes, schema changes, migrations, RLS policies, GRANT/REVOKE, or test data seeding;
- Netlify configuration changes, deployment, PR merge, or production cutover.

Before a pilot, separately approve the exact test/production scope, the verified mailbox-to-account mapping process, and any requested writes. Use synthetic test accounts and a dedicated isolated test harness for functional tests.

## Status

**Decision recorded; implementation remains unstarted.** Existing production accounts and all business data remain unchanged.
