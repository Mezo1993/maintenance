# Test environment readiness revalidation — 2026-12-07

## Scope and safety

Read-only inspection of Supabase project `maintenance-test` (`fjmjvehivjcodevqhihe`). No test data was inserted, no grants/policies/schema were changed, and no application endpoint was exercised.

## Project health

- Project status: `ACTIVE_HEALTHY`
- PostgreSQL: 17.12.0.002
- Region: ap-northeast-1

## Public schema state

- 14 public application tables are present.
- RLS is enabled on all 14 tables.
- Public-schema RLS policy count: 0.
- No table grants for `anon` or `authenticated` were returned by the read-only `information_schema.role_table_grants` aggregation.
- The table inventory reports zero rows for all 14 tables.

## Readiness assessment

**Confirmed:** the project is online and has the expected public table inventory, but it is not presently configured as an end-to-end app test environment for browser roles using the normal Supabase Data API.

The absence of policies and table grants means the application cannot be assumed to read/write through `anon` or `authenticated`. RLS being enabled without policies is a fail-closed state, not a usable authorization implementation.

## Safe next steps

1. Keep this project isolated from production.
2. Build test-only Auth identities and trusted user/site mappings using synthetic accounts.
3. Design least-privilege policies for the six approved roles and site boundaries.
4. Grant only the privileges required by the test client after the policies are ready.
5. Exercise all application workflows and negative cross-site tests.
6. Do not copy production records or credentials into this environment.
7. Do not broaden grants just to make the current legacy app appear functional.

No production or test database changes were made by this audit.
