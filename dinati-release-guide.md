# دليل بناء ونشر تطبيق «ديناتي 2.0» (ويب، أندرويد، Windows)

## 1) البناء التلقائي لنسخة الأندرويد (`Dinati-Mobile-v2.0.apk`)
تحديث الواجهة على الويب لا يحدّث ملف الـ APK المثبّت مسبقاً على الجوال تلقائياً، لأن Capacitor يضمّن ملفات الواجهة داخل التطبيق عند البناء:
1. ادفع آخر تعديلات المشروع إلى مستودع GitHub (فرع `main`).
2. (اختياري لربط الجوال بالسحابة تلقائياً) أضف متغير المستودع `VITE_API_BASE_URL` برابط الخادم المنشور (`https://...`) من **Settings → Secrets and variables → Actions**.
3. من تبويب **Actions** سيعمل **Build Android Mobile APK (.apk)** تلقائياً (أو شغّله يدوياً).
4. بعد اكتمال البناء، حمّل **`Dinati-Mobile-v2.0-Android`** من قسم **Artifacts** وثبّت ملف الـ APK على الجوال.

## 2) البناء التلقائي لنسخة Windows (`Dinati-Setup-v1.2.exe`)
1. ادفع المشروع إلى مستودع GitHub (فرع `main`).
2. من تبويب **Actions** شغّل **Build Windows Installer (.exe)** (أو يعمل تلقائياً عند كل `push` على `main`).
3. بعد اكتمال البناء، حمّل **`Dinati-Setup-v1.2-Windows`** من قسم **Artifacts** أسفل الصفحة.

## 3) البناء المباشر على جهاز Windows (بدون GitHub)
```bash
npm install --no-audit --no-fund --legacy-peer-deps
npm run build
npm install -D --no-package-lock --legacy-peer-deps electron electron-builder
node -e "const fs=require('fs'); const p=JSON.parse(fs.readFileSync('package.json','utf8')); p.main='electron/main.cjs'; p.version='1.2.0'; p.author='Dinati'; p.description='Dinati offline debt ledger'; fs.writeFileSync('package.json', JSON.stringify(p,null,2));"
npx electron-builder --win nsis --config electron-builder.yml --publish never
```
ستجد ملف التثبيت داخل مجلد `release/Dinati-Setup-v1.2.exe`.

## 4) إعدادات لوحة الإدارة السرية
- الاختصار: `Ctrl+Alt+A` أو **5 نقرات متتالية على شعار ديناتي**.
- من تبويب **الإعدادات والروابط** أضف رقم واتساب الدعم الدولي (`supportPhone`).
