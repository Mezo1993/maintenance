# Current Frontend Bundle Static Sink Review

**Date:** 2026-12-07  
**Artifact:** `maintenance-site/app.js`  
**Blob SHA:** `72a7cabe725e9f655039fb8e670748b1e2c273a8`  
**Method:** Read-only, targeted string/regex inspection of the minified artifact and manual review of matched contexts  
**Classification:** Limited static review; not a full SAST or penetration test

## 1. Summary

This review followed up on the minified frontend source-provenance finding. It inspected selected potentially sensitive browser sinks and export paths without modifying or executing the application.

The scan found:
- no direct `eval(...)` call marker;
- no `new Function(...)` marker;
- no `outerHTML =` or `insertAdjacentHTML(...)` marker;
- one application `document.write(...)` export/print path;
- three `.innerHTML =` matches, whose inspected contexts belong to React DOM internals rather than direct application string interpolation;
- 12 `dangerouslySetInnerHTML` markers, all inspected matches are React DOM runtime handling code, not evidence by themselves of application use;
- a dedicated HTML escaping helper used for dynamic values written by the application print/export path;
- a CSV cell sanitizer that prefixes formula-leading strings before CSV serialization.

These observations are useful positive indicators, but they do not establish that the entire application is free of XSS, CSV injection, unsafe URL, or DOM-clobbering vulnerabilities.

## 2. Print/export HTML sink

The application defines an HTML escape helper that converts:
- `&` to `&amp;`
- `<` to `&lt;`
- `>` to `&gt;`
- `"` to `&quot;`
- `'` to `&#39;`

The matched `document.write` print/export function applies that helper to:
- the document title;
- each table header label;
- each displayed cell value.

This is the correct basic context-escaping direction for HTML text nodes and title content in the inspected generated document.

Residual risks:
- verify all future dynamic attributes, URLs, CSS, and script contexts use context-appropriate validation/encoding;
- verify popup behavior and opener isolation (for example, `noopener` where applicable);
- test the print path with synthetic hostile strings in a browser;
- ensure no other code path writes unescaped dynamic HTML.

## 3. CSV formula injection

The bundle contains a `safeCsvCell` function that prefixes values beginning with formula-triggering characters (including common ASCII and full-width variants, after leading whitespace/control characters) with a single quote before CSV quoting.

This is a useful mitigation for spreadsheet formula injection. It still requires browser tests with Excel/LibreOffice-compatible test cases, including tabs, line breaks, leading control characters, and formula-like values. It must not be treated as a universal guarantee across every spreadsheet importer.

## 4. React runtime markers

The `innerHTML` and `dangerouslySetInnerHTML` matches inspected in this bundle are within React DOM's bundled runtime implementation. Their presence is not equivalent to application code supplying attacker-controlled HTML.

Because the artifact is minified and has no source map, this review cannot reliably enumerate every React element prop passed by application components or trace all user-controlled values to sinks.

## 5. Storage and network marker observations

The bundle contains no literal `localStorage` or `sessionStorage` marker. It contains three `fetch` call sites in the inspected scan, including legacy collection reads/writes. The browser request path previously inspected does not attach a bearer token.

A lack of storage API markers does not prove that no sensitive value is retained in memory, cookies, URL state, browser cache, or other mechanisms.

## 6. Required follow-up tests

Once readable source is recovered or reconstructed:
1. Add unit tests for the HTML escaping helper with all five special characters and mixed Unicode/Arabic content.
2. Add browser tests for print/export with hostile text in every dynamic field.
3. Add CSV injection tests for ASCII/full-width formula prefixes, leading whitespace/control characters, embedded quotes, commas, and newlines.
4. Verify popup creation uses safe opener/referrer behavior.
5. Trace all data-originating values to HTML, attribute, URL, CSS, and script sinks.
6. Test attachment/image URLs against an allowlist and authorization policy.
7. Add a maintained SAST/lint rule set to the reproducible source build rather than relying on regex scans of the minified artifact.

## 7. Classification

- **Confirmed positive control in inspected code:** HTML text escaping is applied to dynamic values in the identified print/export HTML path.
- **Confirmed positive control in inspected code:** CSV export has a formula-leading cell sanitizer.
- **Not established:** absence of XSS/CSV injection vulnerabilities across the complete frontend.
- **Not established:** complete inventory of application DOM sinks due to minification and missing source maps.
- **No confirmed exploitable vulnerability identified by this limited review.**

## 8. Non-actions

No source or runtime code changed. No test was executed in a browser. No CI workflow, dependency, CSP/header, Netlify setting, production database, Auth, permission, or deployment change occurred.
