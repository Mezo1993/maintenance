# Live Netlify API authentication and authorization wiring revalidation — 2026-12-07

## Scope and safety

Static read-only review of the current remediation branch:

- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/netlify/functions/lib/auth-boundary.js`
- `maintenance-site/netlify/functions/lib/authorization-policy.js`
- `maintenance-site/netlify/functions/lib/versioned-write-policy.js`

No production endpoint was called or probed. No live writes, database changes, Auth changes, permission changes, merge, or deployment occurred.

## Confirmed current handler behavior

The current data handler:

1. Handles `OPTIONS`, `GET`, and `POST`.
2. Returns `Access-Control-Allow-Origin: *`.
3. Allows `Content-Type` as the only declared request header; it does not declare or inspect an Authorization bearer header.
4. For `GET`, accepts an allowed collection key and returns the complete stored array.
5. For `POST`, accepts an allowed key and any JSON array, then upserts the full array into `public.app_storage`.
6. Does not call `authenticateRequest`, `verifyAccessToken`, `resolvePrincipal`, or the authorization policy.
7. Does not enforce a verified actor, role, site scope, expected version, operation ID, request digest, or idempotency record.

The fixed collection/image-key allowlist is useful defense in depth, but it is not authentication, authorization, or tenant isolation.

## Confirmed helper integration status

- `auth-boundary.js` explicitly describes itself as design-stage and not wired to the live handler. It requires injected token verification and trusted server-side principal resolution.
- `authorization-policy.js` explicitly describes itself as a disconnected design-stage reference. Its actor and site membership must be supplied by trusted server-side code.
- `versioned-write-policy.js` is a pure decision helper. Its comments explicitly require a future database transaction/RPC to lock/read, evaluate, write version and idempotency record, and commit atomically. The helper itself provides no database atomicity.

## Risk classification

**Confirmed critical release blocker:** the Netlify data endpoint has no visible end-user authentication or authorization boundary and exposes whole collection reads/writes through allowed keys.

**Confirmed high operational integrity risk:** full-array POST writes are not guarded by compare-and-swap, transactional idempotency, or an atomic write protocol. Concurrent users/devices can overwrite one another's updates; ambiguous retries can duplicate or replace state.

**Confirmed configuration exposure:** wildcard CORS permits browser requests from arbitrary origins. CORS is not authentication; tightening it alone would not prevent direct API requests.

These findings confirm code-path behavior, not evidence that a third party has accessed or modified production data.

## Safe remediation dependencies

Do not wire the helper modules directly until all of the following are proven in an isolated environment:

1. A working Supabase Auth sign-in/session flow for every existing account, with account recovery and no lockout.
2. A trusted immutable mapping from Auth subject to the existing application user.
3. A verified role and stable site-membership resolver, including ambiguous legacy site-name assignments.
4. A six-role action/resource/site authorization matrix tested against the actual handler routes.
5. Atomic concurrency and idempotency semantics implemented at the database transaction boundary.
6. Attachment/image compatibility and request-size tests using representative production payload sizes.
7. End-to-end tests for all existing app reads/writes before any cutover.

Only after these dependencies pass should a separately approved staged cutover be planned. Keep the legacy path available for rollback until all existing accounts and live writes are reconciled.

## Production safety boundary

No production SQL, RLS, GRANT/REVOKE, Auth account, role, site assignment, storage, Netlify configuration, or deployment was changed by this review. Do not merge or deploy this branch as a complete security fix.
