# Transfer lifecycle event chronology hardening — 2026-12-07

## Finding

The lifecycle history validator checked that already-stored events were ordered, but transition functions did not consistently require a newly appended event timestamp to be at or after the previous event. A caller could therefore receive an `ok: true` result containing a newly non-monotonic history; a subsequent transition would reject that history.

## Remediation

In `maintenance-site/netlify/functions/lib/equipment-transfer-policy.js`:
- Added `eventTimeFollowsHistory()`.
- Approval, source handover, destination receipt, and completion now reject a timestamp earlier than the latest persisted event.
- Equal timestamps remain permitted; the ordering requirement is non-decreasing, not strictly increasing.
- Initial request timestamp remains validated as the first event.

In `maintenance-site/test/equipment-transfer-policy.test.js`:
- Added a regression test for backward timestamps at all four transitions.

## Verification

GitHub Actions run `47760204860` completed successfully:
- **139 passed, 0 failed, 0 skipped**
- Browser bundle syntax check passed.
- Full isolated command: `node --test maintenance-site/test/*.test.js`.

This validates the pure lifecycle helper and the repository's isolated Node test suite only; it is not live handler or database transaction evidence.

## Scope and safety

This is a pure helper and test change. It does not provide trusted timestamps, durable event storage, database transactions, concurrency control, or protection against a caller fabricating an entire transfer object. The future handler must generate timestamps server-side, load persisted history, and append state/event atomically.

No production data, SQL, Auth, roles, memberships, RLS, grants, Netlify settings, merge, or deployment changed. PR #1 remains Draft.


## Additional event-scope evidence hardening

A subsequent pass found that request and approval events did not explicitly bind their site scope in the event record. Added:
- Request event `siteId = fromSiteId`.
- Approval event explicit `fromSiteId` and `toSiteId`.
- Historical validation for both fields.
- Regression tests rejecting forged request source site and forged approval destination site.

Latest full CI after these additions:
- Run: `47760334892`
- **140 passed, 0 failed, 0 skipped**
- Browser bundle syntax check passed.

This remains design-stage helper/test coverage; it does not authenticate the event creator or make history tamper-proof in persistent storage.
