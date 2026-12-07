# JSON Export, Import, and Attachment Portability Review
**Date:** 2026-12-07  
**Scope:** Static review of the current branch browser bundle and Netlify data handler  
**Branch:** `maintenance/security-remediation-2026-12-06`  
**Classification:** Confirmed source findings; deployed behavior not independently verified

## Executive finding

The UI labels a clipboard JSON operation as a "complete backup", but the serialized object is a partial business-data snapshot. It omits the activity log and all separate invoice/spare-part image-key collections. The app's equipment merge import is not a restore mechanism and cannot restore those omitted records or attachments. Therefore this UI operation must not be treated as a complete backup or a verified recovery artifact.

## Evidence reviewed

- `maintenance-site/app.js`, fetched from the review branch at blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`.
- `maintenance-site/netlify/functions/data.js`, fetched at blob SHA `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`.
- No live database rows, image payloads, secrets, or user credential values were accessed.

## Confirmed source findings

### 1. The so-called complete JSON backup is incomplete

The report component serializes these properties to the clipboard:

- equipment
- workorders
- pmplans
- purchaserequests
- transfers
- users (after removing `password`, `password_hash`, and `passwordHash`)
- spareparts
- accessories
- readings
- invoices
- sites

It does **not** serialize `activitylog`, nor does it fetch/serialize the separate `invimg-...` or `spimg-...` image-key collections. The UI success text explicitly says the copied records omit passwords and separate images. The backup card nevertheless labels the action "complete backup" and recommends keeping it as an additional rollback copy. That label overstates the actual coverage.

The image-key collections are separate storage keys accepted by the Netlify handler, not members of the parent invoice/spare-parts arrays. Omitting them means parent `image_key` references may survive in exported invoice/part records while their referenced image content is absent from the JSON export.

### 2. This is clipboard export, not a downloadable or verified backup artifact

The operation uses `JSON.stringify(...)` and `navigator.clipboard.writeText(...)`. It does not create a downloadable JSON file, include a manifest/checksum, record a consistent snapshot timestamp/version, or verify that the clipboard contents can be parsed and restored.

The separate CSV/Excel export serializes selected display columns, not complete source records. It is reporting output, not backup material.

### 3. The available import is a narrow equipment merge

The inspected import panel accepts `equipment-merge.json`, parses JSON, and requires an `equipment` array. It computes a preview and, only after the user presses the merge button, persists:
1. the `sites` collection if new sites were identified; then
2. the `equipment` collection.

It does not import invoices, spare parts, work orders, PM plans, users, activity logs, readings, accessories, or image-key collections. It does not restore a full system snapshot. It matches equipment using normalized name and adds new assets; for existing assets it fills selected empty fields and repairs selected malformed values rather than replacing all existing values.

Because site and equipment writes are separate requests, a failure after the site write can leave a partial merge. The flow has no cross-collection transaction or rollback. This is consistent with the previously documented multi-step write risks.

### 4. Server-side image-key support does not make the export complete

The Netlify handler allowlist recognizes the two image-key patterns:
- `invimg-INV-[A-Z0-9]{7}`
- `spimg-SP-[A-Z0-9]{7}`

That establishes that the API supports individual image-key reads/writes. It does not establish that the report export enumerates or includes those keys. Static inspection of the backup serializer shows it does not.

### 5. Credential omission is positive but incomplete as a security boundary

The JSON serializer strips three recognized password property spellings from user records. This is a useful export hygiene measure, but it does not protect the live users collection/API, and it does not establish that every credential-like field in all record shapes is excluded. The export still includes non-password user properties. Do not publish or share the resulting clipboard data without treating it as sensitive business information.

## Risk classification

| Finding | Classification | Operational consequence |
|---|---|---|
| Backup omits activitylog | Confirmed source defect / coverage gap | Audit history is not preserved by this export |
| Backup omits separate image-key arrays | Confirmed source defect / coverage gap | Invoice/part image references may be exported without their image bytes |
| No complete restore/import path | Confirmed source limitation | The clipboard JSON cannot be used as a tested full-system restore |
| Sequential sites/equipment merge writes | Confirmed operational risk | Mid-operation failure can leave partial merge |
| CSV exports selected columns | Confirmed scope limitation | CSV must not be considered a backup |
| Deployed artifact parity | Requires verification | Branch findings are not proof of exact production UI behavior |

## Safe recommendations — design only

1. Rename the current action to **"Export business-data snapshot (partial; excludes audit log and separate images)"** until a complete, tested backup exists.
2. Add a machine-readable manifest describing included collection names, excluded data, export timestamp, schema/app version, record counts, and per-file cryptographic hashes.
3. Design a separate backup process that captures all 12 core collections, activity log, and every referenced image-key value, without exposing credentials. Keep database-level encrypted backups distinct from application exports.
4. Build a restore rehearsal only in an isolated environment with synthetic or approved sanitized data. Verify record counts, canonical hashes, image decoding, parent-to-image references, and audit-history continuity.
5. Design import as preview + validation + conflict report + idempotent operation, with atomic server-side commit or a resumable journal and explicit reconciliation. Do not use client-side compensating writes as rollback.
6. Preserve existing live records and concurrent writes. Before any real restore or import, require a fresh verified backup, a write-freeze/dual-write strategy where appropriate, explicit approval, and a tested rollback/reconciliation plan.

## Explicit non-actions

No application code, tests, database, SQL, schema, records, image payloads, Auth users, roles, site memberships, RLS/grants, Netlify configuration, deployment, PR merge, or production behavior was changed. No live export/import was run. This review is documentation-only.
