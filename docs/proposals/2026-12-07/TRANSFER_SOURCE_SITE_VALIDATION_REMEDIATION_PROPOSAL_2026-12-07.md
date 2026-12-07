# Isolated Remediation Proposal — Transfer Source-Site Validation (2026-12-07)

**Status:** Proposed patch only. No code or test changes have been made.  
**Target branch:** `maintenance/security-remediation-2026-12-06`

## 1. Confirmed helper behavior

Current `maintenance-site/netlify/functions/lib/site-resolution.js` transfer handling:
1. validates `from_site_id` against canonical site IDs;
2. validates `to_site_id` against canonical site IDs;
3. requires either `equipment_id` or `accessory_id`;
4. checks that the referenced equipment/accessory exists;
5. returns both declared endpoint sites as the authorization scope.

It does **not** verify that the referenced asset currently belongs to `from_site_id`.

The current `maintenance-site/test/site-resolution.test.js` verifies valid endpoint IDs and asset existence but has no mismatch test. The current tests therefore do not reject a transfer whose declared source differs from the persisted asset location.

This is a confirmed defect in the design-stage resolver and test coverage. It is not evidence of a live production exploit because the resolver is not imported by the production handler.

## 2. Proposed minimal helper correction

For equipment transfers:
- Load the equipment from the trusted `equipmentById` map.
- Require its persisted `site_id` to be a canonical site ID.
- Require `equipment.site_id === from_site_id`.
- If not equal, return a distinct conflict reason such as `transfer_source_differs_from_equipment_site`.
- Return multi-site scope only after the source check passes.

For accessory transfers:
- Load the accessory from the trusted `accessoryById` map.
- Require its persisted `site_id` to be a canonical site ID.
- Require `accessory.site_id === from_site_id`.
- If not equal, return `transfer_source_differs_from_accessory_site`.
- Return multi-site scope only after the source check passes.

If a record contains both equipment_id and accessory_id, do not guess which is primary. Either reject the ambiguous asset reference or define and test a valid combined-asset transfer model before implementation.

Do not use current UI state, request-body site values, equipment labels, or display-name matching as source-of-truth.

## 3. Required synthetic tests

Add tests to `maintenance-site/test/site-resolution.test.js`:

| Test | Fixture | Expected |
|---|---|---|
| transfer equipment from correct site | EQ1 persisted at A, from A, to B | multi_site [A,B] |
| transfer equipment from wrong site | EQ1 persisted at A, from B, to C | conflict |
| transfer equipment with unknown persisted site | EQ1 persisted at legacy/unknown site | unresolved |
| transfer accessory from correct site | ACC1 persisted at A, from A, to B | multi_site [A,B] |
| transfer accessory from wrong site | ACC1 persisted at A, from B, to C | conflict |
| transfer accessory with unknown persisted site | ACC1 persisted at unknown site | unresolved |
| transfer with both asset identifiers | both IDs supplied | reject unless explicit combined transfer contract exists |
| same-site transfer | asset at A, from A, to A | apply explicit business rule: reject no-op or return single-site; do not silently assume |

Test exact reason codes and ensure the returned site scope never includes an untrusted or stale source site.

## 4. Additional relationship checks before broader transfer API work

This patch does not solve:
- whether transfer status permits another transfer;
- whether asset is already in an in-progress transfer;
- whether destination is operationally valid for the asset type;
- whether a required approval has been recorded;
- whether source handover and destination receipt are evidenced;
- whether canonical equipment.site_id changes only after destination receipt;
- whether repeated requests are idempotent;
- whether concurrent transfers race.

Those belong to a future transfer command/workflow service and must not be hidden inside the pure site resolver.

## 5. Files, impact, and rollback

**Proposed files:**
- Modify `maintenance-site/netlify/functions/lib/site-resolution.js`.
- Extend `maintenance-site/test/site-resolution.test.js`.
- Add a focused audit/status note after tests.

**Data impact:** none. This helper operates on supplied objects and does not read/write the database itself.

**Runtime impact:** none while the helper remains unwired. If later wired, mismatched legacy transfer records will fail closed; that may deny access until manually reviewed. Do not backfill or alter any transfer records automatically.

**Rollback:** revert only the isolated helper/test commit. Since no production handler integration is part of this proposal, there is no production rollback step.

## 6. Required validation

- Run the targeted Node test file.
- Run the full existing test suite.
- Confirm all existing transfer behavior tests still pass.
- Add property-style cases for source mismatch and unknown sites.
- Review exact diff for helper/test-only scope.
- Confirm CI result and commit SHA.

No merge, deployment, database migration, Auth/RLS/grant changes, or production data changes are included.

## 7. Approval boundary

This proposal is ready for isolated branch implementation once explicitly authorized. It is not authorization to merge, deploy, or connect the helper to production.
