# Historical-to-Current Frontend Feature Inventory (Static Evidence)

**Date:** 2026-12-07  
**Reviewed branch:** `maintenance/security-remediation-2026-12-06`  
**Historical reference:** `f381a7b31eaf3d3bc1c5af490023186ecb11f9e8`  
**Current bundle:** `maintenance-site/app.js`, blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`  
**Mode:** Read-only source inspection and documentation only

## 1. Method and confidence limits

Compared the readable historical JSX embedded in `maintenance-site/index.html` with the current minified browser bundle. Historical component names and data collection keys are readable. The current bundle is minified, so historical component-name absence is **not** proof that the corresponding user-facing feature is absent. This inventory distinguishes:
- **Confirmed in historical source:** named component/function or visible source behavior exists in the historical JSX.
- **Confirmed in current bundle:** literal collection keys or identifiable minified helper contract exist in the current shipped bundle.
- **Not yet comparable:** component/function names were minified or the feature needs browser-level interaction testing.

This is not a complete functional regression or a parity claim.

## 2. Historical component inventory

The historical source contains these named modules:
- Authentication/UI: `LoginScreen`, `App`
- Overview: `Dashboard`
- Data UI: `GenericTable`, `SearchSelect`, `EditModal`, `SectionTable`, `ConfirmInline`
- Maintenance/asset views: `Predictive`, `EquipmentSummaryModal`, `CatalogModal`, `MergeEquipmentPanel`
- Finance/reporting: `InvoiceModal`, `Reports`
- Data transfer: `ImportPanel`, `exportAll`, `toCSV`, `downloadCSV`, `printTable`
- Media: `compressImage`

These names are recovery clues only; they are not a recommended target architecture.

## 3. Data-domain continuity markers

All 12 collection-key literals from the currently inspected startup flow remain present in the current bundle:
`users`, `equipment`, `workorders`, `pmplans`, `purchaserequests`, `transfers`, `sites`, `spareparts`, `activitylog`, `invoices`, `accessories`, `readings`.

This is evidence that the current bundle still references the same broad legacy data domains. It does not prove that every historical screen, field, action, permission, or edge case remains intact.

## 4. Current bundle markers

Static inspection of the current bundle identified:
- A minified generic table/helper contract with parameters corresponding to `canExport` and `exportColumns`, indicating an export-capable table path.
- Repeated collection-key references for the 12 data domains above.
- Image and invoice-related code paths are represented by repeated image/invoice markers.
- No literal `ImportPanel` or `MergeEquipmentPanel` component names are present. Due minification and possible renamed implementations, this does not prove that all related functionality is absent.
- The current bundle has no literal `Authorization` or `Bearer` markers; prior focused API inspection independently confirmed browser requests do not send a bearer token.

## 5. Feature parity matrix

| Feature area | Historical source evidence | Current bundle evidence | Result |
|---|---|---|---|
| Login/application shell | LoginScreen, App | Minified app present; focused prior review confirmed local users-array login | Authentication architecture is unsafe/incomplete; not feature parity approval |
| Dashboard | Dashboard | Dashboard-related strings and startup app present; component names minified | Browser regression required |
| Equipment | EquipmentSummaryModal, tables, equipment references | `equipment` collection key and image references | Domain continuity only |
| Work orders | SectionTable/table patterns, workorders | `workorders` key | Domain continuity only |
| Preventive maintenance | Predictive, pmplans | `pmplans` key and predictive-related markers | Domain continuity only |
| Purchase requests | tables and purchaserequests | `purchaserequests` key | Domain continuity only |
| Transfers | transfer-related logic and transfers | `transfers` key | Domain continuity only |
| Spare parts/catalog | CatalogModal, spareparts | `spareparts` key | Domain continuity only |
| Invoices | InvoiceModal, invoices | `invoices` key and invoice/image paths | Domain continuity only |
| Accessories | tables and accessories | `accessories` key | Domain continuity only |
| Readings | readings | `readings` key | Domain continuity only |
| Activity history | activitylog | `activitylog` key | Domain continuity only |
| CSV/print/export | toCSV, downloadCSV, printTable, exportAll | identifiable generic table export contract; no raw CSV marker | Partial static evidence; test in browser |
| Full backup JSON import | ImportPanel | old component name absent; no proven replacement | Must remain unverified; do not restore legacy importer |
| Equipment merge | MergeEquipmentPanel | old component name absent; no proven replacement | Must remain unverified; test before design/recovery |
| Image compression/upload | compressImage | image-related paths present, minified | Browser and storage tests required |

## 6. Required next comparison stage

Before any source recovery or UI redesign:
1. Create a synthetic fixture set for each of the 12 collections, including valid, missing, and cross-site references.
2. Run the current app in a non-production browser harness against a stubbed API; no production credentials or records.
3. Capture an interaction inventory for each role and each major screen: view, create, edit, delete, approve, export, import, attach, transfer, and search/filter.
4. Compare historical JSX behavior to current observed behavior using the same fixtures.
5. Classify every difference as intentional security mitigation, confirmed regression, changed data contract, or unresolved.
6. Keep import, merge, authentication, and persistence tests isolated until atomicity and authorization are designed.

## 7. Safety and decision

No frontend source, minified bundle, production/test data, SQL, Auth users, roles, memberships, RLS/grants, Netlify configuration, deploy, merge, or PR status was changed. The current bundle remains the reference runtime until a reproducible replacement passes full synthetic browser regression and receives a separately approved release.


## 8. Exact repository directory inventory recheck

Read-only GitHub Contents API listing of the inspected branch confirms `maintenance-site/` contains only `_headers`, `app.js`, `data.js`, `index.html`, `netlify.toml`, `netlify/`, and `test/`. Under `netlify/functions/lib/` are the authorization, site, transfer, versioned-write, and work-order policy helper files. There is no `src/`, `components/`, `package.json`, lockfile, source map, or frontend bundler configuration in that site directory. The repository root likewise has no frontend package manifest; the only workflow in `.github/workflows/` is `data-function-tests.yml`.

No Netlify connector/action is available in the current connected tool inventory. Consequently, live site settings and deployed artifact provenance cannot be verified through this session. Do not infer that the GitHub branch matches production. Netlify UI/account read-only verification remains an external blocker; no Netlify settings were changed.
