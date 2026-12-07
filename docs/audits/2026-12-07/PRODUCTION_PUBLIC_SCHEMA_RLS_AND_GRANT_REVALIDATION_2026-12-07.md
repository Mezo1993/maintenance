# Production public schema RLS and grants revalidation — 2026-12-07

## Scope and safety

Read-only metadata queries against production Supabase project `ccypshhswmzsyevprzyt`.

No table rows, business payloads, credentials, or personal data were read. No SQL writes, schema changes, GRANT/REVOKE, RLS changes, Auth changes, deployment, or merge were performed.

## Confirmed RLS and policy state

| Metric | Result |
|---|---:|
| Public ordinary tables | 14 |
| Tables with RLS enabled | 0 |
| Tables with RLS disabled | 14 |
| Policies in schema `public` | 0 |

The current metadata inventory confirms all 14 public tables are without RLS and there are no public-schema policies.

## Confirmed table privileges

Read-only aggregation of `information_schema.role_table_grants` returned the following counts. Each listed privilege is granted on 14 public tables:

| Grantee | Privilege | Tables |
|---|---|---:|
| anon | SELECT | 14 |
| anon | INSERT | 14 |
| anon | UPDATE | 14 |
| anon | DELETE | 14 |
| anon | TRUNCATE | 14 |
| anon | REFERENCES | 14 |
| anon | TRIGGER | 14 |
| authenticated | SELECT | 14 |
| authenticated | INSERT | 14 |
| authenticated | UPDATE | 14 |
| authenticated | DELETE | 14 |
| authenticated | TRUNCATE | 14 |
| authenticated | REFERENCES | 14 |
| authenticated | TRIGGER | 14 |

This is 98 reported privilege/table entries per grantee and 196 combined. The result confirms broad database-level grants; it does not prove an exploit or that destructive operations have occurred.

## Risk classification

**Confirmed critical security configuration:** exposed public tables have RLS disabled and no row policies, while both `anon` and `authenticated` have broad table privileges.

**Operational risk if remediated incorrectly:** enabling RLS without tested policies can block application access. Revoking grants or changing policies before the app's authentication, identity mapping, and site-scope model are ready can cause outage or data-access failures.

## Required containment sequence

1. Preserve the existing legacy data and live app behavior while completing account and site reconciliation.
2. Establish and test verified Supabase Auth identities for all current accounts in an isolated environment.
3. Implement trusted server-side role and site resolution.
4. Define per-table, per-action, per-role and per-site policies, including service/administrative flows.
5. Test positive and negative access, cross-site isolation, update checks, attachments, and all app workflows in a separate project.
6. Validate backup restore and a no-data-loss rollback procedure.
7. Obtain explicit production approval before any GRANT/REVOKE, RLS, policy, SQL, or deployment change.

Do not apply the generic RLS-enable SQL by itself. It would not create the policies required by the current application.

## Evidence boundary

The findings are based on read-only catalog metadata and aggregate privilege counts observed on 2026-12-07. They do not establish external access, exploitation, data loss, or the state of every possible non-table API surface.
