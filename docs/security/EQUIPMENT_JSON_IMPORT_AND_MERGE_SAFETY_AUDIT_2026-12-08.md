# Equipment JSON Import and Merge Safety Audit — 2026-12-08

## Scope
Static inspection of `maintenance-site/app.js` on `main`.
- Source SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Reviewed the equipment JSON merge component and its write sequence.
- No file was uploaded, no merge button was pressed, and no production request or write was performed.

## Confirmed import flow
The UI accepts `.json,application/json`, reads the selected file with `File.text()`, parses it with `JSON.parse`, and checks only that `equipment` is an array. It then calculates a preview. There is no visible file-size cap, record-count cap, maximum string-length validation, per-record schema validation, or explicit duplicate/identity validation before preview.

The merge component is intended to add new equipment and fill blank or corrupted fields in existing equipment. Matching is performed using a normalized equipment name (falling back to equipment_id for the existing records, but the incoming record match key is derived from its name). This matching strategy can be ambiguous where names are missing, duplicated, or changed. The code does not establish a guaranteed unique immutable key for every incoming record.

## Preview merge behavior
- New site records may be created from the incoming `sites` list when no existing site is matched by site_id or exact normalized site name/alias.
- New equipment rows are appended, with site_id mapped from the imported site_name; if no mapping is found, the imported equipment may be assigned an empty site_id.
- Existing equipment is not generally overwritten. The merge fills selected empty fields and repairs selected values containing the Unicode replacement character.
- The preview logic also normalizes selected existing equipment name/barcode values by removing a leading `022-`, and adjusts selected corrupt status/condition/last_modified_by values. These are real mutations to the in-memory proposed merge and would be persisted if the operator confirms.
- The import file's site/equipment properties are used without comprehensive validation of types, lengths, referential integrity, or allowed field values.

## Confirmed multi-write risk
On confirmation, if new sites exist, the component first calls `il("sites", f.siteList)` and updates site UI state. It then calls `il("equipment", f.next)` and updates equipment UI state. These are separate full-array writes, not one transaction.

If the site write succeeds but the equipment write fails, the site changes remain persisted while the equipment merge is incomplete. Conversely, if the equipment write has an ambiguous post-write verification outcome, the UI may show a merge failure even though the server may already have accepted the write. No compensating transaction or rollback is present in this flow.

## Error and user feedback
JSON parse/validation errors are displayed in the component. The confirm button is disabled while the merge is running. The preview explicitly states that no data is saved until confirmation. These are positive UX safeguards, but they do not replace server-side validation, uniqueness guarantees, or transactional persistence.

## Classification
| Finding | Classification | Risk |
|---|---|---|
| Only checks that `equipment` is an array | Confirmed validation gap | Malformed or oversized records may reach merge logic |
| No visible file size or record count bound | Confirmed omission | Resource exhaustion / browser performance risk |
| Incoming matching relies on normalized name | Confirmed design weakness | Wrong match or duplicate append if names are ambiguous |
| Site mapping can leave empty site_id | Confirmed behavior | New equipment may be imported without a valid site association |
| Sites and equipment saved in separate calls | Confirmed design defect | Partial merge if second operation fails |
| Selected existing equipment fields are normalized/repaired during merge | Confirmed behavior | Operator must review preview carefully; not a pure additive import |
| Preview and explicit confirmation before writes | Positive safeguard | Reduces accidental immediate import, but does not guarantee correctness |

## Recommended design-only remediation
1. Require a versioned import schema and validate every field, type, length, allowed value, and relationship before showing a preview.
2. Enforce file-size and row-count limits before parsing and processing.
3. Match using stable immutable equipment identifiers; flag duplicate/missing identifiers and ambiguous name matches for manual resolution.
4. Reject unresolved site references rather than silently creating equipment with an empty site_id.
5. Generate a deterministic preview that shows every proposed field change, including normalization/repair operations, and require explicit per-category approval for non-additive repairs.
6. Replace sequential whole-array writes with one authenticated transactional server operation or a durable staged import workflow with idempotency and reconciliation.
7. Before any production import, use a separately approved plan, verified current backup/restore capability, concurrent-write protection, and a rollback/reconciliation strategy. Do not use the current test project as a disposable sandbox because it contains mirrored sensitive data.

## Change status
Audit documentation only. No application code, database data, users, roles, RLS, Netlify configuration, or deployment was changed.
