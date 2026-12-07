# Activity log integrity and administrative audit review — 2026-12-07

## Scope and evidence
Read-only source review of `maintenance-site/app.js`, `maintenance-site/netlify/functions/data.js`, and the current test directory. No production data or credential values were accessed. No runtime code, database, Auth, RLS, grants, roles, site memberships, Netlify configuration, or deployment was changed.

## Confirmed implementation behavior
1. The browser audit helper constructs each event using `_.username` and `_.full_name` from the current client-side user object, along with client-generated timestamp, event ID, section, action, and record reference. The server does not derive the actor from a verified Auth principal.
2. Each new event is prepended to the browser's currently loaded activity-log array and the array is sliced to 500 entries. This makes the client-side persisted log a rolling window, not a complete immutable audit history.
3. The entire activity-log array is sent through the common collection POST path. That path accepts full-array writes and has no append-only audit endpoint, actor authentication, authorization, or transactional event insert.
4. The audit helper catches and suppresses persistence errors. The UI state is updated before the network write, and a failed write is not surfaced to the user by this helper. Thus the UI can show an event that was not durably recorded.
5. The audit-log screen is rendered with `canEdit: false`, so the inspected UI presents it as read-only. This is a UI affordance only; the generic API write path does not enforce immutability.
6. The repository test directory contains 12 test files, but no dedicated activity-log integrity, append-only, actor-authenticity, retention, or audit-write-failure test file was present in the inspected branch.
7. The broader handler test coverage is already documented separately: it does not establish real Auth enforcement or production behavior.

## Classification
- **Confirmed design defect:** audit actor identity and event metadata are supplied by the browser, not derived and verified server-side.
- **Confirmed integrity/retention defect:** client replaces the full activity-log array and intentionally keeps only 500 newest events; older history can be dropped by normal operation.
- **Confirmed observability defect:** audit persistence errors are swallowed, with no reliable user-visible indication that the audit write failed.
- **Confirmed UI-only restriction:** read-only rendering does not make records append-only at the API/database boundary.
- **Unverified:** whether any external deployed service or backup independently retains a complete audit trail. No such mechanism was established by this source review.

## Operational implications
The current activity log should not be treated as a tamper-evident, complete compliance or forensic record. Existing records must be preserved as-is; do not attempt retroactive reconstruction or replacement from client logs. Do not clear, compact, or migrate the production log during remediation.

## Required future acceptance controls
1. Authenticate every audit-producing request and derive actor identity, role, and authorized scope from a trusted server-side principal.
2. Record audit events through a dedicated server-side append-only operation; deny update/delete to application roles and prevent client-supplied actor identity from being trusted.
3. Persist events transactionally with the business action where feasible, or use a durable outbox/retry mechanism with an explicit failure state and correlation ID.
4. Never silently suppress audit-write failure. Show a clear operational warning and ensure the business transaction's audit policy is explicit (fail closed for high-risk actions; durable retry for other approved actions).
5. Define retention, archival, legal hold, backup, and restore requirements. Do not impose an arbitrary 500-event cap on the authoritative audit history.
6. Include actor ID, target/resource ID, action, outcome, server timestamp, request/correlation ID, and before/after non-secret field summaries. Exclude passwords, tokens, recovery codes, and sensitive attachment contents.
7. Make the audit view read-only at API and database boundaries, with separate audited access for privileged investigators.
8. Add synthetic tests for forged actor fields, direct API modification/deletion, concurrent appends, persistence failure, retention/archive behavior, and atomicity between business actions and audit events.

## Change statement
Documentation-only. No audit rows, business data, credentials, SQL, Auth identities, RLS, grants, application runtime, Netlify configuration, merge, or deployment changed.
