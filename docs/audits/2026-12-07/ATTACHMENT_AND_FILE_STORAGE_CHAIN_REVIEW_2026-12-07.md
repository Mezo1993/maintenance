# Attachment and file-storage chain review — 2026-12-07

## Status and safety boundary

Read-only static inspection of the current GitHub remediation branch:
- Repository: `Mezo1993/maintenance`
- Branch: `maintenance/security-remediation-2026-12-06`
- Browser artifact: `maintenance-site/app.js`
- Serverless handler: `maintenance-site/netlify/functions/data.js`
- Mirror handler: `maintenance-site/data.js`

No image bytes, data-URL payloads, invoice contents, personal files, credentials, or user records were opened. No production API call, SQL query, storage operation, code change, merge, or deployment was performed as part of this review. This report documents the branch source, not a verified deployed artifact.

## 1. Inventory result

### Confirmed in the inspected browser bundle

- Invoice and spare-part image fields accept browser file input with `accept="image/*"`; no PDF, office-document, or general attachment picker was identified in the inspected UI bundle.
- A browser helper uses `FileReader` and an image/canvas decode path to resize and encode image files as JPEG data URLs.
- The generic image-field path scales the longest dimension to at most 1,000 pixels and encodes JPEG at quality 0.7.
- The invoice image form uses a separate call with a 900-pixel maximum dimension and JPEG quality 0.5.
- Invoice images are stored under `invimg-<invoice_id>`; spare-part invoice images use `spimg-<part_id>`.
- Parent invoice/part records retain an `image_key` reference; display code can use an embedded image value or resolve the key through the existing image-loading path.
- The inspected bundle contains JSON import/export UI, but this is not a general document-attachment storage mechanism.
- No separate attachment-upload function, Supabase Storage SDK usage, bucket/object API path, or document/PDF upload path was identified in the inspected `maintenance-site` tree.

### Confirmed in the data handler

- The handler allowlists 12 collection keys and two image-key patterns: `invimg-INV-[A-Z0-9]{7}` and `spimg-SP-[A-Z0-9]{7}`.
- Both image writes and image reads use the same generic `/.netlify/functions/data` endpoint and the `public.app_storage` table.
- GET returns the stored JSON value for the requested key; an absent key is represented to the client as an empty array.
- POST requires the value to be an array and upserts the entire array for one key.
- The handler does not implement a separate object-storage stream, multipart upload, per-file metadata record, or file-download authorization path.
- The two checked handler copies, `maintenance-site/data.js` and `maintenance-site/netlify/functions/data.js`, have the same Git blob SHA at this branch revision.

## 2. Confirmed storage chain

1. User selects an image in the browser.
2. Browser `FileReader` reads it and the image/canvas helper creates a JPEG data URL.
3. The client sends that data URL as an array value to the Netlify data function under a generated image key.
4. Netlify forwards the JSON value to Supabase REST for `public.app_storage`.
5. The invoice or spare-part parent collection is separately updated with the corresponding `image_key`.
6. The browser's image display path resolves the key through the same data endpoint and uses the returned data URL.

This is a JSON-in-Postgres storage chain, not a Supabase Storage object chain, for the inspected legacy implementation.

## 3. Integrity, availability, and security findings

| Classification | Finding | Consequence |
|---|---|---|
| Confirmed source weakness | Image write and parent-record reference are separate requests | A failed later step can leave an unreferenced image key or a parent without a valid image reference |
| Confirmed source weakness | Image verification uses array presence/length or string length, not SHA-256 of decoded bytes | Equal-length corruption or content mismatch can go undetected |
| Confirmed source weakness | Generic handler has no explicit request-body size limit before JSON parse/forwarding | Large image payloads can consume memory or fail at intermediary/platform limits; exact thresholds are not established |
| Confirmed source weakness | Handler uses wildcard CORS and does not verify a bearer token or trusted principal | Image/collection access inherits the broader unauthenticated data API exposure already documented |
| Confirmed source weakness | Parent collection is saved as a full-array replacement | Concurrent updates and partial workflows can break attachment references or overwrite newer parent changes |
| Confirmed source limitation | JPEG conversion is client-side and no explicit file-size/type validation beyond image-picker accept hint was identified | Picker hints are not server-side validation; malformed or oversized input needs explicit handling |
| Unknown | Exact Netlify request/function and upstream platform body limits for the deployed site | Must be measured/verified against deployed configuration; do not invent a limit |
| Unknown | Whether deployed Netlify artifact exactly matches this branch | Deployment identity remains unverified |
| Unknown | Whether external systems or a newer deployed frontend manage documents outside this repository | Static branch inspection cannot rule out external storage or separately deployed workflows |

The absence of a PDF/document upload control in this bundle is not proof that no document files exist elsewhere in the business or in another deployment.

## 4. Production inventory context — historical aggregate evidence only

A prior aggregate-only review recorded 45 image-family rows in production `app_storage` (42 invoice-image keys and 3 spare-part-image keys), totaling 9,069,519 JSONB bytes. That earlier review did not read individual key suffixes or image values. It also observed zero Supabase Storage buckets and objects at that time.

These are historical observations from the earlier report, not a fresh count for this review. They must not be interpreted as evidence that every parent reference currently resolves or that the deployed artifact is unchanged.

## 5. Backup and export implications

- A complete PostgreSQL backup must include `public.app_storage.value`, including every image-key row and its complete JSONB payload.
- A CSV/JSON collection export that omits the separate image-key records is not a complete attachment backup.
- Zero Supabase Storage objects in the earlier inventory does not mean there are no application images; the observed legacy image payloads are in Postgres.
- Any future backup validation must restore both parent collections and image-key values in an isolated environment, then verify reference resolution, decoded image validity, and SHA-256 parity without exposing payloads in logs.
- The actual deployed frontend/function artifact and any external document storage must be identified before a final recovery runbook is declared complete.

## 6. Required safe target design

1. Keep current production keys and values authoritative; do not rename, move, delete, or rewrite existing images during initial hardening.
2. Recover a readable, reproducible browser source/build pipeline before application changes.
3. Add server-side authentication, authorization, per-site scope checks, MIME/content validation, decoded-byte limits, and explicit maximum request/object sizes.
4. Move new binary uploads to a controlled private object-storage design only after backup, access, retention, and migration requirements are approved. Keep service credentials server-side.
5. Use immutable staged object IDs, operation IDs, SHA-256 of decoded bytes, content type, dimensions, byte length, owner/site scope, and durable upload status.
6. Finalize parent references only after the stored object is verified; make the metadata operation idempotent and concurrency-safe.
7. Reconcile all legacy image keys against all parent references in read-only mode first. Report missing references and orphan candidates; never auto-delete them.
8. Preserve the existing image key and embedded-data compatibility path until exact byte parity and rollback are proven in an isolated test.
9. Add synthetic tests for oversized files, malformed data URLs, MIME mismatch, interrupted uploads, timeout after commit, duplicate retries, same key/different digest, broken references, concurrent parent edits, and restore parity.

## 7. Decisions and non-actions

- No production or test database operation was performed.
- No image or document payload was read, exported, copied, hashed, or changed.
- No Supabase Storage bucket/object, schema, policy, SQL, Auth identity, permission, or endpoint was created or modified.
- No Netlify setting, deployment, merge, or source application code was changed.
- The report is documentation-only and does not authorize a storage migration or production security change.

## 8. Evidence files

- `maintenance-site/app.js`
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/data.js`
- `docs/audits/2026-12-07/LEGACY_IMAGE_STORAGE_AND_BACKUP_SCOPE_REVALIDATION_2026-12-07.md`
- `docs/audits/2026-12-07/LIVE_SAVE_CONCURRENCY_AND_INVOICE_IMAGE_CONSISTENCY_AUDIT_2026-12-07.md`
- `ATTACHMENT_FAILURE_AND_RECOVERY_TEST_MATRIX.md`
- `CONCURRENCY_AND_ATTACHMENT_SAFETY_DESIGN.md`
