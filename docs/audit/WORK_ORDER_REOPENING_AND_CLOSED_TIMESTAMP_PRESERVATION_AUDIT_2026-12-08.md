# Work Order Reopening and Closed Timestamp Preservation Audit — 2026-12-08

## Source and scope
Static inspection of `maintenance-site/app.js` on `main`:
- SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Work-order generic CRUD configuration uses an `onBeforeSave` callback.

No work orders were edited. No production records were changed.

## 1. Confirmed timestamp behavior
Before saving a work order, the callback:
- sets `closed_at` to the current timestamp when status is `مكتمل` and no closed_at is present;
- deletes `closed_at` whenever status is not `مكتمل`;
- sets `opened_at` only if it is currently missing.

Consequently, changing a previously completed work order to any non-completed status removes its prior `closed_at` value from the record.

## 2. Operational impact
- The previous completion time is lost from the current work-order record when reopened.
- Re-completing the same work order later records a new closed_at timestamp, overwriting the ability to determine the earlier completion period.
- Historical MTTR and completion reporting may be distorted if a work order is reopened and later completed.
- The UI does not preserve a separate completion history or reopening event in the work-order record.

The activity log is client-side, best-effort, capped, and not a durable substitute for a lifecycle event history, as documented in the separate activity-log audit.

## 3. Classification
| Finding | Classification |
|---|---|
| Non-completed status causes closed_at to be deleted | Confirmed source behavior |
| Re-completion writes a new closed_at if absent | Confirmed source behavior |
| Earlier completion timestamp is preserved elsewhere reliably | Not established |
| A production work order has been reopened this way | Not established |

## 4. Safe target behavior (not implemented)
1. Preserve original completion events in an append-only work-order status history.
2. Record reopened_at, reopened_by, reason, and the prior completion event without overwriting it.
3. Distinguish current status from lifecycle timestamps.
4. Calculate MTTR using an explicitly defined interval (first start to first completion, latest cycle, or cumulative active time); do not infer from a single mutable closed_at field.
5. Keep existing closed_at values intact during migration; do not backfill or erase without authoritative records.
6. Test complete → reopen → complete, multiple reopen cycles, and concurrent updates with synthetic fixtures.

## 5. Change status
No production data writes, schema changes, permission changes, code edits, merges, or deployments.
