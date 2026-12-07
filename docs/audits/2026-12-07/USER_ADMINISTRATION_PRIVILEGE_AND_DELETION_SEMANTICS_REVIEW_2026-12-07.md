# User administration, deletion semantics, and privilege-boundary review — 2026-12-07

## Scope and evidence
Read-only inspection of `maintenance-site/app.js`, `maintenance-site/netlify/functions/data.js`, and the proposed six-role policy document on branch `maintenance/security-remediation-2026-12-06`. No production user rows, passwords, emails, or secrets were accessed. No changes to runtime code, database, Auth, roles, site memberships, RLS, grants, Netlify, or deployment.

## Confirmed current UI behavior
1. The Users screen is rendered only when the app's `zu` condition is true, and the list is filtered using the legacy client-side role-rank helper `ho()`; the Admin view flag `Ao` bypasses that filter. This is presentation logic, not a trusted server-side authorization boundary.
2. The Users screen passes `canEdit: true` to the generic collection editor. The form allows editing username, password, full name, role label, and site ID.
3. The generic table renders an edit action for editable rows. The inspected row renderer does not render a delete button or otherwise set its internal delete-confirmation state. Although the wrapper contains an `onDelete` callback that would remove an item from the array and persist the reduced array, the inspected table UI does not expose a reachable delete action. Therefore, do not claim that ordinary users can currently delete a user through this screen.
4. The generic editor's save path writes the entire users array back through the common data handler. The handler accepts full-array POSTs and performs an upsert. No server-side user-specific authorization, immutable-field enforcement, or audit transaction is present in that path.
5. User edits write the supplied form values, including `role_name` and `site_id`, to the same collection. No server-side self-edit prevention, last-admin protection, approved role mapping, or membership validation was found in the inspected handler.
6. The user list's visibility and filtering depend on client-side role state and legacy role ranks. This does not prove what the currently deployed artifact permits, but it is not a security control.

## Risks and constraints
- **Confirmed security design defect:** the API path is not authenticated or authorized; UI gating cannot protect user administration or prevent direct API requests.
- **Confirmed integrity risk:** user edits are whole-array writes, so concurrent edits can overwrite each other; this compounds the already documented non-atomic save behavior.
- **Confirmed missing controls in inspected path:** no server-side prohibition on self-role escalation, no last-active-system-admin invariant, no immutable user ID enforcement, no canonical site membership check, and no append-only administrative audit guarantee.
- **Deletion status:** the generic wrapper contains destructive array-filter persistence logic, but the inspected table does not expose a reachable delete control. Deletion is therefore not established as an available UI operation. Do not add deletion during remediation; use controlled deactivation in the future.
- **No confirmed role policy implementation:** six-role matrix remains proposed, not approved for production implementation. Legacy role names and site mappings must be reconciled individually.

## Required future acceptance controls
1. Separate account administration from ordinary profile data editing.
2. Use a server-side Auth principal and server-side policy for every administrative command.
3. Require explicit permission for create, profile update, disable, re-enable, role assignment, site membership, and account recovery as distinct actions.
4. Prevent self-escalation; require independent approval for sensitive role changes; prevent disabling/deleting the last active system administrator.
5. Preserve immutable application user IDs and all historical references. Prefer deactivation with effective timestamp/reason over deletion.
6. Validate canonical site IDs and approved role IDs against persisted records; reject unknown/legacy labels pending manual reconciliation.
7. Audit actor, target ID, action, before/after non-secret fields, timestamp, outcome, and correlation ID. Never log passwords, tokens, recovery codes, or private mailbox mappings.
8. Use row-level/transactional updates rather than replacing the entire users array; add optimistic concurrency or atomic version checks at the server/database boundary.
9. Test direct API bypass, self-escalation, last-admin protection, concurrent admin edits, cross-site membership, disabled users, and all six roles with synthetic fixtures.
10. Do not enable account deletion as a substitute for disabling access; retain audit/history and references.

## Classification
- **Confirmed:** Users screen is client-side gated and exposes editable role/site fields.
- **Confirmed:** generic editor has a destructive deletion callback, but the current table renderer does not expose a reachable delete action.
- **Confirmed:** data handler has no authenticated principal or role/site authorization enforcement.
- **Confirmed risk:** whole-collection write semantics can overwrite concurrent user administration changes.
- **Unverified:** exact deployed UI, any additional external administrative controls, and the intended meaning of current `zu`/admin flags beyond their observed client-side use.

## Change statement
Documentation-only. No user records, passwords, account status, Auth identities, roles, site assignments, SQL, RLS, grants, API runtime, Netlify settings, merge, or deployment changed.
