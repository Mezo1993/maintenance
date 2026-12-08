# Invoice and Spare-Part Image Lifecycle, Relocation, and Orphan Risk Audit — 2026-12-08

## Scope and source
Static inspection of `maintenance-site/app.js` on `main`.
- Source SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Reviewed image selection/compression, invoice save, image retrieval, legacy image relocation, and generic record editing paths.
- No image was uploaded, moved, deleted, or opened. No production API request or database write was performed.

## 1. Current image storage model
Images are converted in the browser to JPEG data URLs by `w0(file, maxDimension, quality)`, using FileReader, an Image element, and a canvas. The invoice image is resized to a maximum dimension of 900 pixels at JPEG quality 0.5. The generic file-field uploader uses a maximum dimension of 1000 pixels at quality 0.7.

The application stores image payloads in the `app_storage` key/value collections, not in Supabase Storage:
- Invoice image payloads use a separate key such as `invimg-<invoice_id>`.
- Spare-part image payloads use a separate key such as `spimg-<part_id>`.
- Invoice records refer to the image using `image_key`.
- Spare-part records refer to an invoice image using `image_key` and/or legacy `invoice_image` fields.
The helper `Ah(key)` reads the first array element stored under the supplied key. The viewer first uses an inline image if present; otherwise it fetches the separate image key.

This design spreads one logical invoice/part record across multiple independent app_storage keys.

## 2. New invoice save sequence
When an invoice includes an image, the save handler:
1. Generates an invoice ID and image key.
2. Writes the image payload to the separate `invimg-<invoice_id>` collection first, using `il(key, [dataUrl], true)`.
3. Constructs the invoice header with an empty inline `image` and the generated `image_key`.
4. Constructs the associated spare-part rows.
5. Performs separate preflight checks for `invoices` and `spareparts`.
6. Writes the full `invoices` array and then the full `spareparts` array.

The image write is not part of a transaction with the invoice and spare-part writes. If a later preflight or collection write fails, the image payload can remain stored without a corresponding committed invoice reference. If invoice header write succeeds but spare-part write fails, the invoice may exist without its expected parts. If the image write fails, the later invoice writes are not reached.

The spare-part rows rely on the invoice's image reference at display time; the invoice image is not duplicated as a separately verified image payload for each spare-part row in this save path.

## 3. Legacy image relocation flow
The dashboard offers a manual migration action for legacy inline data URLs:
- For each invoice with `image` beginning with `data:`, it writes the payload to `invimg-<invoice_id>`.
- For each spare-part row with `invoice_image` beginning with `data:`, it writes the payload to `spimg-<part_id>`.
- Each individual image write is followed by a GET and a check that the returned array length matches the one-item payload.
- After all invoice image writes, it writes the complete transformed `invoices` collection (clearing inline image and adding image_key).
- It then writes the complete transformed `spareparts` collection.
- Only after each collection write resolves does the UI update that collection's local state.

Positive safeguard: the code does not intentionally delete the old inline image values until the image-key writes have been attempted and the destination payload read-back length has matched. A failed per-image verification stops the flow before the old collection references are replaced.

Limitations:
- Destination verification checks array length, not exact payload equality or a digest.
- The generic `il` helper's post-write GET failure is not treated as a definitive failure; if GET fails, the helper can still resolve and update its local fingerprint based on the submitted array. Thus the relocation flow's subsequent explicit GET for the individual image is important, but the later bulk collection updates still inherit the weaker verification behavior.
- The migration is sequential, not transactional. It can leave orphan destination image keys if a later image or collection update fails.
- It can leave a partially transformed state if invoice collection update succeeds and spareparts collection update fails.
- Re-running the action may overwrite an existing image-key collection with the same deterministic key. This is potentially destructive if that key already contains a different payload; no collision-content check is visible before overwrite.
- The UI message says no old image is deleted during the transfer. That is true for the source inline payload in the collection until the relevant collection write, but orphan destination keys are not automatically cleaned up after failures.

## 4. Image validation and resource limits
The file input uses `accept="image/*"`, which is a browser file-picker hint rather than server-side validation. The client attempts to decode and draw the image, but the inspected path does not show:
- a strict MIME/content signature allowlist,
- an explicit original file-size cap,
- a pixel-count/dimension cap before decoding,
- a server-side image processing pipeline,
- or a server-enforced quota per user/site.

Canvas resizing reduces the stored image dimensions, but decoding a very large source image can still consume browser memory before the resized JPEG is produced. The API's collection-level payload size threshold is client-side and can be bypassed by direct requests; the server handler was separately found to lack a body-size limit.

## 5. Deletion and lifecycle observations
The generic CRUD path replaces the full collection after removing a selected record. No corresponding cleanup of its separate `invimg-...` or `spimg-...` key is visible in the reviewed generic delete flow. Therefore deleting an invoice or spare-part record can leave its image payload key orphaned. Conversely, deleting an image key without updating all referencing records would create broken image references. No automated reference-counted cleanup or orphan reconciliation job was found in the inspected frontend.

The previous database audit found nine invoice image references without matching payload keys. This current static review does not prove those references were caused by the relocation path; they may be historical or have another cause.

## 6. Findings classification

| Finding | Classification | Consequence |
|---|---|---|
| Image payloads and parent records stored in separate keys | Confirmed architecture | Multi-step consistency risk |
| New invoice image written before invoice and parts | Confirmed sequence | Orphan image key possible after later failure |
| Invoice header and parts saved separately | Confirmed sequence | Partial invoice/parts persistence possible |
| Relocation checks destination image array length only | Confirmed validation weakness | Corrupt/wrong same-length payload may pass |
| Relocation updates invoices and spareparts separately | Confirmed design defect | Partial migration possible |
| Deterministic image keys overwritten without collision-content comparison | Confirmed design weakness | Existing unrelated payload at same key could be replaced |
| Generic record deletion has no matching image-key cleanup | Confirmed omission in reviewed path | Orphan image payloads can accumulate |
| Browser accepts image/* and compresses client-side | Confirmed behavior | Not a server-side file validation control |
| Old inline image retained until collection update | Positive safeguard | Reduces immediate loss during initial destination write |
| No automated orphan reconciliation found | Confirmed absence in inspected frontend | Manual forensic reconciliation required |

## 7. Recommended design-only remediation
1. Preserve all current image keys and payloads; do not bulk delete or rewrite any image.
2. Add a read-only integrity report mapping every invoice/part reference to its image payload key and recording missing, duplicate, unreferenced, and colliding keys.
3. Use immutable unique image object IDs and reject key collisions unless the existing content digest matches.
4. Make image upload and parent-record creation a staged workflow with explicit pending/committed states and idempotent operation IDs; reconcile incomplete operations safely.
5. Verify image content using a cryptographic digest and byte length, not only array length.
6. Use authenticated server-side upload authorization scoped to the user's permitted site/record, strict content-type/signature validation, byte/pixel limits, and private object access.
7. Implement deletion only after reference checks and a retention window; never delete an image solely because one record was removed.
8. Build an orphan reconciliation report before any cleanup. Any cleanup must be a separately approved, reversible operation with evidence that no active record references the payload.
9. Do not move current images into Supabase Storage or alter schema/policies until a separate migration design, backup/restore verification, and explicit approval exist.

## 8. Production status
Audit only. No source application code, images, app_storage keys, invoice/part records, users, roles, RLS, Netlify settings, or production deployment were changed.
