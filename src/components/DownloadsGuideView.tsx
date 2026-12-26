import React, {useState} from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Laptop,
  MessageCircle,
  Smartphone,
  X,
} from 'lucide-react';
import {normalizePhoneForWhatsApp} from '../lib/format';
import {APP_VERSION, LICENSE_PLANS, getAdminSettings} from '../lib/storage';
import {PWAInstallButton} from './PWAInstallButton';

interface DownloadsGuideViewProps {
  activeStoreName?: string;
  onBackToApp?: () => void;
}

const GITHUB_WORKFLOW_YAML = `name: Build Windows Installer (.exe)

on:
  workflow_dispatch:
  push:
    branches:
      - main
    tags:
      - 'v*'

permissions:
  contents: read

jobs:
  build-windows:
    name: Build Windows Installer (.exe)
    runs-on: windows-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Install dependencies
        run: npm install --no-audit --no-fund --legacy-peer-deps

      - name: Build web assets
        run: npm run build

      - name: Install Electron packager
        run: npm install -D --no-package-lock --legacy-peer-deps electron electron-builder

      - name: Package Windows EXE
        shell: pwsh
        run: |
          $env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
          node -e "const fs=require('fs'); const p=JSON.parse(fs.readFileSync('package.json','utf8')); p.main='electron/main.cjs'; p.version='1.2.0'; p.author=p.author||'Dinati'; p.description=p.description||'Dinati offline debt ledger'; fs.writeFileSync('package.json', JSON.stringify(p,null,2));"
          npx electron-builder --win nsis --config electron-builder.yml --publish never

      - name: Upload Windows EXE artifact
        uses: actions/upload-artifact@v4
        with:
          name: Dinati-Setup-v1.2-Windows
          path: release/*.exe
          if-no-files-found: error`;

const UAT_CHECKLIST = [
  'إنشاء حساب متجر جديد والتحقق من ظهوره في الشريط العلوي وربطه بسجل التراخيص.',
  'إضافة عميل جديد وتسجيل دين بالأصناف والكمية والسعر مع الساعة والدقيقة.',
  'تسجيل دفعة جزئية ومراجعة تحديث صافي الرصيد فوراً.',
  'إضافة عملة ثانية وتغيير سعر صرفها، والتأكد أن الحركات القديمة احتفظت بسعرها.',
  'توليد كشف حساب يومي وشهري وسنوي ومشاركته عبر واتساب وطباعة PDF وتصدير Excel.',
  'فتح لوحة الإدارة السرية (Ctrl+Alt+A أو 5 نقرات على الشعار) وتوليد مفتاح ترخيص وتفعيله.',
  'تصدير نسخة احتياطية JSON واستعادتها بعد التحقق من عدد العملاء والحركات.',
];

export const DownloadsGuideView: React.FC<DownloadsGuideViewProps> = ({
  activeStoreName,
  onBackToApp,
}) => {
  const settings = getAdminSettings();
  const supportPhone = normalizePhoneForWhatsApp(settings.supportPhone);
  const [downloadModal, setDownloadModal] = useState<'windows' | 'android' | 'ios' | null>(null);
  const [copiedYaml, setCopiedYaml] = useState(false);
  const [uatDone, setUatDone] = useState<Record<number, boolean>>({});

  const makeWaPlanHref = (planName: string, price: number) => {
    const text = encodeURIComponent(
      `مرحباً، أرغب بالاشتراك في باقة «${planName}» ($${price}) من تطبيق ديناتي ${APP_VERSION}${
        activeStoreName ? ` لمتجر «${activeStoreName}»` : ''
      }.`
    );
    return supportPhone ? `https://wa.me/${supportPhone}?text=${text}` : `https://wa.me/?text=${text}`;
  };

  const handleCopyYaml = async () => {
    try {
      await navigator.clipboard.writeText(GITHUB_WORKFLOW_YAML);
      setCopiedYaml(true);
      setTimeout(() => setCopiedYaml(false), 1800);
    } catch {
      setCopiedYaml(false);
    }
  };

  return (
    <div className="space-y-10 dinati-enter max-w-5xl">
      {/* Intro banner */}
      <section className="flex flex-wrap items-start justify-between gap-6 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            الإصدار الرسمي {APP_VERSION} · يعمل محلياً بدون إنترنت
          </p>
          <h2 className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-50">
            تحميل «ديناتي» وباقات الترخيص ودليل النشر
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            كل نسخة من ديناتي تدعم إنشاء حساب خاص بكل متجر عند التشغيل الأول، مع
            ربط تلقائي بسجل التراخيص وحفظ البيانات محلياً بالكامل على جهاز التاجر.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <PWAInstallButton />
          {onBackToApp && (
            <button
              type="button"
              onClick={onBackToApp}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              العودة للتطبيق
            </button>
          )}
        </div>
      </section>

      {/* Platform cards */}
      <section>
        <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 mb-4">
          1. منصات التحميل والتثبيت
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-5">
            <div>
              <Laptop className="h-6 w-6 text-emerald-700 dark:text-emerald-400" />
              <h4 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Windows (.exe)
              </h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                نسخة سطح مكتب مستقلة لأجهزة الكمبيوتر والكاشير (Windows 10 / 11) تعمل محلياً بالكامل مع طباعة A4 فورية.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDownloadModal('windows')}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>تحميل لـ Windows</span>
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-5">
            <div>
              <Smartphone className="h-6 w-6 text-slate-700 dark:text-slate-300" />
              <h4 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-slate-100">
                نسخة الويب (المتصفح)
              </h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                تعمل مباشرة على Chrome وEdge وSafari مع حفظ محلي فوري على الجهاز. (نسخة الهاتف APK مؤجلة لمرحلة لاحقة).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDownloadModal('ios')}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ExternalLink className="h-4 w-4" />
              <span>إرشادات التشغيل</span>
            </button>
          </div>
        </div>
      </section>

      {/* Pricing plans */}
      <section>
        <div className="mb-4">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            2. باقات الاشتراك والتراخيص
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {supportPhone
              ? `رقم واتساب المبيعات والدعم المفعّل: ${supportPhone}`
              : 'يمكنك تعبئة رقم واتساب الدعم (supportPhone) من لوحة الإدارة السرية.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {LICENSE_PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`rounded-xl border p-5 flex flex-col justify-between gap-5 ${
                plan.recommended
                  ? 'border-emerald-700 dark:border-emerald-500 bg-white dark:bg-slate-900'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    {plan.nameAr}
                  </h4>
                  {plan.recommended && (
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      الأكثر اختياراً
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {plan.subtitleAr}
                </p>
                <div className="mt-4 flex items-baseline gap-1 font-mono tabular-nums">
                  <span className="text-3xl font-bold text-slate-900 dark:text-slate-50">
                    ${plan.priceUsd}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    / {plan.durationLabelAr}
                  </span>
                </div>
              </div>
              <a
                href={makeWaPlanHref(plan.nameAr, plan.priceUsd)}
                target="_blank"
                rel="noopener noreferrer"
                className={`w-full inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                  plan.recommended
                    ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                    : 'border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>طلب مفتاح عبر واتساب</span>
              </a>
            </div>
          ))}
        </div>
      </section>

      {/* Windows EXE GitHub Actions Workflow + Local build steps */}
      <section className="space-y-6 pt-4 border-t border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                3. بناء مثبت Windows (.exe) عبر GitHub Actions
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                .github/workflows/build-installers.yml
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyYaml}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {copiedYaml ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedYaml ? 'تم نسخ YAML' : 'نسخ ملف Workflow'}</span>
            </button>
          </div>
          <pre
            dir="ltr"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-4 text-xs font-mono overflow-x-auto leading-relaxed"
          >
            {GITHUB_WORKFLOW_YAML}
          </pre>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h4 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            خطوات توليد Dinati-Setup-{APP_VERSION}.exe مباشرة على Windows
          </h4>
          <ol className="space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300 list-decimal list-inside">
            <li>شغّل <code className="font-mono">npm install --no-audit --no-fund --legacy-peer-deps</code> ثم <code className="font-mono">npm run build</code>.</li>
            <li>ثبّت أدوات التغليف: <code className="font-mono">npm install -D --no-package-lock --legacy-peer-deps electron electron-builder</code>.</li>
            <li>نفّذ <code className="font-mono">npx electron-builder --win nsis --config electron-builder.yml --publish never</code>.</li>
            <li>ستجد ملف التثبيت الجاهز داخل مجلد <code className="font-mono">release/</code> باسم <code className="font-mono">Dinati-Setup-{APP_VERSION}.exe</code>.</li>
          </ol>
        </div>
      </section>

      {/* Interactive UAT Acceptance Checklist */}
      <section className="pt-4 border-t border-slate-200 dark:border-slate-800">
        <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 mb-3">
          4. قائمة اختبار القبول السريع (UAT)
        </h3>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {UAT_CHECKLIST.map((item, idx) => {
            const done = Boolean(uatDone[idx]);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setUatDone((prev) => ({...prev, [idx]: !prev[idx]}))}
                className="w-full px-4 py-3 flex items-center gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
              >
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 ${
                    done ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-300 dark:text-slate-700'
                  }`}
                />
                <span
                  className={`text-sm ${
                    done
                      ? 'line-through text-slate-400 dark:text-slate-500'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {item}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* openDownloadModal equivalent */}
      {downloadModal && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 dinati-enter">
            <div className="flex items-start justify-between gap-4">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {downloadModal === 'windows'
                  ? `تحميل Windows (Dinati-Setup-${APP_VERSION}.exe)`
                  : downloadModal === 'android'
                    ? `تحميل Android (Dinati-${APP_VERSION}.apk)`
                    : 'تثبيت ديناتي على iPhone / iPad'}
              </h3>
              <button
                type="button"
                onClick={() => setDownloadModal(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {downloadModal === 'ios' ? (
              <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300 list-decimal list-inside leading-relaxed">
                <li>افتح هذا التطبيق داخل متصفح Safari.</li>
                <li>اضغط أيقونة المشاركة (Share) في شريط المتصفح.</li>
                <li>اختر إضافة إلى الشاشة الرئيسية (Add to Home Screen).</li>
              </ol>
            ) : (() => {
              const targetUrl =
                downloadModal === 'windows' ? settings.windowsExeUrl : settings.androidApkUrl;
              const isPlaceholder = !targetUrl || targetUrl.includes('YOUR-USERNAME');
              return (
                <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
                  {isPlaceholder ? (
                    <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs leading-relaxed text-amber-900 dark:text-amber-100">
                      <p className="font-semibold mb-1">
                        لم يتم ربط رابط التحميل المباشر بعد
                      </p>
                      <p>
                        افتح مستودعك الحقيقي على GitHub → تبويب <strong>Actions</strong> → شغّل{' '}
                        <strong>Build Standalone Installers</strong> لتحميل ملف{' '}
                        <span className="font-mono">
                          {downloadModal === 'windows'
                            ? `Dinati-Setup-${APP_VERSION}.exe`
                            : `Dinati-${APP_VERSION}.apk`}
                        </span>
                        ، ثم ارفعه في GitHub Releases وأضف رابطك الحقيقي داخل لوحة الإدارة السرية (
                        <strong>الإعدادات والروابط</strong>).
                      </p>
                    </div>
                  ) : (
                    <>
                      <p>
                        الرابط المضبوط حالياً لهذا الإصدار (يمكنك تحديثه في أي وقت من لوحة الإدارة السرية):
                      </p>
                      <div
                        dir="ltr"
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs break-all text-slate-800 dark:text-slate-200"
                      >
                        {targetUrl}
                      </div>
                      <a
                        href={targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                      >
                        <Download className="h-4 w-4" />
                        <span>فتح رابط التحميل المباشر</span>
                      </a>
                    </>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
