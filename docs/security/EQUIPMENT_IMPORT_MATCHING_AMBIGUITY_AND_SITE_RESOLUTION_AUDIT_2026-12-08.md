# Equipment Import Matching Ambiguity and Site Resolution Follow-up — 2026-12-08

## Scope and source
Static inspection of `maintenance-site/app.js` on `main`:
- SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Component: `Bh` (equipment JSON merge).
- No import was run. No production records were changed.

## 1. Existing equipment matching can collapse duplicate normalized names
The importer builds a lookup object keyed by normalized `name || equipment_id`. When two existing records normalize to the same key, the later record overwrites the earlier lookup entry.

Consequences:
- A source row may match one of multiple existing equipment records without presenting ambiguity to the user.
- The matching key is name-based rather than a verified immutable asset identifier.
- The normalization strips a leading `022-`, trims, and uppercases; distinct source identifiers may therefore collapse to the same normalized key.

Classification: confirmed source behavior; no evidence that a specific production record was incorrectly matched.

## 2. Site resolution chooses the first name match
For each imported site, the code tries exact site_id first, then compares imported site_name/aliases to existing site names. The lookup uses the first matching site in the current array.

Consequences:
- Duplicate site names or aliases can resolve to the wrong site_id without a conflict prompt.
- This is particularly important because prior read-only audits found duplicate site names and unresolved legacy site references.
- An imported site_id that does not match an existing site can fall through to name matching; that may be appropriate for ID migration but requires explicit review when names are ambiguous.

Classification: confirmed source behavior; no evidence that a specific import has misassigned a site.

## 3. Unresolved site can produce a new equipment record with empty site_id
When an imported equipment row has a site_name that does not resolve in the mapping, the new equipment object receives an empty site_id. The import preview counts the equipment but does not require the operator to resolve the missing site before enabling merge.

Consequences:
- New equipment can be imported without a valid site assignment.
- This may undermine branch/site isolation and operational reporting.
- A preview count alone does not guarantee that every new record has a valid site.

Classification: confirmed source behavior.

## 4. Input validation is shallow
The importer verifies that `equipment` is an array, but the inspected code does not comprehensively validate:
- that each equipment entry is an object;
- required stable identifiers;
- duplicate normalized names within the import file;
- duplicate or conflicting site IDs/names/aliases;
- equipment-to-site resolution for every row;
- field types and lengths;
- total file size and number of rows.

Malformed rows may be skipped or cause parsing/merge errors depending on their shape. The code does not provide a complete row-level validation report.

Classification: confirmed missing validation in inspected path.

## 5. Two separate writes remain non-atomic
When new sites are present, the importer saves the site collection first, then saves equipment. If the second write fails, newly added sites may persist without the associated equipment import. If the first write fails, the equipment write is not attempted. This is consistent with the previously documented multi-collection partial-write risk.

## 6. Safe target behavior (not implemented)
1. Match by immutable equipment ID/asset number where available; use name only as a review hint, never an automatic unique key when duplicates exist.
2. Build duplicate groups before matching, both in the source file and current records.
3. Require explicit human resolution for duplicate equipment names, duplicate site names, unknown sites, and conflicting site IDs.
4. Reject or quarantine unresolved rows from the import; do not silently assign an empty site_id.
5. Validate the full JSON schema, row count, file size, field lengths, and relationship integrity before presenting the preview.
6. Show per-row actions and a downloadable error report; no partial commit.
7. Apply site and equipment changes through a single authenticated, transactional server-side operation with optimistic concurrency control.
8. Re-read and verify exact IDs and relationships after commit; a matching array length is not sufficient.
9. Preserve all existing values unless the operator explicitly selects a reviewed correction; do not auto-normalize identity fields in production.
10. Test with synthetic fixtures only, including duplicate names, duplicate sites, missing site, stale IDs, malformed rows, and write failures.

## 7. Change status
No production writes, schema changes, permission changes, code edits, merges, or deployments.
