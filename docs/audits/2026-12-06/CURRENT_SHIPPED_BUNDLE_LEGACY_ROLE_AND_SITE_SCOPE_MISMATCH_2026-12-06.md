# Current shipped browser bundle — legacy role and site-scope mismatch audit — 2026-12-06

## Scope and evidence

Reviewed the current branch's shipped `maintenance-site/app.js` after decoding JavaScript Unicode escape sequences for static inspection. Also inspected the historical readable source at commit `f381a7b31eaf3d3bc1c5af490023186ecb11f9e8`.

Current bundle:
- Path: `maintenance-site/app.js`
- Size at reviewed branch revision: 314,841 characters.
- React production bundle, minified.
- The Unicode-decoded bundle contains the same legacy role-rank mapping and UI authorization expressions documented below.

Historical readable source:
- Path: `maintenance-site/index.html`
- Commit: `f381a7b31eaf3d3bc1c5af490023186ecb11f9e8`
- 2,245 lines / 119,476 characters.
- Contains `ImportPanel`, which is absent from the current shipped bundle.
- This historical source is a recovery/reference artifact, not a verified exact source for the current bundle.

No files were changed by this audit. No production data or user records were read. No database or deployment action was performed.

## Confirmed current bundle findings

### 1. Only five legacy role names are mapped

The shipped bundle contains:

```js
var ROLE_RANK = {
  "فني": 0,
  "مسؤول صيانة": 1,
  "مهندس صيانة": 2,
  "مدير الصيانة": 3,
  "أدمن": 4
};
function rankOf(user) {
  return ROLE_RANK[user && user.role_name] ?? 0;
}
```

It does not contain the six approved role labels:
- مدير النظام
- مدير الصيانة
- مهندس الصيانة
- مشرف الصيانة
- الفني
- مسؤول الصيانة

The role "مشرف الصيانة" has no separate rank or UI identity in the shipped bundle. Unknown role names silently fall back to rank 0, which is the legacy technician rank.

### 2. Maintenance manager is treated as global across all sites

The current bundle derives:
- `isManager = rank >= 3`
- `isAdmin = rank >= 4`
- `inScope = isManager || item.site_id === currentUser.site_id` (with equipment/site relationship resolution for linked records)

This means both the legacy manager and legacy admin bypass site filtering in the browser UI. The approved access design requires explicit site membership; maintenance managers and engineers must not automatically receive all-site access.

The UI's filter is not a server-side security boundary in any event: the Netlify data endpoint returns whole collection arrays and does not authenticate or filter by user/site.

### 3. Manager user-management scope and fields conflict with approved decisions

The current users page:
- Is shown to users with manager-level rank.
- Uses `canEdit: true`.
- Exposes editable fields including `username`, `password`, `full_name`, `role_name`, and `site_id`.
- Filters the manager's user list with `admin || rankOf(user) < 4`, which excludes only the highest legacy admin rank, not users outside the manager's assigned site.

This conflicts with the approved design:
- Manager account operations must be site-scoped.
- Manager must not change roles or permissions.
- System administrator alone manages role/permission assignment and activation tokens.
- Passwords/hashes must not be exposed in a general user-edit form or export.

The current clipboard export helper removes password-related fields, but the user-edit form still includes a plaintext `password` field. Export filtering does not correct the edit-form exposure.

### 4. The pure six-role authorization helper does not fix the shipped UI

The current branch contains a six-role policy helper and tests, but the helper is explicitly design-stage and is not wired to the Netlify data handler or browser bundle. It therefore does not enforce the approved roles, site membership, or actions in production.

### 5. Historical source cannot be restored as-is

The readable historical source at `f381a7b`:
- Uses React 18.2 UMD + Babel Standalone.
- Has the same five legacy roles.
- Contains an `ImportPanel` in the login screen that is absent from the shipped React 19.2.8 bundle.
- Is therefore not a verified current source tree/build input.

Restoring it wholesale would risk reintroducing removed behavior and old role/UI logic. The historical file is useful for source archaeology and function recovery only.

## Classification

| Finding | Classification | Severity |
|---|---|---|
| Five legacy roles rather than six approved roles | Confirmed functional/access-model mismatch | Critical |
| Supervisor role has no distinct mapping | Confirmed missing role support in current UI | High |
| Unknown roles default to technician rank | Confirmed unsafe default behavior | High |
| Manager rank bypasses all site filters in UI | Confirmed UI scope mismatch; server API also lacks site enforcement | Critical |
| Manager user editor includes password and role fields | Confirmed UI permission mismatch | Critical |
| Historical source contains legacy ImportPanel and old role model | Confirmed source-recovery compatibility risk | High |
| Unauthorized production access through these UI paths | Not proven by this static review | Not established |

## Safe remediation decision

Do not patch the minified bundle directly and do not restore the historical HTML wholesale.

Required sequence:
1. Recover and verify a readable source version matching the exact current shipped bundle, with documented deltas.
2. Establish the authoritative six-role and site-membership mapping from current real role records without changing them.
3. Rebuild the user-management page from the approved permission matrix: profile edits separate from role/permission changes; no password/hash exposure; manager operations scoped to assigned sites.
4. Make site scoping and role enforcement server-side using verified identity and trusted resource lookups; UI filters are defense-in-depth only.
5. Exhaustively test role/action/site combinations in a separate environment before any production cutover.

## Explicit non-actions

No source or bundle edits, role/user changes, SQL mutations, RLS/grant/Auth changes, production deployment, or PR merge were performed.


## Additional confirmed role-editor evidence

The current shipped bundle constructs the role dropdown from the legacy values:
- `فني`
- `مسؤول صيانة`
- `مهندس صيانة`
- `مدير الصيانة`
- `أدمن` (conditionally offered based on whether an admin already exists and the current editor's rank)

None of the six approved role labels is offered as a selectable role. This confirms the mismatch is not limited to permission checks; the user-management role editor itself still encodes the legacy five-role model.

