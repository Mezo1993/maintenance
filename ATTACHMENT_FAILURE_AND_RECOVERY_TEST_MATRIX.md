# Attachment failure and recovery test matrix

**Date:** 2026-12-06  
**Status:** Static source audit and test design only  
**Production data:** Not read; no writes or image payloads inspected  
**Scope:** Invoice and spare-part image keys in `app_storage`

## 1. Confirmed source behavior

Static inspection of the remediation branch's shipped `maintenance-site/app.js` confirms:

1. Image files are converted in the browser to JPEG data URLs; the image processing path limits the longest dimension to 1,000 pixels and uses JPEG quality 0.7.
2. Invoice images use keys shaped like `invimg-INV-[A-Z0-9]{7}`; spare-part invoice images use `spimg-SP-[A-Z0-9]{7}`.
3. Each image is written to its separate `app_storage` key before the corresponding parent collection is updated in some workflows.
4. The existing image migration routine copies each embedded image to a separate key, checks the returned array and string length, then later writes the updated `invoices` and `spareparts` arrays.
5. That migration routine does not remove the original embedded data URL before the parent collection save. Therefore, if the image-key write succeeds but a later parent save fails, the likely result is an unreferenced new image key while the old embedded image remains in the parent record. This is an orphan/retry/idempotency concern, not evidence that an existing image was lost.
6. New invoice creation can save an image key before saving the invoice collection and spare-parts collection. These are separate HTTP writes. A failure between them can leave an orphan image key, or an invoice collection update without its associated spare-parts collection update. No transaction spans these operations.
7. Image verification currently checks that the returned array exists and that the string length matches. It does not compare a cryptographic digest or decoded image bytes.
8. The browser's general collection save path has a 5.4-million-character guard, but this is not an explicit server-side request-body limit. The Netlify function source has no explicit streaming body-size limit before JSON parsing and forwarding.

These are code-path findings only. They do not prove that any production record currently has a missing image, orphan key, or partial invoice.

## 2. Failure matrix required before any migration

| Scenario | Expected safe outcome | Required evidence |
|---|---|---|
| Image upload fails before key write | Parent record remains unchanged | No parent reference to missing key |
| Image write commits but response times out | Retry is idempotent; same operation resolves to same content | Operation ID + digest match |
| Image write succeeds, parent save fails | Old parent remains readable; new key is tracked as orphan/pending | Orphan inventory and retry record |
| Invoice save succeeds, spare-parts save fails | Workflow reports partial completion; retry completes only missing step | Parent and parts parity by IDs |
| Same image key is retried with different bytes | Reject conflict; never silently overwrite | Existing and incoming digest differ |
| Image key exists but no parent references it | Quarantine as candidate orphan; do not delete automatically | Full reference scan across all collections |
| Parent references absent image key | Migration blocked for that record; source image must be recovered | Missing-reference report |
| Corrupt/truncated data URL | Reject before cutover; preserve original source | Decode test and digest |
| Concurrent parent edit during image migration | Detect stale version; no whole-array overwrite | Version conflict test |
| Browser/network interruption during batch | Resume from durable per-item checkpoint | Completed/pending/failed manifest |
| Cutover rollback after new writes | Reconcile post-cutover changes; never restore old snapshot over newer writes | Change log and replay parity |

## 3. Required integrity manifest

For every image key, build a protected manifest in an isolated environment containing:

- Exact key and owning record ID, where determinable.
- Parent collection and parent record ID.
- Original and destination byte length.
- SHA-256 of the decoded image bytes (not merely the data-URL text).
- MIME type, dimensions, and decode status.
- Reference count across all known collections.
- Migration operation ID, attempt count, status, and timestamps.

Never put image payloads, passwords, tokens, or personal content into ordinary CI logs. Report only identifiers that are safe for the test environment and digest/status metadata.

## 4. Safe migration sequence

1. Keep production `app_storage` authoritative and unchanged.
2. Re-inventory all collection and image keys immediately before a future approved migration.
3. Obtain a consistent snapshot/change boundary; the current `updated_at` field alone is not a safe concurrency version.
4. In an isolated test project, decode and hash every image, scan parent references, and produce missing/orphan reports.
5. Migrate images idempotently using immutable destination names or content digests; never overwrite an existing different payload.
6. Verify destination byte hashes and successful decoding.
7. Update shadow parent references only after destination verification.
8. Reconcile concurrent source changes using atomic version/change markers.
9. Require zero unexplained missing references, zero digest mismatches, and explicit disposition of every orphan candidate before cutover.
10. Keep rollback capable of reconciling writes made after cutover. Do not restore an older snapshot over newer production writes.

## 5. Explicit non-actions

No image payload was read, exported, copied, hashed, or changed. No production SQL mutation, Storage bucket creation, schema change, endpoint change, merge, or deployment occurred. This document does not authorize any of those actions.

## 6. Gate

The current application export is not a complete attachment backup because separately keyed image payloads are not included in that export. A backup/restore claim requires a tested recovery of both collection records and every referenced image, including a post-backup restore test in an isolated environment.
