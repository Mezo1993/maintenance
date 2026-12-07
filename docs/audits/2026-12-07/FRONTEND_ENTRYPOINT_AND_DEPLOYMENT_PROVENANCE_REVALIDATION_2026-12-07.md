# Frontend entrypoint and build provenance revalidation — 2026-12-07

## Scope
Read-only inspection of the current remediation branch's frontend directory, entry HTML, Netlify configuration, workflow, and previously recorded source recovery gate. No files used by the live site were changed.

## Confirmed entrypoint facts
Current `maintenance-site/index.html`:
- Declares `lang="ar"` and `dir="rtl"`.
- Has an inline CSS block containing the current visual styles and responsive rules.
- Has an inline global error listener that writes a diagnostic message into `#root` when the root has no children.
- Loads exactly one external application script: `app.js?v=1793099656692`.
- Does not load a source module graph, framework runtime from a CDN, external stylesheet, or source map reference.
- Does not declare Subresource Integrity metadata for the app script.
- Has no Content-Security-Policy in the inspected `_headers` file.

Current `maintenance-site/netlify.toml`:
```toml
[build]
  functions = "netlify/functions"
  publish = "."
```
This resolves the functions and publish paths only under the assumption that Netlify's configured base directory is `maintenance-site`. The repository does not prove the actual live Netlify base directory.

## Directory inventory revalidation
The GitHub contents listing for `maintenance-site` contains:
- `index.html`
- `app.js` (314,853 bytes in the API listing; blob SHA `72a7cabe725e9f655039fb8e670748b1e2c273a8`)
- `data.js`
- `netlify.toml`
- `_headers`
- `netlify/`
- `test/`

It contains no `package.json`, lockfile, `app.js.map`, build config, or human-readable frontend source directory. The Netlify function and test directories are present but do not provide a frontend build chain.

## Deployment provenance status
No connected Netlify site metadata or deploy record was available in this source review. Therefore these remain unverified:
- Netlify site identity and configured base directory;
- production branch and deploy contexts;
- build command and environment variable names (values must never be copied into audit docs);
- deployed commit SHA and deployed artifact hashes;
- whether the live production function matches the repository branch.

Do not infer live deployment state from the repository's `netlify.toml`.

## Security and release implications
1. The current frontend cannot be safely rebuilt from the branch as-is because the reproducible source/build chain is absent.
2. The inline script and inline styles mean a strict CSP cannot be added blindly.
3. The current app.js is a same-origin script; SRI could be considered only after stable build artifacts and deployment update controls exist. It is not a substitute for authentication or API authorization.
4. Do not edit the minified bundle by hand, replace it with historical JSX, add a guessed package manifest, or invent a build command.
5. Before frontend remediation, recover the exact authoritative source and its version history, compare behavior against the shipped bundle, establish pinned dependencies and license inventory, and prove a deterministic build in an isolated branch.
6. Before any production deploy, obtain the actual Netlify deploy metadata and verify the reviewed commit/artifact match.

## Required next action
Obtain read-only access to the Netlify site/deploy metadata (or have the owner provide the deploy summary without secret values) and identify the exact production commit, base directory, build command, and deploy context. Separately recover the authoritative frontend source and prove a reproducible candidate build. No deploy or settings change is authorized.

## Non-actions
No Netlify settings, environment variables, deployment, domain, production database, Auth, application account, role, RLS, grant, or frontend runtime changes were made.
