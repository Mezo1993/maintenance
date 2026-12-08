# Frontend Loading, Retry, Save Verification, and Export Safety Audit — 2026-12-08

## Scope and method
Static inspection only of `maintenance-site/app.js` on `main`.
- Inspected blob SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- No production requests, writes, authentication attempts, browser tests, database changes, or deployment actions were performed.
- Findings describe code paths, not evidence of exploitation or confirmed data loss.

## 1. Initialization and partial-load behavior

The application initializes twelve collections concurrently with `Promise.all`:
`users`, `equipment`, `workorders`, `pmplans`, `purchaserequests`, `transfers`, `sites`, `spareparts`, `activitylog`, `invoices`, `accessories`, and `readings`.

Each collection is loaded through `Sl(key)`. That helper:
- Calls `mc(key)` up to three times.
- Waits 600 ms and then 1200 ms between failed attempts.
- On success, clears the failed-key marker and stores a local fingerprint.
- After all attempts fail, records the key in `Eu`, stores the last error in `vo`, and returns `[]` rather than rejecting.

Consequently, ordinary collection fetch failures do not reject the outer `Promise.all`. The application continues with partial data, and later constructs a warning listing failed collection names and states that saving is paused for those collections. The UI does not provide an explicit per-collection recovery workflow in this initialization path.

The initial loading flag remains active until the asynchronous initialization finishes. Once complete, login is displayed. The warning is not a reliable substitute for a complete-data gate because the application continues into its normal login flow with incomplete collections.

### Confirmed fail-open user fallback
After the twelve promises resolve, the code sets the users state to the fetched user array if nonempty; otherwise it injects a local administrator-shaped record. The outer catch also injects the same local fallback if an unexpected initialization exception occurs. Thus a genuinely empty users collection and a failed users fetch both produce a local fallback identity rather than a fail-closed login state.

This is a confirmed unsafe authentication design. It does not prove that anyone has accessed the application using that path.

## 2. Request timeout and retry characteristics

`mc(key)` uses `fetch` with a cache-busting query and `cache: "no-store"`. It checks HTTP success and parses JSON. No AbortController, request timeout, or per-attempt deadline is visible in this helper.

`Sl` retries the GET path three times with fixed waits of 600 ms and 1200 ms. Because each fetch has no explicit timeout, the retry schedule is not bounded by a known maximum wall-clock duration. The retry helper does not retry POST writes.

## 3. Save preflight and post-write verification

`il(key, nextArray, ...)`:
1. Refuses a normal save when the collection was marked as failed to load.
2. Calls `bo(key)` unless the caller explicitly bypasses that check.
3. Checks a client-side serialized-size threshold of 5.4 million characters.
4. Sends a single POST containing the full collection array.
5. Attempts a GET read-back.

Important limitations:
- `bo` reads the current server collection and compares a client-side fingerprint captured at initialization. This is a non-atomic read-then-write check; concurrent clients can both pass before either writes.
- The POST replaces the whole collection value, so a stale client can overwrite concurrent additions/edits if the preflight race occurs.
- The post-write verification compares array length, not full canonical content. Different records or values with the same length can pass this check.
- If the verification GET fails, the code leaves its observed length as null and does not throw solely because verification could not be completed. The save can therefore be treated as successful locally without a confirmed read-back.
- If read-back returns a different length, the helper throws after the POST has already been sent. The caller must not infer from that error alone that the server write did not occur.
- On successful read-back with matching length, the fingerprint is updated from the returned array, even though full equality was not established.

These are confirmed correctness/concurrency risks, not proof that a production record was overwritten.

## 4. CRUD behavior and failure handling

The generic record editor constructs a new complete collection array and passes it to `il`. It updates React state only after `il` resolves. Generic deletion likewise filters the local collection and submits the entire resulting array.

This means a verification ambiguity can leave the UI and server in different states, while full-array replacement retains the previously identified lost-update race. The client-side failed-load marker provides a useful guard for a collection whose initial GET exhausted retries, but it does not provide server-side authorization or atomic concurrency control.

## 5. CSV and print export

The CSV helper wraps each header and cell in double quotes and doubles embedded double quotes. This is valid CSV escaping, but it does not neutralize spreadsheet formula injection. A cell whose value begins with formula-triggering characters (for example `=`, `+`, `-`, or `@`, potentially after whitespace/control characters) may be interpreted as a formula by spreadsheet software.

The print helper escapes `&`, `<`, `>`, double quotes, and apostrophes before interpolating headers and cell values into HTML. This is a positive mitigation for ordinary HTML injection in those interpolated values. No browser-based security test was run.

The export button label says Excel, while the implementation downloads CSV. Export operates on the already filtered visible rows, not necessarily every record in the collection.

## 6. Clipboard backup content and limitations

The dashboard's full-backup action serializes these collections to the clipboard:
`equipment`, `workorders`, `pmplans`, `purchaserequests`, `transfers`, `users`, `spareparts`, `accessories`, `readings`, `invoices`, and `sites`.

It includes the `users` collection, which the existing account model stores with password fields. Therefore this clipboard export can expose legacy account credentials to anyone who obtains the clipboard contents. The backup action is a client-side JSON copy, not a verified database backup or restore mechanism. The inspected collection list does not include `activitylog`.

No clipboard operation was performed.

## 7. Findings classification

| Finding | Classification | Operational significance |
|---|---|---|
| Failed users load/empty users can inject local fallback account | Confirmed defect | Fail-open authentication path |
| Per-collection fetch failure becomes empty array and app continues | Confirmed behavior / design risk | Partial-data operation; user may misunderstand completeness |
| No explicit request timeout in GET helper | Confirmed omission | Retry duration can be unbounded |
| Retry only applies to GET; three attempts | Confirmed behavior | Does not retry POST, but write outcome can remain ambiguous |
| Preflight fingerprint check is non-atomic | Confirmed design defect | Concurrent full-array writes can lose updates |
| Read-back checks length only | Confirmed design defect | Same-length content mismatch can go undetected |
| Read-back network failure does not itself fail save | Confirmed design defect | UI may report success without verified persistence |
| CSV formula neutralization absent | Confirmed security gap | Exported cells may execute formulas when opened in spreadsheet software |
| Print values HTML-escaped | Positive code observation | Reduces ordinary HTML injection risk in generated print table |
| Clipboard backup includes users/password fields | Confirmed sensitive-data exposure | Clipboard JSON must be treated as credential-bearing data |

## 8. Recommended remediation sequence (design only; not implemented)

1. Remove all local fallback identities and fail closed when user records cannot be securely authenticated.
2. Require a complete, explicit initialization state; distinguish empty collection from failed fetch.
3. Add bounded request timeouts and explicit cancellation/retry policy.
4. Replace whole-array writes with authenticated record-level operations or transactional versioned updates using server-enforced concurrency control.
5. Verify persisted content using a server-generated version/ETag or canonical digest, not only row count; treat inability to verify as an indeterminate outcome and provide safe reconciliation guidance.
6. Make writes idempotent and provide an operation identifier to reconcile uncertain network outcomes.
7. Neutralize spreadsheet formula injection for all untrusted CSV cell values while preserving valid CSV quoting.
8. Remove password material from all backup/export surfaces. Provide a separate, access-controlled backup mechanism and validate restore capability outside production.
9. Preserve the legacy records during any authentication transition; do not rewrite users, passwords, roles, or site scopes without a separately approved migration plan.

## 9. Change and production status
No source application files, database tables, records, users, roles, RLS policies, Netlify settings, or production deployments were changed. This report is audit documentation only.
