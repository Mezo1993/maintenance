# Safe-Containment Handler Review and Remaining Gaps — 2026-12-08

## Scope
Compared the current `main` Netlify data handler with the candidate handler on `maintenance/safe-containment-2026-12-08`. Static review only.

- Main SHA: `24b75e0fc5a4a455b907b8d4f3900f0a6a06a479`
- Candidate SHA: `d1f580c1d72c1835a202f90df6096392be64bc65`
- No Netlify deployment status or environment variables were accessed or verified.
- No production requests or writes were performed.

## Improvements present in the candidate branch

1. Removes the hardcoded production host and publishable key from this handler; requires server environment configuration.
2. Requires an explicit `MAINTENANCE_ENV` of `test` or `production` and validates the configured Supabase host against the corresponding expected project ref.
3. Restricts collection keys to the 12 application collection names and the current invoice/spare-part image key formats.
4. Handles malformed JSON with a controlled 400 response.
5. Replaces raw database error bodies and raw exception messages with generic client errors.
6. Preserves the UTF-8 buffer handling and no-cache headers.

These are source-code improvements only. They do not prove the branch is deployed or that the Netlify environment is configured correctly.

## Remaining critical/high gaps

### 1. No user authentication
The candidate still forwards only the publishable key. It does not verify a Supabase user access token or any server-issued identity. GET and POST remain callable without a verified user session.

### 2. No role, branch, or site authorization
The candidate does not verify the six approved roles or constrain records by branch/site. An allowlisted key such as `users`, `equipment`, or `invoices` still exposes the entire collection to anyone who can call the function.

### 3. Wildcard CORS remains
`Access-Control-Allow-Origin: *` is unchanged. Tightening CORS would be useful defense-in-depth, but cannot replace authentication and server authorization.

### 4. Full-array upsert and lost-update risk remain
POST still accepts a full array and uses merge-duplicate upsert. There is no compare-and-swap version, row-level operation, transaction with related collections, or idempotency control. Concurrent updates can still overwrite one another.

### 5. Validation and resource limits remain incomplete
The candidate checks that value is an array but does not validate collection-specific record schemas, maximum body size, maximum array length, nested field sizes, allowed fields, or rate limits. Large image payloads are accepted as arrays under image keys without size/pixel constraints in this handler.

### 6. Publishable key and table grants remain part of the trust boundary
The candidate still uses a publishable key. The latest production metadata query showed `anon` has broad privileges on `app_storage`, while the latest schema audit recorded RLS disabled. A key allowlist in the function does not constrain direct database access through the same public credential if table grants/RLS permit it.

### 7. Environment configuration is not verified
The candidate will fail closed if its environment variables are missing or mismatched, but no Netlify access was available to verify `MAINTENANCE_ENV`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, deployed branch, deployed commit, or deploy context. Do not infer a successful or failed deployment from the source branch alone.

## Decision
The candidate handler is a useful containment step compared with main, but it is **not production-ready as a complete security fix**. It must remain unmerged/un-deployed until authentication, role/site authorization, RLS/grants, concurrency, validation, deployment configuration, and rollback are designed and verified.

## Safety status
No code was changed. No branch was merged. No PR was created or approved. No Netlify deployment, Supabase SQL write, grant/revoke, RLS change, or user/account change was performed. Existing production and mirrored test data were not modified.
