# Legacy Data Compatibility and Controlled Storage Transition Blueprint

**Date:** 2026-12-07  
**Status:** Architecture proposal / read-only design  
**Production safety:** No schema, data, API, Auth, role, permission, storage, or deployment change is authorized by this document.

## 1. Objective and non-negotiable preservation rules

Define a gradual path from the current `public.app_storage` JSON-collection model toward a secure, transactional, record-level API without losing existing or concurrently created records.

The first authentication/security release must not become a broad data-model rewrite.

Mandatory rules:
- Preserve all 12 current collection keys and every existing record identifier and business relationship.
- Preserve records created or edited while analysis and staged development continue.
- Never replace production with a stale backup or sanitized fixture.
- Never use a full historical snapshot as a production restore over newer live data.
- No destructive cleanup, key removal, table drop, truncate, bulk delete, or credential cleanup as part of this design.
- No production dual-write, shadow-write, backfill, migration, or cutover without explicit approval and a verified reconciliation/rollback procedure.
- Do not assume a source snapshot remains current; production continues to change.
- Never expose password fields, identity mapping data, tokens, or secrets to the browser, exports, logs, or test fixtures.

## 2. Current legacy contract (confirmed from inspected source)

The current application uses 12 collection keys:
`users`, `equipment`, `workorders`, `pmplans`, `purchaserequests`, `transfers`, `sites`, `spareparts`, `activitylog`, `invoices`, `accessories`, and `readings`.

The current handler:
- Reads a full JSON value for a collection key from `app_storage`.
- Accepts POST of an array and upserts the whole collection value.
- Does not enforce verified user identity, role, site, or record-level authorization.
- Does not provide a durable expected-version compare-and-swap or idempotency contract.
- Is used by workflows that perform some business operations as multiple HTTP requests.

The current browser has a client-side read-before-write snapshot check, but the check and subsequent full-array upsert are separate requests. It cannot prevent a race between clients.

These are findings in the inspected repository source. The deployed Netlify artifact has not been independently verified.

## 3. Data domains and compatibility classification

| Legacy collection | Data domain | Compatibility requirements before any new path |
|---|---|---|
| users | application identities and account metadata | preserve stable legacy user IDs; isolate credential fields; no automatic role alias mapping |
| equipment | assets and current state | preserve equipment IDs, serial/asset identifiers, site relationships, and status history |
| workorders | maintenance execution | preserve work-order IDs, equipment references, assignments, status and history |
| pmplans | preventive maintenance | preserve plan IDs, equipment references, schedules and recurrence semantics |
| purchaserequests | procurement requests | preserve request IDs, equipment references, lines, approval state and supplier relationships |
| transfers | asset movement lifecycle | preserve transfer IDs, source/destination, event chronology and historical ambiguity |
| sites | company/branch/site catalogue | preserve canonical site IDs and unresolved legacy labels; no automatic remapping |
| spareparts | inventory/parts | preserve part IDs, stock quantities, invoice/equipment links and movement history |
| activitylog | audit/activity history | preserve append-only semantics where established; treat unresolved scope as restricted |
| invoices | financial documents | preserve invoice IDs, line relationships, image references, amounts and dates |
| accessories | accessories and assignments | preserve IDs, equipment/site links and movement semantics |
| readings | measurements | preserve IDs, timestamps, units, equipment/device links; zero current rows does not justify omitting the domain |

A future normalized schema must be mapped field-by-field to the real legacy payload shape. Do not infer column meaning, enum values, date/time zones, numeric precision, or null semantics from field names alone.

## 4. Recommended transition pattern: expand, prove, contract

Use a staged expand/prove/contract approach. No stage implies permission to perform production work.

### Stage A — freeze the contract, not the live data

- Record current key names, payload shape, stable ID rules, relationship fields, and save call sites.
- Identify every browser function and server endpoint that reads/writes each collection.
- Record the exact deployed build/function commit when Netlify evidence becomes available.
- Capture only schema and aggregate metadata for production; do not copy credential-bearing records into documents.
- Keep a versioned mapping specification with source field, target field, transform, null behavior, validation, and reverse-compatibility decision.
- Treat unknown fields as preserved opaque data until their meaning is established; do not silently discard them.

### Stage B — build isolated compatibility adapters

- Use synthetic fixtures only.
- Prove that the proposed adapter can read the old collection shape without mutating it.
- Prove serialization/deserialization round-trips preserve IDs, Arabic text, dates, numbers, nulls, arrays, nested objects, and unknown fields.
- Test malformed/dangling references and historical records.
- Compare normalized output to legacy input in memory or isolated storage.
- Do not connect the adapter to production credentials or production write endpoints.

### Stage C — introduce a new authenticated operation path in isolation

- Implement verified Auth session handling and trusted principal resolution first.
- Expose narrow business operations, not arbitrary whole-collection replacement.
- Each operation loads authoritative state server-side, checks role/action/site/record scope, validates relationships, and commits a transaction.
- Add expected-version checks and idempotency for retryable commands.
- Keep legacy collection IDs as stable external identifiers during the compatibility period.
- Never trust client-supplied actor, role, site membership, approval state, or current version.
- Preserve the existing UI contract through an adapter only after the new operation behavior is proven.

### Stage D — synthetic parity and failure tests

- Run old and new read adapters against the same synthetic fixture set.
- Compare canonical records and relationship graphs.
- Exercise concurrent create/edit, stale version, duplicate retry, and interrupted multi-step operations.
- Test invoice header + lines + image association as one recoverable aggregate.
- Test transfer event + asset location change as one transaction.
- Test role/site isolation on list, direct ID, related record, export, and attachment operations.
- Confirm all 12 domains retain expected behavior.
- Test rollback by switching the isolated application back to the previous verified adapter/version, without reverting stored business data.

### Stage E — production readiness review (not authorized)

Before any production pilot, all of the following must be evidenced:
1. A current backup with an independently tested restore path and a documented RPO/RTO.
2. Exact deployed artifact, Netlify build context, environment variables, and production branch confirmed through authorized read-only evidence.
3. A schema-compatible isolated environment and repeatable build pipeline.
4. Approved six-role action/resource/site-scope matrix.
5. Data mapping and relationship validation signed off.
6. Concurrency, idempotency, authorization, attachment, transfer, and rollback tests passed.
7. A change-specific impact assessment and monitoring plan.
8. Explicit owner approval for the exact production changes and rollout window.

## 5. Production data reconciliation model

If a later approved migration is required, it must account for continuous writes. A one-time export followed by bulk import is not sufficient.

A safe reconciliation design must define:
- A consistent snapshot boundary or database-native change capture mechanism.
- How writes occurring after the snapshot are captured and replayed.
- A stable source identity for each record.
- A monotonic version or reliable change sequence.
- Conflict policy for simultaneous edits.
- Duplicate detection and idempotent replay.
- Referential integrity checks across collections.
- A cutover barrier or equivalent mechanism to avoid an untracked write gap.
- A final delta reconciliation after the barrier.
- A rollback strategy that preserves writes accepted during the pilot.

Do not assume that `updated_at` generated by the current handler is a sufficient change sequence or concurrency token. It is not currently used as an atomic precondition.

If no reliable change capture or safe write barrier can be implemented, do not attempt a live migration while users are writing. First design a maintenance window or another explicitly approved zero-loss synchronization method.

## 6. Dual-read / dual-write restrictions

### Dual-read

A read-only shadow comparison may be considered only in an isolated environment or after a separately approved production privacy review. It must:
- avoid exposing shadow data to the user;
- compare only authorized records;
- redact sensitive fields;
- avoid extra load that could affect production;
- log mismatches without logging full sensitive payloads.

### Dual-write

Do not use naive application-level dual-write. A client or server writing to two stores sequentially can succeed in one and fail in the other. Retries can duplicate one side, and concurrent updates can diverge.

A dual-write design is unacceptable unless it has:
- a single authoritative commit boundary or transactional outbox/change log;
- idempotent replay;
- durable failure tracking;
- reconciliation and alerting;
- a defined source of truth at every stage;
- tested recovery from each partial-failure point.

Prefer a transactional server-side command that updates one authoritative store and records an outbox event in the same transaction, then asynchronously projects to a secondary read model. This is a future option, not a current implementation decision.

## 7. Collection-specific transaction boundaries

### Equipment and work orders
- A work order must reference an existing equipment record.
- Site scope must be derived from canonical persisted equipment/site relationships.
- Assignment and status transitions must be explicit operations.
- Concurrent edits to different work-order fields require a documented merge policy; status transitions require state/version validation.

### Preventive maintenance plans
- Preserve recurrence definitions and timezone interpretation.
- Due-work generation must be idempotent.
- Avoid creating duplicate work orders on retry.

### Purchase requests and invoices
- Header, line items, approval events, and attachment references need a defined aggregate boundary.
- Financial amounts require precision/rounding rules and validation.
- Partial save must be represented as recoverable pending state, not success.

### Transfers
- Source and destination sites must resolve to canonical site IDs.
- Asset current location and transfer event history must commit consistently.
- Historical transfers with missing source values must remain unchanged until individually reconciled; do not infer missing values from current equipment location.

### Spare parts and accessories
- Stock changes should be immutable movements or transactional deltas, not blind replacement of a shared quantity array.
- Concurrent issue/return must prevent negative stock unless an explicitly approved exception policy exists.
- Preserve existing references even when a record is currently unassigned.

### Activity log
- Preserve historical events.
- Do not rewrite actor identity or site scope without reliable evidence.
- New audit events should use server-derived actor identity and be append-only for ordinary application roles.

### Readings
- Keep measurement value, unit, timestamp, equipment association, and source/device identity distinct.
- Do not create device ingestion tables or integrations in this phase.
- Future device data must have independent device authentication and must not inherit human user roles.

## 8. Identity and role compatibility

- Keep every existing legacy `user_id` stable.
- Keep the approved two-account owner decision: separate company email addresses, Auth UUIDs, application user IDs, roles, memberships, and sessions.
- Do not merge the owner's two identities or allow privilege inheritance.
- Do not map legacy role labels to the six approved roles automatically.
- Preserve unresolved role/site assignments for manual, owner-approved reconciliation.
- Never migrate legacy password values into synthetic fixtures, logs, Git, or client payloads.
- A future credential transition must define reset/re-enrollment and recovery; it must not expose or copy current password material.

## 9. Validation and reconciliation reports

Before any approved cutover, produce a non-sensitive reconciliation report containing:
- Source and target record counts by collection.
- Count of inserted/updated/unchanged records.
- Stable-ID uniqueness results.
- Reference validity counts by relationship type.
- Site ownership and unresolved-scope counts.
- Duplicate/conflicting identity counts.
- Attachment object count and byte-integrity checks without public URLs.
- Financial totals/control sums where appropriate and approved.
- Event chronology and transfer consistency checks.
- Difference counts and reviewed exception list.
- Snapshot/change-capture watermark and final delta count.

Do not include passwords, tokens, private email mappings, personal contact data, invoice contents, or private attachment URLs in the report.

Count equality alone is not proof of parity. Validate record identity, normalized content, relationships, and critical aggregate invariants.

## 10. Rollback model

Rollback must be an application-routing/version rollback, not a database rewind that discards newer records.

Required controls:
- Keep the previous compatible application/API release available.
- Preserve all records written during the new-path pilot.
- If the new path writes into a new store, define reverse synchronization or a safe authoritative handback before cutover.
- Do not restore a full older backup over live production.
- Keep migration ledgers and operation IDs to reconcile partial progress.
- Rehearse rollback in isolated environment with concurrent writes and interrupted operations.
- If reverse synchronization cannot be proven lossless, stop before production cutover.

## 11. Current blockers

- The test Supabase project is normalized and empty; it does not match the legacy `app_storage` contract.
- Exact deployed Netlify artifact/settings remain unverified.
- Readable frontend source and reproducible build provenance remain incomplete.
- The six-role action/resource/site-scope policy is not approved in a complete matrix.
- No approved production backup/restore evidence has been newly established in this stage.
- The current collection handler is not authenticated and uses whole-array writes.
- No production change-capture or safe write barrier has been designed or tested.

## 12. Decisions and non-actions

**Recommended:** Preserve `app_storage` as the compatibility boundary during the first authentication rollout; implement a narrow authenticated API alongside it in an isolated environment; migrate business operations one at a time only after parity and failure testing.

**Not decided:** Whether the long-term canonical store remains JSON collections, becomes normalized relational tables, or uses a hybrid model. This requires workload, reporting, integrity, and operational requirements analysis.

**Not performed:** No production reads or writes for this design; no SQL, migration, schema, RLS, grant, Auth, role, membership, storage, Netlify, deployment, merge, dual-read, dual-write, backfill, or cutover operation.

## 13. Related evidence

- `docs/architecture/2026-12-07/CONTROLLED_AUTHENTICATION_MIGRATION_ARCHITECTURE_2026-12-07.md`
- `docs/architecture/2026-12-07/CONTROLLED_AUTHENTICATION_MIGRATION_PLAN_2026-12-07.md`
- `docs/audits/2026-12-07/LIVE_COLLECTION_API_TRANSFER_INTEGRATION_BOUNDARY_REVIEW_2026-12-07.md`
- `docs/audits/2026-12-07/LIVE_SAVE_CONCURRENCY_AND_INVOICE_IMAGE_CONSISTENCY_AUDIT_2026-12-07.md`
- `docs/testing/2026-12-07/ROLE_BASED_BROWSER_TEST_MATRIX_AND_SYNTHETIC_FIXTURE_PLAN_2026-12-07.md`
- `docs/testing/2026-12-07/API_AUTHENTICATION_AUTHORIZATION_CONTRACT_TEST_SPEC_2026-12-07.md`
