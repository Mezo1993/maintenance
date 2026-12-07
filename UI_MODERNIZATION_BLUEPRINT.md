# Maintenance application UI modernization blueprint

**Date:** 2026-12-06  
**Status:** Design and source-recovery plan only — no visual redesign deployed  
**Target:** Existing live React maintenance application

## 1. Preserve the working application

The current application is a live system. The UI must be modernized incrementally without replacing the app, dropping fields, changing business IDs, or weakening permissions.

Current implementation facts from the repository:
- `maintenance-site/index.html` provides the Arabic RTL document shell and visual styles.
- `maintenance-site/app.js` is a minified production browser bundle.
- The historical readable JSX application is recoverable from Git history at commit `f381a7b`, embedded in `maintenance-site/index.html` in that historical revision.
- The historical source uses React 18.2 UMD/Babel-in-browser; the current shipped bundle includes React 19.2.8. The historical source is a recovery/reference candidate, not a verified current build input.
- Previous source/bundle comparison work recorded a 99.97% source similarity candidate and 174 behavior comparisons with zero observed differences for the compared paths. This does not prove a fully reproducible build or complete browser regression.
- The historical source contains an ImportPanel path that was removed from the shipped bundle. Do not restore it as part of source recovery without a separate feature/security review.

## 2. Source recovery gate

Before substantial UI changes:
1. Preserve the current `index.html` and `app.js` bundle in Git.
2. Recover the historical JSX from Git history into a clearly labeled source-reference file on a separate branch; do not wire it into production.
3. Compare it against the current shipped bundle and the documented four source/bundle differences.
4. Confirm that removed ImportPanel behavior remains excluded unless separately approved.
5. Establish a reproducible build toolchain and lock dependency versions. Do not rely on runtime Babel compilation in production.
6. Generate a candidate bundle in isolation and compare functional behavior against the current bundle.
7. Run role-specific, Arabic/RTL, mobile, form, export, attachment, and data-persistence regression tests.
8. Only then begin page-by-page UI changes.

If the exact historical source cannot reproduce the current bundle, stop and document the divergence before editing. Do not replace the bundle with an approximate source reconstruction.

## 3. Proposed visual system

The intended direction is a restrained enterprise operations interface:
- Arabic-first RTL with a complete English LTR mode.
- Consistent typography with clear hierarchy and legible dense tables.
- Neutral surfaces, high-contrast text, restrained status colors, and accessible focus states.
- Reusable spacing, border, radius, elevation, and responsive layout tokens.
- Consistent iconography with labels for critical actions.
- Explicit loading, empty, error, success, stale-data, and permission-denied states.
- No color-only status encoding; pair status colors with text/icons.
- Responsive navigation and tables for desktop, tablet, and field mobile.

Avoid a decorative redesign that reduces information density or hides operationally important fields.

## 4. Application shell and navigation

Target shell:
- Persistent company/product identity and current user context.
- Role-aware navigation derived from verified server permissions, not local numeric role levels.
- Visible current site context and explicit site switching only among server-authorized sites.
- Global search scoped to authorized records.
- Notification center with unread count and clear severity.
- Breadcrumbs and consistent page titles/actions.
- Mobile navigation that keeps high-frequency technician tasks reachable.

Do not use a client-side role bypass to reveal all sites. Site selector options must come from the authenticated server profile.

## 5. Role-oriented dashboards

Dashboards should be tailored by the approved six roles while preserving the underlying shared data model:

| Role | Dashboard emphasis |
|---|---|
| مدير النظام | System health, security events, account state, integration status, and high-level oversight; no direct WO open/close controls |
| مدير الصيانة | Multi-site authorized maintenance KPIs, overdue work, critical incidents, transfer/stock approvals, and branch comparisons |
| مهندس الصيانة | Equipment condition, fault trends, PM plans, technical reviews, repeated failures, and assigned-site performance |
| مشرف الصيانة | Daily work allocation, technician workload, overdue tasks, waiting/suspended orders, and closure review |
| الفني | Assigned work orders, today's tasks, checklists, parts needed, equipment history, readings, and quick field updates |
| مسؤول الصيانة | Request intake, scheduling, supplier/purchase follow-up, document completeness, and coordination queues |

A role-specific dashboard must not imply permissions the server does not grant.

## 6. Page-by-page redesign sequence

Keep existing feature paths and fields. Modernize one page at a time, behind a stable navigation shell.

1. **Dashboard:** KPI cards, trend charts, priority queues, site filters, and drill-down links.
2. **Equipment:** searchable asset register, stable equipment ID/barcode, site/status/condition filters, detail tabs for identity, history, PM, work orders, parts, transfers, documents, and future readings.
3. **Work orders:** clear lifecycle timeline, priority/severity, equipment context, assignment, execution evidence, parts/labor, waiting/suspension reasons, closure/reopen history.
4. **Requests:** intake and triage queue, duplicate linking, request-to-multiple-WO relationships, rejection reasons, and traceable status.
5. **Preventive maintenance:** plan calendar, due/overdue indicators, checklist templates, assignment, completion evidence, and approval history.
6. **Inventory and spare parts:** site-specific warehouse view, available/reserved balances, movement ledger, issue/return/count adjustment approvals, reorder indicators.
7. **Purchasing and suppliers:** request specification, technical review, manager approval, vendor follow-up, receiving evidence, and attachments.
8. **Equipment transfers:** request, manager approval, source handover, destination receipt, and final location history as distinct stages.
9. **Users and access:** six approved role labels, primary/additional/temporary site membership, account status, and safe invitation/reset workflow; never display passwords/hashes.
10. **Reports and activity:** filters, export safety, immutable audit events, site-scoped summaries, and clear date/time context.

Only redesign a page after its data fields, role permissions, site scope, and current behavior are verified.

## 7. Shared components

Build and test reusable components before broad page replacement:
- data table with server-side pagination/filtering, column visibility, sorting, responsive card fallback, and safe export;
- form fields with validation, required indicators, Arabic numerals/date handling, and clear error messages;
- status and priority chips with text labels;
- confirmation dialogs for consequential actions;
- lifecycle timeline with actor, timestamp, reason, and attachments;
- attachment preview/upload with type/size checks and private access;
- site selector populated from trusted memberships;
- empty/loading/error states;
- accessible charts with text summaries;
- search/filter bar with removable active filters.

Avoid generic CRUD controls that expose delete or edit operations solely because a UI role level exceeds a numeric threshold.

## 8. Accessibility and localization

- Correct `dir=rtl` behavior for Arabic and `dir=ltr` for English.
- Use semantic labels, keyboard navigation, visible focus, and screen-reader names.
- Do not mirror icons whose meaning is direction-independent.
- Format dates, times, numbers, and units consistently; preserve canonical timestamps in UTC.
- Ensure forms and tables work on touch screens.
- Use readable contrast and do not rely on color alone.
- Validate Arabic names, long site labels, mixed Latin/Arabic asset IDs, and barcode values.

## 9. Required regression gates after every page

- Same records, IDs, barcodes, and relationships before/after.
- All original fields remain accessible and correctly persisted.
- No role gains an action not allowed by the server policy.
- Cross-site records remain inaccessible.
- Form validation and error handling are correct.
- Concurrent edits do not overwrite another user's update.
- Attachments remain linked and accessible only to authorized users.
- CSV and clipboard exports do not expose credentials or execute spreadsheet formulas.
- Desktop/tablet/mobile and Arabic/English layouts pass.
- Keyboard and screen-reader basics pass.
- No unreviewed change to production endpoints or database schema.

## 10. Current UI blockers

- The shipped source is minified; readable source is in Git history and needs controlled recovery.
- The historical source uses an older React runtime than the current bundle.
- No verified reproducible build pipeline currently exists in the repository baseline.
- Server-side authentication and site authorization are not implemented, so role-specific dashboards cannot yet be treated as secure boundaries.
- The existing generic work-order form lacks several approved lifecycle fields; do not invent data or silently change record shape.
- The current app stores arrays as whole collections; redesign must not increase stale-write or lost-update risk.

## 11. Explicit non-actions

No UI page was redesigned, no component was replaced, no source bundle was rebuilt, no dependency was changed, and no deployment occurred while preparing this blueprint. This is a staged design reference only.

## 12. Historical source recovery security finding — 2026-12-06

A read-only scan of the historical JSX embedded in `maintenance-site/index.html` at commit `f381a7b` confirms:
- the source includes a hard-coded fallback administrator credential pattern (the actual value is intentionally not reproduced here);
- the source includes the historical `ImportPanel` path that is absent from the current shipped bundle;
- the historical runtime is React 18.2 plus Babel Standalone, unlike the current React 19.2.8 bundle.

**Decision:** do not copy this historical JSX into the active source tree or wire it into the application as-is. It is not a safe canonical source. Before source recovery, the fallback login path must be removed, ImportPanel must remain excluded unless separately reviewed, and the source must be reconciled against the shipped bundle with a reproducible build. The scan did not find a service-role key, Supabase secret key, or JWT-shaped credential in the inspected JSX segment; this limited scan is not a complete secret audit.

This finding concerns a historical Git revision. It does not establish that the same fallback credential remains in the current shipped bundle; the remediation branch already removed the fallback path from the current bundle. No source was copied or changed as part of this inspection.
