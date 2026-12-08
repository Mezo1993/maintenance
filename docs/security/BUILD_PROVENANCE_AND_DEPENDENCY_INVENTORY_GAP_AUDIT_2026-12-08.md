# Build Provenance and Dependency Inventory Gap Audit — 2026-12-08

## Scope
Read-only inspection of the complete Git tree for `main` and the `maintenance-site` directory.

- Git tree request: `main?recursive=1`
- Tree result: 15 paths, not truncated.
- No files were changed or executed.

## Confirmed repository inventory
The repository tree contains only 15 paths across:
- `MAINTENANCE_SYSTEM_MASTER.md`
- `docs/`
- `maintenance-site/` (application HTML/JS, data function, Netlify config and function directory)

No tracked files matching the following were found:
- `package.json`, npm/yarn/pnpm/bun lockfiles
- `_headers` or `_redirects`
- `*.map` source map files
- Vite/Webpack build configuration
- `.github/workflows/*` CI workflow files
- dependency manifest or software bill of materials

The `maintenance-site/netlify.toml` file only defines `netlify/functions` and `.` as the functions and publish directories.

## Implications
1. The tracked repository does not document a reproducible dependency install/build process for the committed application bundle.
2. There is no repository-tracked lockfile to verify exact transitive dependency versions or integrity.
3. There is no repository-tracked CI workflow demonstrating automated dependency, static analysis, or build verification on changes to `main`.
4. The app bundle is a committed generated/minified artifact; provenance from source modules and exact React build version cannot be reconstructed from tracked manifests in this repository snapshot.
5. No tracked source map was found. This limits source-level traceability but is not itself a security vulnerability.
6. No repository-tracked Netlify static headers configuration was found. Actual dashboard/CDN configuration remains unknown.

## Classification
- **Confirmed repository documentation/build reproducibility gap:** no package manifest, lockfile, build config, CI workflow, or SBOM in the complete current Git tree.
- **Needs external verification:** Netlify build image, build command, base directory, publish directory override, dashboard environment variables, deployed commit, deploy plugins, dashboard header rules, and whether external build automation exists.
- **Not established:** vulnerable dependency, compromised build, malicious package, or insecure deployed response headers.

## Safe recommendations — not implemented
1. Preserve the currently deployed bundle and establish its deployed commit/artifact identity before changing build tooling.
2. Recover the actual build process and source dependency versions from a trusted development environment or historical build records.
3. Introduce a manifest and lockfile only after verifying that they reproduce the existing application behavior and do not change production output unexpectedly.
4. Add CI in a separate branch to perform deterministic install, syntax checks, dependency audit, and bundle comparison; do not make deployment automatic until explicitly approved.
5. Record a build artifact hash and release provenance for each approved deployment.
6. Verify Netlify dashboard configuration independently; do not infer dashboard settings from the Git tree.

## Safety status
No dependency installation, build, test deployment, database operation, source modification, PR, merge, or production deployment was performed. `MAINTENANCE_SYSTEM_MASTER.md` was not modified.
