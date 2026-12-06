# Production user-role distribution and site-assignment metadata — 2026-12-06

## Scope

Read-only aggregate query against the production `app_storage` row with key `users`. The query expanded the JSON array only to aggregate counts by `role_name` and `site_id`. It did not return usernames, names, emails, passwords, hashes, phone numbers, or individual site identifiers.

No writes, DDL, DML, role changes, or account changes were performed.

## Current role distribution in app_storage

The current users collection contains 9 records:
| Existing role_name | Count |
|---|---:|
| أدمن | 1 |
| فني | 1 |
| مسؤول صيانة | 4 |
| مهندس صيانة | 3 |
| مدير الصيانة | 0 |
| مشرف الصيانة | 0 |
| **Total** | **9** |

No records in this snapshot use the approved labels `مدير النظام`, `مدير الصيانة`, `مهندس الصيانة`, `مشرف الصيانة`, `الفني`, or `مسؤول الصيانة` exactly. The existing values are legacy labels. Do not automatically rename or remap any user.

## Site assignment metadata

- All 9 user records have a non-empty `site_id`.
- The 9 records reference 4 distinct site IDs.
- The actual site identifiers and user identities were not returned.

This confirms site assignments exist in the legacy user collection, but it does not establish that the current API enforces them. The current data handler still returns whole collection arrays and has no trusted per-user/site filtering.

## Reconciliation note

The normalized `public.users` table contains 1 row in the same point-in-time schema snapshot, while the legacy `app_storage.users` collection contains 9 records. The normalized `public.sites` table contains 1 row, while the legacy `app_storage.sites` collection contains 17 records. These are different storage models and must not be treated as synchronized without explicit mapping evidence.

## Required handling

1. Preserve all 9 legacy user records and their current role/site values during any future migration.
2. Build a reviewed mapping from each legacy role label to the six approved roles; ambiguous mappings require explicit business approval.
3. Do not infer the missing manager/supervisor accounts should be created automatically.
4. Verify each of the 4 existing site assignments against the canonical site records without exposing user identities in reports.
5. Implement trusted server-side site membership and RLS before relying on the browser's site filters.
6. Test every mapped role/site combination in a separate environment before any live identity cutover.

## Safety status

Aggregate metadata only. No individual user data, credentials, or site identifiers were exposed in the result. No production account, role, or site data was changed.
