# app_storage API Collection Access and Overwrite Audit — 2026-12-08

## Scope
Static review of the current `main` Netlify function and read-only metadata/aggregate inspection of the production Supabase table `public.app_storage`.

- Function path: `maintenance-site/netlify/functions/data.js`
- Function SHA: `24b75e0fc5a4a455b907b8d4f3900f0a6a06a479`
- Production project: `ccypshhswmzsyevprzyt`
- Table primary key: unique btree index on `key` (`app_storage_pkey`)
- No API requests were sent to production.

## Confirmed source behavior

### 1. Arbitrary collection keys can be read
GET requires only a non-empty query parameter `key`. It builds a PostgREST query filtered by that key and returns the stored `value`. No allowlist, authenticated identity, role, branch/site scope, or record-level authorization is checked in this handler.

### 2. Arbitrary keys can be overwritten
POST requires only a non-empty `key` and an array-valued `value`. It sends an upsert to `app_storage` with `Prefer: resolution=merge-duplicates`. Because the table has a unique primary key on `key`, a matching key is updated with the submitted full array. The handler does not restrict writes to the twelve known application collections or image-key namespaces.

### 3. No user identity or permission context is forwarded
The function forwards the publishable API key, but no user bearer token or verified user identity. It does not inspect a session, role, site, branch, or ownership claim. The API therefore cannot distinguish the six business roles or enforce their scopes.

### 4. CORS does not restrict browser origins
The handler sets `Access-Control-Allow-Origin: *`. CORS is not an authorization mechanism. In this design, wildcard CORS accompanies a handler with no user authentication or authorization.

### 5. Full-array replacement has no concurrency protection
POST accepts the complete array and performs an upsert. There is no version/ETag/updated_at compare-and-swap check, transaction-level append, or conflict response. Concurrent clients can overwrite one another's changes. The frontend's separate preflight fingerprint does not make this server operation atomic.

## Confirmed production database metadata (read-only)

### 1. Broad table grants remain present
Current `information_schema.role_table_grants` metadata shows both `anon` and `authenticated` have SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, and TRIGGER privileges on `public.app_storage`. These grants are not grantable onward. `service_role` also has table privileges.

This is metadata confirmation of grants, not a test of an external attack path.

### 2. RLS state
The most recent prior production schema audit recorded RLS disabled on all 14 public tables, including `app_storage`, and no policies. This report did not change that state. Reconfirm before any future implementation because live state can change.

### 3. Current data shape and scale
A read-only aggregate query observed 56 app_storage rows, with 56 distinct keys and array values. It included the 12 operational collections and separate invoice/spare-part image payload keys. Largest image payload values were approximately 0.3 MB each in PostgreSQL storage representation. No duplicate keys were found; the primary key prevents duplicate keys.

The data itself was not extracted or copied into this report.

## Impact and classification
- **Critical confirmed design weakness:** unauthenticated API handler accepts arbitrary collection keys for reads and writes.
- **Critical confirmed database exposure configuration:** `anon` has broad table privileges on `app_storage`, while RLS is recorded disabled in the latest schema audit.
- **High confirmed integrity risk:** whole-array upsert permits lost updates and overwrite of entire collections.
- **High confirmed scope failure:** no server-side role, branch, or site enforcement.
- **Not established:** an actual unauthorized request, data theft, malicious overwrite, or exploitation incident.

Given the combination of a public handler, publishable credential, anonymous table grants, and disabled RLS, treat this as a priority security exposure until the deployed runtime and effective access path are independently verified and contained.

## Safe remediation design — not implemented
1. Design a server-verified authentication layer and deny all unauthenticated collection access.
2. Replace arbitrary key access with a strict server-side collection and image-key allowlist.
3. Enforce role and branch/site authorization for every operation using trusted server-side identity and scope.
4. Remove broad direct client table privileges only through an approved, staged permission/RLS migration; do not apply blanket REVOKE or enable RLS without a complete policy design and compatibility test.
5. Replace full-array upsert with narrow transactional CRUD operations and optimistic concurrency/version checks.
6. Separate image metadata and binary storage from general collections in a later approved architecture plan; preserve every existing image and reference during any migration.
7. Add body-size, array-length, schema, rate, and abuse controls.
8. Verify the actual Netlify deployed commit and environment variables before claiming that source remediation is live.

## Operational safety
No production data writes, SQL DDL, grants/revokes, RLS changes, API probes, code changes, deployments, merges, or PRs were performed. No existing records or image keys were altered. Any remediation requires explicit approval, verified recoverable backup, a safe migration plan for live concurrent writes, isolated testing, rollback, and post-deployment verification.
