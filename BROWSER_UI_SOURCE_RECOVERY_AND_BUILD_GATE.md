# Browser UI Source Recovery and Reproducible Build Gate

**Date:** 2026-12-06  
**Branch:** `maintenance/security-remediation-2026-12-06`  
**Status:** Read-only source/build audit and recovery gate; no browser code was modified.

## 1. Current shipped entry point

At the inspected branch revision:
- `maintenance-site/index.html` is a compact Arabic RTL shell with one inline runtime error handler and one external script reference: `app.js?v=1793099656692`.
- The shell contains inline CSS and no external stylesheet or frontend framework loader.
- `maintenance-site/app.js` is a 314,841-character minified bundle. Static inspection of its bundle header identifies embedded React runtime code; the prior source/bundle audit records React 19.2.8.
- The inline error handler is an inline script. A strict Content-Security-Policy cannot be added safely until the inline script/style strategy and all runtime asset/API origins are inventoried.

## 2. Build reproducibility evidence

The inspected branch does not contain any of the following:
- root or `maintenance-site` `package.json`
- npm, pnpm, or yarn lockfile
- `app.js.map` source map
- Vite, Webpack, or esbuild configuration
- standalone license manifest for the shipped bundle

This means there is no repository-defined, locked, reproducible frontend build command at this point. CI only syntax-checks the shipped bundle and runs isolated Node tests; it does not rebuild the browser app.

## 3. Historical source is not a drop-in replacement

The historical `maintenance-site/index.html` at commit `f381a7b` contains a readable JSX application in a `text/babel` script and loads React 18.2.0 UMD plus Babel Standalone 7.24.7 at runtime. The current branch instead loads the prebuilt `app.js` bundle.

The historical source is useful as a recovery/reference candidate, but it is not proven to reproduce the current React 19.2.8 bundle. Prior audit documentation records:
- 99.97% similarity for one source candidate;
- 174 compared behavior paths with zero observed differences;
- four documented source/bundle differences;
- a historical ImportPanel path absent from the shipped bundle;
- a hard-coded fallback administrator credential pattern in historical source.

These comparisons are useful evidence but are not a deterministic build proof or full browser regression. Copying the historical JSX into the live entry point would reintroduce obsolete runtime assumptions and may reintroduce removed behavior or insecure fallback logic.

## 4. Decision

**Do not replace `app.js`, do not restore the historical HTML, and do not start a UI redesign on an unverified source tree.**

Safe source-recovery work must first:
1. Preserve the exact current `index.html` and `app.js` blobs and checksums.
2. Recover historical JSX only into a clearly marked, non-executable reference artifact after removing credential literals and separately documenting omitted legacy code.
3. Select a build toolchain compatible with the current shipped React runtime and verify licensing.
4. Pin every dependency and lockfile.
5. Build a candidate bundle in isolation and compare its runtime behavior with the current bundle.
6. Run real browser regression for all six roles, RTL/LTR, responsive layouts, all forms, exports, images, and persistence using synthetic fixtures.
7. Keep the current bundle as rollback artifact until a separately approved release.

## 5. Security and compatibility gates

- Do not copy password fields or fallback credentials into fixtures, logs, docs, or browser source.
- Do not reintroduce ImportPanel without a dedicated security/feature review.
- Do not add CSP until inline script/style and all required origins are understood; then prefer nonces/hashes or externalized assets rather than a broad unsafe-inline exception.
- Keep current business IDs, barcode values, field names, storage keys, and workflows intact during any future page-by-page UI work.
- No production data, API, Supabase, Netlify, account, role, or permission changes are authorized by this report.

## 6. Current result

The source-recovery gate is **blocked by missing reproducible build metadata and unverified historical-to-current parity**. The correct next task is to establish an isolated build and browser-test harness, not to rewrite the interface or substitute historical JSX into production.


## 7. Follow-up source/feature comparison (2026-12-07)

The follow-up read-only comparison is recorded in `docs/audits/2026-12-07/FRONTEND_SOURCE_RECOVERY_REVALIDATION_2026-12-07.md`.

- The remediation branch bundle currently inspected has blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`; it does not contain the hard-coded `admin123` fallback literal removed by the branch mitigation.
- The historical source contains a separate full-data JSON `ImportPanel` (paste, parse, and save collection arrays). The current remediation bundle retains equipment-file import/merge and full-data export markers, but the historical full-data import prompt/action is absent from the inspected bundle. This is a functional gap, not permission to restore the old component.
- The historical ImportPanel writes collection arrays through the legacy save path. Restoring it as-is could recreate partial-write, stale-data, and concurrent-overwrite risks. Any replacement must be a designed, previewed, versioned, audited restore workflow tested only with isolated synthetic data.
- The historical source contains the old fallback credential literal and uses an older React/Babel runtime. It must not be restored wholesale.
- No exact reproducible source/build chain or exact deployed Netlify commit has been established. The gate remains blocked pending source recovery, dependency/build pinning, isolated browser tests, and deployment provenance.
