# Transfer Edit Callback and Asset Location Synchronization Audit — 2026-12-08

## Source and scope
Static inspection of `maintenance-site/app.js` on `main`:
- SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Shared CRUD save component: `Bl`
- Transfer post-save callback: `iv`
- Transfer view supplies `onAfterSave: iv`.

No transfer was created or edited. No production records were changed.

## 1. Confirmed new-vs-edit behavior
The generic save component invokes the post-save callback as `v(x, P)`, where `P` is true for a new record and false for an existing record.

The transfer callback begins with a condition equivalent to:
`if (isNew && to_site_id) { ... update linked equipment/accessory ... }`

Therefore:
- New transfer: the callback attempts to update the linked asset's site after the transfer row has been saved.
- Edited existing transfer: the callback does not update the linked asset's site, even if the destination site changes.

This creates a confirmed inconsistency path: editing an existing transfer can change the transfer record's destination while leaving the current equipment/accessory site unchanged.

## 2. Separate persistence and misleading error state
For a new transfer, the sequence is:
1. Save the transfer collection.
2. Update React state for transfers.
3. Invoke the post-save callback.
4. Save the equipment collection, or accessory collection, separately.
5. Close the editor only if all awaited steps succeed.

If step 4 fails:
- the transfer record may already be persisted;
- the editor catches the error and displays a generic save failure;
- the editor remains open;
- the new transfer ID was generated in a local save object and is not necessarily written back into the editor state.

A user retry may therefore create another transfer row with a new ID, even though the first transfer row was already saved. This is a plausible retry-duplication path, not evidence that duplicate transfers have occurred.

## 3. Other consistency concerns
- The callback updates equipment and accessory collections in separate branches and separate writes.
- It does not verify that the asset's current site still equals the transfer's from_site_id before moving it.
- It does not check whether the same transfer has already been applied.
- It does not use an atomic transaction spanning transfer history and asset location.
- Editing a prior transfer does not rebuild/reconcile the asset's current location from subsequent transfer history; simply enabling the callback for edits would itself be unsafe because an old transfer may have later movements.

## 4. Classification
| Finding | Classification |
|---|---|
| Asset location update runs only when the transfer is new | Confirmed source behavior |
| Editing transfer destination can leave asset site unchanged | Confirmed consequence of source path |
| Transfer row is saved before asset update | Confirmed source behavior |
| Asset update failure can leave transfer persisted while UI reports save failure | Confirmed control flow; exact persistence depends on server result |
| Retry can create a duplicate transfer after partial success | Plausible risk, not an observed incident |
| Any particular production transfer is inconsistent because of this path | Not established |

## 5. Safe target design (not implemented)
1. Treat transfer history as an append-only event record; corrections should be explicit reversal/correction events rather than silently editing historical movements.
2. Apply new transfer and asset location change in one authenticated server-side database transaction.
3. Include idempotency keys so retries cannot duplicate a transfer.
4. Verify the asset's current site equals the declared from_site_id at commit time; reject stale transfers for review.
5. Define behavior for accessory transfers and ensure the accessory collection is consistently handled.
6. If legacy transfer edits must be supported, require a full subsequent-movement chronology review; never simply replay an old destination over current state.
7. Return distinct states to the UI: transfer not saved, transfer saved but location update pending, fully applied, or conflict requiring review.
8. Test new transfer, repeated submission, concurrent movement, edit of old transfer, later movement, and accessory movement with synthetic fixtures only.

## 6. Change status
No production data writes, schema changes, permission changes, code edits, merges, or deployments.
