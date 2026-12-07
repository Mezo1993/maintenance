# Attachment reference integrity and verification review — 2026-12-07

## Scope and safety

Read-only static source review of branch `maintenance/security-remediation-2026-12-06` in `Mezo1993/maintenance`, focused on the image-key lifecycle, parent references, upload verification, and failure ordering. No live database query was run in this review; no image bytes, data URLs, invoice values, or personal records were accessed. No production writes, SQL, storage operations, source-code edits, merge, or deployment occurred.

This report complements section 40 and corrects/clarifies several details that require more precise wording.

## 1. Confirmed source behavior

### Image creation and storage

- The browser helper `w0(file, maxDimension=1000, quality=0.7)` reads the selected file using `FileReader`, decodes it as an image, scales the longest side to the configured maximum, draws it to a canvas, and emits a JPEG data URL.
- The generic file field in the form renderer uses `accept="image/*"` and this helper. The invoice-specific image field uses maximum dimension 900 and JPEG quality 0.5.
- The invoice create handler first writes the invoice image as a one-element array under `invimg-<new invoice_id>`, then constructs the invoice header with `image_key`. It subsequently saves the invoice collection and spare-parts collection as two separate requests.
- The legacy migration routine writes each image key individually, reads it back, and checks that the returned first array element exists and has the same JavaScript string length. Only after processing the invoice and spare-part images does it save the transformed invoice and spare-part parent collections.
- Image display first uses an embedded image value if present; otherwise it retrieves the image-key array and uses its first element as the source.
- The data handler accepts only arrays for all keys, including image keys. It does not validate that an image-key array has exactly one string element, that the string is a valid data URL, or that the declared/decoded format is JPEG.

### Parent-reference behavior

- Spare-part rows can resolve the related invoice using `invoice_id`; image display uses the part's `invoice_image` or the related invoice's embedded `image` or `image_key`.
- Invoice display uses the invoice record's `image` or `image_key`.
- A key that is absent from the database returns an empty array from the data handler; the browser image loader then treats the image as missing.
- A key can exist while no parent record references it. Conversely, a parent can retain an `image_key` that resolves to no usable image. The source code does not run a comprehensive reconciliation of all parent references and image-key rows.

## 2. Failure and integrity analysis

| Classification | Confirmed behavior / gap | Integrity implication |
|---|---|---|
| Confirmed | New invoice image key is written before invoice and spare-parts parent collections | If a later parent write fails, the image key may remain orphaned |
| Confirmed | Invoice header and spare-parts collection are saved in separate requests | Failure between requests can leave an invoice header without its intended part rows |
| Confirmed | Legacy image migration verifies returned string length, not exact string equality or decoded-byte digest | Same-length incorrect/corrupt content can pass this check |
| Confirmed | Generic `il()` checks that a subsequent read's array length equals the submitted array length; it does not compare returned elements with submitted elements | Same-length wrong content can pass the generic post-save check |
| Confirmed | Migration processes image keys first and updates parent collections afterward | A failure before parent updates leaves original embedded image data in the parent collection and may leave extra image-key rows; it does not intentionally delete the original embedded values |
| Confirmed | Image display reads only the first element of the image-key array | Extra elements are ignored; empty/malformed arrays produce a missing or unusable image |
| Confirmed | The 5.4-million-character check is in the browser collection-save helper and applies to serialized collection JSON | It is not a per-file limit and is not enforced by the Netlify handler |
| Confirmed | Netlify handler parses and forwards POST JSON without an explicit application-level body-size limit | The effective maximum is determined by upstream/platform limits not established by this source inspection |
| Unknown | Current live count of parent image references, missing keys, duplicate keys, orphan keys, malformed arrays, and embedded-vs-key precedence conflicts | Requires a fresh metadata-only/aggregate database audit; not established by static code |
| Unknown | Whether any external attachment provider or newer deployment stores files outside this branch | Requires deployed-artifact and external-service inventory |

## 3. Clarification of the 5.4-million-character guard

The inspected browser save helper serializes the entire array using `JSON.stringify` and rejects it if the resulting JavaScript string length exceeds 5,400,000 characters. This check:
- applies to a whole collection save, not a single image;
- counts JavaScript string code units, not decoded file bytes;
- does not apply at the Netlify handler boundary;
- does not prove that the request is within Netlify, proxy, or Supabase request limits.

The 5.4-million threshold must therefore be described as a client-side collection-payload guard, not as a proven server upload limit or guaranteed safe operating threshold.

## 4. Read-only reconciliation specification — not executed here

A separate approved read-only database review should report only aggregate counts, without selecting image payloads or business text:

1. Count invoice and spare-part parent rows with non-empty `image_key`.
2. Count distinct referenced image keys.
3. Count referenced keys with no matching `app_storage.key`.
4. Count image-family keys with no parent reference (orphan candidates).
5. Count duplicate `app_storage.key` rows for the same image key.
6. Count image-key rows whose `value` is not an array, is empty, or has an element count other than one.
7. Count parents with both an embedded data URL and an `image_key`, without returning either value.
8. Separately count legacy embedded image fields and image-key references.
9. Report only counts by key family and issue category; do not output raw keys, image values, supplier/invoice information, or user data.

Because `app_storage` stores one JSONB value per key and duplicate rows may exist, reconciliation must use a deterministic latest-row rule only after confirming the actual uniqueness constraints/indexes. Do not assume a unique constraint or delete duplicates. If duplicates exist, report all candidate rows and timestamps as aggregate diagnostics only.

## 5. Safe recovery and remediation requirements

- Do not delete orphan candidates automatically; they may be the only surviving copy or may be referenced by an older application version.
- Do not rewrite parent `image_key` values until a complete reference map and backup/restore proof exist.
- For any future migration, verify exact retrieved data or SHA-256 of decoded bytes, not string length alone.
- Use idempotent operation IDs and a staged state model (uploaded, verified, referenced, reconciled) so retries do not create ambiguous duplicates.
- Ensure parent-reference finalization is atomic or safely idempotent and concurrency-aware.
- Add isolated failure-injection tests at every boundary: image write, image read-back, invoice header save, spare-parts save, timeout after commit, duplicate retry, and concurrent parent edit.
- Preserve the original embedded data until the new key is verified and a rollback path is proven.
- Establish and test request limits server-side and at the platform boundary, with clear client feedback.

## 6. Evidence and limitations

Inspected:
- `maintenance-site/app.js`
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/test/data-function.test.js`

The existing data-function tests use mocked HTTPS and verify accepted key formats and handler behavior; they do not test actual image decoding, storage bytes, parent-reference consistency, live Supabase, or deployed Netlify behavior.

## 7. Actions taken

- Documentation-only review.
- No database query or write.
- No payload read, export, hash, copy, or mutation.
- No source-code, role, policy, Auth, Netlify, deployment, or merge change.
