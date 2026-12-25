import React, {useRef, useState} from 'react';
import {
  Download,
  KeyRound,
  MessageCircle,
  Upload,
} from 'lucide-react';
import {
  downloadJsonFile,
  formatDateAr,
  normalizePhoneForWhatsApp,
} from '../lib/format';
import {
  activateLicenseForStore,
  buildBackupPayload,
  getAdminSettings,
  getDaysRemaining,
  getPlanSpec,
  validateBackupPayload,
} from '../lib/storage';
import {StoreAccount, StoreLedgerData} from '../types/dinati';

interface BackupViewProps {
  account: StoreAccount;
  data: StoreLedgerData;
  onRestoreData: (next: StoreLedgerData) => void;
  onAccountUpdated: (next: StoreAccount) => void;
}

export const BackupView: React.FC<BackupViewProps> = ({
  account,
  data,
  onRestoreData,
  onAccountUpdated,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [restorePreview, setRestorePreview] = useState<StoreLedgerData | null>(null);
  const [restoreMsg, setRestoreMsg] = useState<{ok: boolean; text: string} | null>(null);

  const [licenseInput, setLicenseInput] = useState('');
  const [licenseMsg, setLicenseMsg] = useState<{ok: boolean; text: string} | null>(null);

  const adminSettings = getAdminSettings();
  const supportPhone = normalizePhoneForWhatsApp(adminSettings.supportPhone);
  const planSpec = getPlanSpec(account.licensePlan);
  const daysLeft = getDaysRemaining(account.licenseExpiresAt);

  const handleExport = () => {
    const payload = buildBackupPayload(account, data);
    downloadJsonFile(
      `dinati-backup-${account.username}-${new Date().toISOString().slice(0, 10)}.json`,
      payload
    );
    setRestoreMsg({ok: true, text: 'تم تنزيل ملف النسخة الاحتياطية بنجاح.'});
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreMsg(null);
    setRestorePreview(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = validateBackupPayload(parsed);
      if (!res.valid || !res.data) {
        setRestoreMsg({ok: false, text: res.error || 'ملف غير صالح.'});
        return;
      }
      setRestorePreview(res.data);
    } catch {
      setRestoreMsg({ok: false, text: 'تعذر قراءة الملف. تأكد أنه بصيغة JSON سليمة.'});
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const confirmRestore = () => {
    if (!restorePreview) return;
    onRestoreData(restorePreview);
    setRestorePreview(null);
    setRestoreMsg({ok: true, text: 'تمت استعادة البيانات بنجاح.'});
  };

  const handleActivate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = activateLicenseForStore(account.id, licenseInput);
    setLicenseMsg({ok: res.ok, text: res.message});
    if (res.ok && res.updatedAccount) {
      onAccountUpdated(res.updatedAccount);
      setLicenseInput('');
    }
  };

  const waRequestText = encodeURIComponent(
    `مرحباً، أرغب في طلب مفتاح ترخيص لتطبيق ديناتي لمتجر «${account.storeName}» (اسم المستخدم: ${account.username}).`
  );
  const waHref = supportPhone
    ? `https://wa.me/${supportPhone}?text=${waRequestText}`
    : `https://wa.me/?text=${waRequestText}`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 dinati-enter max-w-5xl">
      {/* Backup & Restore */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            النسخ الاحتياطي والاستعادة (JSON)
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            بما أن البيانات تُحفظ محلياً على جهازك، ننصح بأخذ نسخة احتياطية دورية وحفظها بأمان.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-4 py-4 border-y border-slate-200 dark:border-slate-800 text-center">
          <div>
            <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {data.customers.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">عميل</p>
          </div>
          <div>
            <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {data.transactions.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">حركة</p>
          </div>
          <div>
            <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {data.currencies.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">عملة</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>تحميل نسخة JSON</span>
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
            id="dinati-restore-input"
          />
          <label
            htmlFor="dinati-restore-input"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            <span>استعادة من ملف JSON</span>
          </label>
        </div>

        {restorePreview && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-3 text-sm">
            <p className="font-semibold text-amber-900 dark:text-amber-100">
              معاينة الملف قبل الاستعادة:
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-200 tabular-nums">
              {restorePreview.customers.length} عميل · {restorePreview.transactions.length} حركة ·{' '}
              {restorePreview.currencies.length} عملة. سيتم استبدال بيانات هذا المتجر الحالية.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={confirmRestore}
                className="rounded-lg bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 cursor-pointer"
              >
                تأكيد الاستعادة
              </button>
              <button
                type="button"
                onClick={() => setRestorePreview(null)}
                className="rounded-lg border border-amber-300 dark:border-amber-700 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-200 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {restoreMsg && (
          <p
            className={`text-xs font-medium ${
              restoreMsg.ok
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {restoreMsg.text}
          </p>
        )}
      </section>

      {/* Store License Activation */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            حالة الترخيص والاشتراك
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            مرتبط تلقائياً بحساب المتجر: <strong>{account.storeName}</strong>
          </p>
        </div>

        <div className="space-y-2 py-4 border-y border-slate-200 dark:border-slate-800 text-sm">
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">الباقة الحالية</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {planSpec?.nameAr || 'غير مفعّل'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">مفتاح الترخيص</span>
            <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
              {account.licenseKey || '—'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">الصلاحية</span>
            <span className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
              {account.licensePlan === 'lifetime'
                ? 'دائم مدى الحياة'
                : account.licenseExpiresAt
                  ? `${formatDateAr(account.licenseExpiresAt.slice(0, 10))} (${daysLeft} يوم)`
                  : '—'}
            </span>
          </div>
        </div>

        <form onSubmit={handleActivate} className="space-y-3">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            تفعيل أو تجديد بمفتاح ترخيص
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              dir="ltr"
              value={licenseInput}
              onChange={(e) => setLicenseInput(e.target.value)}
              placeholder="DNT-MO-XXXX-XXXX-XXXX"
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 text-start"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
            >
              <KeyRound className="h-4 w-4" />
              <span>تفعيل</span>
            </button>
          </div>
          {licenseMsg && (
            <p
              className={`text-xs font-medium ${
                licenseMsg.ok
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {licenseMsg.text}
            </p>
          )}
        </form>

        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
        >
          <MessageCircle className="h-4 w-4" />
          <span>طلب مفتاح ترخيص جديد عبر واتساب</span>
        </a>
      </section>
    </div>
  );
};
