# Transfer lifecycle role-boundary review — 2026-12-07

## Classification

**Confirmed helper-level policy gap; not a confirmed live production vulnerability.**  
The equipment transfer helper is not wired into the live Netlify handler.

## 1. Current helper behavior

Inspected:
- `maintenance-site/netlify/functions/lib/equipment-transfer-policy.js`
- `maintenance-site/test/equipment-transfer-policy.test.js`
- Six-role constants in `authorization-policy.js`

Current behavior:
- `requestTransfer()`: accepts any recognized role if actor context is structurally valid and includes the source site.
- `approveTransfer()`: requires maintenance manager and membership in both source and destination sites.
- `recordHandover()`: accepts any recognized role with source-site membership.
- `recordReceipt()`: accepts any recognized role with destination-site membership.
- `completeTransfer()`: requires the same actor who recorded the accepted destination receipt and destination-site membership, but does not independently restrict that actor to a particular role.

Therefore, the helper currently permits a technician or system administrator with the relevant site scope to request, attest source handover, or attest destination receipt. This is broader than the proposed operating model.

## 2. Proposed role boundary (not yet business-approved)

Based on the six approved role descriptions and the transfer decision register:

| Role | Proposed transfer responsibility | Proposed restriction |
|---|---|---|
| System administrator | Global read-only oversight and security administration | No operational transfer request, handover, receipt, or approval by virtue of admin role |
| Maintenance manager | Final approval across both authorized sites; exception oversight | Must be a member of both source and destination sites for approval |
| Maintenance engineer | Technical condition review and asset compatibility assessment | No final transfer approval or physical receipt attestation unless separately assigned to an authorized operational task |
| Maintenance supervisor | Verify source handover and destination receipt at the respective site | Must hold active membership at the relevant endpoint; cannot provide final approval |
| Technician | Capture condition readings, photos, and technical evidence | Cannot approve transfer or attest canonical handover/receipt or change asset location |
| Maintenance officer | Coordinate request, documentation, and status follow-up | Coordination does not imply final approval or physical receipt attestation |

The exact authority to initiate a request, and whether a supervisor can attest receipt when no destination supervisor is available, remain business-process decisions. The matrix is a recommended default, not an implemented permission change.

## 3. Required action-level policy

Before handler integration, replace generic “site membership” checks with narrow transition actions:
- `transfer.request`
- `transfer.technical_review`
- `transfer.approve`
- `transfer.handover`
- `transfer.receive`
- `transfer.complete`
- `transfer.read`
- `transfer.cancel`

Each action must check:
1. verified Auth identity mapped to an active application user;
2. trusted current role from server-side user mapping;
3. trusted current site membership at the relevant endpoint;
4. transfer state and current asset site/version;
5. separation of requester, approver, source custodian, and receiver where required;
6. no client-supplied actor/role/site/event evidence;
7. immutable event history and durable audit.

## 4. Other related gaps

- `requestTransfer()` validates that the destination identifier is a non-empty string and differs from source, but canonical destination existence must be checked against the trusted site catalogue by the handler/resolver.
- The pure helper cannot prove that actor site membership was active at the historical event time.
- A client-supplied `transfer` object must never be treated as authoritative event history. The server must load persisted state, validate it, and append one event transactionally.
- The helper's event history and version checks are not durable storage or concurrency controls.
- Role restrictions should not be inferred from UI hiding or the actor object in the request body.

## 5. Safe next step

Keep this as a policy decision until the business workflow is approved. Then add role-positive and role-negative unit tests for each transition before any isolated handler prototype. Do not change production users, roles, memberships, transfers, equipment locations, RLS, grants, or database schema as part of this review.

## 6. Production boundary

No production data was read or changed in this review. No SQL, Auth, roles, memberships, RLS, grants, Netlify settings, merge, or deployment operation was performed. PR #1 remains Draft.
