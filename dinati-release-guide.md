# دليل النشر والتغليف النهائي — تطبيق «ديناتي» (Dinati v1.2)

## 1) النشر التلقائي على GitHub Pages
1. ارفع المشروع إلى مستودع GitHub جديد (فرع `main`).
2. من إعدادات المستودع افتح **Settings → Pages** واختر المصدر **GitHub Actions**.
3. عند كل دفع (`push`) على `main` سيعمل ملف `.github/workflows/deploy-dinati.yml` ويبني التطبيق داخل `dist/` وينشره تلقائياً على HTTPS.

## 2) توليد ملف الأندرويد `Dinati-v1.2.apk`
- **الطريقة السريعة (PWABuilder):**
  1. افتح `https://www.pwabuilder.com` وأدخل رابط تطبيق ديناتي المنشور على HTTPS.
  2. اضغط **Package for Stores → Android → Download APK**.
  3. احفظ ملف التوقيع (`keystore`) لتستخدمه عند إصدار `v1.3` لاحقاً.
- **الطريقة المتقدمة (Capacitor):**
  ```bash
  npm install @capacitor/core @capacitor/cli @capacitor/android
  npx cap init "Dinati" "com.dinati.app" --web-dir=dist
  npm run build && npx cap add android && npx cap sync android
  npx cap open android
  ```

## 3) توليد ملف الويندوز `Dinati-Setup-v1.2.exe`
- عبر **PWABuilder → Windows Package**، أو باستخدام **Tauri** لتغليف مجلد `dist/` كتطبيق سطح مكتب خفيف يعمل بدون إنترنت بالكامل:
  ```bash
  npm install -D @tauri-apps/cli
  npx tauri init
  npx tauri build
  ```

## 4) ربط روابط التحميل والواتساب
- افتح لوحة الإدارة السرية داخل التطبيق عبر `Ctrl+Alt+A` أو **5 نقرات متتالية على شعار ديناتي**.
- البيانات الافتراضية: `abood2004` / `abppd20042004` (يُنصح بتغيير كلمة المرور بعد الدخول الأول).
- من تبويب **الإعدادات والروابط** أدخل:
  - رقم واتساب الدعم الدولي بدون `+` (`supportPhone`).
  - رابط `Dinati-v1.2.apk` ورابط `Dinati-Setup-v1.2.exe` بعد رفعهما في **GitHub Releases**.

## 5) اختبارات القبول النهائية (UAT)
1. إنشاء حساب متجر جديد والتأكد من ظهوره في الشريط العلوي وربطه بسجل التراخيص.
2. إضافة عميل وتسجيل دين بالأصناف والكمية والسعر والتاريخ والوقت الدقيق.
3. تسجيل دفعة جزئية والتأكد من تحديث صافي الرصيد فوراً.
4. إضافة عملة ثانية وتغيير سعر صرفها والتحقق أن الحركات المؤرشفة لم تتأثر.
5. تجربة كشف الحساب (يومي / شهري / سنوي)، مشاركة واتساب، طباعة PDF، وتصدير Excel/CSV.
6. توليد مفتاح ترخيص من لوحة الإدارة السرية وتفعيله للمتجر.
7. تصدير نسخة احتياطية `JSON` واستعادتها والتحقق من تطابق الأعداد.
