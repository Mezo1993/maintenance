# Production role catalogue and active-user role drift review — 2026-12-07

## Classification

Confirmed role-catalogue and client-policy mismatch from read-only production aggregates and source review. No role assignment change is recommended or performed.

## Current production aggregates

- `app_storage.roles` is an array containing 4 distinct string labels:
  - فني
  - مدير الصيانة
  - مسؤول صيانة
  - مهندس صيانة
- The current `app_storage.users` aggregate contains 9 users across 4 distinct role labels:
  - أدمن: 1
  - فني: 1
  - مسؤول صيانة: 4
  - مهندس صيانة: 3

No user identifiers, names, usernames, site assignments, or password values were retrieved for this review.

## Approved role vocabulary

The approved six-role model remains:
1. مدير النظام
2. مدير الصيانة
3. مهندس الصيانة
4. مشرف الصيانة
5. الفني
6. مسؤول الصيانة

## Confirmed drift

1. The current role catalogue does not contain the approved roles مدير النظام or مشرف الصيانة.
2. The active user collection contains the legacy label أدمن rather than the approved label مدير النظام.
3. The reviewed browser role-rank map recognizes legacy labels including أدمن and does not include مشرف الصيانة.
4. The design-stage authorization helper uses the six approved role names and therefore cannot safely authorize legacy role labels without a separately approved explicit mapping.
5. The current production user aggregate does not currently show active users labelled مدير الصيانة or مشرف الصيانة; this does not establish whether those roles are unnecessary or should be assigned.

## Risks

- Role comparisons may silently grant or deny the wrong UI capabilities when legacy labels differ from the approved vocabulary.
- UI role rank is not an authorization boundary; the live API must resolve a trusted role and enforce action permissions server-side.
- Automatic fuzzy/rank-based mapping could accidentally elevate or downgrade users.

## Safe decision

Do not rename the role catalogue, change any user role, or apply the six-role mapping automatically. Prepare an explicit legacy-to-approved mapping table and obtain owner approval for each account/role rule. Preserve original role values and record provenance during any future transition.

## Non-actions

This was read-only aggregate/source review. No role/user values were changed, no production SQL writes, RLS/grant changes, Auth changes, merges, or deployments were performed.
