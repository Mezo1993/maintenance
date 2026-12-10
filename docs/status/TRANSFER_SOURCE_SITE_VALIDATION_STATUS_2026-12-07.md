# Status delta — transfer source-site validation gap (2026-12-07)

## Finding added

Added:
- `docs/audits/2026-12-07/TRANSFER_SOURCE_SITE_VALIDATION_GAP_2026-12-07.md`

The pure transfer resolver validates endpoint site IDs and asset existence but does not verify that the referenced equipment/accessory is currently located at the declared `from_site_id`. It also does not fully validate accessory-to-equipment site consistency.

This is a confirmed helper-level validation gap. It is **not** a confirmed live production exploit because the resolver is not wired into the live handler.

## Required follow-up

Add synthetic tests for equipment/accessory source-site mismatch, correct the resolver, run the full isolated test suite, and review the diff. Do not integrate it into the production handler or reconcile live transfer records as part of that isolated correction.

## Actions not taken

No code/test changes, production data changes, SQL, Auth, RLS, grants, Netlify changes, merge, or deployment. No tests were run.

Production remains **NOT READY**. PR #1 stays Draft.
