# Netlify API Error Disclosure and Response Hardening Audit — 2026-12-08

## Scope
Static review of `maintenance-site/netlify/functions/data.js` on `main`. This is a source-code review only; no requests were sent to production and no runtime response was captured.

- Source SHA: `24b75e0fc5a4a455b907b8d4f3900f0a6a06a479`
- File length: 4,012 characters
- Production host and publishable key are embedded in source. The key is a publishable client credential, not the service-role secret; do not confuse its visibility with exposure of a privileged secret.

## Confirmed findings

### 1. Database error bodies are forwarded to clients
For both GET and POST, when the upstream Supabase response status is 300 or greater, the function returns HTTP 502 with `error: res.body`. This exposes the upstream response body without filtering. Depending on the failure, it may include PostgREST/PostgreSQL error text, schema/object names, constraint details, or other implementation diagnostics. No evidence was collected that a specific secret or personal record was exposed.

### 2. Raw exception messages are returned
The outer catch returns `String(err.message || err)` in the HTTP 500 response. Network errors, timeout errors, and unexpected runtime errors can therefore disclose internal operational details. The code does not log a correlation ID for a controlled support workflow.

### 3. CORS is unrestricted
The function sets `Access-Control-Allow-Origin: *` and allows GET, POST, OPTIONS. This is confirmed source behavior. CORS is not authentication, but wildcard origin permits browser-based cross-origin requests to this endpoint. Because GET/POST also lack verified user authentication and authorization in this handler, CORS is not the only or primary access-control issue.

### 4. Request validation is limited
GET accepts any non-empty key. POST checks only that key exists and value is an array. There is no collection allowlist, record schema validation, body-size guard visible in this handler, actor/role/site authorization, or concurrency token. Malformed JSON falls through to the generic catch and currently returns raw exception text.

### 5. Success response is not a persistence verification
POST returns `ok: true` and the submitted array count after an upstream success status. It does not read back the stored value or verify content/hash. This is a source-level limitation, not evidence of a failed write.

## Risk classification
- Confirmed information-disclosure weakness: raw upstream database error body returned.
- Confirmed information-disclosure weakness: raw exception message returned.
- Confirmed access-control weakness: wildcard CORS combined with no user authentication/authorization in this handler.
- Confirmed validation weakness: arbitrary keys and weak array-only validation.
- Confirmed integrity/concurrency weakness: full-array POST without compare-and-swap or transactional append.
- Runtime exploitation or actual sensitive-data disclosure: not established.

## Design recommendations — not implemented
1. Return stable, generic client errors; retain detailed diagnostics only in restricted server logs.
2. Add a random request/correlation ID to each response and restricted log entry; never echo SQL, table, constraint, token, or raw exception details to clients.
3. Replace wildcard CORS with an explicit allowlist of known application origins; do not treat this as a substitute for authentication.
4. Require verified user identity and enforce role and site scope on the server for every collection and record operation.
5. Validate methods, keys, collection-specific schemas, record limits, and body size before database access.
6. Replace full-array replacement with transaction-safe, conflict-aware operations and verified outcomes.
7. Add rate limits and abuse monitoring after authentication design is settled.

## Operational safety
No production requests, writes, schema changes, RLS changes, permission changes, deployments, merges, or source-code modifications were performed. A safe implementation would require explicit approval, backup/recovery verification, isolated tests, a rollout plan, and rollback steps.
