# HTML Rendering, Dynamic Image Sources, and XSS Sink Review — 2026-12-08

## Scope and evidence
- Reviewed `maintenance-site/app.js` from `main`, blob SHA `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0` (314,781 characters).
- Static source inspection only. No production requests, payload injection, browser execution, or data mutation was performed.
- This is a bounded review of the current application bundle, not a full penetration test.

## Confirmed observations
1. No application-authored `dangerouslySetInnerHTML` prop was found. Matches for that token belong to the bundled React runtime implementation.
2. The application has one explicit HTML document construction path for report printing (`k0`), using `window.open` and `document.write`.
3. Dynamic values inserted into that print document are escaped by `oc`, which replaces ampersand, angle brackets, double quote, and apostrophe. This is applied to:
   - report title,
   - column headings,
   - cell values.
   The print timestamp and record count are generated locally.
4. Application content is otherwise rendered through React element children in the inspected bundle; React escapes ordinary text children by default.
5. The app uses dynamic `img src` values for stored images/previews. Upload handling (`w0`) reads a selected file, decodes it as an image, draws it to canvas, and emits JPEG data URL. Other image preview paths load stored image values through the data endpoint.
6. No application-level dynamic anchor `href` or navigation-to-user-URL sink was identified in the inspected source. URL-like `href` matches were within React runtime internals or generated download links using locally created Blob URLs.

## Assessment
- **Confirmed exploitable XSS:** Not established by this static review.
- **Positive control:** The explicit print HTML sink escapes all dynamic text values in its current template.
- **Residual validation gap:** Persisted/imported image values are assigned to `img src` without a visible application-level scheme/host allowlist at the inspected call sites. This is not by itself proof of script execution or XSS; browser image-context behavior differs from navigable HTML contexts. It remains worth validating image source types and size before rendering.
- The upload path re-encodes selected files as JPEG, but this does not prove all persisted image values originate from that path; imported or legacy records may have different content.

## Recommended non-production follow-up
1. Add a documented image-source contract: accept only expected JPEG/PNG/WebP data URLs or a controlled same-origin image route; reject arbitrary schemes and oversized encoded payloads.
2. Validate imported image fields before they enter application state.
3. Keep the print template's escaping behavior covered by tests for `<`, `>`, `&`, quotes, and Arabic text.
4. Review the actual deployed bundle and HTTP response headers after a controlled release; this report does not verify the deployed Netlify artifact.

## Change and safety status
- Read-only source review only.
- No source code, database, permissions, user records, production settings, or deployment changed.
- No payload was sent to production.
- No claim is made that the application is free of XSS vulnerabilities.


## Bootstrap HTML follow-up
- Also reviewed `maintenance-site/index.html` on `main`, blob SHA `16b6692a1f4038d4d8a5ff11df07c317c04297b7`.
- The inline bootstrap error handler writes a fallback message using `root.innerHTML`; before interpolation it replaces the less-than character (`<`) in `e.message` with `&lt;`. In this text-node position, this prevents an injected closing/opening HTML tag from being parsed as markup. Ampersands in the message may be entity-decoded for display, but do not cause a second HTML parse.
- The application script is loaded from the same-origin relative path `app.js?v=1793099656692`; no third-party script source was present in the inspected HTML.
- No CSP meta element was present. The Netlify config separately inspected earlier contains only build/publish settings and no explicit security-header rules. This is a configuration gap, not evidence of an exploit.
- This follow-up does not change the assessment above: no confirmed XSS exploit was established.
