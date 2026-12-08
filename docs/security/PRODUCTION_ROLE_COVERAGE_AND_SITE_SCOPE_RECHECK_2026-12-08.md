# Production User Role Coverage and Site-Scope Snapshot — 2026-12-08

## Scope and safety
Read-only snapshot of `app_storage` collections `users`, `roles`, and `sites`, plus frontend role mapping on `main`.
No account, role, site assignment, permission, schema, or source changes were made. Credential values were not retrieved or included.

## 1. Latest data counts
- Users: 9.
- Role definitions: 4.
- Sites: 17.
- All 9 user records have a non-empty `role_name` and `site_id` in the latest aggregate check.
- Role-name distribution:
  - `مسؤول صيانة`: 4
  - `مهندس صيانة`: 3
  - `أدمن`: 1
  - `فني`: 1

The aggregate snapshot does not establish whether all referenced site IDs resolve to the intended business sites. Prior forensic work found legacy site-name/ID mismatches and ambiguous duplicate site names; those must remain unresolved until authoritative mapping evidence is available.

## 2. Frontend role mapping
The current frontend maps exactly these labels to levels:
- `فني`: 0
- `مسؤول صيانة`: 1
- `مهندس صيانة`: 2
- `مدير الصيانة`: 3
- `أدمن`: 4

The six approved business roles are:
1. مدير النظام
2. مدير الصيانة
3. مهندس الصيانة
4. مشرف الصيانة
5. فني
6. مسؤول الصيانة

Coverage gaps:
- No explicit `مدير النظام` mapping.
- No explicit `مشرف الصيانة` mapping.
- `أدمن` is a current application label but must not be assumed to mean `مدير النظام` without business confirmation.
- `مدير الصيانة` exists in code but has no current user in the latest role distribution.
- No role reassignments should be inferred from the current numeric levels.

## 3. Authorization model limitations
The current application uses frontend role levels to decide tab visibility and CRUD controls. The API handler and production database access path have already been found to lack effective authenticated per-role and per-site enforcement. Hiding controls in the browser is not a security boundary.

The current role ladder is not a complete permission matrix. It does not independently define read/create/update/delete/approve permissions per business object, nor server-side company/branch/site scopes.

## 4. Classification
| Finding | Classification |
|---|---|
| 9 users, 4 role labels, 17 sites | Confirmed current aggregate snapshot |
| Role distribution above | Confirmed current aggregate snapshot |
| Two approved roles have no explicit frontend mapping | Confirmed source gap |
| Existing `أدمن` equals `مدير النظام` | Unconfirmed; do not assume |
| Existing user site assignments are all semantically correct | Not established |
| Frontend role level is sufficient authorization | False; server-side checks absent in inspected API path |

## 5. Safe next design steps (not executed)
1. Preserve all nine user records and current role assignments.
2. Obtain business confirmation of what current `أدمن` means before mapping it to any approved role.
3. Define a six-role permission matrix for each action and object, including approval rights.
4. Define company, branch, and site scopes independently of role level.
5. Resolve user site references against authoritative site records without guessing.
6. Implement authentication and authorization server-side before removing or changing legacy login.
7. Keep legacy account credentials private; never export them into reports or frontend bundles.
8. Plan account migration with identity linking and rollback; never reset or replace accounts in bulk.
9. Test access boundaries with synthetic identities in a truly isolated environment.
10. Obtain explicit approval before changing accounts, roles, RLS, grants, or production behavior.

## 6. Change status
No user changes, role reassignment, RLS/GRANT changes, production writes, merge, or deployment.
