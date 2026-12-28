import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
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
  LICENSE_PLANS,
  activateLicenseForStore,
  buildBackupPayload,
  getAdminSettings,
  getDaysRemaining,
  getPlanSpec,
  isLicenseActive,
  validateBackupPayload,
} from '../lib/storage';
import {isSupabaseConfigured} from '../lib/supabase';
import {
  createCloudBackup,
  listCloudBackups,
  restoreCloudBackupById,
} from '../lib/sync';
import {CloudBackupSummary, StoreAccount, StoreLedgerData} from '../types/dinati';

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

  const [cloudLabel, setCloudLabel] = useState('');
  const [cloudBackups, setCloudBackups] = useState<CloudBackupSummary[]>([]);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMsg, setCloudMsg] = useState<{ok: boolean; text: string} | null>(null);

  const [licenseInput, setLicenseInput] = useState('');
  const [licenseMsg, setLicenseMsg] = useState<{ok: boolean; text: string} | null>(null);

  const adminSettings = getAdminSettings();
  const supportPhone = normalizePhoneForWhatsApp(adminSettings.supportPhone);
  const planSpec = getPlanSpec(account.licensePlan);
  const daysLeft = getDaysRemaining(account.licenseExpiresAt, account.licensePlan);
  const activeSub = isLicenseActive(account);
  const cloudReady = isSupabaseConfigured && account.authMode === 'supabase';

  const loadBackups = useCallback(async () => {
    if (!cloudReady) return;
    setCloudBusy(true);
    const res = await listCloudBackups(account);
    setCloudBusy(false);
    if (res.ok) {
      setCloudBackups(res.backups);
    } else if (res.error) {
      setCloudMsg({ok: false, text: res.error});
    }
  }, [cloudReady, account]);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  const handleExport = () => {
    const payload = buildBackupPayload(account, data);
    downloadJsonFile(
      `dinati-v2-backup-${account.username}-${new Date().toISOString().slice(0, 10)}.json`,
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

  const handleCreateCloudBackup = async () => {
    setCloudBusy(true);
    setCloudMsg(null);
    const res = await createCloudBackup(
      account,
      data,
      cloudLabel || `نسخة ${new Date().toISOString().slice(0, 10)}`
    );
    setCloudBusy(false);
    if (!res.ok) {
      setCloudMsg({ok: false, text: res.error || 'تعذر رفع النسخة السحابية.'});
      return;
    }
    setCloudLabel('');
    setCloudMsg({ok: true, text: 'تم حفظ النسخة الاحتياطية في السحابة بأمان.'});
    await loadBackups();
  };

  const handleRestoreCloud = async (backupId: string) => {
    setCloudBusy(true);
    setCloudMsg(null);
    const res = await restoreCloudBackupById(account, backupId);
    setCloudBusy(false);
    if (!res.ok || !res.data) {
      setCloudMsg({ok: false, text: res.error || 'تعذرت الاستعادة من السحابة.'});
      return;
    }
    setRestorePreview(res.data);
    setCloudMsg({ok: true, text: 'تم تحميل النسخة السحابية للمعاينة — اضغط تأكيد الاستعادة.'});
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

  const buildWaPlanHref = (planName: string, priceUsd: number) => {
    const text = encodeURIComponent(
      `مرحباً، أرغب في تفعيل باقة «${planName}» ($${priceUsd}) لتطبيق ديناتي 2.0 لمتجر «${account.storeName}» (${account.email || account.username}).`
    );
    return supportPhone ? `https://wa.me/${supportPhone}?text=${text}` : `https://wa.me/?text=${text}`;
  };

  return (
    <div className="space-y-6 dinati-enter max-w-6xl">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cloud Backup & Recovery */}
        <section className="rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6] flex items-center gap-2">
                <Cloud className="h-5 w-5 text-gold-600 dark:text-gold-400" />
                <span>النسخ الاحتياطي السحابي والاستعادة</span>
              </h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                يحمي سجلاتك عند إعادة تثبيت التطبيق أو تغيير الجهاز.
              </p>
            </div>
          </div>

          {!cloudReady ? (
            <div className="rounded-lg border border-amber-200 dark:border-gold-500/30 bg-amber-50 dark:bg-forest-950/70 p-4 text-xs leading-relaxed text-amber-900 dark:text-gold-300">
              لتفعيل النسخ الاحتياطي السحابي التلقائي والاستعادة بين الأجهزة، أضف إعدادات{' '}
              <span className="font-mono">VITE_SUPABASE_URL</span> و{' '}
              <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> وسجّل الدخول بحساب
              سحابي. يمكنك حالياً استخدام النسخ المحلي JSON بأمان.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={cloudLabel}
                  onChange={(e) => setCloudLabel(e.target.value)}
                  placeholder="وصف النسخة (مثال: نهاية الشهر)"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm text-slate-900 dark:text-[#f5f1e6]"
                />
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={() => void handleCreateCloudBackup()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2 text-sm font-bold text-white dark:text-obsidian whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <CloudUpload className="h-4 w-4" />
                  <span>نسخ الآن</span>
                </button>
              </div>

              {cloudBackups.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  لا توجد نسخ سحابية محفوظة بعد.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-forest-900 max-h-56 overflow-y-auto">
                  {cloudBackups.map((b) => (
                    <div
                      key={b.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-[#f5f1e6] truncate">
                          {b.label}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 tabular-nums font-mono">
                          {formatDateAr(b.createdAt.slice(0, 10))} · {b.customerCount} عميل ·{' '}
                          {b.transactionCount} حركة
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={cloudBusy}
                        onClick={() => void handleRestoreCloud(b.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-gold-500/40 px-2.5 py-1.5 text-slate-700 dark:text-gold-300 hover:bg-slate-100 dark:hover:bg-forest-900 shrink-0 cursor-pointer"
                      >
                        <CloudDownload className="h-3.5 w-3.5" />
                        <span>استعادة</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {cloudMsg && (
            <p
              className={`text-xs font-medium ${
                cloudMsg.ok
                  ? 'text-emerald-700 dark:text-gold-300'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {cloudMsg.text}
            </p>
          )}
        </section>

        {/* Local JSON Backup */}
        <section className="rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6]">
              النسخ الاحتياطي المحلي (JSON)
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              ملف محلي مستقل يمكنك حفظه أو استيراده في أي جهاز يعمل بتطبيق ديناتي.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 py-4 border-y border-slate-200 dark:border-forest-800 text-center">
            <div>
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-gold-300">
                {data.customers.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">عميل</p>
            </div>
            <div>
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-gold-300">
                {data.transactions.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">حركة</p>
            </div>
            <div>
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-gold-300">
                {data.currencies.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">عملة</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2.5 text-sm font-bold text-white dark:text-obsidian hover:bg-forest-800 dark:hover:bg-gold-400 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>تحميل نسخة JSON</span>
            </button>

            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
              id="dinati-restore-input"
            />
            <label
              htmlFor="dinati-restore-input"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-forest-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-forest-900 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              <span>استعادة من ملف JSON</span>
            </label>
          </div>

          {restoreMsg && (
            <p
              className={`text-xs font-medium ${
                restoreMsg.ok
                  ? 'text-emerald-700 dark:text-gold-300'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {restoreMsg.text}
            </p>
          )}
        </section>
      </div>

      {/* Restore preview confirmation bar */}
      {restorePreview && (
        <div className="rounded-xl border border-amber-300 dark:border-gold-500/50 bg-amber-50 dark:bg-forest-950 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm">
            <p className="font-bold text-amber-900 dark:text-gold-300">
              معاينة النسخة قبل الاستعادة:
            </p>
            <p className="text-xs text-amber-800 dark:text-slate-300 tabular-nums mt-0.5">
              {restorePreview.customers.length} عميل · {restorePreview.transactions.length} حركة ·{' '}
              {restorePreview.currencies.length} عملة. سيتم تحديث بيانات هذا المتجر الحالية.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={confirmRestore}
              className="rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2 text-xs font-bold text-white dark:text-obsidian cursor-pointer"
            >
              تأكيد الاستعادة
            </button>
            <button
              type="button"
              onClick={() => setRestorePreview(null)}
              className="rounded-lg border border-amber-300 dark:border-forest-700 px-3 py-2 text-xs text-amber-900 dark:text-slate-300 cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Subscription Status & Official Dinati 2.0 Plans ($13 / $35 / $220 / $399) */}
      <section className="rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-forest-800">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6]">
              حالة الاشتراك والباقات الرسمية
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              الدفع يتم خارج التطبيق — يتحقق المالك من التحويل ويفعّل الاشتراك يدوياً.
            </p>
          </div>
          <div className="text-end text-xs space-y-1">
            <p className="font-semibold text-slate-900 dark:text-gold-300">
              {planSpec?.nameAr || 'غير مفعّل'} ·{' '}
              <span className={activeSub ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}>
                {activeSub ? 'نشط' : 'منتهي / ملغى'}
              </span>
            </p>
            <p className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {account.licensePlan === 'lifetime'
                ? 'صلاحية دائمة — لا ينتهي أبداً'
                : account.licenseExpiresAt
                  ? `حتى ${formatDateAr(account.licenseExpiresAt.slice(0, 10))} (${daysLeft} يوم)`
                  : '—'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {LICENSE_PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`rounded-xl border p-4 flex flex-col justify-between gap-4 ${
                plan.recommended
                  ? 'border-gold-500/60 bg-forest-950/5 dark:bg-forest-950'
                  : 'border-slate-200 dark:border-forest-800 bg-slate-50/60 dark:bg-obsidian/60'
              }`}
            >
              <div>
                <p className="font-display text-base font-bold text-slate-900 dark:text-[#f5f1e6]">
                  {plan.nameAr}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-forest-700 dark:text-gold-400">
                  ${plan.priceUsd}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {plan.durationLabelAr} · {plan.subtitleAr}
                </p>
              </div>
              <a
                href={buildWaPlanHref(plan.nameAr, plan.priceUsd)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-forest-700 dark:bg-forest-800 py-2 text-xs font-semibold text-white dark:text-gold-300 hover:bg-forest-800 dark:hover:bg-forest-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>طلب عبر واتساب</span>
              </a>
            </div>
          ))}
        </div>

        {/* Manual License Key Activation (for local/offline mode) */}
        {account.authMode !== 'supabase' && (
          <form onSubmit={handleActivate} className="pt-4 border-t border-slate-200 dark:border-forest-800 space-y-2 max-w-lg">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              تفعيل بمفتاح ترخيص يدوي (الوضع المحلي)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={licenseInput}
                onChange={(e) => setLicenseInput(e.target.value)}
                placeholder="DNT-MO-XXXX-XXXX-XXXX"
                className="flex-1 rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2 text-sm font-bold text-white dark:text-obsidian whitespace-nowrap cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                <span>تفعيل</span>
              </button>
            </div>
            {licenseMsg && (
              <p
                className={`text-xs font-medium ${
                  licenseMsg.ok
                    ? 'text-emerald-700 dark:text-gold-300'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {licenseMsg.text}
              </p>
            )}
          </form>
        )}
      </section>
    </div>
  );
};
