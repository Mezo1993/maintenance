# Transfer lifecycle revalidation and evidence hardening — 2026-12-07

## Classification

- **Confirmed design-stage gap:** the transfer lifecycle helper previously checked the source asset's site/version only in `completeTransfer()`.
- **Remediation:** approval, source handover, and destination receipt now also require the caller to supply the current asset snapshot and verify asset ID, source site, and source version.
- **Additional hardening:** source-handover and destination-receipt events now carry explicit site attribution; transfer-history validation rejects missing or incorrect site attribution.
- **Runtime boundary:** this helper remains disconnected from the live Netlify data handler and production persistence. This is not proof of production transfer authorization or transactional safety.

## 1. Previous behavior and risk

A transfer request captured `assetId`, `fromSiteId`, and `sourceAssetVersion`. The previous helper rechecked these values only when completing the transfer. If the asset moved or its version changed after the request, approval, handover, and receipt could still advance the stale transfer through intermediate states. Final completion would then fail, but only after the workflow had already accumulated misleading approval/chain-of-custody events.

This did not permit the pure helper to mutate production state; it was a workflow consistency defect in the design-stage lifecycle model.

## 2. Changes made

### `maintenance-site/netlify/functions/lib/equipment-transfer-policy.js`

- Added `sourceAssetIsCurrent()` as a shared exact-match guard:
  - asset ID equals transfer asset ID;
  - current asset site equals declared source site;
  - current asset version equals captured source version.
- `approveTransfer()`, `recordHandover()`, `recordReceipt()`, and `completeTransfer()` now require the current asset snapshot and fail with `stale_or_mismatched_asset` when it does not match.
- Handover events record the source `siteId`.
- Receipt events record the destination `siteId`.
- `validTransfer()` checks the handover event site equals `fromSiteId` and receipt event site equals `toSiteId`.

### `maintenance-site/test/equipment-transfer-policy.test.js`

Added regression coverage for:
- stale version, changed site, or wrong asset at approval;
- the same stale conditions at source handover;
- the same stale conditions at destination receipt;
- explicit source/destination site attribution on events;
- missing or forged site attribution in historical events.

Existing lifecycle tests were updated to pass a current asset snapshot to each transition. No production fixtures or records were used.

## 3. CI evidence

The full GitHub Actions workflow `Data function and authorization tests` completed successfully:

- Run: `47759978525`
- Job: `data-function`
- Result: **138 passed, 0 failed, 0 skipped**
- Browser bundle syntax check: passed
- Node.js test command: `node --test maintenance-site/test/*.test.js`

This is isolated unit/integration-helper test evidence only. It does not prove the handler calls the helper, that actor context is trusted, or that the asset read and transfer write occur atomically in Supabase.

## 4. Mandatory conditions before future handler integration

A production-capable transfer command must:
1. Verify the bearer token and resolve actor, role, and site memberships from trusted server-side sources.
2. Load the transfer and current asset from authoritative storage inside a transaction.
3. Revalidate current asset site/version at the same transaction boundary as each state transition.
4. Check source/destination canonical site records and caller authorization for each involved site.
5. Persist the event and transfer state with optimistic version check/CAS and idempotency in one transaction.
6. Update the asset's canonical site only after accepted destination receipt, in the same transaction as completion.
7. Enforce immutable event history and server-generated actor/time/site fields.
8. Reject client-supplied actor, role, timestamp, site, approval, or event history.
9. Recheck unresolved legacy transfer rows; do not infer missing source sites or mutate/backfill production data.
10. Provide a tested rollback/recovery path and a current restorable backup before any separately approved production change.

The pure helper cannot supply transaction isolation, uniqueness, durable idempotency, or trusted identity on its own.

## 5. Production safety

No production equipment or transfer records were read or changed for this change. No SQL, schema, RLS, grants, Auth identities, roles, memberships, Netlify settings, merge, or deployment operation was performed.

The live handler still does not import this helper. Production remains **NOT READY** for transfer-security release. PR #1 remains Draft.
