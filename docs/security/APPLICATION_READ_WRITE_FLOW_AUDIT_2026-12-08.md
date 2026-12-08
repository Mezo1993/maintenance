# Application Read/Write Flow Audit
**Audit date:** 2026-12-08  
**Source branch:** `main`  
**Source files:** `maintenance-site/app.js`, `maintenance-site/netlify/functions/data.js`, `maintenance-site/data.js`  
**Scope:** Static source inspection only. No production requests were issued by this code review, and no code or data was changed.

## 1. Confirmed application data flow

The frontend uses `/.netlify/functions/data` as its data endpoint.

- `mc(key)` performs a GET for one collection and returns `value` only when it is an array.
- `Sl(key)` retries a collection load up to three times, with increasing waits. If all attempts fail, it marks the key as failed and returns an empty array.
- On application startup, a single `Promise.all` requests 12 collections before the user login screen is shown: `users`, `equipment`, `workorders`, `pmplans`, `purchaserequests`, `transfers`, `sites`, `spareparts`, `activitylog`, `invoices`, `accessories`, and `readings`.
- If the loaded user collection is empty, the current bundle inserts a static fallback administrator account into frontend state. This is a confirmed unsafe fallback path; it is not a database write by itself.
- The frontend stores a canonicalized JSON fingerprint for successfully loaded collections and uses it as a stale-data check before many writes.

## 2. Current write protocol

The frontend helper `bo(key)` fetches the latest remote collection and compares its canonicalized fingerprint to the last loaded fingerprint. If they differ, it blocks the save and reports that another user/device changed the data.

The frontend helper `il(key, nextArray, skipConflictCheck)` then:
1. Rejects writes for collections that failed to load, unless explicitly bypassed.
2. Runs the pre-save remote fingerprint check unless `skipConflictCheck` is true.
3. Checks the serialized array size against a frontend threshold.
4. Sends the entire collection array in one POST.
5. Performs a follow-up GET, but verifies only the array length, not full content equality.
6. Updates the local fingerprint from the fetched result when available.

This is a useful stale-page safeguard, but it is not an atomic concurrency protocol.

## 3. Confirmed concurrency weakness

There is a time-of-check/time-of-use race:

- Client A reads the latest array and confirms its fingerprint.
- Client B reads the same latest array and confirms its fingerprint.
- Client A posts its full modified array.
- Client B posts its full modified array based on the old snapshot.

Both preflight checks can pass. The later full-array POST can overwrite Client A's change. There is no atomic version comparison in the server handler/database write.

The post-save verification is also insufficient: it compares only array length. Two different arrays with the same number of records can pass this check, including a stale overwrite.

Therefore the existing client-side fingerprint check reduces accidental stale writes but does not guarantee that concurrent edits are preserved.

## 4. Additional write-flow risks

- The handler accepts a complete array and performs an upsert to `app_storage`; it does not apply a record-level patch.
- The frontend's generic delete path filters a record out of the in-memory array and writes the entire remaining array. The API therefore cannot distinguish an intentional record deletion from an accidental stale full-array replacement.
- The activity-log writer calls `il("activitylog", ..., true)`, explicitly bypassing the stale fingerprint check. Concurrent activity-log writes can overwrite each other; the array is also capped at 500 entries in the frontend.
- Invoice creation performs preflight reads for `invoices` and `spareparts`, then writes each full collection separately. These two writes are not one database transaction. A partial success can leave invoice and stock records inconsistent.
- Some flows write multiple collections sequentially (for example, site and equipment updates during equipment import/merge, and equipment/accessory updates during transfers). A failure midway can leave only part of the intended business operation persisted.
- The image relocation flow writes each image payload under a separate key and later updates invoice/spare-part collections. It checks array length after writing each image, not payload equality or a transactional association. The currently observed production image keys are already all referenced; do not rerun this operation as a repair step without a separate need and approved test.

## 5. Server handler observations

The current handler:
- accepts GET and POST requests without verifying an authenticated user/session or role/site authorization;
- accepts a caller-provided collection key and array value;
- uses the publishable Supabase key;
- upserts a whole JSON array to `app_storage`;
- has no atomic expected-version/ETag check;
- has no record-level transaction semantics;
- returns raw upstream error text in some error paths.

These findings are source-code observations, not evidence that a specific user has exploited the endpoint.

## 6. Risk classification

| Finding | Classification | Operational consequence |
|---|---|---|
| Preflight hash check is not atomic with POST | Confirmed defect | Concurrent writes can overwrite each other |
| Read-back compares only record count | Confirmed defect | Different same-length data can be accepted as saved |
| Whole-collection replacement endpoint | Confirmed design risk | One stale client can replace all records in a collection |
| Activity log bypasses conflict check | Confirmed defect | Concurrent log entries may be lost |
| Multi-collection operations are separate requests | Confirmed design risk | Partial business operations can leave inconsistent collections |
| Empty-user static fallback | Confirmed defect | Login may fall back to a local static account when user data is empty |
| GET loads user collection before login | Confirmed security risk | User records are exposed to the browser before authentication |

## 7. Safe target design (proposal only)

Do not patch the current handler by simply adding another client-side timestamp. The version check must be enforced atomically on the server/database side.

Recommended staged design:
1. Keep the legacy API and data unchanged while implementing a new API in a separate test target.
2. Introduce a server-enforced collection version or ETag and an atomic conditional update (for example, a database function that checks the expected version and applies the update in one transaction).
3. Prefer record-level create/update/delete operations with immutable record IDs, schema validation, and explicit site scope. A temporary conditional whole-array API may be used only as a compatibility bridge with atomic version checking.
4. Use transactions for linked business operations such as invoice plus spare-parts receipt, equipment plus transfer, and site plus equipment import.
5. Make audit logging append-only and server-side; do not implement it as a client-side read-modify-write array.
6. Return and verify a server-generated revision and full operation result; clients must handle conflicts by reloading and reconciling, never silently retrying a stale full array.
7. Require authenticated identity, role authorization, and site-level authorization before any write. The frontend must not be treated as a security boundary.
8. Add integration tests with two concurrent clients, same-record edits, different-record edits in one collection, failed multi-step operations, and cross-site access attempts.

## 8. Release gates

No production rollout until:
- backup and successful isolated restore are verified;
- the new API has been tested against a truly isolated environment that does not contain live production data;
- concurrent-write tests demonstrate no lost updates;
- all six approved roles and cross-site scopes are tested;
- the frontend no longer downloads user credentials before authentication and no static fallback account can authenticate;
- Netlify environment variables and deployed artifact are verified;
- rollback preserves all writes made after cutover.

## 9. Change record

- 2026-12-08: Source review of the current `main` bundle and both copies of the Netlify data handler.
- No source code, production data, database schema, permissions, RLS policies, users, or deployments were changed.


## 9. إعادة تدقيق معالج Netlify وقاعدة app_storage – 2026-12-08

**نسختا المعالج المفحوصتان على main:**
- `maintenance-site/netlify/functions/data.js`
- `maintenance-site/data.js`
- SHA للنسختين: `24b75e0fc5a4a455b907b8d4f3900f0a6a06a479`
- الملفان متطابقان في هذه اللقطة.

### نتائج مؤكدة من الكود
- GET يقرأ الصف من `app_storage` حسب `key` يرسله العميل، ولا يطلب هوية أو bearer token.
- POST يقبل `key` و`value` كمصفوفة، ويكتب المصفوفة كاملة باستخدام PostgREST upsert.
- لا يوجد تحقق من هوية المستخدم أو الدور أو نطاق الموقع.
- لا يوجد expected-version أو compare-and-swap ذري.
- لا يوجد حد صريح لحجم body في المعالج.
- CORS يسمح بـ `*`.
- المعالج يثبت عنوان Supabase ومفتاح publishable في كود الخادم؛ المفتاح ليس service_role، لكن غياب المصادقة والتفويض يظل خللًا قائمًا.

### نتائج مؤكدة من كتالوج قاعدة الإنتاج
- `app_storage` لديه RLS معطل (`relrowsecurity=false`) وFORCE RLS معطل.
- لا توجد سياسات RLS على `app_storage`.
- `anon` و`authenticated` لديهما SELECT وINSERT وUPDATE وDELETE وTRUNCATE وغيرها من صلاحيات الجدول وفق `information_schema.role_table_grants`.
- القيد الوحيد على `app_storage` هو المفتاح الأساسي `key`.
- لا توجد user triggers على جداول public في الفحص.
- يوجد event trigger باسم `ensure_rls` على `ddl_command_end`، وtags الخاصة به CREATE TABLE / CREATE TABLE AS / SELECT INTO. الدالة المرتبطة `public.rls_auto_enable()` هي SECURITY DEFINER وتضبط `search_path=pg_catalog`، وتُفعّل RLS على الجداول العامة الجديدة التي ينطبق عليها الحدث. هذا يفسر آلية تفعيل RLS تلقائيًا للجداول المنشأة مستقبلًا، لكنه لا يفعّل RLS بأثر رجعي على الجداول الحالية، ومنها `app_storage`.
- صلاحية EXECUTE للدالة تظهر لـ PUBLIC وanon وauthenticated، لكن كونها event-trigger function لا يعني إمكانية استدعائها كدالة عادية؛ لا نعدّ ذلك وحده دليل استغلال أو مسار تجاوز.

### تصنيف المخاطر
1. **خلل مؤكد حرج:** `app_storage` مكشوف لصلاحيات anon/authenticated الواسعة مع RLS معطل.
2. **خلل مؤكد حرج:** معالج Netlify لا يصادق المستخدم ولا يطبق الدور أو نطاق الموقع.
3. **خلل مؤكد:** لا يوجد تحكم ذري في إصدار المجموعة عند الكتابة.
4. **خلل مؤكد:** لا يوجد حد body واضح داخل المعالج.
5. **تحسين/تدقيق إضافي:** مراجعة event trigger وامتيازاته ضمن خطة RLS شاملة، دون تعطيله أو تعديله الآن.

هذه النتائج تثبت سطح تعرض وإعدادات غير آمنة، لكنها لا تثبت أن شخصًا غير مصرح له استغلها أو أن تعديلًا ضارًا وقع.

### قرار السلامة
لم أغيّر RLS أو GRANT أو الدالة أو event trigger أو معالج Netlify. لا يجوز تنفيذ REVOKE أو ENABLE RLS مباشرة على الإنتاج قبل تجهيز مسار مصادقة بديل واختبار شامل؛ التطبيق الحالي يعتمد على الوصول غير المصادق، وقد يؤدي قطع الصلاحيات فجأة إلى تعطيل جميع المستخدمين.
