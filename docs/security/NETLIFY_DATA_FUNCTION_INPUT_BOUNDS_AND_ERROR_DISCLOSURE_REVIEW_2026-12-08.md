# Netlify Data Function Input Bounds and Error Disclosure Review — 2026-12-08

## Scope
- Reviewed `maintenance-site/netlify/functions/data.js` on `main`, blob SHA `24b75e0fc5a4a455b907b8d4f3900f0a6a06a479`.
- Static code review only. No endpoint requests, malformed payloads, oversized payloads, or production writes were sent.

## Confirmed code behavior
1. GET requires a truthy `key`, URL-encodes it, and queries `app_storage` for one matching row.
2. POST parses `event.body` with `JSON.parse`, requires a truthy `key` and array-valued `value`, then serializes and forwards the entire array.
3. No explicit maximum request-body byte length is enforced in this handler before JSON parsing.
4. No explicit maximum number of array elements, nested object depth, per-record field count, or serialized value size is enforced in this handler.
5. The HTTPS helper accumulates all response chunks in memory before decoding; no explicit response-byte ceiling is implemented in this helper.
6. On upstream Supabase HTTP errors, the function returns the upstream response body in the client-facing `error` property.
7. The outer exception handler returns `err.message` (or its string form) to the client. Malformed JSON therefore reaches the generic catch and returns a 500 with parser error text rather than a controlled 400.
8. The function uses an 8-second request timeout, but that timeout is not a substitute for request/response size bounds.
9. CORS allows any origin; the handler does not authenticate the caller or enforce role/site scope. Those authorization gaps are covered in the separate P0 collection-access and overwrite audit.

## Risk assessment
- **Confirmed implementation gap:** no application-defined payload/response size limits in the handler.
- **Confirmed information-disclosure behavior:** upstream database error bodies and exception messages are reflected to callers.
- **Potential impact:** oversized bodies or unusually large upstream responses may increase memory/CPU use; upstream errors may reveal implementation details such as database error text, object/constraint names, or PostgREST diagnostics. Actual resource exhaustion or sensitive disclosure was not tested or observed.
- **No exploit claim:** this review does not establish that a particular request can exhaust Netlify resources or that current error responses contain secrets.

## Recommended remediation design (not applied)
1. Enforce a strict byte limit before parsing POST bodies, and return 413 for oversized requests.
2. Validate `key` as a string against a server-side allowlist and validate each collection against a schema.
3. Bound array length, nesting, and serialized record size.
4. Cap upstream response bytes and abort oversized responses.
5. Return stable generic client error codes; keep detailed upstream/exception diagnostics in restricted server logs with sensitive fields redacted.
6. Return 400 for malformed JSON and distinguish expected validation errors from unexpected server errors.
7. Add tests for malformed JSON, missing/wrong-type key, non-array value, large bodies, oversized upstream responses, and upstream 4xx/5xx errors.

## Safety status
- Read-only source review.
- No production requests or data changes.
- No source code, database, permissions, Netlify settings, or deployment changed.
- This report does not repeat or replace the separately documented critical unauthenticated read/write findings.
