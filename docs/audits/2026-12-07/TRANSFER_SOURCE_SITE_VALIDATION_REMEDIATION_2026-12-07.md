# Transfer source-site validation remediation and test evidence — 2026-12-07

## Outcome

**Status: implemented and isolated tests passing.**  
The transfer resolver remains a pure helper and is still not connected to the live Netlify handler.

## Code changes

Changed only:
- `maintenance-site/netlify/functions/lib/site-resolution.js`
- `maintenance-site/test/site-resolution.test.js`

Resolver behavior now:
1. Requires exactly one transfer asset reference (equipment OR accessory); missing or ambiguous asset references fail closed.
2. For equipment transfers, resolves the persisted equipment record, requires its current `site_id` to be a canonical known site, and requires it to equal `from_site_id`.
3. For accessory transfers, resolves the persisted accessory record, requires its current `site_id` to be canonical and equal `from_site_id`.
4. If an accessory links to equipment, requires the linked equipment to exist, have a valid canonical site, and match the accessory's current site.
5. Returns the multi-site scope only after the asset/source checks pass.

Unknown or missing current location is unresolved; a source/location mismatch is a conflict. No name-based mapping is attempted.

## Regression tests

Added synthetic tests for:
- valid equipment source;
- equipment source mismatch;
- missing/unknown equipment current site;
- valid accessory source;
- accessory source mismatch;
- accessory/equipment site mismatch;
- accessory with missing current site;
- both asset references supplied.

The existing missing-asset assertion was updated to match the more explicit fail-closed result.

## CI evidence

The first run exposed one expected-result mismatch in the pre-existing missing-asset test:
- Run: `47759573095`
- Result: 134 passed, 1 failed.
- Failure was only the expected reason string after tightening the resolver's ambiguous/missing asset handling.

Updated that assertion and reran the full workflow:
- Run: `47759622626`
- Result: **135 passed, 0 failed, 0 skipped**.
- Browser bundle syntax check passed.
- Workflow: Data function and authorization tests.

This validates the pure resolver and existing isolated unit suite. It does not validate live API integration, Supabase transactions, production transfer rows, or deployment.

## Production safety

No production transfer/equipment rows were read or changed in this remediation. No SQL, schema, RLS, grants, Auth identities, roles, memberships, Netlify configuration, merge, or deployment action was taken.

The resolver remains disconnected from `data.js`. A handler integration must re-resolve the asset's current location immediately before committing the receipt/location update in one transaction. This unit fix alone does not make production transfer workflows secure.

PR #1 remains open and Draft.
