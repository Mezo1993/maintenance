# Historical Frontend Source and CI Build-Provenance Review

**Date:** 2026-12-07  
**Branch:** `maintenance/security-remediation-2026-12-06`  
**Mode:** GitHub read-only inspection followed by documentation-only commit  
**Production impact:** None

## Scope and evidence

Inspected the historical commit `f381a7b31eaf3d3bc1c5af490023186ecb11f9e8`, current remediation branch files, and `.github/workflows/data-function-tests.yml`.

| Artifact | Verified evidence |
|---|---|
| Historical `maintenance-site/index.html` at `f381a7b` | Blob SHA `8856bf5d16752977c721ef37f5307cad89fbe3c6`; 119,476 characters |
| Current `maintenance-site/index.html` | Blob SHA `16b6692a1f4038d4d8a5ff11df07c317c04297b7`; shell loads `app.js?v=1793099656692` |
| Current `maintenance-site/app.js` | Blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`; 314,841 characters |
| Current `maintenance-site/netlify.toml` | Blob SHA `921acd59a85fc25b1a1c0301f52f9f0728fe534e`; functions path `netlify/functions`, publish path `.` |
| CI workflow | Blob SHA `6f0451cff27562d8e3dcd91a48422a63eff7f52d` |

## Historical source candidate

The historical HTML embeds a large JSX application using Babel Standalone 7.24.7 and React/ReactDOM 18.2.0 UMD scripts. The current bundle is a separate minified artifact and prior inspection identifies React 19.2.8 in that bundle.

The historical source contains an `ImportPanel` marker and a hard-coded fallback credential marker (`admin123`). The current shipped bundle contains neither marker. This confirms that the historical file is not a safe drop-in replacement and that wholesale restoration would risk reintroducing removed authentication behavior and legacy import behavior.

A direct fetch of `maintenance-site/app.js` at the historical commit returned 404; the historical app is embedded in the historical `index.html`, not a separate app.js at that revision.

## CI/build provenance

The inspected workflow:
- runs on pull requests affecting selected paths and pushes to the remediation branch;
- uses Ubuntu, checkout action v7, and Node.js 24;
- runs `node --check maintenance-site/app.js`;
- runs `node --test maintenance-site/test/*.test.js`.

It does **not** install frontend dependencies, compile JSX, invoke a bundler, create a deploy artifact, run browser tests, or deploy to Netlify. This corroborates the existing source-recovery gate: CI validates the checked-in bundle syntax and isolated tests, not reproducibility of the frontend build.

Repository code search returned no `package.json`, `vite.config`, or `src/App` matches in the indexed default-branch search. This is supporting evidence only; the branch directory inventory remains the primary evidence and GitHub code search indexing is not a complete historical tree API.

## Decisions and blockers

1. Keep the historical JSX as a recovery/reference candidate only; do not restore it over the current site.
2. Do not hand-edit the minified bundle.
3. Recover the JSX into a separate, non-executable reference artifact only after credential literals and obsolete import paths are safely removed and documented.
4. Establish a pinned React-compatible toolchain and lockfile, then prove a candidate build in isolation.
5. Build browser regression coverage for all current workflows, six approved roles, RTL/LTR, responsive layouts, attachments, exports, and persistence using synthetic fixtures.
6. Obtain read-only Netlify deploy metadata and site configuration to identify the actual deployed commit/artifact. The repository config does not establish live Netlify settings.
7. Do not deploy or change Netlify configuration as part of this review.

## Safety statement

No production or test database writes, SQL, RLS/grants, Auth users, role/site memberships, credentials, application code, Netlify settings, deploys, merges, or PR status changes were made. PR #1 remains open and Draft.


## Additional source-structure inspection

The historical JSX contains named components/functions including `LoginScreen`, `Dashboard`, `GenericTable`, `EditModal`, `SectionTable`, `InvoiceModal`, `Predictive`, `Reports`, `CatalogModal`, `EquipmentSummaryModal`, `MergeEquipmentPanel`, `ImportPanel`, and `App`. This gives a useful map for future feature-by-feature recovery and regression planning.

The historical `ImportPanel` parses a pasted JSON object and sequentially calls `saveList(k, data[k], true)` for each key, then reports completion. It has no visible all-collections transaction in that component; a failure after earlier keys have saved can leave a partial import. Its restoration is therefore explicitly blocked pending a designed preview, schema validation, version/concurrency protection, audit trail, and tested rollback on synthetic data. No legacy credential value is reproduced in this report.


## Historical path churn

GitHub commit inspection also found multiple historical commits titled `Delete maintenance-site/index.html` (including `4a581f7b33f934d049be8441f8edc4b32132ef42`, `67f30ecd00f254a67cef28f270493b1b166a3756`, and `8ea0b532633ece6e0c2ebcf873873af2c72f1eb2`). Each removed an older, substantially different JSX HTML entry point (the inspected deletion patches show 813, 529, and 497 removed lines respectively). The later historical commit `f381a7b31eaf3d3bc1c5af490023186ecb11f9e8` re-added a 497-line JSX entry point. This demonstrates that the path has been replaced/deleted more than once; it is not evidence that any one historical revision is the authoritative source for the currently shipped bundle. Preserve each as historical evidence, not as a production restoration candidate until provenance and parity are established.
