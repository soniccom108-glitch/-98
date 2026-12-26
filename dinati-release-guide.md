# دليل بناء ونشر تطبيق «ديناتي» (Dinati v1.2 — ويب وWindows فقط)

## 1) البناء التلقائي لنسخة Windows (`Dinati-Setup-v1.2.exe`)
يحتوي المشروع على سير عمل واحد فقط في `.github/workflows/build-installers.yml`:
1. ادفع المشروع إلى مستودع GitHub (فرع `main`).
2. من تبويب **Actions** شغّل **Build Windows Installer (.exe)** (أو يعمل تلقائياً عند كل `push` على `main`).
3. بعد اكتمال البناء، حمّل **`Dinati-Setup-v1.2-Windows`** من قسم **Artifacts** أسفل الصفحة.

## 2) البناء المباشر على جهاز Windows (بدون GitHub)
```bash
npm install --no-audit --no-fund --legacy-peer-deps
npm run build
npm install -D --no-package-lock --legacy-peer-deps electron electron-builder
node -e "const fs=require('fs'); const p=JSON.parse(fs.readFileSync('package.json','utf8')); p.main='electron/main.cjs'; p.version='1.2.0'; p.author='Dinati'; p.description='Dinati offline debt ledger'; fs.writeFileSync('package.json', JSON.stringify(p,null,2));"
npx electron-builder --win nsis --config electron-builder.yml --publish never
```
ستجد ملف التثبيت داخل مجلد `release/Dinati-Setup-v1.2.exe`.

## 3) إعدادات لوحة الإدارة السرية
- الاختصار: `Ctrl+Alt+A` أو **5 نقرات متتالية على شعار ديناتي**.
- البيانات الافتراضية: `abood2004` / `abppd20042004`.
- من تبويب **الإعدادات والروابط** أضف رقم واتساب الدعم الدولي (`supportPhone`) ورابط `Dinati-Setup-v1.2.exe` بعد رفعه في GitHub Releases.
