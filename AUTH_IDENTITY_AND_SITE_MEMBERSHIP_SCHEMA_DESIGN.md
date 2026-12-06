# Auth identity mapping and site membership schema design

**Date:** 2026-12-06  
**Status:** Conceptual/additive schema design only — no SQL, migration, table, account, or permission change  
**Compatibility requirement:** preserve all existing business user IDs and operational records.

## 1. Design principles

1. Supabase Auth proves the caller's authentication identity. It does not by itself determine the business role or site access.
2. The Auth subject UUID must map one-to-one to one existing business user ID. Never use username matching as an automatic identity proof.
3. Existing business `user_id` values remain stable and continue to be referenced by work orders, purchase requests, activity records, and other historical relationships.
4. Never copy legacy plaintext passwords or password hashes into the mapping table. Password reset/invitation belongs to Supabase Auth through an independently verified recovery channel.
5. Do not trust user-editable `user_metadata` or request-body claims for authorization. Resolve active status, role, and memberships from trusted server-side records on sensitive operations.
6. Prefer fresh database-backed authorization context per request. If claims are cached in app_metadata/JWT, explicitly account for stale-token windows and revocation.
7. A missing, disabled, ambiguous, or mismatched mapping denies access. No fallback admin account or role inference.
8. The system administrator's global role/security authority is distinct from operational site membership.

## 2. Proposed Auth mapping relation

**Conceptual name:** `user_auth_mappings`

| Attribute | Proposed meaning | Constraint / control |
|---|---|---|
| `auth_user_id` | Supabase Auth subject UUID | NOT NULL, UNIQUE; references Auth user |
| `user_id` | Existing business user primary key | NOT NULL, UNIQUE, FK to existing business user |
| `mapping_status` | pending / active / revoked | NOT NULL; only active mapping authenticates |
| `verified_at` | Human-verified identity/recovery completion | Required before active |
| `verified_by` | Authorized approving actor | Audited |
| `created_at`, `updated_at` | Mapping lifecycle timestamps | Server-generated |
| `revoked_at`, `revocation_reason` | Revocation history | Required on revocation |

The relationship must be one Auth identity to one legacy business account, and one legacy account to at most one active Auth identity. If account recreation is needed, retain the prior revoked mapping history and require a reviewed rebind event rather than overwriting audit history.

Do not expose this table directly to the browser. The server resolves the mapping after Supabase Auth has verified the bearer token.

## 3. Proposed user/site membership relation

**Conceptual name:** `user_site_memberships`

| Attribute | Proposed meaning | Constraint / control |
|---|---|---|
| `membership_id` | Stable membership event/record ID | Primary key |
| `user_id` | Existing business user ID | FK to existing users |
| `site_id` | Authorized site | FK to sites |
| `membership_type` | primary / additional / temporary | Controlled vocabulary |
| `valid_from` | Start of authorization | Server timestamp/date |
| `valid_until` | End of temporary/expiring authorization | Nullable only for continuing membership |
| `is_active` | Current membership state | Server-controlled |
| `granted_by` | Authorized actor | Audit reference |
| `reason` | Business reason / assignment reference | Required for temporary changes |
| `created_at`, `revoked_at` | Audit timestamps | Server-generated |

Required invariants:
- At most one current primary site per user.
- Additional sites are explicit; no automatic all-site membership for managers or engineers.
- Temporary membership has an expiry and does not overwrite the primary site.
- Expired/revoked memberships immediately stop authorizing new operations after server-side revalidation.
- Changes preserve prior membership history; no hard delete.
- A user may have no operational site memberships if their role is global system administration only.

The current `users.site_id` should remain the legacy primary-site compatibility field during transition. It must not be removed or repurposed until all readers/writers and rollback paths have been verified.

## 4. Proposed per-site maintenance engineer assignment

**Conceptual name:** `site_engineer_assignments`

- One explicit assignment relates an existing business user to a site for an effective period.
- The assigned user must have the approved `مهندس الصيانة` role and an active site membership for the same site.
- Each site must have one designated active primary maintenance engineer at a time, unless the business owner explicitly approves a deputy/overlap model.
- Preserve start/end dates, assignment actor, reason, and superseded assignment history.
- Do not infer the engineer from job title, username, or a user's primary site alone.

## 5. Authorization resolution per request

Recommended server flow:

1. Read the bearer token from the request header.
2. Verify it with Supabase Auth's supported user-verification operation. Never trust a locally decoded JWT without signature/issuer/audience/expiry verification.
3. Obtain the verified Auth subject UUID.
4. Resolve an active one-to-one mapping to the existing business user ID.
5. Confirm the business user is active.
6. Load the current approved role from trusted business records.
7. Load valid primary/additional/temporary site memberships and relevant per-site engineer assignment.
8. Resolve target record's authoritative site from database relationships, not request-body site claims.
9. Apply role/action/assignment rules and validate every related record's site.
10. Perform the operation atomically and append audit evidence.

Do not use a user-editable `user_metadata` claim for role or site authorization. Do not rely exclusively on long-lived JWT role/site claims because role changes and membership revocations may not appear until refresh. The Auth token establishes identity; trusted server-side records establish current authorization.

## 6. Role-specific scope model

- **مدير النظام:** global account/role/security administration; operational data access only according to explicitly approved oversight scope. No direct open/close/reopen work-order authority.
- **مدير الصيانة:** explicit site memberships for operational work; may manage account profiles only within authorized site scope; final approval of transfers and inventory adjustments as already approved.
- **مهندس الصيانة:** explicit assigned sites and per-site engineer assignment; no automatic company-wide scope.
- **مشرف الصيانة:** explicit supervised sites/teams; close and assign work orders, not open/reopen.
- **الفني:** explicit site membership plus assignment to the specific work order/PM task for execution details.
- **مسؤول الصيانة:** explicit site membership for request, scheduling, supplier, and coordination workflows.

These are server-side authorization requirements. UI navigation and hidden buttons are not enforcement.

## 7. Existing data compatibility and migration sequence

1. Keep current `app_storage` authoritative during the identity migration; do not migrate operational records at the same time.
2. Inventory the nine existing legacy account IDs without copying passwords or hashes.
3. Manually verify each identity, recovery channel, active status, one of the six exact role labels, primary site, and additional/temporary site memberships.
4. Resolve duplicate site names and legacy `site_id` values that mix IDs and display names before assigning memberships.
5. Establish Auth accounts by invitation/reset only after verified recovery channels and explicit account owner approval.
6. Create a one-to-one Auth mapping for each approved account, retaining the legacy `user_id`.
7. Test disabled, unmapped, expired, revoked, wrong-role, wrong-site, and forged-request scenarios.
8. Migrate one account at a time with a rollback plan that does not restore stale credentials or overwrite newer activity.
9. Only after all clients use the authenticated API may the legacy browser password collection be removed from the response path. Preserve the historical data in a restricted archive according to an approved retention policy.
10. RLS policies are a separate stage and must be tested against this trusted identity/membership model before production changes.

## 8. Constraints and decisions still needed

- Verify the exact production schema and existing constraints immediately before any migration; the empty test schema is not a proven clone.
- Decide how to handle existing accounts with no independently verifiable recovery channel: remain blocked until verified, not auto-enabled.
- Decide whether site memberships are granted by system administrator only or by a delegated approval flow; do not assume a new grantor.
- Decide whether maintenance managers can manage users in multiple assigned sites and how duplicate usernames are prevented.
- Define an explicit policy for temporary assignments and expiry enforcement.
- Confirm whether system administrator operational oversight includes cross-site read-only dashboards; it does not imply work-order mutation rights.
- Design audit history and revocation semantics before writing DDL.

## 9. Explicit non-actions

No Auth user, invitation, password reset, mapping row, site membership, engineer assignment, table, index, trigger, policy, grant, migration, SQL, or production change was created. This document is a conceptual design only.
