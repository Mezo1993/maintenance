# Legacy-to-approved role label mapping proposal — 2026-12-06

## Purpose and status

This is a **design-only mapping proposal** based on the aggregate role labels currently present in the production `app_storage.users` collection and the six approved target role names.

No user records, credentials, or identifiers were read. No role assignments were changed. No account was created, disabled, or remapped.

## Current legacy labels and proposed semantic mapping

| Existing role_name | Count in current legacy users array | Proposed approved role | Mapping confidence | Notes |
|---|---:|---|---|---|
| أدمن | 1 | مدير النظام | High, pending verification | Legacy administrator label; must not inherit direct WO open/close/reopen permissions |
| فني | 1 | الفني | High | Label normalization only |
| مهندس صيانة | 3 | مهندس الصيانة | High | Label normalization only |
| مسؤول صيانة | 4 | مسؤول الصيانة | High | Label normalization only |
| مدير الصيانة | 0 | مدير الصيانة | No current records | Role remains in target model; do not auto-create accounts |
| مشرف الصيانة | 0 | مشرف الصيانة | No current records | Role remains in target model; no distinct legacy role currently observed |

The proposed mapping does not change user identities or site assignments. It is not an authorization grant and must not be used to infer that a person should gain additional capabilities.

## Mandatory safeguards for any future mapping

1. Preserve each legacy `user_id`, username, profile, and `site_id` exactly.
2. Store the original legacy role label and a migration audit record alongside any mapped role; do not destroy the source value.
3. Require one-to-one review of the existing administrator account before mapping `أدمن` to `مدير النظام`.
4. Do not interpret `مدير الصيانة` or `مشرف الصيانة` absence as permission to create replacement accounts.
5. Resolve site membership independently of role. All 9 current legacy users have a non-empty site_id, across 4 distinct site IDs, but the exact site-to-user assignments still require reconciliation against the canonical 17 legacy site records.
6. A role label mapping alone must not activate the new role permissions. Enforce the six-role matrix only after verified Supabase Auth identity, trusted user mapping, site membership, and server-side authorization are operational in a separate environment.
7. Test negative cases explicitly: admin cannot open/close/reopen work orders; manager/engineer/supervisor capabilities follow approved separation of duties; technicians remain assignment-limited; no role receives cross-site access without explicit membership.

## Known reconciliation gap

The current production legacy users collection contains 9 records and 4 distinct role labels. The normalized `public.users` table has 1 row in the point-in-time snapshot, while `public.roles` has 4 rows. These models are not proven synchronized. Before any identity cutover, compare normalized role definitions and legacy role values using metadata-only queries, then build a reviewed source-to-target mapping without overwriting source records.

## Decision

Use the table above as the candidate semantic mapping for future design and testing only. It is **not approval to update existing accounts**, modify role records, issue activation tokens, or enable the new permission model in production.
