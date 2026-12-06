# Auth account reconciliation register

**Status:** Blank planning template — no account records imported or changed  
**Date:** 2026-12-06  
**Source inventory:** Production metadata confirmed 9 legacy application-user records in `app_storage`; Supabase Auth had 0 users, identities, and sessions at the last read-only inspection.

## Safety rules

- Never copy passwords, password hashes, activation secrets, recovery tokens, or full authentication payloads into this register.
- Do not export the legacy `users` collection to a spreadsheet or paste account records into chat.
- Keep any eventual identity reconciliation in a restricted, access-controlled location approved by the system owner.
- Do not create Auth users, invite users, reset passwords, disable accounts, or change roles/sites as part of this planning register.
- A username match alone is not proof of identity. Require an independently verified recovery channel and an authorized human confirmation.
- Do not assume legacy `role_name`, `site_id`, or normalized `users` rows are authoritative until reconciled against the business owner and current operational assignment.
- Preserve every legacy application `user_id` as the migration mapping key. Never merge two legacy accounts automatically.
- If an account cannot be verified, mark it **blocked/unmapped**; do not grant access by guessing.

## Per-account reconciliation

Use one row per existing legacy account. The 9 slots below are inventory placeholders, not known account identities.

| Slot | Legacy user ID verified | Identity verified independently | Recovery channel verified | Active status confirmed | Approved role (one of six) | Primary site confirmed | Additional site memberships approved | Supabase Auth UUID mapped | Owner approval recorded | Cutover status |
|---|---|---|---|---|---|---|---|---|---|---|
| 01 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Blocked |
| 02 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Blocked |
| 03 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Blocked |
| 04 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Blocked |
| 05 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Blocked |
| 06 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Blocked |
| 07 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Blocked |
| 08 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Blocked |
| 09 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Blocked |

## Approved role vocabulary

1. مدير النظام
2. مدير الصيانة
3. مهندس الصيانة
4. مشرف الصيانة
5. الفني
6. مسؤول الصيانة

Do not map the legacy four-role catalog by numeric rank or fuzzy name matching. Each account requires an explicit approved role mapping.

## Site assignment rules

- A user's primary site and all additional authorized sites must be recorded separately.
- Each site's assigned maintenance engineer must be explicitly identified.
- Managers and engineers do not receive access to all sites by default.
- A temporary assignment is a time-bounded additional authorization; it must not overwrite the primary site.
- Cross-site transfer approval must verify authorization for both source and destination sites, while final approval remains restricted to مدير الصيانة.

## Cutover gates (all required)

1. Current production backup and isolated restore are proven, including separately stored image payloads.
2. All 9 legacy account IDs are reconciled without exposing password fields.
3. Every account has an independently verified identity and recovery channel.
4. Every account has an explicit active/disabled decision, one of the six approved roles, and approved site memberships.
5. Auth identity mapping is one-to-one; no account is silently merged or recreated with a new business ID.
6. Server-side session verification and profile lookup are implemented and tested in isolation.
7. The browser no longer receives legacy password-bearing user records.
8. The data endpoint rejects unauthenticated, expired, disabled, unmapped, and forged-role/site requests.
9. Same-site allowed and cross-site denied tests pass for all six roles and all sensitive operations.
10. Rollback and reconciliation account for users and records created during the migration window.
11. A separate, explicit production approval names the exact rollout, affected services, user impact, monitoring, and rollback.

**Current decision:** no cutover is ready. This register is intentionally blank because the live user values have not been read or independently verified. No account or credential has been changed.
