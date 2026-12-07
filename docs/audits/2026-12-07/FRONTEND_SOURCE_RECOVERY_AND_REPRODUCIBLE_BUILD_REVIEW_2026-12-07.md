# Frontend Source Recovery and Reproducible Build Provenance Review

**Date:** 2026-12-07  
**Scope:** Current branch browser entrypoint, shipped bundle, HTML shell, Netlify build config, CI workflow, and previously identified historical frontend revision  
**Classification:** Source provenance finding and safe recovery plan  
**Status:** Read-only; no frontend/runtime/build/deployment changes made.

## 1. Executive decision

The current frontend is a shipped, minified JavaScript bundle with no verified readable source tree or reproducible build pipeline in the inspected branch. The historical JSX embedded in an older `index.html` is useful evidence for feature archaeology but is not proven to be the source of the current bundle.

**Decision:** Do not edit or replace `maintenance-site/app.js` as the primary route for frontend modernization or authentication changes. First recover or reconstruct a canonical readable source tree and prove that it can generate a byte-for-byte or behaviorally equivalent build in an isolated environment.

## 2. Current branch evidence

Re-fetched current branch files:
- `maintenance-site/index.html` blob SHA: `16b6692a1f4038d4d8a5ff11df07c317c04297b7`
- `maintenance-site/app.js` blob SHA: `72a7cabe725e9f655039fb8e670748b1e2c273a8`
- `maintenance-site/netlify.toml` blob SHA: `921acd59a85fc25b1a1c0301f52f9f0728fe534e`
- `maintenance-site/_headers` blob SHA: `5816d4a55f649489cd4cbdf13678cb76793f65f0`
- `.github/workflows/data-function-tests.yml` blob SHA: `6f0451cff27562d8e3dcd91a48422a63eff7f52d`

Observed:
- `index.html` is a small Arabic RTL HTML shell loading `app.js` with a cache-busting query parameter.
- `app.js` is approximately 314,841 characters and is minified/bundled.
- The bundle contains React 19.2.8 production license markers and application logic in a single artifact.
- No readable `src/` or `components/` tree, `package.json`, package lockfile, source map, or bundler configuration was found in the previously enumerated `maintenance-site/` directory.
- `netlify.toml` only sets the functions directory and publish directory; it does not define a reproducible frontend build command.
- The current CI workflow syntax-checks the shipped bundle and runs Node test files. It does not install frontend dependencies, compile source, generate a frontend artifact, or verify source-to-artifact reproducibility.

## 3. Safe static marker scan

A non-secret-bearing marker scan of the current bundle found:
- 0 `sourceMappingURL` markers.
- 0 `sourceURL` markers.
- 0 literal `Authorization` markers.
- 0 literal `Bearer ` markers.
- 0 `service_role` markers.
- 0 JWT-shaped token matches.
- 1 legacy data endpoint marker.
- 157 matches across the 12 known legacy collection-key names.

Interpretation limits:
- Absence of a literal marker is not proof that no equivalent behavior exists; minification, computed property names, or runtime configuration can hide it.
- This scan does not prove absence of secrets in all forms, and it is not a full secret scanner.
- Prior source-level inspection separately established that current browser data requests do not send a bearer token. This marker scan is corroborative only.
- The scan did not print or retrieve credential values.

## 4. Historical frontend evidence and limitation

Previously inspected historical commit `f381a7b31eaf3d3bc1c5af490023186ecb11f9e8` contained an older JSX application embedded in `index.html`, using React/ReactDOM 18.2.0 UMD and Babel Standalone 7.24.7. It included named UI components and historical workflow logic.

That historical artifact differs from the current bundle (React 19.2.8 markers) and has no verified source/build relationship to the current `app.js`. Historical directory churn also shows multiple delete/re-add revisions. Therefore:
- do not restore that HTML over the current frontend;
- do not assume it is the canonical current source;
- do not combine it with current React bundle code;
- use it only as a reference for feature inventory and regression requirements.

## 5. Recovery decision

The next safe frontend engineering task is source recovery, not UI rewriting.

Preferred order:
1. Search owner-controlled developer machines, VS Code workspaces, archives, and previous repository branches for the exact source that generated the current artifact.
2. Search Git history for package manifests, lockfiles, source maps, build scripts, and source directories at commits adjacent to the current bundle introduction.
3. Identify exact React/runtime versions and bundler fingerprints from artifact metadata and license markers.
4. Obtain the original dependency lockfile and build configuration where possible.
5. Rebuild in an isolated checkout using pinned dependencies and no production credentials.
6. Compare generated output with the current bundle. If not byte-identical, perform a documented semantic/browser parity review before accepting the source as canonical.
7. If original source cannot be recovered, reconstruct a new readable source tree by feature extraction from the current bundle and historical evidence. Mark reconstructed areas as inferred until browser behavior and data contracts are verified.
8. Add reproducible build CI only after the source/build contract is known. CI must build the frontend and verify that the committed artifact is generated from the checked-in source.

## 6. Required source tree target (proposal only)

A future source layout may be organized as:
- `src/app/` — application bootstrap and routing
- `src/auth/` — login/session UI, with no client-side credential authority
- `src/features/equipment/`
- `src/features/work-orders/`
- `src/features/preventive-maintenance/`
- `src/features/procurement/`
- `src/features/inventory/`
- `src/features/transfers/`
- `src/features/invoices/`
- `src/features/reports/`
- `src/shared/api/` — typed/narrow API client
- `src/shared/components/`
- `src/shared/i18n/` — Arabic RTL and English
- `src/shared/security/` — UI guards only; server remains authoritative
- `tests/unit/`, `tests/integration/`, `tests/browser/`

This is a proposed target, not an assertion that these folders currently exist. Existing business workflows, fields, permissions, and navigation must be inventoried before splitting modules.

## 7. Build and release acceptance criteria

A recovered/reconstructed frontend is not ready until:
- dependencies are pinned and reproducible;
- build command and output directory are documented;
- no production secrets are required at build time;
- artifact generation is deterministic or differences are explained;
- the browser bundle passes syntax and static secret scanning;
- Arabic RTL and English layouts are verified;
- all existing workflows and data fields are covered by regression tests;
- API calls use authenticated narrow operations after the server contract is ready;
- no credential-bearing user collection is downloaded before login;
- role/site visibility is verified server-side, not only hidden in the UI;
- accessibility, responsive desktop/tablet/mobile, and field-technician flows pass browser tests;
- CI builds and tests the exact artifact that would be deployed;
- deployment remains approval-gated and is not inferred from branch CI success.

## 8. What is not verified

- The exact source commit that produced the current `app.js`.
- The local source tree on the user's Mac.
- Netlify's current build settings, environment variables, deployed commit, and deployed artifact.
- Whether the current artifact is generated by an external/owner-local build process not committed to this repository.
- Whether the historical JSX version was ever deployed in production.

## 9. Non-actions

No source/runtime code was modified. No package manifest, build tool, lockfile, source map, or workflow was created. No dependency installation, local build, browser test, Netlify action, production query/write, SQL, Auth, permission, deployment, or PR merge occurred.

## 10. Related evidence

- `docs/audits/2026-12-07/HISTORICAL_FRONTEND_SOURCE_AND_CI_BUILD_PROVENANCE_REVIEW_2026-12-07.md`
- `docs/audits/2026-12-07/HISTORICAL_TO_CURRENT_FRONTEND_FEATURE_INVENTORY_2026-12-07.md`
- `docs/audits/2026-12-07/CURRENT_API_HANDLER_AUTH_HELPER_SOURCE_REVALIDATION_2026-12-07.md`
- `docs/architecture/2026-12-07/LEGACY_DATA_COMPATIBILITY_AND_CONTROLLED_STORAGE_TRANSITION_2026-12-07.md`
