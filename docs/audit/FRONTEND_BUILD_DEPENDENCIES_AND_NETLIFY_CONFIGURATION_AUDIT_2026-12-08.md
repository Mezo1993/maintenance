# تدقيق البنية التقنية وملفات التشغيل والاعتماديات
**التاريخ:** 2026-12-08  
**النطاق:** GitHub main، ملفات الموقع والدالة الوحيدة الظاهرة في الشجرة  
**الحالة:** تدقيق قراءة فقط؛ لا تعديلات تشغيلية

## 1. جرد المستودع
شجرة main وقت الفحص تحتوي 15 عنصرًا فقط (ملفات ومجلدات)، والجزء التشغيلي للموقع يتكون من:
- `maintenance-site/index.html`
- `maintenance-site/app.js`
- `maintenance-site/data.js`
- `maintenance-site/netlify.toml`
- `maintenance-site/netlify/functions/data.js`

لا توجد في الشجرة:
- `package.json` أو lockfile.
- إعدادات Vite/Webpack/Babel.
- إعداد ESLint أو Prettier.
- ملفات اختبار ضمن المستودع.
- GitHub Actions workflows.
- ملف Netlify `_headers` أو `_redirects`.
- ملف CSS منفصل.

غيابها من هذا المستودع لا يثبت عدم وجود إعدادات يدوية في لوحة Netlify أو خدمات خارجية.

## 2. التطبيق والاعتماديات
- `app.js` ملف JavaScript مجمع/مضمن كبير، حجمه 314,785 بايت.
- يحتوي نسخة React وReactDOM 19.2.8 مضمنة داخل الملف، ويهيئ `globalThis.React` و`globalThis.ReactDOM`.
- لا يوجد manifest أو lockfile لتحديد مصدر الحزمة، أو سلسلة البناء، أو آلية تحديث React والتحقق من سلامة الاعتماديات.
- لا تظهر مراجع source map في app.js.
- index.html يحمل app.js محليًا مع query version ثابتة.
- لا توجد مكتبات JavaScript خارجية مرتبطة من index.html وفق المصدر الحالي.

### المخاطر
1. تحديث React أو أي اعتماد يتطلب إعادة إنتاج الملف المجمع من مصدر قابل للتكرار؛ المصدر الأصلي وسلسلة البناء غير موثقين في المستودع.
2. يصعب عمل فحص CVE موثوق للاعتماديات دون manifest/lockfile أو SBOM.
3. الملف الكبير أحادي الحزمة يحد من قابلية الصيانة وتقسيم التحميل، وقد يزيد زمن التحميل على اتصالات الأجهزة الميدانية؛ يلزم قياس فعلي قبل تغيير طريقة البناء.

## 3. HTML وCSS
- `lang="ar"` و`dir="rtl"` وviewport موجودة.
- CSS مضمن داخل index.html.
- يوجد media query واحد عند 600px.
- لا توجد رؤوس CSP/HSTS/X-Content-Type-Options/Referrer-Policy ضمن ملفات المستودع المفحوصة؛ يمكن أن تكون مضبوطة في لوحة الاستضافة أو طبقة CDN ولم يتم التحقق منها.
- لا توجد سياسة CSP ظاهرة في meta tags.
- لا توجد سياسة `Permissions-Policy` ظاهرة.
- لا توجد قواعد cache headers أو security headers في netlify.toml.
- لا يوجد ملف `_headers` ظاهر في المستودع.

**التصنيف:** غياب الإعدادات من الملفات مؤكد؛ أما غيابها من الاستجابة المنشورة فيحتاج فحص headers على نطاق الإنتاج ولوحة Netlify، ولم يتم إجراء ذلك في هذا التدقيق.

## 4. Netlify configuration
ملف `netlify.toml` يحتوي فقط:
- functions = `netlify/functions`
- publish = `.`

لا يحتوي على:
- build command أو runtime/node version.
- redirects أو rewrites.
- headers.
- إعدادات context منفصلة للإنتاج والمعاينة.
- قواعد نشر branch deploy.

قد تكون إعدادات البناء والبيئة موجودة في لوحة Netlify؛ لا يمكن استنتاجها من الملف وحده. يلزم لاحقًا مطابقة Git production branch وbase directory وpublish directory وfunctions directory وenvironment variables وdeploy contexts.

## 5. دالة البيانات
الملفان `maintenance-site/data.js` و`maintenance-site/netlify/functions/data.js` متطابقان في SHA:
`24b75e0fc5a4a455b907b8d4f3900f0a6a06a479`.

نتائج مراجعة الكود:
- إعداد اتصال Supabase ومفتاح publishable مضمنان في الملف بدل متغيرات البيئة.
- CORS يسمح لجميع origins (`*`).
- GET يقبل key يرسله العميل دون مصادقة أو allowlist في نسخة main.
- POST يقبل key ومصفوفة كاملة دون مصادقة أو صلاحية دور أو نطاق موقع.
- لا يوجد حد لحجم body في handler.
- لا يوجد CAS/ETag/نسخة متوقعة على مستوى الكتابة، ولا معاملة متعددة السجلات.
- أخطاء Supabase قد تعيد نص استجابة قاعدة البيانات إلى العميل.
- الأخطاء العامة تعيد رسالة err.message.
- مهلة الاتصال 8 ثوانٍ.
- يوجد تحقق من كون value مصفوفة فقط؛ لا يوجد تحقق schema لكل سجل.
- لا يوجد تحقق CSRF/Origin موثوق مرتبط بجلسة مستخدم؛ ومع غياب المصادقة لا توجد هوية موثوقة لربط الكتابة بها.

المفتاح الظاهر في العميل من نوع publishable وليس service_role بحسب فحص الكود السابق. لا يُصنف على أنه سر service_role، لكن وجوده لا يوفر أي حماية دون RLS وسياسات API صحيحة.

## 6. مراجعة أولية لأنماط JavaScript
- لم يظهر استخدام مباشر لـ `eval()` أو `new Function()` في app.js.
- لا يظهر استخدام localStorage أو sessionStorage في التطبيق.
- توجد ثلاث نقاط fetch مرتبطة بقراءة/كتابة API والتحقق بعد الكتابة.
- ظهور `innerHTML` و`dangerouslySetInnerHTML` في app.js يرجع إلى شيفرة React/DOM المضمنة؛ لم يثبت هذا المسح وحده وجود استعمال تطبيقي مباشر لتمرير بيانات المستخدم عبرها.
- نافذة الطباعة تُنشأ باستخدام document.write، لكن قيم العنوان والخلايا تمر عبر دالة `oc` التي تهرب الرموز HTML الأساسية قبل الإدراج. لا يوجد دليل في هذا الفحص على استغلال XSS عبر هذا المسار.
- مع ذلك، يلزم اختبار XSS للمدخلات المعروضة في كل شاشة واختبار المحتوى المخزن والمستورد، وليس الاكتفاء بالمسح النصي.

## 7. تصنيف النتائج
### خلل/نقص مؤكد في ملفات المستودع
1. لا توجد manifests أو lockfiles أو سلسلة بناء قابلة للتكرار.
2. React 19.2.8 مضمنة في bundle دون توثيق dependency provenance.
3. إعداد Netlify في المستودع محدود جدًا.
4. لا توجد security headers أو CSP في ملفات المستودع.
5. الدالة في main تفتقر إلى المصادقة والتحقق من الدور ونطاق الموقع.
6. CORS wildcard وإرجاع تفاصيل أخطاء upstream يزيدان سطح التعرض.
7. النسختان data.js متطابقتان؛ وجود نسختين يخلق خطر اختلافهما مستقبلًا إذا عُدل أحدهما فقط.

### يحتاج تحققًا من لوحة Netlify/البيئة المنشورة
1. Node runtime الفعلي وإصدار Netlify Functions.
2. إعدادات Git integration وproduction branch وbase/publish/functions directories.
3. Environment variables وdeploy contexts.
4. Security headers المرسلة فعلًا على الإنتاج.
5. هل توجد إعدادات حماية إضافية على CDN أو نطاق مخصص.
6. هل نشر production يستخدم هذا الملف بعينه أم إعدادًا/commit مختلفًا.

### تحسين مقترح
1. استعادة/تحديد مصدر التطبيق وسلسلة build قبل إعادة هيكلة bundle.
2. إضافة package manifest وlockfile بعد تحديد المصدر الفعلي واعتماد إصدار Node مدعوم.
3. إضافة اختبارات ثابتة واختبارات API على مشروع اصطناعي مستقل.
4. توحيد مصدر دالة البيانات لتجنب ازدواج الملفات.
5. إعداد security headers وCSP تدريجيًا بعد جرد inline scripts/styles ومراقبة CSP report-only.
6. استبدال رسائل أخطاء upstream بتفاصيل عامة ومعرف تتبع داخلي.
7. تطبيق المصادقة والتفويض على الخادم وRLS قبل أي إطلاق.
8. فرض حدود body/schema/rate limiting وعمليات ذرية/تعارض نسخ.
9. توثيق إعدادات Netlify كـ configuration-as-code دون إدراج أسرار.

## 8. ما لم يتم فعله
- لم تُعدّل ملفات التطبيق أو الدوال.
- لم تتغير إعدادات Netlify.
- لم يتم تدوير مفاتيح أو تغيير Environment Variables.
- لم تنفذ اختبارات على API الإنتاجية.
- لم تُنفذ SQL كتابة أو migrations أو تغييرات RLS.
- لم يحدث deploy أو merge.
- لم يتم تعديل `MAINTENANCE_SYSTEM_MASTER.md`.

## 9. الخطوة التالية
الخطوة المناسبة هي مراجعة إعدادات Netlify المنشورة وبيئات deploy ومطابقتها مع main وفرع safe-containment، ثم مراجعة رؤوس HTTP الفعلية على نطاق الإنتاج. لا ينبغي تغيير إعدادات الاستضافة أو نشر handler بديل قبل إثبات التطابق مع commit الإنتاج، والتحقق من المتغيرات، ووضع اختبار رجوع لا يعرّض البيانات أو الخدمة للخطر.
