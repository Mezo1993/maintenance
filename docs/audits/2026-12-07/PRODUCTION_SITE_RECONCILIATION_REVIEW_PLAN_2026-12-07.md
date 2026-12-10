# Production site-reconciliation review plan — 2026-12-07

## Purpose and safety boundary

This document defines a human-reviewed, read-only reconciliation process for records that could not be assigned to a canonical site from the latest metadata-only production audit.

It contains aggregate classifications only. It intentionally excludes record IDs, raw site values, site names, user names, account identifiers, descriptions, financial details, and image content. It does not contain a row-by-row export or a mapping proposal.

**No production record is to be updated, deleted, hidden, re-created, or reassigned by this plan.** No SQL mutation, migration, RLS/grant/Auth change, membership change, merge, or deployment is authorized by this document.

The source inventory is a point-in-time snapshot. Production may have changed since it was captured; all counts and references must be revalidated immediately before any later reconciliation activity.

## Evidence baseline

The current evidence is the read-only aggregate report:
`PRODUCTION_COLLECTION_SITE_METADATA_REVALIDATION_2026-12-07.md`.

| Area | Current aggregate classification | What is known | What is not established |
|---|---:|---|---|
| Purchase requests | 10/24 unresolved | 3 equipment references do not resolve; 7 have neither equipment nor direct site reference | Intended site, request ownership, whether the reference was mistyped or obsolete |
| Spare parts | 45/97 unresolved | No equipment link; stored site value does not match canonical IDs, names, or aliases inspected | Whether legacy code, retired site, import, or data-entry issue explains the value |
| Invoice headers | 25/51 unresolved | Header site value does not match canonical IDs, names, or aliases inspected | Whether invoices belong to a renamed/retired site or have a legacy mapping |
| User assignments | 6/9 non-exact | 5 display-name-only matches and 1 unmatched value; duplicate normalized site display names exist | Which immutable site ID is intended; whether one user requires multiple site memberships |
| Transfers | 2/5 missing source | All have destination; none has lifecycle status/stage; current equipment location equals destination for all 5 | Whether source omission is historical, incomplete, or erroneous; transfer approval/completion state |
| Activity log | 109/109 without resource/site reference in inspected fields | Current inspected record shape does not expose a reliable site/resource relationship | Event ownership and safe site-level filtering |

The invoice equipment association check found 28 equipment references across 26 invoice headers; all 28 resolve and agree with their respective header site. This does not resolve the separate 25 unmatched invoice header values.

## Reconciliation protocol

### Stage A — Revalidate without exposing records

1. Re-run read-only aggregate counts and reference checks against the live production snapshot.
2. Confirm collection totals and unresolved classifications have not changed.
3. Generate a temporary restricted review extract only if an authorized human reviewer needs record-level evidence. Keep it outside public GitHub and ordinary project documentation.
4. Minimize the extract to opaque review token, collection, reference-health category, timestamps needed for interpretation, and the minimum relationship evidence. Exclude credentials, personal details, free-text descriptions, and image payloads.
5. Keep the mapping between opaque review tokens and source record IDs in a separately controlled location. Do not commit it to the repository.

### Stage B — Evidence required for a proposed mapping

A candidate site assignment is not acceptable merely because a text value resembles a site name. A reviewer must provide:

- an exact canonical `site_id` selected from the current site catalogue;
- evidence from a trusted business source (for example, an approved transfer record, source document, equipment relationship, or authorized site register);
- explanation of why competing candidate sites were rejected;
- reviewer identity and review timestamp in the controlled audit process;
- independent approval by the designated data/business owner;
- confirmation that the mapping does not alter historical meaning or cross-site confidentiality.

For user assignments, verify the person's authorized operational scope independently. A legacy single-site field must not be expanded into multiple memberships by inference.

### Stage C — Per-collection decisions

**Purchase requests**
- A valid equipment reference may support site resolution only after the reference is confirmed against the current equipment record.
- A dangling equipment reference must be reviewed against source paperwork and request history.
- Records with neither equipment nor site require an accountable business owner to identify the originating site.
- Do not default these requests to the reviewer's site or a global site.

**Spare parts**
- For unlinked rows, verify source inventory, warehouse/site register, import provenance, and any parent transaction.
- Do not infer site from part description, current stock location, or a similarly named site.
- Preserve the original value in the controlled audit trail if an approved correction is ever made.

**Invoice headers**
- Verify against the authoritative invoice document and validated equipment associations.
- Where a header has no equipment association, require independent finance/business evidence for the site.
- Do not use image-key naming or spare-part text as the sole site proof.
- Any future correction must preserve invoice identity, amounts, attachments, and audit history.

**User assignments**
- Exact immutable site ID is required; display-name matching is insufficient, especially with duplicate names.
- Confirm the user's job scope and explicit site authorization with the accountable manager.
- Do not change role, password, Auth identity, or site membership as part of site-value reconciliation.

**Transfers**
- Inspect timestamps, source/destination evidence, approvals, handover/receipt evidence, and asset history.
- Do not infer lifecycle state from the fact that current equipment location equals destination.
- Missing source must remain unresolved until independently supported.
- Future lifecycle enforcement must distinguish request, approval, source handover, destination receipt, and final asset-location update.

**Activity log**
- Keep global audit access restricted to the approved global security role until event-to-resource references are trustworthy.
- Do not retrofit site association from display text or actor name.
- A future event schema should store immutable resource type/ID and trusted site context at event creation.

### Stage D — Approval and execution gate

A proposed mapping must be recorded in a controlled change register with:
- opaque review token;
- source collection and field;
- original-value fingerprint (not raw value in public documentation);
- approved canonical site ID;
- evidence reference held in the controlled system;
- reviewer and independent approver;
- reason and effective date;
- expected affected relationships and user-visible effects;
- pre-change aggregate snapshot;
- rollback/compensation plan;
- post-change verification query and acceptance result.

No production change may occur until there is explicit owner approval for the exact proposed batch and operation, a verified recent restorable backup, a tested isolated procedure, and a concurrency-safe plan that accounts for records changing during review.

Do not use broad UPDATE statements, fuzzy matching, mass reassignment, or destructive cleanup. Prefer individually reviewed, narrowly scoped, auditable corrections in a transaction or approved application workflow, with preconditions that fail if the source row changed since review.

## Authorization and rollout implications

- Do not turn on site-scoped filtering or RLS while unresolved records would become silently invisible to their legitimate owners.
- Do not leave all records globally visible as a workaround.
- First establish trusted Supabase Auth identity mapping and explicit site memberships; then test role/action/resource policies and record-level site resolution in an isolated environment.
- The live collection API currently loads and writes whole arrays. The pure site resolver is not integrated into that API and cannot by itself secure the current whole-collection endpoint.
- A safe transition requires a backward-compatible, record-level API with trusted principal resolution, per-record authorization, concurrency protection, and idempotent writes. That implementation remains a design prerequisite, not a production action.

## Acceptance criteria for closing reconciliation

Reconciliation is not complete until:
1. the fresh production snapshot is reconciled against the controlled review register;
2. every record has either an evidence-backed canonical site assignment or an explicit unresolved/exception disposition;
3. every proposed correction has independent approval and a tested rollback/compensation plan;
4. all related equipment, invoice, transfer, user-membership, and audit relationships remain consistent;
5. pre/post aggregate checks prove no records were lost, duplicated, or unintentionally moved;
6. the audit trail records who approved and executed each change;
7. authorization tests demonstrate that users cannot read or mutate resources outside their authorized site scope.

## Current decision

**Review-only plan. No record-level mapping has been approved. No production data or configuration has been changed.** All ambiguous cases remain unresolved pending trusted evidence and explicit approval.