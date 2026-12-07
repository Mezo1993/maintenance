# Live collection API transfer integration boundary review — 2026-12-07

## Classification

**Confirmed live-handler integration gap; not proof of an exploited vulnerability.**

Reviewed the remediation-branch copies of:
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/netlify/functions/lib/auth-boundary.js`
- `maintenance-site/netlify/functions/lib/equipment-transfer-policy.js`
- `maintenance-site/netlify/functions/lib/site-resolution.js`
- `maintenance-site/netlify/functions/lib/authorization-policy.js`

The helper modules are design-stage references and are not imported by the live data handler.

## Confirmed live handler behavior

The inspected handler:
1. Accepts GET for an allowlisted collection key and returns the full stored array.
2. Accepts POST with a full array and upserts the complete collection value into `app_storage`.
3. Does not visibly verify a bearer token or resolve a trusted application principal.
4. Does not enforce the six-role policy, site membership, technician assignment, or record-level site access.
5. Does not compare an expected version/snapshot on the server before writing.
6. Does not provide idempotency keys or atomic transfer event persistence.
7. Sends wildcard CORS response headers.

The publishable Supabase key in the source is a public client key, not a service-role secret. Its presence is not itself evidence of secret disclosure. The risk comes from the absence of an effective server-side authorization boundary in this handler and must be assessed with the full deployed configuration.

## Transfer-specific integration blockers

Before transfer policy can be safely connected:
- Load the transfer and asset from trusted persisted state; never accept a client-supplied transfer event array as authoritative.
- Resolve the asset's canonical current site and version from persisted state.
- Validate both source and destination against the canonical site catalogue.
- Resolve the actor's Auth identity, active application account, approved role, and current site memberships from trusted server-side sources.
- Apply narrow request, technical-review, approval, handover, receipt, completion, read, and cancellation actions.
- Persist each transition and its immutable event atomically with an expected-version condition.
- Enforce idempotency for retries and reject duplicate or stale transitions.
- Preserve existing legacy records and provide a compatibility/read path during any staged migration.

The pure transfer helper currently checks that destinationSiteId is a non-empty string distinct from the source, but does not itself prove that the destination exists in the canonical site catalogue. This must be validated by a trusted server-side resolver before request acceptance.

The current role boundary also remains broader than the proposed operating model: request, handover, and receipt accept any recognized role with relevant site membership; only approval is explicitly maintenance-manager-only. The proposed six-role responsibility matrix remains a business-process recommendation and has not been applied to production users or permissions.

## Concurrency and data preservation

A server-side compare-and-swap or equivalent transaction is required. The present whole-array POST design can overwrite a concurrent writer's newer array with an older snapshot. A client-side snapshot comparison is not a durable concurrency guarantee.

Do not solve this by blindly replacing whole collections, enabling blanket RLS, revoking grants, or migrating all legacy data in one step. Those changes could interrupt the live app or lose concurrent updates.

A safe future transition should use:
1. a separately tested backend path with verified identity and record-level authorization;
2. a shadow/read-only comparison phase;
3. synthetic concurrency, retry, duplicate-event, and rollback tests;
4. staged client adoption with a compatibility window;
5. explicit release approval and monitored deployment.

## Evidence boundary

This was a source review of the remediation branch. No production API request, production database query or mutation, Auth change, role/site-membership change, SQL, RLS/grant change, Netlify setting change, merge, or deployment was performed. No claim is made that the deployed Netlify function is byte-identical to the inspected branch file.

## Decision

**Do not wire the transfer helper directly into the current whole-array handler.** First establish trusted identity/site resolution and a transaction-capable record-level API contract, then test it in an isolated environment. PR #1 remains Draft until all release gates are met.
