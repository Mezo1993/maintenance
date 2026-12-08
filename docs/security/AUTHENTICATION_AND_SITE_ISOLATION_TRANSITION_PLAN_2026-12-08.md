# Authentication and Site-Isolation Transition Plan
**Date:** 2026-12-08  
**Status:** Design only — no database, account, permission, or production changes authorized by this document.

## 1. Verified current-state findings

The following were verified from the current `main` application bundle and the isolated containment branch created from it:

1. The browser requests all 12 application collections at startup, before a user signs in: `users`, `equipment`, `workorders`, `pmplans`, `purchaserequests`, `transfers`, `sites`, `spareparts`, `activitylog`, `invoices`, `accessories`, and `readings`.
2. The `users` collection is retrieved through the same unauthenticated data endpoint as operational collections.
3. The login component compares `username` and `password` locally in the browser against the downloaded users array. This is not server-side authentication.
4. The browser calls `/.netlify/functions/data` without an Authorization bearer token. The function currently accepts GET and POST without verifying a user identity, role, or site scope.
5. The handler uses a publishable Supabase key. Its allowlist restricts key names, not which caller can read or write those collections. The `users` key remains on the allowlist.
6. The POST contract accepts a whole array for a collection. A valid key and array shape do not establish that each changed record is authorized or belongs to the caller's site.
7. The UI role-level map currently recognizes four names: `فني`, `مسؤول صيانة`, `مهندس صيانة`, and `مدير الصيانة`. Unrecognized roles default to level zero. The approved business model has six roles; `مدير النظام` and `مشرف الصيانة` are not represented in that map.
8. Site filtering in the browser is not a security boundary. The server currently does not derive an authorized site scope from a verified identity.
9. The previous Supabase audit found no Supabase Auth users in either inspected project. This must be rechecked immediately before any migration; it is not assumed to remain true.
10. The operational data currently resides primarily in JSON arrays in `app_storage`. Row-level security on the storage row alone cannot safely enforce per-record site isolation inside an array supplied as one JSON value.

## 2. Security objectives

- Authenticate each human user on the server using Supabase Auth.
- Never return the `users` collection or legacy password fields to an unauthenticated browser.
- Bind every authenticated identity to one existing application user record without changing that person's business role or site assignment implicitly.
- Enforce authorization on the server and in the database; UI checks are supplementary only.
- Preserve all existing records, IDs, relationships, images, and activity history.
- Keep all six approved roles exactly as defined by the business:
  1. مدير النظام
  2. مدير الصيانة
  3. مهندس الصيانة
  4. مشرف الصيانة
  5. فني
  6. مسؤول الصيانة
- Define permissions by action (read/create/update/delete/approve) and scope (company/branch/site), with a deny-by-default rule.
- Prevent lost updates when multiple users edit shared records concurrently.
- Keep production available during staged rollout and provide a tested rollback path.

## 3. Required target request flow

1. The browser signs in through Supabase Auth using the supported client flow. It receives a short-lived access token and refresh token managed by the supported SDK/session mechanism.
2. Every request to the Netlify data API sends the access token in the Authorization header.
3. The server verifies the token cryptographically against the configured Supabase project. It must not trust a user ID, role name, or site ID sent in the request body.
4. The server resolves the verified Auth subject to the existing application user identity and obtains the approved role and site scope from trusted database records.
5. The server authorizes the specific action, collection, and affected record(s). Unknown roles, missing mappings, disabled users, and ambiguous site assignments are denied.
6. Database operations run with a least-privilege design. If a privileged server key is required for a narrowly scoped operation, it remains server-side and is never sent to the browser.
7. The server returns only records and fields the caller is authorized to access.

## 4. Legacy account transition — preserve accounts, do not copy legacy passwords

- Do not bulk-copy existing `password` values into Supabase Auth or expose them to migration scripts, logs, tickets, or browser payloads.
- Do not assume legacy password values are plaintext or safely hashed. The format and strength have not been established.
- Establish a one-to-one mapping between each existing application user ID and an Auth user ID. Do not match accounts by display name alone.
- Preferred transition: create/invite Auth identities through a controlled enrollment process and require each user to set a new password through a verified recovery/enrollment channel.
- If usernames are not email addresses, decide and document the verified identity/recovery method before provisioning. Do not invent email addresses or silently transform usernames.
- Keep each user's existing role, site scope, enabled/disabled state, and business identity unchanged unless separately approved.
- Require an exception report for duplicate usernames, missing IDs, blank usernames, unknown role names, and unresolved site references. Do not auto-merge or reassign these records.
- Retain a protected mapping/audit record sufficient to trace each migrated identity to the original user record.

## 5. Six-role authorization matrix — decisions required before enforcement

The following are the six approved role names, not an assertion that the current system already implements them. For each role, the owner must approve exact permissions and scope before code or RLS enforcement:

| Role | Intended operational responsibility | Scope to verify |
|---|---|---|
| مدير النظام | System, users, settings, permissions, overall oversight | Company-wide; sensitive actions separately controlled |
| مدير الصيانة | Maintenance plans, requests, work, reports, performance | Company or assigned branches as formally approved |
| مهندس الصيانة | Technical analysis, equipment faults, engineering plans | Assigned branches/sites and equipment |
| مشرف الصيانة | Work allocation, technician follow-up, work-order verification | Assigned site(s) |
| فني | Perform assigned maintenance, inspections, readings, fault reports | Assigned work and site(s) |
| مسؤول الصيانة | Requests, records, coordination, operational administration | Assigned site(s) or branches |

No automatic permission inheritance should be inferred from the role order. Approval rights, user administration, exports, and cross-site visibility must be explicit.

## 6. Storage/API redesign requirements

The current whole-array replacement API is not sufficient for secure multi-site authorization. Before enabling authenticated production writes:

- Replace arbitrary whole-collection replacement with narrowly defined operations or per-record endpoints.
- Validate payload schemas, immutable identifiers, foreign keys, allowed state transitions, and site ownership on the server.
- For every update, compare the caller's authorized scope against both the existing record and proposed record; reject unauthorized site changes.
- Use optimistic concurrency with a database-generated version or equivalent atomic conditional update. A client-side hash followed by a later POST is not atomic and cannot prevent races.
- Treat related operations (for example invoice plus spare-part images, transfer plus equipment site change) as one database transaction where business consistency requires it.
- Keep audit events server-generated and durable; do not rely only on client-submitted activity log arrays.
- Move toward normalized per-record tables for data requiring row-level site isolation. Do not split or migrate the live JSON arrays until a verified backup, shadow-copy validation, dual-read comparison, cutover plan, and rollback procedure are available.
- For image data, preserve all existing references and verify byte-for-byte round trips before changing storage location or format.

## 7. RLS and database authorization

- Do not enable RLS on all production tables as a blanket operation.
- First inventory every table, view, function, trigger, grant, and default privilege against the exact current schema.
- Design policies around the verified Auth subject and trusted user-to-role/site mapping.
- Review SECURITY DEFINER functions, fixed search_path, EXECUTE grants, and ownership.
- Test both positive and negative cases for all six roles and cross-site access.
- Check behavior for anonymous, authenticated-but-unmapped, disabled, unknown-role, and expired-session callers.
- Verify service-role use is restricted to server-side code and never exposed in browser bundles or public responses.
- Apply database changes only through reviewed migrations after backup and isolated restore have been demonstrated.

## 8. Safe implementation sequence

### Phase A — no production mutation
- Confirm current project IDs, schema, data shape, user IDs, role values, site references, and active Netlify deployment provenance.
- Build a synthetic test dataset that contains no production credentials or personal data.
- Implement token verification and authorization in an isolated test function.
- Prove that unauthenticated requests cannot read users or any operational collection.
- Prove that a user at Site A cannot read, create, update, delete, export, or move records belonging to Site B.
- Test concurrent updates, retries, partial failures, and stale clients.

### Phase B — identity pilot
- Reconfirm backup artifact, encryption, retention, and successful restore to an isolated project.
- Pilot a small, approved set of accounts in an isolated environment.
- Verify enrollment, recovery, logout, token expiry, revocation, and disabled-user behavior.
- Compare existing user IDs, roles, and site scopes before and after; require zero unexplained differences.

### Phase C — staged production cutover
- Require explicit approval for the exact migration, user cohort, maintenance window, and rollback.
- Deploy API compatibility before changing browser login.
- Use a feature flag or controlled cohort only if it cannot leave an unauthenticated path open.
- Monitor authorization denials, write failures, data counts, image integrity, and application health.
- Stop the rollout on any unexplained data mismatch or user lockout.

### Phase D — legacy credential retirement
- After all users are verified on Auth and recovery has been tested, remove legacy password fields through a separately reviewed data migration.
- Verify that no code path, export, log, backup-access workflow, or endpoint exposes old password fields.
- Retain the minimum audit evidence required by company policy.

## 9. Mandatory release gates

Do not merge or deploy authentication/RLS changes until all are true:

- A recent encrypted backup exists outside the production project and a restore has succeeded in an isolated environment.
- Current production and test schemas/data have been re-inventoried.
- The exact user-account mapping and six-role permission matrix have been approved.
- Automated tests cover every role, every site boundary, and anonymous/invalid identities.
- No pre-login browser request can retrieve the users collection or operational data.
- Netlify environment variables and deployed artifact identity are verified without exposing secret values.
- Concurrency and transaction tests pass.
- Browser tests cover login, logout, refresh, recovery, offline behavior, and normal maintenance workflows.
- A documented rollback does not restore an older database snapshot over newer live transactions.

## 10. Explicit non-actions in this design

This document does not create Auth users, alter passwords, change role assignments, create tables, change RLS/grants, modify production data, deploy Netlify, or merge any pull request. Those actions require a separately reviewed implementation plan and the applicable approvals.


## 1.1 Production revalidation — 2026-12-08

Read-only checks were repeated against the current production project after the initial draft. These values supersede earlier assumptions where they differ:

- Project status: `ACTIVE_HEALTHY`; PostgreSQL 17.6.
- `public.app_storage`: 56 rows; the `users` and `sites` collection keys each exist and the users value is an array.
- Legacy users array: 9 accounts. Role distribution observed: `أدمن` (1), `فني` (1), `مسؤول صيانة` (4), `مهندس صيانة` (3). No blank usernames or blank site assignments were reported by the earlier aggregate check.
- Four distinct legacy user site identifiers occur in the users collection. This is a count only; no site identifiers or user records are reproduced here.
- The current UI role-level map recognizes `مهندس صيانة`, whereas the approved canonical role label is `مهندس الصيانة`. The spelling difference must be handled through an explicit, reviewed compatibility mapping; do not rewrite existing user records automatically.
- Legacy `أدمن` is not one of the six approved canonical role names. It must not silently become `مدير النظام` until the business owner confirms that mapping.
- The normalized tables are not a complete representation of the live application data. A read-only exact count returned 1 row in `public.users`, 4 rows in `public.roles`, and 1 row in `public.sites`, while the operational collection remains in `app_storage`. The table-list metadata reported zero rows for these normalized tables, so this discrepancy must be reconciled before relying on metadata estimates.
- `auth.users` currently contains 0 rows.
- The normalized roles currently contain four role names: `فني`, `مدير الصيانة`, `مسؤول صيانة`, and `مهندس الصيانة`; only one normalized user currently has a resolvable role relation in the aggregate query.
- No row, password, username, user ID, or site ID values were read into this report. No database writes were performed.

### Consequences for migration design

1. Treat `app_storage.users` as the authoritative legacy account inventory until a separately verified reconciliation proves otherwise.
2. Do not provision all nine accounts based only on the normalized `public.users` table.
3. Create a reviewed alias table in the migration design (not yet in the database) for legacy labels. Proposed aliases requiring owner approval:
   - `مهندس صيانة` → `مهندس الصيانة` (label normalization only; retain original source value).
   - `أدمن` → `مدير النظام` (unconfirmed; do not apply without explicit business confirmation).
4. The four distinct legacy site identifiers must be reconciled to the authoritative 17-site business inventory, including historical/renamed references, before any scope is assigned.
5. The difference between exact SQL row counts and table-list metadata must be investigated using a consistent snapshot/query method before designing a dual-write or cutover.



### 1.2 Exact production row counts and legacy collection snapshot

A second read-only SQL count across all 14 current public tables confirms the exact row counts (not the compact table-list estimates):

| Normalized table | Exact rows |
|---|---:|
| `app_storage` | 56 |
| `sites` | 1 |
| `roles` | 4 |
| `users` | 1 |
| `equipment` | 0 |
| `equipment_transfers` | 0 |
| `work_orders` | 0 |
| `preventive_maintenance_plans` | 0 |
| `spare_parts` | 0 |
| `work_order_parts` | 0 |
| `suppliers` | 0 |
| `purchase_requests` | 0 |
| `employees` | 0 |
| `attendance` | 0 |

The following live operational collections remain populated in `app_storage`:

| Collection | Items | Last recorded update (UTC) |
|---|---:|---|
| `equipment` | 967 | 2026-10-27 11:28 |
| `workorders` | 30 | 2026-09-29 14:58 |
| `pmplans` | 212 | 2026-09-29 14:58 |
| `purchaserequests` | 24 | 2026-10-05 06:44 |
| `transfers` | 5 | 2026-10-08 05:44 |
| `sites` | 17 | 2026-10-27 11:46 |
| `users` | 9 | 2026-10-27 11:47 |
| `spareparts` | 97 | 2026-12-06 05:45 |
| `invoices` | 51 | 2026-12-06 05:45 |
| `activitylog` | 109 | 2026-12-06 05:45 |

All listed legacy values are arrays. The current `accessories` and `readings` keys were not returned by this query and must not be assumed to exist in production merely because the browser requests them.

**Interpretation:** the normalized schema is not the source of truth for the populated equipment and maintenance workload today. A migration that starts from normalized tables alone would omit the populated legacy collections. Do not dual-write, migrate, or enable new authorization policies based on normalized table names without first designing a lossless mapping from every legacy collection and verifying referential integrity. Collection `updated_at` timestamps are metadata, not proof that no later browser activity occurred; confirm live request/write telemetry before cutover.


## 1.3 إعادة فحص المصادقة في التطبيق وقاعدة الإنتاج – 2026-12-08

**ملف الواجهة المفحوص:** `maintenance-site/app.js` على `main`  
**SHA:** `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`

### حقائق مؤكدة من كود الواجهة
1. مكوّن تسجيل الدخول `Yh` ينفذ `users.find(user => user.username === enteredUsername && user.password === enteredPassword)` داخل المتصفح، ثم يمرر سجل المستخدم إلى حالة التطبيق. لا يوجد طلب إلى Supabase Auth عند تسجيل الدخول.
2. التطبيق يحمل `users` مع 11 مجموعة بيانات أخرى عند بدء التشغيل وقبل تسجيل الدخول، عبر `Promise.all`.
3. إذا كانت قائمة المستخدمين فارغة، يضع التطبيق حسابًا إداريًا ثابتًا احتياطيًا في حالة الواجهة.
4. في مسار catch لفشل التحميل، يضع التطبيق الحساب الاحتياطي نفسه في حالة الواجهة أيضًا.
5. زر الخروج يستدعي `E(null)` فقط؛ لا يوجد signOut أو إبطال جلسة خادمية في هذا المسار.
6. لا يظهر في الملف المفحوص استدعاء Supabase Auth SDK أو تخزين/إرسال bearer access token.

### إعادة تحقق من أعداد المستخدمين (استعلام قراءة فقط)
- `auth.users`: 0
- `public.users` (الجدول المنظم): 1
- مصفوفة `app_storage.users`: 9

لم تتم قراءة أو إظهار أسماء المستخدمين أو قيم كلمات المرور في هذا الاستعلام. لا يمكن استنتاج صيغة تخزين كلمات المرور أو كونها نصًا صريحًا من هذا العدّ وحده.

### تصنيف المخاطر
- **خلل مؤكد حرج:** بيانات الاعتماد تُقارن في المتصفح، ما يجعلها غير محمية بمصادقة خادمية.
- **خلل مؤكد حرج:** تنزيل مجموعة المستخدمين قبل تسجيل الدخول يعرض بيانات الحسابات للعميل غير المصادق.
- **خلل مؤكد حرج:** الحساب الاحتياطي الثابت يتيح مسار دخول بديلًا عند فراغ/تعذر تحميل مجموعة المستخدمين، ويجب ألا يبقى في النسخة المعتمدة.
- **خلل مؤكد:** الخروج لا يبطل جلسة خادمية؛ لأنه لا توجد جلسة Auth في هذا المسار.
- **حقيقة تشغيلية:** لا توجد حسابات في `auth.users` وقت إعادة الفحص؛ لا توجد مطابقة جاهزة بين حسابات التطبيق القديمة وهويات Auth.

هذه نتائج عن الكود الحالي، ولا تثبت أن حسابًا احتياطيًا استُخدم أو أن دخولًا غير مصرح به وقع.

### متطلبات الانتقال الآمن المحدثة
1. لا تنشئ حسابات Auth التسعة تلقائيًا اعتمادًا على username أو الاسم الظاهر، ولا تنقل قيم password القديمة إلى Auth.
2. أنشئ جدول ربط هوية معتمدًا بعد مراجعة كل مستخدم على حدة، يربط UUID الخاص بـ Auth بسجل المستخدم القديم، مع الحفاظ على معرفات المستخدمين والأدوار والمواقع.
3. استخدم دعوات/إعادة تعيين كلمة مرور أو enrollment مضبوطًا لكل مستخدم، دون كشف كلمات المرور الحالية أو إعادة استخدامها.
4. شغّل مرحلة تجريبية بمستخدم اختباري منفصل، ثم مستخدم تجريبي معتمد، مع اختبار تسجيل الدخول والخروج وانتهاء الجلسة وتجديدها.
5. بعد إثبات نجاح المصادقة الخادمية وتطبيق صلاحيات الدور والموقع على الخادم، انقل المستخدمين تدريجيًا؛ لا تُزل المسار القديم قبل إثبات جاهزية البديل وخطة التراجع.
6. أزل الحساب الاحتياطي الثابت، واجعل فشل تحميل المستخدمين يؤدي إلى رفض الدخول برسالة واضحة، دون حساب افتراضي.
7. امنع تحميل `users` أو أي بيانات تشغيلية قبل نجاح المصادقة والتحقق من نطاق الوصول.
8. لا تنفذ أي خطوة من هذه الخطوات على الإنتاج في هذه المرحلة.

### ما لم يتم
لم ننشئ مستخدمي Auth، ولم نغيّر كلمات المرور أو سجلات المستخدمين أو أدوارهم أو مواقعهم، ولم نعدّل الواجهة أو RLS أو صلاحيات قاعدة البيانات، ولم ننشر أي إصدار.


## 1.4 تدقيق نموذج الأدوار والربط بالمواقع – 2026-12-08

### مخطط الجداول المنظم المؤكد
- `roles`: `role_id` (PK)، `role_name` (NOT NULL)، `permissions` (JSONB nullable).
- `users`: `user_id` (PK)، `full_name`، `username`، `password_hash` (NOT NULL)، `role_id` nullable، `site_id` nullable، `is_active` nullable مع default true.
- قيود المستخدمين: UNIQUE على `username`، FK من `role_id` إلى `roles.role_id`، وFK من `site_id` إلى `sites.site_id`.
- `sites`: `site_id` (PK)، `site_name` (NOT NULL)، `barcode_prefix` و`location` اختياريان.
- لا يوجد في مخطط `users` عمود يربط مباشرةً المستخدم بـ `auth.users.id` (UUID)؛ يلزم تصميم ربط صريح قبل الانتقال.

### بيانات جدول الأدوار المنظم
| role_id | role_name | permissions |
|---:|---|---|
| 1 | مدير الصيانة | {} |
| 2 | مهندس صيانة | {} |
| 3 | مسؤول صيانة | {} |
| 4 | فني | {} |

- توجد أربعة أدوار فقط في الجدول المنظم، وجميع حقول `permissions` الحالية كائنات JSON فارغة.
- التوزيع الإجمالي لجدول `users` المنظم: سجل واحد نشط، `role_id=1`، `site_id=1`.
- القيود المرجعية موجودة في المخطط، لكنها لا تفرض عزل قراءة/كتابة المستخدم عن بقية المواقع؛ كما أن RLS على الجداول العامة كان معطلاً في الفحص السابق.

### عدم التطابق مع الأدوار المعتمدة
- التطبيق الحالي يحول `role_name` إلى مستويات رقمية عبر خريطة ثابتة: فني=0، مسؤول صيانة=1، مهندس صيانة=2، مدير الصيانة=3، أدمن=4.
- أي اسم دور غير موجود في هذه الخريطة يتحول تلقائيًا إلى المستوى 0، أي أقل مستوى، بدل رفضه أو إظهار خطأ إعداد.
- واجهة التطبيق الحالية لا تتضمن مدير النظام ولا مشرف الصيانة كدورين معتمدين. كما أن `أدمن` المستخدم في الخريطة/المسار الاحتياطي ليس بديلًا معتمدًا عن «مدير النظام».
- الأدوار الستة المعتمدة يجب أن تبقى بأسمائها: مدير النظام، مدير الصيانة، مهندس الصيانة، مشرف الصيانة، الفني، مسؤول الصيانة. لا نعيد تسمية المستخدمين أو نوزعهم آليًا.

### الاستنتاجات والمخاطر
1. **خلل مؤكد:** مصفوفة الصلاحيات في جدول `roles` فارغة؛ لا يمكن اعتبارها مصدر تفويض جاهزًا.
2. **خلل مؤكد:** منطق الواجهة يستخدم أرقام مستويات ضمنية لا مصفوفة صلاحيات، ويعامل الدور غير المعروف كفني.
3. **نقص بنيوي مؤكد:** لا يوجد رابط Auth UUID في جدول المستخدمين المنظم.
4. **خطر عزل مؤكد:** `site_id` في المستخدم اختياري، وFK يتحقق من وجود الموقع فقط ولا يفرض نطاق وصول في الاستعلامات أو API.
5. **غير محسوم:** لا نستنتج من سجل المستخدم المنظم الواحد كيفية توزيع حسابات `app_storage.users` التسعة؛ لا بد من مطابقة منفصلة دون نشر أسماء أو كلمات مرور.
6. لا يعني وجود `password_hash` في الجدول المنظم أن المصادقة الفعلية تستخدمه؛ كود تسجيل الدخول الحالي يقرأ `users` من `app_storage` ويقارن `username/password` في المتصفح.

### القرار المعماري المقترح – لا تنفيذ
- اعتماد جدول/آلية ربط هوية واضحة بين Auth UUID وسجل المستخدم الداخلي، مع قيود UNIQUE مناسبة، بعد مراجعة المخطط الحالي والاختبار على بيئة منفصلة.
- اعتماد صلاحيات صريحة لكل دور ولكل فعل (قراءة/إضافة/تعديل/حذف/اعتماد/إدارة مستخدمين) ولكل نطاق (شركة/فرع/موقع)، بدل المستويات الرقمية.
- جعل الدور غير المعروف أو الصلاحية المفقودة سببًا للرفض (deny by default)، لا تحويله إلى فني.
- تعريف سياسة واضحة للمستخدمين ذوي `site_id IS NULL`؛ لا تمنحهم وصولًا عامًا تلقائيًا.
- عدم تعبئة JSONB permissions أو تغيير الأدوار/المواقع قبل اعتماد مصفوفة الصلاحيات واختبارها وموافقة مالك النظام.
- يجب أن تتحقق API وRLS من الصلاحيات ونطاق الموقع؛ إخفاء عناصر الواجهة لا يمثل حماية.

### ما لم يتم
لم تتغير أي بيانات أو مخططات أو أدوار أو صلاحيات أو قيود أو سياسات RLS. كل الاستعلامات المستخدمة في هذا التدقيق للقراءة فقط.
