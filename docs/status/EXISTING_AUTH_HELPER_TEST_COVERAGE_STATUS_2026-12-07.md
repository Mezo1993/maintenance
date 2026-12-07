# Status delta — existing helper test coverage review (2026-12-07)

## Completed

Added:
- `docs/audits/2026-12-07/EXISTING_AUTH_HELPER_TEST_COVERAGE_REVIEW_2026-12-07.md`

Read the actual existing authentication, authorization-policy, and site-resolution test files. Corrected the project test inventory: a meaningful helper-level suite already exists; no duplicate suite is needed merely to repeat its current cases.

## Key finding

The transfer resolver's existing tests confirm valid endpoints and asset existence but do not assert that the asset's current site equals `from_site_id`. The current helper accepts a mismatched source-site declaration for both equipment and accessory transfers. This is a concrete helper-level logic gap to fix in an isolated code change before integration.

Additional coverage gaps:
- exhaustive role/action cross-product;
- technician assignment classification for every granted action;
- purchase-request/spare-part related-resource consistency;
- actual Supabase Auth verifier behavior and membership revocation;
- live API request-body spoofing and row-level filtering.

## Actions not taken

No code/test changes or test execution. No production database/Auth/RLS/grants/Netlify/merge/deployment changes.

Latest previously verified code CI remains run `47756860300` (132 passed, 0 failed, 0 skipped) at `9ca5e00b041b2c56c1d7c2af38dbd10ce540251d`; this review does not claim a new test result.
