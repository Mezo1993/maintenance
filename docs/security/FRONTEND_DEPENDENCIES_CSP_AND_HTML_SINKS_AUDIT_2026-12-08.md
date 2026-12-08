# Frontend Dependency, Security Headers, and HTML Sink Audit — 2026-12-08

## Scope and source versions
Static source review of the current `main` branch:

- `maintenance-site/index.html`: SHA `16b6692a1f4038d4d8a5ff11df07c317c04297b7`
- `maintenance-site/app.js`: SHA `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- `maintenance-site/netlify.toml`: SHA `921acd59a85fc25b1a1c0301f52f9f0728fe534e`
- `maintenance-site/netlify/functions/data.js`: SHA `24b75e0fc5a4a455b907b8d4f3900f0a6a06a479`

No production browser session, deployed response headers, Netlify settings, or third-party runtime endpoints were accessed. No code or deployment changes were made.

## 1. External dependency and supply-chain observations

### Confirmed
- `index.html` contains no external script or stylesheet CDN references. It loads the local `app.js` bundle.
- The app bundle contains bundled React/runtime code. No direct third-party library CDN URL was found in the inspected bundle.
- The app bundle's only non-namespace HTTP(S) URL strings found were React error documentation URLs; other matches were standard W3C SVG/MathML/XML namespace identifiers.
- `netlify.toml` only declares the functions directory and publish directory. No package manifest, lockfile, build dependency declaration, or dependency update policy was present in the inspected `maintenance-site` directory listing.

### Limits
- This does not prove the entire repository has no dependencies, nor does it establish the exact build process used by Netlify.
- No software bill of materials, package lock integrity, build provenance, or deployed artifact hash was available in this review.
- The bundle is committed as a generated/minified artifact; its exact source build inputs and reproducibility were not established.

## 2. Security response headers

The inspected `netlify.toml` contains only:
```toml
[build]
  functions = "netlify/functions"
  publish = "."
```

No `_headers` file was present in the inspected site directory. The HTML itself does not set CSP or other response headers. The Netlify function sets API response headers but those are not the same as headers for the static application document.

Therefore, repository configuration does not demonstrate that the deployed static site sends:
- Content-Security-Policy (CSP)
- Strict-Transport-Security (HSTS)
- X-Content-Type-Options
- Referrer-Policy
- Permissions-Policy
- frame-ancestors / clickjacking protection

**Important:** actual deployed headers may be configured in the Netlify dashboard, another parent configuration, CDN, or proxy. This review cannot conclude they are absent from production without checking the live response and Netlify configuration.

## 3. HTML generation and DOM sinks

### React internals
The minified bundle contains React runtime references to `innerHTML`, `dangerouslySetInnerHTML`, and dynamic script/stylesheet insertion helpers. These are part of the bundled React DOM implementation. Their presence alone is not evidence that application data is passed unsafely to them.

### Application print function
The app contains a print helper that opens a new window and calls `document.write` to render a table. Its title, column labels, and cell values are passed through `oc()`, which escapes ampersand, angle brackets, double quotes, and apostrophes before interpolation into HTML text/attribute contexts. The reviewed use is therefore escaped at the point of insertion.

The helper should continue to be treated as a sensitive HTML sink: future fields, attributes, URLs, styles, or script blocks must not be interpolated without context-appropriate encoding. Avoid adding user-controlled attributes or executable content.

### Startup error display
The inline startup error handler in `index.html` inserts an error message into a `pre` element after replacing the less-than character. The current placement is text-like content and the reviewed replacement prevents an error string from opening an HTML tag. A future change should prefer `textContent` rather than `innerHTML` for this display.

### No confirmed application XSS finding from these sinks
The inspected evidence does not establish a working XSS vulnerability. This is a static source observation only; it is not a substitute for browser-based testing with controlled payloads in an isolated environment.

## 4. Other observations
- No `eval()` or `new Function()` call was found in the inspected app bundle.
- Three `fetch()` call sites were found; they target the application's own Netlify data function and read/write flows already covered by separate API audits.
- The app creates a print popup with `window.open("", "_blank")`; the content is written immediately and values are escaped. A restrictive CSP and popup policy should be considered with the actual print workflow in mind.
- The HTML sets Arabic language and RTL direction; no external web font dependency was found.

## 5. Risk classification
- **Confirmed configuration gap in repository:** no static-site security response headers are declared in the inspected `netlify.toml` or site directory.
- **Needs live verification:** whether production headers are added in Netlify dashboard/CDN/proxy.
- **Low/maintenance concern:** print and startup error rendering use HTML sinks, but the reviewed interpolated values are escaped or minimally encoded.
- **Not established:** a live XSS exploit, malicious third-party dependency, compromised build pipeline, or absence of headers in the deployed site.

## 6. Recommended safe follow-up (not implemented)
1. Obtain the public production site URL and inspect response headers for the HTML document and function endpoint; no credentials are needed for this check.
2. Verify Netlify deploy context, deployed commit, and any dashboard header rules without changing them.
3. Establish a reproducible build and dependency inventory/lockfile before changing bundling.
4. Plan CSP in report-only mode first, then validate React, print popup, data function, and any image/data URL requirements before enforcement.
5. Add static-site headers through one authoritative configuration only after checking existing dashboard/CDN rules to avoid conflicting policies.
6. Replace startup error HTML insertion with `textContent` in a separately approved source change.
7. Perform isolated browser tests for HTML injection and CSP compatibility before production rollout.

## 7. Safety status
No code, database, grants, RLS, accounts, data, deployment settings, PRs, or merges were changed. No production requests were made. All findings are based on the specified Git source snapshot.
