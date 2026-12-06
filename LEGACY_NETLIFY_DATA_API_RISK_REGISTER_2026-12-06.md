# Legacy Netlify data API — source-level risk register and remediation gate
Date: 2026-12-06
Branch: maintenance/security-remediation-2026-12-06

## Scope

Static review of `maintenance-site/netlify/functions/data.js` on the remediation branch. This is a source-code review only. No production endpoint was called, no request was replayed, and no production or test data was changed.

## Confirmed source findings

| ID | Finding | Evidence in handler | Classification |
|---|---|---|---|
| API-01 | No end-user authentication | Handler does not read or verify Authorization/session token; Supabase requests use a publishable key only | Confirmed architectural weakness |
| API-02 | No role authorization | No trusted actor, role, permission, or approval check before GET/POST | Confirmed architectural weakness |
| API-03 | No site isolation | Collection values are returned/written as complete arrays; no record-level site filtering | Confirmed architectural weakness |
| API-04 | User collection exposed through generic data route | `users` is in `ALLOWED_KEYS`; GET returns its entire value array | Confirmed exposure path; current field contents not inspected in this review |
| API-05 | Full-array replacement | POST accepts any array for an allowed key and upserts the entire collection value | Confirmed design |
| API-06 | No atomic version/CAS check | Request carries no expected version, digest, or operation ID; server does not compare current version transactionally | Confirmed design |
| API-07 | No explicit request-size or record-schema limit | Handler parses `event.body` and accepts any array; no byte limit, item count, depth, or field schema validation | Confirmed design |
| API-08 | Wildcard CORS | `Access-Control-Allow-Origin: *` | Confirmed configuration; CORS is not authentication |
| API-09 | Broad collection names | Static allowlist includes operational collections and `users`; allowlisting a key does not authorize a caller | Confirmed configuration |
| API-10 | Publishable key embedded in function source | `sb_publishable_...` key literal is sent as `apikey` | Confirmed; publishable keys are not service-role secrets, but access still depends on database grants/RLS |
| API-11 | No durable actor/audit attribution at API boundary | POST body contains only key/value; actor identity and trusted authorization context are not required | Confirmed design |
| API-12 | Error handling hides upstream detail | Non-success upstream responses are converted to generic 502; useful for reducing leakage but operational diagnostics need secure server logs | Confirmed behavior |

## What this review does NOT establish

- It does not establish that an external party accessed the endpoint or read/changed records.
- It does not establish that passwords or other sensitive fields are currently present in every user record; the legacy export path and earlier source review identified password-bearing records, but this source-only pass did not inspect production user payloads.
- It does not prove the deployed Netlify artifact exactly matches this branch source. Netlify base directory, deploy context, deployed commit, and environment settings remain unverified.
- It does not prove a successful attack, data loss, or unauthorized write.
- It does not test production HTTP behavior.

## Why a quick patch is unsafe

The current browser application depends on the legacy endpoint and sends whole collection arrays. Enforcing authentication, removing `users`, or rejecting existing write shapes before the browser is migrated could lock out legitimate users or interrupt active workflows. Enabling RLS/revoking database privileges before a compatible server boundary and policy matrix exist could also stop the live application.

Therefore, do not make a production-only handler edit, revoke grants, or enable RLS as an isolated emergency patch without a tested coordinated cutover.

## Required safe target boundary

1. Verify a Supabase Auth access token server-side on every request; never trust a locally decoded JWT or request-body identity.
2. Resolve the Auth subject to the existing business user and approved six-role mapping in trusted server-side records.
3. Resolve primary/additional/temporary site memberships server-side; ignore body-supplied user, role, and site claims.
4. Apply per-action authorization and per-record site filtering before reads and writes.
5. Return a minimal response DTO; never return password, password hash, activation secret, or unrelated user records.
6. Replace arbitrary whole-array writes with schema-validated operations and atomic expected-version compare-and-write. Include idempotency keys and committed digests.
7. Add bounded request bytes, collection item counts, field lengths, nesting depth, and attachment limits. Reject malformed/oversized inputs before upstream/database work.
8. Restrict CORS to verified application origins where browser CORS is required; retain server-side authentication regardless.
9. Add trusted actor attribution and append-only audit events for sensitive transitions.
10. Preserve image-key and parent-record consistency using idempotent staged writes and reconciliation.

## Staged rollout / rollback gates

- Keep the legacy route unchanged while implementing a parallel candidate route in an isolated environment.
- Use synthetic identities, records, and multiple sites. Test all six roles, cross-site denials, unassigned technician denials, user-record minimization, stale concurrent writers, duplicate retries, malformed/oversized requests, and image failure recovery.
- Verify the actual Netlify deployment configuration and exact production deployed commit before planning route cutover.
- Shadow-read and compare candidate responses without writing production data.
- Cut over by a reversible route/config switch only after parity and negative security tests pass; maintain a documented rollback path that does not overwrite newer data.
- Remove legacy access to `users` and old collection routes only after account-by-account authentication migration and browser compatibility are proven.
- Any production privilege/RLS/function/deployment change requires a separate explicit approval.

## Current decision

No implementation change to the production handler is authorized by this review. Existing design-stage helpers (`auth-boundary.js`, `authorization-policy.js`, `versioned-write-policy.js`) are not wired into the handler and are not represented as production protection.
