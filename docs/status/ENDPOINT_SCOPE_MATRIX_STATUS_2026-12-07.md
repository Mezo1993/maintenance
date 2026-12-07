# Status delta — endpoint/action and collection-scope matrix (2026-12-07)

## Completed

Added:
- `docs/architecture/2026-12-07/ENDPOINT_ACTION_AND_COLLECTION_SCOPE_MATRIX_2026-12-07.md`

The matrix maps logical API commands to:
- required policy actions and the six approved roles;
- trusted record/site-resolution sources;
- related records and cross-site scope;
- field-level, assignment, concurrency, idempotency, attachment, and audit requirements;
- action vocabulary still missing from the current policy helper.

## Confirmed current-code boundary

Re-read current remediation-branch blobs:
- `data.js`: `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b`
- `authorization-policy.js`: `69ce22ebf20e7774c4dcbd6c7ce7d08b903359f1`
- `site-resolution.js`: `5d75d91d3f9644bb751336f48b279cefe5a2d8cf`

The live handler still does not import either helper. It still serves whole-array GET/POST requests. The resolver and policy are reference modules only.

Additional design gaps recorded:
- System-admin `operational.read` is not globally scoped by the current helper; it still requires a resource site and membership. General oversight may require a separate global read-only action.
- Missing explicit actions for equipment CRUD/retirement, user self-profile/directory, invoices, attachments, transfer handover/receipt, site directory, exports, and future device readings.
- Technician authorization is record-specific and cannot be safely enforced by a collection-level decision.
- Current site resolver does not yet cover every requester/part relationship for purchase requests and spare parts.
- Legacy unresolved records must remain restricted; no inferred mappings or backfills.

## Actions not taken

No source or test code changes; no production SQL/DDL/DML; no RLS or GRANT/REVOKE; no Auth, user, role, or membership changes; no Netlify configuration changes; no merge or deployment.

## Test evidence

No tests were added or run in this documentation-only step. Latest previously verified code CI remains run `47756860300` with 132 passed, 0 failed, 0 skipped on code commit `9ca5e00b041b2c56c1d7c2af38dbd10ce540251d`. This does not verify live authorization.

Production remains **NOT READY** for merge/deployment; PR #1 stays Draft.
