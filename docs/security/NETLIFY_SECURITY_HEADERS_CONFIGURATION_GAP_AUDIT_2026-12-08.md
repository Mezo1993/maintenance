# تدقيق إعداد رؤوس حماية HTTP في إعداد Netlify المحفوظ — 2026-12-08

## النطاق
- الملف `maintenance-site/netlify.toml` على main، SHA `921acd59a85fc25b1a1c0301f52f9f0728fe534e`.
- لم تتوفر قراءة مباشرة لإعدادات الموقع المنشور أو response headers الفعلية في لوحة Netlify ضمن أدوات هذا الفحص.

## النتيجة المؤكدة في المستودع
الملف يحتوي فقط على:
- مسار functions.
- مجلد النشر.

ولا يحتوي على إعدادات صريحة لـ:
- `Strict-Transport-Security`
- `Content-Security-Policy`
- `X-Content-Type-Options`
- `Referrer-Policy`
- `Permissions-Policy`
- `frame-ancestors` أو `X-Frame-Options)

كما أن `index.html` يحتوي على JavaScript وCSS inline؛ لذلك إضافة CSP صارمة مباشرة دون nonces/hashes أو إعادة تنظيم الموارد قد تكسر التطبيق.

## التصنيف
- **فجوة إعداد مؤكدة بالمستودع:** لا توجد رؤوس أمان معرفة في netlify.toml الحالي.
- **غير مثبت:** أن الرؤوس غائبة فعلًا من الاستجابة المنشورة؛ قد توجد إعدادات إضافية في لوحة Netlify أو طبقة CDN لم نتمكن من فحصها.
- **خطر يحتاج تحققًا:** غياب CSP أو حماية framing أو MIME/referrer قد يضعف دفاعات المتصفح في مواجهة بعض فئات الهجمات.

## التوصيات – لا تنفيذ
1. جلب رؤوس الاستجابة الفعلية للموقع المنشور والتحقق منها قبل تغيير الإعداد.
2. إعداد CSP في وضع Report-Only أولًا، مع جرد inline scripts/styles والموارد المطلوبة، ثم إزالة inline أو اعتماد hashes/nonces قبل فرض السياسة.
3. إضافة HSTS بعد التأكد من HTTPS على جميع النطاقات الفرعية المقصودة وعدم وجود خدمات HTTP تعتمد عليها.
4. ضبط nosniff وReferrer-Policy وPermissions-Policy وسياسة منع framing بما يناسب التطبيق.
5. اختبار الوظائف وتسجيل الدخول والصور والتقارير والطباعة في preview deploy قبل الإنتاج.

## ضوابط العمل
لم يتم تعديل netlify.toml أو إعدادات Netlify أو نشر أي نسخة. لا تغيير في قاعدة البيانات أو بيانات المستخدمين. لم يُعدل `MAINTENANCE_SYSTEM_MASTER.md`.
