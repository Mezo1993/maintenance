# Netlify Deployment Path and API Boundary Audit

**Date:** 2026-12-06  
**Branch:** `maintenance/security-remediation-2026-12-06`  
**Status:** Read-only source/configuration audit; no deployment or production request was made.

## Confirmed repository facts

1. `maintenance-site/netlify.toml` declares:
   - `[build]`
   - `functions = "netlify/functions"`
   - `publish = "."`
2. When Netlify's configured base directory is `maintenance-site`, the function source resolved by this repository configuration is `maintenance-site/netlify/functions/data.js`, and the publish directory is `maintenance-site`.
3. The branch contains `maintenance-site/netlify/functions/data.js` and `maintenance-site/data.js`. They were fetched and their contents are byte-identical at the inspected revision. The latter is a duplicate source file, not the configured functions-directory path under the stated base-directory assumption.
4. The root-level `netlify.toml` and root-level `netlify/functions/data.js` paths do not exist on the inspected branch.
5. `maintenance-site/_headers` exists and declares nosniff, strict-origin referrer policy, frame denial, restrictive camera/microphone/geolocation permissions, and HSTS. A Content-Security-Policy is intentionally absent in the current design because inline scripts and compatibility requirements have not yet been fully inventoried.
6. The workflow `.github/workflows/data-function-tests.yml` syntax-checks `maintenance-site/app.js` and runs isolated Node tests. It does not build or deploy the site and does not test the deployed Netlify configuration.

## Critical unresolved deployment facts

The repository files do **not** establish the live Netlify site's configured base directory, build command, production branch, deploy contexts, environment variables, or the currently deployed commit. These must be verified from Netlify site settings/deploy metadata before any deployment or claim about the live function path.

Do not change Netlify settings or deploy as part of this audit.

## Confirmed API boundary limitations in the configured function source

The inspected handler:
- Accepts unauthenticated GET and POST requests at the function layer; no bearer-token/session verification is present.
- Allows wildcard CORS.
- Allows the `users` collection, alongside operational collections and validated image-key patterns.
- Uses a public publishable Supabase key (not a secret, and not an authentication mechanism).
- Accepts any array as a collection value; no per-record schema/size validation is visible.
- Replaces the full array for a key using an upsert; no atomic expected-version check, idempotency record, or record-level patch exists.
- Does not derive actor identity, role, or site scope on the server.
- Does not enforce an explicit request-body size limit in this handler.

The allowlist is a narrow compatibility/input-surface mitigation only. It does not provide authentication, authorization, confidentiality, site isolation, or concurrency safety. Do not describe this handler as production-secure.

## Safe next steps (no production mutation)

1. Verify Netlify base directory and deploy metadata through the connected Netlify account/UI; compare deployed commit with the reviewed branch/base commit.
2. Reconcile whether the duplicate `maintenance-site/data.js` is still needed by any documented local workflow. Do not delete it merely because it is not in the configured functions directory.
3. Build a non-production Netlify deploy preview with synthetic data and no production credentials only after its isolation is proven.
4. Implement authentication and site authorization only after the Auth identity and membership mapping exists and has passed isolated tests.
5. Implement atomic versioned writes using a transactional server-side primitive; the current pure policy helper is not atomic.
6. Keep `users` out of any unauthenticated collection endpoint only after a verified account-by-account Auth cutover and a tested rollback plan.

## Production safety statement

No Netlify settings, deploys, production database rows, SQL, RLS, grants, Auth users, credentials, or application accounts were changed by this audit.
