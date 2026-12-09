# Server-side auth + authorization slice (candidate, NOT deployed)

Built on the remediation branch libs (auth-boundary, authorization-policy). Nothing here has touched production, GitHub, or Netlify.

## Files
- `netlify/functions/auth.js`  login -> signed 8h token (scrypt hash, or legacy plaintext during migration; rate limited; generic errors; timing-equalised).
- `netlify/functions/data.js`  authenticated data API; secrets from env only; fails closed if any is missing.
- `lib/storage.js`     service-key access to `app_storage` with compare-and-set on `updated_at` (retry x3, then 409).
- `lib/legacy-guard.js` read filtering + write merge (see rules).
- `lib/handlers.js`, `session.js`, `password.js`, `legacy-principal.js`.
- `test/server-auth.test.js` (10 scenarios) + the branch's authorization/auth-boundary/site-resolution tests.

## Environment variables the OWNER must set in Netlify (values never pass through chat)
`SUPABASE_HOST` (<ref>.supabase.co) · `SUPABASE_SERVICE_KEY` (secret/service key) · `SESSION_SECRET` (>=32 random chars) · `ALLOWED_ORIGIN` (the site's https origin).

## Rules enforced (compatibility mode = what the shipped UI enforces today, now on the server)
- Every request needs a valid, unexpired token; role and site are re-read from the server-side users record each time (disabled accounts rejected).
- Reads: rank>=3 see all sites; others only their site (equipment-linked records follow the equipment's site). `users` only for rank>=3, never with password fields, admin accounts hidden from non-admins. `activitylog` only rank>=3.
- Writes: client sends the view it can see; the server merges into the full list. Touching another site's record -> 403. Rank 0 roles (الفني, مشرف الصيانة) cannot write operational data.
- Owner decisions 2026-12-09: **delete only by «مدير الصيانة»** (admin included = denied); **role changes only by «مدير النظام»**; «مدير الصيانة» may create users of lower rank only.
- Users: stored credentials preserved on profile edits; new/changed passwords stored only as scrypt hashes (min 8 chars); legacy plaintext of untouched users is kept during the migration window (owner decision); cannot delete self; last admin protected.
- Activity log: append-only, sanitized, capped at 500.
- Images: strict key pattern, `data:image/` payload only.

## Known limits / before any deployment
1. The browser app must change: login via `/auth`, `Authorization: Bearer` on every call, no client-side users list. Not done yet (UI work + new build).
2. Production currently has ZERO «مدير الصيانة» accounts: with the delete decision nobody could delete records until one exists (admin must create/assign one).
3. Rank-0 «مشرف الصيانة» cannot close work orders yet (needs the approved close workflow + fields); full six-role matrix (authorization-policy) is the next tightening step after UI cutover.
4. `storage.js` real PostgREST calls are only unit-tested through a fake; must be verified against `maintenance-test` with a real service key before production.
5. In-memory rate limiting is per function instance (best effort).
6. Root `maintenance-site/data.js` (static copy) must be removed from the published folder.
