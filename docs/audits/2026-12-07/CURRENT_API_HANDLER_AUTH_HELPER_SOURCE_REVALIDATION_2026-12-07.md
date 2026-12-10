# Current API Handler and Authentication Helper Source Revalidation

**Date:** 2026-12-07  
**Review type:** Read-only source revalidation on the maintenance remediation branch  
**Branch:** `maintenance/security-remediation-2026-12-06`  
**Status:** Findings confirmed in repository source; deployed runtime remains unverified.

## 1. Files and exact revisions inspected

| File | Blob SHA |
|---|---|
| `maintenance-site/netlify/functions/data.js` | `7d9b6ef6a78df337a7dee8bcc4229bd19fb2787b` |
| `maintenance-site/netlify/functions/lib/auth-boundary.js` | `810e493e9fcf9832ce8bb2191d90021101db652a` |
| `maintenance-site/netlify/functions/lib/authorization-policy.js` | `69ce22ebf20e7774c4dcbd6c7ce7d08b903359f1` |
| `maintenance-site/test/auth-boundary.test.js` | `512b5e16070df965ff1588d29f7a5befc69502ed` |
| `maintenance-site/netlify.toml` | `921acd59a85fc25b1a1c0301f52f9f0728fe534e` |
| `maintenance-site/_headers` | `5816d4a55f649489cd4cbdf13678cb76793f65f0` |

Files were fetched from the named branch during this review. No repository file was modified as part of the inspection itself.

## 2. Confirmed handler behavior

The current `data.js` source:

- Defines 12 allowed collection keys and two image-key patterns.
- Handles OPTIONS, GET, and POST.
- Does not call `authenticateRequest` or any other bearer-token verifier.
- Does not inspect an Authorization header.
- GET accepts a key from query parameters, then queries `app_storage` using the configured publishable API key.
- POST accepts a JSON object containing `key` and array-valued `value`, then sends an upsert request to `app_storage`.
- Does not resolve an Auth subject to a trusted application user.
- Does not enforce the six-role permission policy or trusted site/record scope.
- Uses `Access-Control-Allow-Origin: *`.
- Allows only `Content-Type` in `Access-Control-Allow-Headers`; Authorization is not listed.
- Has no expected-version compare-and-swap, idempotency key, or transactional multi-collection workflow visible in this handler.
- Returns collection contents in the GET response and write success/count metadata in POST response.

### Security classification

**Confirmed source-level defect:** the inspected handler has no application-session authentication or role/site authorization gate.

**Confirmed source-level risk:** the collection endpoint exposes a broad read/replace collection interface rather than narrowly scoped resource operations.

**Confirmed source-level weakness:** wildcard CORS and missing Authorization preflight allowance are incompatible with the planned bearer-token browser integration as currently configured.

**Not established:** the exact deployed function revision, external reachability, actual exploit, data exfiltration, or the current Netlify production environment settings. Repository source is not proof of the deployed artifact.

## 3. Publishable key handling

The handler contains a Supabase publishable key constant. A publishable key is designed to be used in public/client contexts and must not be described as a service-role secret solely because it appears in source.

However, a publishable key does not provide user identity or row-level authorization. The effective access boundary depends on Auth verification, database privileges, RLS policies, and the exact API configuration. Previously recorded production catalog evidence shows public tables with RLS disabled and SELECT granted to anon/authenticated; this combination requires urgent, table-by-table risk remediation planning, but does not authorize blanket policy changes.

No secret values are reproduced in this report.

## 4. Helper module state

### Authentication helper

The current helper:
- Requires injected `verifyAccessToken` and `resolvePrincipal` functions.
- Requires a bearer token in the Authorization header.
- Fails closed if dependencies are absent, token verification fails, principal resolution fails, principal is inactive, Auth subject does not match, role is outside the six approved names, or siteIds is malformed.
- Returns a minimal actor object and deduplicates site IDs.
- Does not itself implement the Supabase Auth call or database principal lookup; those are injected dependencies.
- Is explicitly documented as not wired into the handler.

### Authorization policy helper

The current policy module is explicitly documented as a design-stage reference and not wired into the live collection handler. Its existence does not establish enforcement.

### Unit tests

The inspected `auth-boundary.test.js` uses injected/mocked verifier and principal resolver dependencies. It covers missing/malformed bearer headers, invalid tokens, unmapped and inactive principals, role/site validation, resolver failures, payload tampering resistance at the helper boundary, and separate owner identities.

These tests validate helper behavior under mocks. They do not prove:
- Real Supabase Auth token verification.
- Real application identity lookup.
- Actual Netlify handler integration.
- Actual database/RLS enforcement.
- Browser session attachment and logout behavior.
- Deployed production behavior.

## 5. Netlify site configuration and headers

The repository `netlify.toml` contains only:
- Functions directory: `netlify/functions`
- Publish directory: `.`

This file does not establish the live Netlify base directory, production branch, build command, environment variables, deploy context, or deployed commit.

The inspected `_headers` includes HSTS, nosniff, Referrer-Policy, X-Frame-Options, and Permissions-Policy. It does not define a Content-Security-Policy. Do not add CSP blindly while inline scripts and a legacy frontend bundle remain in use.

## 6. Risk and remediation sequencing

Do not simply add a bearer check and immediately deploy. The current frontend does not send Authorization, and the initial load currently depends on unauthenticated collection retrieval. A handler-only auth gate would therefore break the existing browser application.

Required safe sequence:

1. Establish exact deployed Netlify artifact and environment settings through authorized read-only evidence.
2. Recover or identify reproducible frontend source/build provenance; do not patch minified bundle blindly.
3. Define approved role × action × resource × site-scope policy.
4. Establish a schema-compatible isolated environment for the legacy `app_storage` contract.
5. Implement real Auth verification and trusted principal resolution in an isolated branch/environment.
6. Replace whole-collection unrestricted access with narrowly authorized operations or an equivalently constrained, tested contract while preserving compatibility.
7. Integrate browser login/session handling and remove pre-login protected collection bootstrap.
8. Test all 12 collections, six roles, cross-site direct-ID access, attachment routes, concurrency, and rollback using synthetic data.
9. Validate table-by-table database privilege/RLS behavior and safe migration/rollback.
10. Obtain explicit approval before any production Auth, database, permission, Netlify, or deployment change.

## 7. Actions not performed

- No application code changed.
- No SQL, schema, RLS, GRANT/REVOKE, function, or database changes.
- No Auth users, passwords, roles, or memberships changed.
- No production or test data changed.
- No live endpoint probing or exploit attempt.
- No Netlify configuration access/change or deployment.
- No PR merge or draft-state change.

## 8. Related documents

- `docs/testing/2026-12-07/API_AUTHENTICATION_AUTHORIZATION_CONTRACT_TEST_SPEC_2026-12-07.md`
- `docs/testing/2026-12-07/ROLE_BASED_BROWSER_TEST_MATRIX_AND_SYNTHETIC_FIXTURE_PLAN_2026-12-07.md`
- `docs/audits/2026-12-07/PRODUCTION_RLS_PRIVILEGE_REVALIDATION_2026-12-07.md`
- `docs/audits/2026-12-07/AUTHENTICATION_INTEGRATION_BOUNDARY_REVIEW_2026-12-07.md`
- `docs/architecture/2026-12-07/CONTROLLED_AUTHENTICATION_MIGRATION_ARCHITECTURE_2026-12-07.md`
