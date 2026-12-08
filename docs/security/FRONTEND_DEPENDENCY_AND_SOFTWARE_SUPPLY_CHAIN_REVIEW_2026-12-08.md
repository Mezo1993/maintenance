# Frontend Dependency and Software Supply-Chain Review — 2026-12-08

## Scope
- Reviewed current `main`:
  - `maintenance-site/app.js`, blob SHA `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`, 314,781 characters.
  - `maintenance-site/index.html`, blob SHA `16b6692a1f4038d4d8a5ff11df07c317c04297b7`.
  - `maintenance-site/netlify.toml`, blob SHA `921acd59a85fc25b1a1c0301f52f9f0728fe534e`.
  - `maintenance-site/netlify/functions/data.js`, blob SHA `24b75e0fc5a4a455b907b8d4f3900f0a6a06a479`.
- Static source inspection and repository path lookup only. No package install, build, deploy, network probe, or production mutation was performed.

## Confirmed observations
1. `app.js` is a bundled/minified application artifact. Its contents include React runtime code and React license notices, including React DOM and scheduler.
2. `index.html` loads the bundle from a relative same-origin script path: `app.js?v=1793099656692`. No third-party script URL was found in the inspected HTML.
3. Static pattern checks in the current bundle found no application occurrences of `eval(...)`, `new Function(...)`, dynamic `import(...)`, or `WebSocket`. No `sourceMappingURL` marker was found.
4. The visible application data network calls use the same-origin `/.netlify/functions/data` endpoint. The Netlify function then communicates with Supabase.
5. Repository lookups for `package.json`, `package-lock.json`, `pnpm-lock.yaml`, and `yarn.lock` returned no results in the repository's indexed search. A direct fetch of `maintenance-site/package.json` returned 404. This does not prove no manifest or lockfile exists anywhere in unindexed paths, historical commits, or another build repository.
6. The inspected `netlify.toml` contains build/publish directory settings only; no build command, dependency pinning, or explicit security headers are configured there.
7. The deployed Netlify build configuration, build logs, artifact provenance, exact deployed commit, and runtime headers were not accessible for this review.

## Assessment
- **Confirmed supply-chain compromise:** Not established.
- **Dependency reproducibility:** Not currently verifiable from the inspected repository paths because a package manifest and lockfile were not located.
- **Artifact provenance:** The committed app bundle can be inspected, but its exact reproducible build inputs and build environment are not established.
- **Third-party runtime loading:** No third-party script source was observed in the inspected HTML or bundle pattern scan. This is not a complete inventory of every browser network request.
- **Build/deploy integrity:** Cannot be assessed without Netlify build settings/logs and deployment metadata.

## Recommended controlled follow-up
1. Identify the actual build source and process used to produce `maintenance-site/app.js`.
2. If source dependencies are maintained, preserve and commit the matching manifest and lockfile; pin supported versions and document the Node/package-manager version.
3. Generate an SBOM and run dependency vulnerability/license checks against the exact lockfile and built artifact.
4. Verify the deployed commit SHA and artifact checksum against the reviewed Git commit before release.
5. Keep any build-system changes in a separate branch and test in an isolated preview. Do not introduce a new build pipeline or alter production deployment settings without approval.

## Safety status
- Read-only review.
- No source code, database, permissions, users, Netlify settings, production deployment, or branch merge changed.
- No claim is made that the application has been compromised or is free of supply-chain vulnerabilities.
