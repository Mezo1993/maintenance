# Dashboard, KPI, and Reporting Scope Review

**Date:** 2026-12-07  
**Source:** `maintenance-site/app.js`, blob `72a7cabe725e9f655039fb8e670748b1e2c273a8`  
**Scope:** Dashboard calculations, per-site aggregation, report exports/print, invoice report derivation, and client-side site filters  
**Mode:** Static source review only; no production row values read

## 1. Executive summary

The current UI has a dashboard, a reports page, CSV export, print output, and a manager-only full JSON copy/backup action. Several positive controls are present, but KPI definitions and report derivation need explicit validation before management relies on them.

Confirmed findings:
1. Work-order completion rate is calculated as exact status `مكتمل` count divided by all supplied work orders. The “open” count is calculated as total minus completed, so any non-completed terminal/exception status would be counted as open.
2. Average closure days is calculated only for rows with both `opened_at` and `closed_at` and a finite non-negative duration. The dashboard does not expose the denominator (number of eligible rows) alongside the average.
3. Per-site KPI work orders are selected by matching equipment IDs assigned to that site. Work orders with a site association but no matching equipment ID are omitted from the site KPI table. The UI currently requires an equipment reference when creating a work order, but historical/legacy rows still need validation.
4. Invoice report rows are filtered by direct `invoice.site_id` for non-manager users, even though other collection filtering supports deriving site from linked equipment when direct site is absent.
5. Invoice report subtotal/VAT/total are recomputed from linked spare-part rows rather than falling back to the stored invoice header totals. An invoice with no linked receipt rows (or incomplete linkage) can therefore show zero/partial derived totals even if the invoice header contains amounts.
6. CSV export includes formula-prefix neutralization; print output HTML-escapes column labels and cell values. These are positive client-side output safeguards.
7. The manager-only full JSON copy removes `password`, `password_hash`, and `passwordHash` properties from exported user objects. It is a clipboard copy, not a verified encrypted backup or restorable backup process.

## 2. Dashboard KPI calculation

The helper computes:
- `completedCount`: count where status is exactly `مكتمل`;
- `completionRate`: rounded percentage of completed count divided by total rows;
- `openCount`: total minus completed count;
- `avgDays`: arithmetic mean of `closed_at - opened_at` for rows with both dates and valid non-negative duration.

### Risks and required definition

- `openCount` is a complement, not a count of explicitly open/in-progress statuses. If cancelled, rejected, suspended, or other terminal states appear, they inflate the displayed open count.
- The completion-rate denominator includes every row passed to the helper. Whether cancelled/voided/test/duplicate records belong in that denominator is a business definition, not a coding assumption.
- Average closure duration is calculated on a subset, but the eligible sample size is hidden. Averages based on a small subset may appear more representative than they are.
- Date parsing and timezone behavior need deterministic tests for ISO timestamps, date-only values, invalid dates, and negative durations.

**Recommendation:** define the status taxonomy and KPI denominator with maintenance management; show explicit counts by status and display the average's sample count. Do not alter existing statuses or historical records during remediation.

## 3. Per-site dashboard aggregation

The dashboard groups equipment by exact `site_id`. For each site, it constructs a set of that site's equipment IDs and counts work orders whose `equipment_id` belongs to that set.

Consequences:
- Work orders that have a valid `site_id` but no `equipment_id`, or whose equipment ID does not resolve to the current equipment list, are excluded from the per-site work-order KPI.
- Work orders linked to equipment with missing/incorrect site mapping may be attributed incorrectly or omitted.
- A single equipment record is assigned to one current site in this calculation; historical work-order site at the time of execution is not represented if the equipment has since moved.

**Recommendation:** report both current equipment location and work-order execution/site-at-time semantics separately. Reconcile legacy rows and transfer history before changing grouping logic.

## 4. Invoice report derivation and scope

The invoice report view builds rows by:
- including all invoices for managers;
- otherwise filtering by direct `invoice.site_id === currentUser.site_id`;
- attaching spare-part rows by `invoice_id`;
- deriving equipment IDs from invoice header `equipment_ids` plus linked spare-part equipment IDs;
- recomputing subtotal and VAT from linked spare-part quantities/prices.

Consequences:
- Non-manager invoice reports may omit invoices whose site is not directly populated even if linked equipment establishes a plausible site. Do not auto-assign those invoices; determine authoritative site semantics first.
- The report's derived financial totals can differ from stored invoice header amounts when receipt rows are missing, partial, duplicated, or edited independently.
- The report currently has no visible reconciliation indicator comparing stored header amounts with derived line totals.

**Recommendation:** show stored header totals and independently derived line totals as separate values, add a reconciliation status, and make missing/duplicate receipt-line links visible. For site scope, use an approved canonical resolver with an explicit unresolved state, not silent inference.

## 5. Report exports and privacy controls

Confirmed:
- CSV cells are prefixed with an apostrophe when strings begin (after whitespace/control characters) with formula-triggering prefixes such as `=`, `+`, `-`, or `@`, including full-width equivalents.
- Print title, headers, and cell values pass through HTML escaping before being written into the print document.
- Full JSON clipboard export is shown only when the UI's manager flag is true and strips three known password-related property names from user objects.
- Regular report exports use role/site-filtered arrays prepared by the parent UI; invoice report export uses the derived `invoiceRows` array.

Limitations:
- UI filtering is not a security boundary; the API/RLS findings remain the authoritative security risk and must be remediated separately.
- The clipboard export is not encrypted, not automatically versioned, and not verified as a backup/restore artifact. It may include sensitive operational data and should be handled as a restricted export.
- The user-field sanitizer removes three known keys only; it is not a general allowlist of safe user fields.

## 6. Other data completeness notes

- The report view offers export/print by collection and explicitly directs users to open each page for date/site filtering; it does not provide one consolidated cross-domain date/site filter.
- Report tables are generated from client-loaded collection snapshots; concurrent changes after initial load can make exported reports stale until reload.
- No current production values or report exports were inspected; this is a source-behavior assessment only.

## 7. Classification

| Finding | Classification | Impact |
|---|---|---|
| Open count = total minus completed | Confirmed calculation; KPI semantics need approval | Can overstate open work if other statuses exist |
| Average closure uses subset without sample count | Confirmed calculation | Weak interpretability |
| Per-site KPI matches work orders through current equipment IDs | Confirmed calculation | Omits unresolved/unlinked and historical-site cases |
| Invoice report uses direct site_id for non-manager scope | Confirmed filtering behavior | May omit records with legacy site gaps |
| Invoice report recomputes amounts from receipt rows | Confirmed calculation | Can disagree with invoice header on partial linkage |
| CSV formula-prefix neutralization | Confirmed positive control | Reduces spreadsheet formula injection risk |
| Print HTML escaping | Confirmed positive control | Reduces HTML injection in generated print table |
| Clipboard backup treated as a real backup | Not supported | Must not be relied on as sole recovery mechanism |

## 8. Recommended acceptance tests

1. Work-order status fixtures for every allowed state; assert counts and KPI denominators.
2. A work order with a valid site but missing equipment ID; ensure it is reported as unresolved rather than silently dropped.
3. Equipment transfer after work-order completion; verify historic site attribution policy.
4. Invoice with no receipt rows, partial receipt rows, duplicate receipt rows, and mismatched line totals; assert reconciliation warnings.
5. Invoice with missing direct site but valid linked equipment; verify unresolved/site-resolution behavior.
6. CSV payloads beginning with formula prefixes, whitespace, control characters, and Unicode full-width variants.
7. Print content containing `<script>`, HTML tags, quotes, and ampersands; verify escaped output.
8. Manager export permission and restricted user export fields; verify server-side authorization independently of UI visibility.
9. Snapshot staleness test: update records after page load, then export; communicate snapshot time or refresh requirement.

## 9. Non-actions

No production row values were queried. No SQL, schema, RLS, grants, Auth, user/role/site assignment, runtime code, UI, tests, CI, storage, Netlify settings, deployment, PR merge, or production data changes occurred.
