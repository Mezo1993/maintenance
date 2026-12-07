# Frontend delivery and runtime boundary review — 2026-12-07

## Scope and method

Read-only inspection of the remediation branch files:
- `maintenance-site/index.html`
- `maintenance-site/app.js`
- `maintenance-site/netlify.toml`
- `maintenance-site/_headers`
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/netlify/functions/lib/auth-boundary.js`

No browser was launched, no Netlify site was changed, and no production API request was made. This is source inspection, not proof of deployed behavior. Exact deployed commit and Netlify production site/base-directory configuration remain unverified.

## Confirmed observations

### 1. HTML shell and bundle delivery
- `index.html` declares Arabic language and RTL direction.
- The page has a single `#root` mount and loads `app.js` with a timestamp-like query parameter.
- The bundle is a 314,841-character compiled/minified JavaScript artifact; the fetched Git blob is `72a7cabe725e9f655039fb8e670748b1e2c273a8`.
- No `sourceMappingURL` marker was found in the inspected bundle.
- No source map was found in the inspected known paths or previous source recovery audit.
- No package manifest or lockfile was found at the inspected repository-root or `maintenance-site` paths. The Netlify config specifies functions directory and publish directory only; it does not declare a frontend build command.
- Therefore the current checked-in frontend is not yet demonstrated to be reproducibly buildable from maintainable source with pinned dependencies. This is a release engineering gap, not proof that the deployed page is broken.

### 2. Browser security headers
The checked-in `maintenance-site/_headers` defines:
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Strict-Transport-Security: max-age=31536000`

No Content-Security-Policy header is defined in this file. Because the HTML contains an inline error handler, introducing a strict CSP requires first moving or safely authorizing inline code and inventorying all script/style/image/connect sources. Do not add a speculative CSP that could break the live UI or API calls.

### 3. Frontend authentication indicators
A literal scan of the fetched bundle found:
- no `supabase.auth`, `getSession`, `createClient`, `localStorage`, or `sessionStorage` references;
- no `import.meta.env` or `process.env` references;
- three `fetch(` call occurrences and one reference to `/.netlify/functions/data`;
- no `sourceMappingURL` or `admin123` literal.

These are source-string observations only. They do not replace the earlier static inspection that found browser-side legacy username/password comparison, nor do they establish a live authentication session. The disconnected `auth-boundary.js` remains a design-stage helper and is not wired into the live handler.

### 4. Live data-function boundary
The current checked-in data handler:
- accepts GET and POST (plus OPTIONS);
- uses wildcard `Access-Control-Allow-Origin: *`;
- accepts only a key allowlist plus strict legacy invoice/part image-key formats;
- GET returns the complete stored array for the requested collection key;
- POST accepts any JSON array for an allowed key and upserts the whole collection value;
- does not visibly validate a bearer token, resolve a trusted actor, authorize role/site scope, enforce record-level access, or apply a version/CAS/idempotency precondition;
- has no visible collection-specific record schema or request-body size limit in the inspected source.

The key allowlist narrows which storage keys can be addressed, but is not authentication or authorization. A publishable Supabase key is public by design and must not be treated as user authentication.

## Risks and classifications

| Finding | Classification | Evidence / impact |
|---|---|---|
| Whole-collection API without visible trusted identity/site authorization | Confirmed critical architectural gap | Handler source; exposes complete requested collection to any caller who can reach the function, subject to upstream database grants |
| Whole-array upsert without concurrency precondition | Confirmed integrity risk | Concurrent writers can overwrite each other's collection snapshots |
| Wildcard CORS | Confirmed configuration | Broad browser origins may call the endpoint; CORS is not authentication, but wildcard origin increases exposure surface |
| Missing CSP | Confirmed hardening gap | No CSP in checked-in `_headers`; strict CSP cannot be safely added until inline code/source inventory addressed |
| No package manifest/lockfile/build command in inspected locations | Confirmed reproducibility gap in inspected paths | Exact build chain and pinned dependencies cannot be reproduced from these files alone |
| Exact deployed bundle/commit and Netlify base directory unknown | Unverified deployment fact | Must be checked in Netlify before preview or production deployment |
| Browser auth behavior at runtime | Requires isolated browser test | Source inspection does not prove live behavior or account-specific effects |

## Safe remediation sequence

1. Recover the maintainable source and identify the exact source revision that produced the current bundle. Do not replace the bundle with historical source.
2. Establish a reproducible build with pinned dependencies in an isolated branch and compare output behavior/artifact provenance.
3. Inventory all runtime origins, scripts, inline styles/scripts, image sources, and API connections; then design CSP in report-only mode in an isolated preview.
4. Build a record-level API boundary around verified Supabase Auth identity, trusted account/site memberships, per-record authorization, strict schemas, bounded payloads, optimistic concurrency, and idempotency.
5. Preserve current image-key compatibility by authorizing image access through the owning invoice/part record, not by relying on a regex alone.
6. Validate against a fully isolated test backend and synthetic data for all six approved roles and multi-site cases.
7. Verify Netlify production and preview settings, backend target, deploy commit, and rollback procedure.
8. Obtain explicit approval before production database/configuration changes, PR readiness/merge, or deployment.

## Current decision

No production change is authorized or performed by this review. The live handler remains unchanged. PR #1 remains Draft. This report adds evidence for the release-readiness gates; it does not declare the application production-ready.
