# Transfer source-site validation gap — 2026-12-07

**Classification:** Confirmed helper-level validation gap; not a confirmed live exploit.  
**Runtime status:** The resolver is not wired into the live Netlify data handler.  
**Review mode:** Read-only source and unit-test inspection.

## 1. Exact behavior observed

In `maintenance-site/netlify/functions/lib/site-resolution.js`, transfer resolution currently:
1. requires valid `from_site_id` and `to_site_id`;
2. requires an equipment or accessory reference;
3. checks that the referenced equipment/accessory exists in the supplied lookup;
4. returns the pair of declared sites as the transfer scope.

It does **not** verify:
- equipment's current canonical `site_id` equals `from_site_id`;
- accessory's current canonical `site_id` equals `from_site_id`;
- an accessory's linked equipment, if present, is consistent with its own current site and the declared transfer source.

The existing `site-resolution.test.js` positive transfer case checks existence and valid endpoints, but does not include an asset whose actual current site disagrees with the declared source.

## 2. Why this matters

A transfer from SITE-B could be accepted by this pure resolver for equipment whose canonical location is SITE-A, as long as both SITE-A/SITE-B are valid and the equipment ID exists. The returned `multi_site` scope would then be based on the declared endpoints rather than the asset's verified current location.

If ever used by an API without an additional source-location check, this could authorize the wrong source site and create an inaccurate chain-of-custody record.

Because the helper is currently disconnected from the live handler, this is a **design-stage helper defect**, not evidence that production transfers are currently exposed through this resolver or that a transfer has been misrecorded.

## 3. Required expected behavior

Before this resolver can be integrated:

- Equipment transfer: require the asset's persisted current `site_id` to equal `from_site_id`.
- Accessory transfer: require the accessory's persisted current `site_id` to equal `from_site_id`.
- If the accessory is linked to equipment, require the accessory/equipment site relationship to be consistent according to the canonical asset model.
- If current location is missing, unknown, or inconsistent, return unresolved/conflict and deny the transfer.
- Validate both source and destination against canonical site IDs.
- Re-resolve current asset location immediately before commit, not only at initial request validation.
- Update the canonical asset location only after approved destination receipt, in the same transaction as the receipt event.
- Keep source/destination authorization and final approval as separate checks.

## 4. Test cases required

| ID | Fixture | Expected |
|---|---|---|
| TR-SRC-01 | Equipment current site A; declared from A, to B | multi-site A+B |
| TR-SRC-02 | Equipment current site A; declared from B, to C | conflict: asset not at declared source |
| TR-SRC-03 | Equipment has no canonical site | unresolved |
| TR-SRC-04 | Equipment has unknown site | unresolved |
| TR-SRC-05 | Accessory current site A; declared from A, to B | multi-site A+B |
| TR-SRC-06 | Accessory current site A; declared from B, to C | conflict |
| TR-SRC-07 | Accessory site A but linked equipment site B | conflict |
| TR-SRC-08 | Asset moved after request but before approval/receipt | revalidation fails; no location update |
| TR-SRC-09 | Destination receipt is duplicated | idempotent; no duplicate movement |
| TR-SRC-10 | Destination receipt is attempted by actor without destination membership | denied; no location update |

## 5. Safe remediation sequence

1. Add the failing synthetic unit tests in the remediation branch.
2. Correct only the pure resolver behavior; do not alter production data or handler wiring.
3. Run the complete existing isolated Node test suite and report exact totals.
4. Review diff to confirm only the resolver and its tests changed.
5. Keep PR Draft; do not deploy or merge.
6. Do not migrate or reconcile production transfer records based on this helper change.

## 6. Safety boundary

No code or tests were modified in this review. No production transfer, equipment, site, user, database, Auth, RLS, grants, Netlify, merge, or deployment operation was performed.
