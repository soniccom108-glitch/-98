import React, {useCallback, useEffect, useState} from 'react';
import {
  Ban,
  Check,
  Copy,
  History,
  KeyRound,
  Lock,
  MessageCircle,
  Plus,
  ScrollText,
  Search,
  Settings,
  Shield,
  Store,
  X,
} from 'lucide-react';
import {
  activateAdminSubscription,
  cancelAdminSubscription,
  fetchAdminAccounts,
  fetchAdminActivityLogs,
  fetchAdminSubscriptionHistory,
  issueAdminRecoveryCode,
  updateAdminSupportPhone,
} from '../lib/admin';
import { canUseCloudApi } from '../lib/api';
import {hashSecret, verifySecret} from '../lib/crypto';
import {formatDateAr, normalizePhoneForWhatsApp} from '../lib/format';
import {
  LICENSE_PLANS,
  appendLocalAdminLog,
  calculateSubscriptionExpiry,
  generateLicenseKey,
  getAccounts,
  getAdminSettings,
  getDaysRemaining,
  getLicenses,
  getLocalAdminLogs,
  getPlanSpec,
  saveAccounts,
  saveAdminSettings,
  saveLicenses,
} from '../lib/storage';
import {
  AdminAccountRow,
  AdminActivityEntry,
  AdminSettings,
  AdminSubscriptionHistoryRow,
  LicensePlanId,
  LicenseRecord,
  StoreAccount,
} from '../types/dinati';

interface AdminPanelModalProps {
  open: boolean;
  onClose: () => void;
  onDataUpdated: () => void;
  currentAccount?: StoreAccount | null;
}

type AdminTab = 'stores' | 'licenses' | 'history' | 'logs' | 'settings';

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  open,
  onClose,
  onDataUpdated,
  currentAccount,
}) => {
  const isCloudOwner = Boolean(
    canUseCloudApi() && currentAccount?.authMode === 'cloud'
  );

  const [localAuth, setLocalAuth] = useState(false);
  const [passInput, setPassInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');
  const [loginErr, setLoginErr] = useState('');

  const [tab, setTab] = useState<AdminTab>('stores');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ok: boolean; text: string} | null>(null);

  // Cloud state
  const [cloudAccounts, setCloudAccounts] = useState<AdminAccountRow[]>([]);
  const [cloudHistory, setCloudHistory] = useState<AdminSubscriptionHistoryRow[]>([]);
  const [cloudLogs, setCloudLogs] = useState<AdminActivityEntry[]>([]);

  // Local state
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [localAccounts, setLocalAccounts] = useState<StoreAccount[]>([]);
  const [localLogs, setLocalLogs] = useState<AdminActivityEntry[]>([]);
  const [settings, setSettings] = useState<AdminSettings>(() => getAdminSettings());

  const [newPlan, setNewPlan] = useState<Exclude<LicensePlanId, 'trial'>>('monthly');
  const [assignStoreId, setAssignStoreId] = useState('');
  const [activationNote, setActivationNote] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [issuedRecovery, setIssuedRecovery] = useState<{
    code: string;
    storeName: string;
    email: string;
  } | null>(null);

  const needsFirstRunClaim = !isCloudOwner && !settings.ownerPassHash;
  const authorized = isCloudOwner ? currentAccount?.role === 'owner' : localAuth;

  const loadLocalData = useCallback(() => {
    setLicenses(getLicenses());
    setLocalAccounts(getAccounts());
    setLocalLogs(getLocalAdminLogs());
    setSettings(getAdminSettings());
  }, []);

  const loadCloudData = useCallback(async () => {
    if (!isCloudOwner || currentAccount?.role !== 'owner') return;
    setBusy(true);
    setNotice(null);
    const [accRes, histRes, logsRes] = await Promise.all([
      fetchAdminAccounts(search),
      fetchAdminSubscriptionHistory(),
      fetchAdminActivityLogs(100),
    ]);
    setBusy(false);
    if (!accRes.ok) {
      setNotice({ok: false, text: accRes.error || 'تعذر تحميل الحسابات.'});
    } else {
      setCloudAccounts(accRes.rows);
    }
    if (histRes.ok) setCloudHistory(histRes.rows);
    if (logsRes.ok) setCloudLogs(logsRes.rows);
  }, [isCloudOwner, currentAccount?.role, search]);

  useEffect(() => {
    if (!open) return;
    setLoginErr('');
    setNotice(null);
    loadLocalData();
    if (isCloudOwner && currentAccount?.role === 'owner') {
      void loadCloudData();
    }
  }, [open, isCloudOwner, currentAccount?.role, loadLocalData, loadCloudData]);

  if (!open) return null;

  const handleFirstRunClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr('');
    if (passInput.length < 8) {
      setLoginErr('يجب أن تتكون كلمة مرور المالك من 8 أحرف على الأقل.');
      return;
    }
    if (passInput !== confirmPassInput) {
      setLoginErr('كلمتا المرور غير متطابقتين.');
      return;
    }
    const ownerPassHash = await hashSecret(passInput);
    const next = {...getAdminSettings(), ownerPassHash};
    saveAdminSettings(next);
    setSettings(next);
    setLocalAuth(true);
    setPassInput('');
    setConfirmPassInput('');
    appendLocalAdminLog({
      actorEmail: 'local_owner',
      targetStoreName: 'النظام',
      action: 'owner_passcode_initialized',
      details: {},
    });
    loadLocalData();
  };

  const handleLocalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr('');
    const current = getAdminSettings();
    const ok = await verifySecret(passInput, current.ownerPassHash);
    if (!ok) {
      setLoginErr('كلمة مرور المالك غير صحيحة.');
      return;
    }
    setLocalAuth(true);
    setPassInput('');
    loadLocalData();
  };

  const handleCloudActivate = async (userId: string, storeName: string) => {
    setBusy(true);
    const res = await activateAdminSubscription(userId, newPlan, activationNote);
    setBusy(false);
    if (!res.ok) {
      setNotice({ok: false, text: res.error || 'تعذر تفعيل الاشتراك.'});
      return;
    }
    const planLabel = getPlanSpec(newPlan)?.nameAr || newPlan;
    setNotice({ok: true, text: `تم تفعيل باقة «${planLabel}» لمتجر «${storeName}».`});
    setActivationNote('');
    await loadCloudData();
    onDataUpdated();
  };

  const handleCloudCancel = async (subId: string, storeName: string) => {
    setBusy(true);
    const res = await cancelAdminSubscription(subId, 'إلغاء يدوي من مركز المالك');
    setBusy(false);
    if (!res.ok) {
      setNotice({ok: false, text: res.error || 'تعذر إلغاء الاشتراك.'});
      return;
    }
    setNotice({ok: true, text: `تم إلغاء الاشتراك النشط لمتجر «${storeName}».`});
    await loadCloudData();
    onDataUpdated();
  };

  const handleIssueRecovery = async (userId: string, storeName: string, email: string) => {
    setBusy(true);
    setNotice(null);
    setIssuedRecovery(null);
    const res = await issueAdminRecoveryCode(userId);
    setBusy(false);
    if (!res.ok || !res.recoveryCode) {
      setNotice({ok: false, text: res.error || 'تعذر إصدار رمز استعادة لهذا الحساب.'});
      return;
    }
    setIssuedRecovery({
      code: res.recoveryCode,
      storeName: res.storeName || storeName,
      email: res.email || email,
    });
    await loadCloudData();
  };

  const handleLocalActivateDirect = (storeId: string) => {
    const spec = getPlanSpec(newPlan);
    if (!spec) return;
    const now = new Date();
    const expiresAt = calculateSubscriptionExpiry(newPlan, now);
    const key = generateLicenseKey(newPlan);
    const accounts = getAccounts();
    const target = accounts.find((a) => a.id === storeId);
    if (!target) return;

    const record: LicenseRecord = {
      key,
      plan: newPlan,
      priceUsd: spec.priceUsd,
      durationDays: spec.durationDays,
      status: 'active',
      assignedStoreId: target.id,
      assignedStoreName: target.storeName,
      createdAt: now.toISOString(),
      activatedAt: now.toISOString(),
      expiresAt,
    };
    saveLicenses([record, ...getLicenses()]);
    saveAccounts(
      accounts.map((a) =>
        a.id === target.id
          ? {
              ...a,
              licenseKey: key,
              licensePlan: newPlan,
              licenseStatus: 'active',
              licenseExpiresAt: expiresAt,
              updatedAt: now.toISOString(),
            }
          : a
      )
    );
    appendLocalAdminLog({
      actorEmail: 'local_owner',
      targetStoreName: target.storeName,
      action: 'subscription_activated',
      details: {plan: newPlan, priceUsd: spec.priceUsd, key},
    });
    setNotice({
      ok: true,
      text: `تم تفعيل باقة «${spec.nameAr}» ($${spec.priceUsd}) لمتجر «${target.storeName}».`,
    });
    loadLocalData();
    onDataUpdated();
  };

  const handleLocalCancelStore = (storeId: string) => {
    const accounts = getAccounts();
    const target = accounts.find((a) => a.id === storeId);
    if (!target) return;
    saveAccounts(
      accounts.map((a) =>
        a.id === target.id ? {...a, licenseStatus: 'cancelled', updatedAt: new Date().toISOString()} : a
      )
    );
    appendLocalAdminLog({
      actorEmail: 'local_owner',
      targetStoreName: target.storeName,
      action: 'subscription_cancelled',
      details: {key: target.licenseKey},
    });
    setNotice({ok: true, text: `تم إلغاء اشتراك متجر «${target.storeName}».`});
    loadLocalData();
    onDataUpdated();
  };

  const handleGenerateKey = () => {
    const spec = getPlanSpec(newPlan);
    if (!spec) return;
    const key = generateLicenseKey(newPlan);
    const now = new Date();
    const selectedStore = localAccounts.find((a) => a.id === assignStoreId) || null;
    const expiresAt = selectedStore ? calculateSubscriptionExpiry(newPlan, now) : null;

    const record: LicenseRecord = {
      key,
      plan: newPlan,
      priceUsd: spec.priceUsd,
      durationDays: spec.durationDays,
      status: selectedStore ? 'active' : 'unused',
      assignedStoreId: selectedStore ? selectedStore.id : null,
      assignedStoreName: selectedStore ? selectedStore.storeName : null,
      createdAt: now.toISOString(),
      activatedAt: selectedStore ? now.toISOString() : null,
      expiresAt,
    };
    saveLicenses([record, ...licenses]);

    if (selectedStore) {
      saveAccounts(
        localAccounts.map((a) =>
          a.id === selectedStore.id
            ? {
                ...a,
                licenseKey: key,
                licensePlan: newPlan,
                licenseStatus: 'active',
                licenseExpiresAt: expiresAt,
                updatedAt: now.toISOString(),
              }
            : a
        )
      );
    }

    appendLocalAdminLog({
      actorEmail: 'local_owner',
      targetStoreName: selectedStore?.storeName || 'مفتاح حر',
      action: 'license_generated',
      details: {plan: newPlan, priceUsd: spec.priceUsd, key},
    });
    setNotice({ok: true, text: `تم توليد مفتاح ${spec.nameAr} ($${spec.priceUsd}): ${key}`});
    loadLocalData();
    onDataUpdated();
  };

  const handleRevokeKey = (key: string) => {
    saveLicenses(licenses.map((l) => (l.key === key ? {...l, status: 'revoked'} : l)));
    appendLocalAdminLog({
      actorEmail: 'local_owner',
      targetStoreName: 'ترخيص',
      action: 'license_revoked',
      details: {key},
    });
    setNotice({ok: true, text: `تم إلغاء المفتاح ${key}.`});
    loadLocalData();
    onDataUpdated();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = normalizePhoneForWhatsApp(settings.supportPhone);
    if (isCloudOwner) {
      setBusy(true);
      const res = await updateAdminSupportPhone(cleanPhone);
      setBusy(false);
      if (!res.ok) {
        setNotice({ok: false, text: res.error || 'تعذر حفظ رقم التواصل.'});
        return;
      }
      await loadCloudData();
    }
    saveAdminSettings({...settings, supportPhone: cleanPhone});
    setNotice({ok: true, text: 'تم حفظ رقم تواصل الإدارة وإعدادات النظام بنجاح.'});
    onDataUpdated();
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(text);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      setNotice({ok: false, text: 'تعذر النسخ التلقائي — حدد النص وانسخه يدوياً.'});
    }
  };

  const filteredLocalAccounts = localAccounts.filter((a) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      a.storeName.toLowerCase().includes(q) ||
      a.username.toLowerCase().includes(q) ||
      (a.phone || '').includes(q) ||
      (a.email || '').toLowerCase().includes(q)
    );
  });

  const displayedLogs = isCloudOwner ? cloudLogs : localLogs;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 dark:border-gold-500/30 bg-white dark:bg-charcoal shadow-2xl overflow-hidden dinati-enter">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-forest-800 bg-slate-50 dark:bg-forest-950">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-gold-600 dark:text-gold-400" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6]">
                مركز إدارة المالك (Owner Admin Center)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isCloudOwner
                  ? 'صلاحيات إدارة محمية ومحقّقة على الخادم'
                  : 'الوضع المحلي — سجّل الدخول بحساب المالك السحابي لإدارة جميع الحسابات'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-forest-900 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cloud non-owner hard rejection */}
        {isCloudOwner && currentAccount?.role !== 'owner' ? (
          <div className="p-10 text-center space-y-3 max-w-md mx-auto">
            <div className="mx-auto h-12 w-12 rounded-full bg-red-500/10 flex items-center justify-center">
              <Lock className="h-6 w-6 text-red-500" />
            </div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6]">
              وصول مرفوض — صلاحية المالك فقط
            </h3>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              يتم التحقق من صلاحيات الإدارة على الخادم. حسابك الحالي مسجل بدور تاجر ولا يملك
              صلاحية الوصول إلى هذه اللوحة.
            </p>
          </div>
        ) : !authorized ? (
          <form
            onSubmit={(e) =>
              void (needsFirstRunClaim ? handleFirstRunClaim(e) : handleLocalLogin(e))
            }
            className="p-6 sm:p-8 max-w-sm mx-auto w-full space-y-4"
          >
            <div className="text-center mb-2">
              <div className="mx-auto mb-3 h-11 w-11 rounded-full bg-forest-900/10 dark:bg-forest-900 flex items-center justify-center">
                <Lock className="h-5 w-5 text-forest-700 dark:text-gold-400" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-[#f5f1e6]">
                {needsFirstRunClaim ? 'تعيين كلمة مرور المالك (أول تشغيل)' : 'تسجيل دخول المالك'}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {needsFirstRunClaim
                  ? 'لا توجد كلمات مرور مضمّنة في الكود. اختر كلمة مرور قوية لإدارة هذا الجهاز محلياً (تُحفظ مشفرة بـ SHA-256).'
                  : 'أدخل كلمة مرور المالك المحلية للمتابعة.'}
              </p>
            </div>

            {loginErr && (
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {loginErr}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {needsFirstRunClaim ? 'كلمة مرور المالك الجديدة (8 أحرف فأكثر)' : 'كلمة مرور المالك'}
              </label>
              <input
                type="password"
                dir="ltr"
                required
                minLength={needsFirstRunClaim ? 8 : 1}
                value={passInput}
                onChange={(e) => setPassInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
              />
            </div>

            {needsFirstRunClaim && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  تأكيد كلمة المرور
                </label>
                <input
                  type="password"
                  dir="ltr"
                  required
                  minLength={8}
                  value={confirmPassInput}
                  onChange={(e) => setConfirmPassInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
                />
              </div>
            )}

            <button
              type="submit"
              className="w-full rounded-lg bg-forest-700 dark:bg-gold-500 py-2.5 text-sm font-bold text-white dark:text-obsidian hover:bg-forest-800 dark:hover:bg-gold-400 cursor-pointer"
            >
              {needsFirstRunClaim ? 'حفظ والدخول' : 'دخول المالك'}
            </button>
          </form>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Navigation Tabs */}
            <div className="px-6 py-3 border-b border-slate-200 dark:border-forest-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-obsidian/70">
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-forest-950 p-1">
                {(
                  [
                    {id: 'stores', label: 'الحسابات', icon: Store},
                    ...(isCloudOwner
                      ? []
                      : [{id: 'licenses' as AdminTab, label: 'المفاتيح', icon: KeyRound}]),
                    {id: 'history', label: 'سجل الاشتراكات', icon: History},
                    {id: 'logs', label: 'سجل النشاط', icon: ScrollText},
                    {id: 'settings', label: 'التواصل والإعدادات', icon: Settings},
                  ] as {id: AdminTab; label: string; icon: React.ComponentType<{className?: string}>}[]
                ).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        tab === t.id
                          ? 'bg-white dark:bg-forest-800 text-slate-900 dark:text-gold-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="text-xs font-mono text-gold-600 dark:text-gold-400 tabular-nums">
                $13 · $35 · $220 · $399
              </div>
            </div>

            {notice && (
              <div
                className={`mx-6 mt-4 rounded-lg border px-3.5 py-2 text-xs flex items-center justify-between gap-3 ${
                  notice.ok
                    ? 'border-emerald-200 dark:border-gold-500/40 bg-emerald-50 dark:bg-forest-950 text-emerald-800 dark:text-gold-300'
                    : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                }`}
              >
                <span>{notice.text}</span>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="cursor-pointer"
                  aria-label="إغلاق التنبيه"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {issuedRecovery && (
              <div className="mx-6 mt-4 rounded-xl border border-amber-300 dark:border-gold-500/50 bg-amber-50 dark:bg-forest-950 px-4 py-3 text-xs space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-amber-900 dark:text-gold-300">
                      تم إصدار رمز استعادة لمرة واحدة لمتجر «{issuedRecovery.storeName}» ({issuedRecovery.email})
                    </p>
                    <p className="mt-0.5 text-amber-800 dark:text-slate-300">
                      يظهر هذا الرمز مرة واحدة فقط — أرسله لصاحب المتجر ليتمكن من تعيين كلمة مرور جديدة، وسيُلغى أي رمز سابق.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIssuedRecovery(null)}
                    className="cursor-pointer text-amber-800 dark:text-slate-400"
                    aria-label="إغلاق"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <code
                    dir="ltr"
                    className="rounded-lg border border-amber-300 dark:border-gold-500/40 bg-white dark:bg-obsidian px-3 py-1.5 font-mono text-sm font-bold tracking-wider text-slate-900 dark:text-gold-300 select-all"
                  >
                    {issuedRecovery.code}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopy(issuedRecovery.code)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-gold-500/40 px-3 py-1.5 font-medium text-amber-900 dark:text-gold-300 hover:bg-amber-100 dark:hover:bg-forest-900 cursor-pointer"
                  >
                    {copiedKey === issuedRecovery.code ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === issuedRecovery.code ? 'تم النسخ' : 'نسخ الرمز'}</span>
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `رمز استعادة حساب متجر «${issuedRecovery.storeName}» (${issuedRecovery.email}) في تطبيق ديناتي 2.0:\n${issuedRecovery.code}\nاستخدمه لتعيين كلمة مرور جديدة، ثم احتفظ بالرمز الجديد بأمان.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-forest-700 dark:bg-forest-800 px-3 py-1.5 font-medium text-white dark:text-gold-300 hover:bg-forest-800"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>إرسال عبر واتساب</span>
                  </a>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Accounts & manual subscription activation */}
              {tab === 'stores' && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pb-4 border-b border-slate-200 dark:border-forest-800">
                    <div className="md:col-span-5 relative">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        بحث في الحسابات
                      </label>
                      <Search className="h-4 w-4 text-slate-400 absolute right-3 bottom-2.5 pointer-events-none" />
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="اسم المتجر أو البريد أو الهاتف..."
                        className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian pr-9 pl-3 py-2 text-sm text-slate-900 dark:text-[#f5f1e6]"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        الباقة المراد تفعيلها يدوياً
                      </label>
                      <select
                        value={newPlan}
                        onChange={(e) =>
                          setNewPlan(e.target.value as Exclude<LicensePlanId, 'trial'>)
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm text-slate-900 dark:text-[#f5f1e6]"
                      >
                        {LICENSE_PLANS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nameAr} — ${p.priceUsd} ({p.durationLabelAr})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      {isCloudOwner ? (
                        <button
                          type="button"
                          onClick={() => void loadCloudData()}
                          disabled={busy}
                          className="w-full rounded-lg bg-forest-700 dark:bg-forest-800 py-2 text-sm font-medium text-white dark:text-gold-300 hover:bg-forest-800 cursor-pointer"
                        >
                          {busy ? 'جاري التحديث...' : 'تحديث القائمة'}
                        </button>
                      ) : (
                        <input
                          type="text"
                          value={activationNote}
                          onChange={(e) => setActivationNote(e.target.value)}
                          placeholder="ملاحظة الدفع (اختياري)"
                          className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm text-slate-900 dark:text-[#f5f1e6]"
                        />
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-forest-800 text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 px-2 text-start font-medium">المتجر</th>
                          <th className="py-2.5 px-2 text-start font-medium">المعرّف / البريد</th>
                          <th className="py-2.5 px-2 text-start font-medium">الباقة</th>
                          <th className="py-2.5 px-2 text-start font-medium">الانتهاء</th>
                          <th className="py-2.5 px-2 text-end font-medium">إدارة الاشتراك</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-forest-900">
                        {isCloudOwner
                          ? cloudAccounts.map((acc) => {
                              const days = getDaysRemaining(acc.activeExpiresAt, acc.activePlan);
                              return (
                                <tr key={acc.id}>
                                  <td className="py-3 px-2 font-medium text-slate-900 dark:text-[#f5f1e6]">
                                    {acc.storeName}
                                    {acc.role === 'owner' && (
                                      <span className="mr-2 text-[10px] text-gold-500">مالك</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                                    {acc.email}
                                  </td>
                                  <td className="py-3 px-2 text-xs">
                                    {getPlanSpec(acc.activePlan)?.nameAr || '—'} ·{' '}
                                    {acc.activeStatus === 'cancelled' ? 'ملغى' : 'نشط'}
                                  </td>
                                  <td className="py-3 px-2 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                                    {acc.activePlan === 'lifetime'
                                      ? 'لا ينتهي'
                                      : days !== null
                                        ? `${days} يوم`
                                        : '—'}
                                  </td>
                                  <td className="py-3 px-2 text-end whitespace-nowrap space-x-1 space-x-reverse">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleCloudActivate(acc.id, acc.storeName)}
                                      className="rounded-md bg-forest-700 dark:bg-gold-500 px-2.5 py-1 text-xs font-semibold text-white dark:text-obsidian cursor-pointer"
                                    >
                                      تفعيل الباقة
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        void handleIssueRecovery(acc.id, acc.storeName, acc.email)
                                      }
                                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-gold-500/40 px-2.5 py-1 text-xs text-slate-700 dark:text-gold-300 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
                                      title="إصدار رمز استعادة لمرة واحدة"
                                    >
                                      <KeyRound className="h-3 w-3" />
                                      <span>رمز استعادة</span>
                                    </button>
                                    {acc.activeSubscriptionId && acc.activeStatus === 'active' && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          void handleCloudCancel(
                                            acc.activeSubscriptionId!,
                                            acc.storeName
                                          )
                                        }
                                        className="rounded-md border border-red-300 dark:border-red-900 px-2.5 py-1 text-xs text-red-600 dark:text-red-400 cursor-pointer"
                                      >
                                        إلغاء
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          : filteredLocalAccounts.map((acc) => {
                              const days = getDaysRemaining(acc.licenseExpiresAt, acc.licensePlan);
                              return (
                                <tr key={acc.id}>
                                  <td className="py-3 px-2 font-medium text-slate-900 dark:text-[#f5f1e6]">
                                    {acc.storeName}
                                  </td>
                                  <td className="py-3 px-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                                    {acc.email || acc.username}
                                  </td>
                                  <td className="py-3 px-2 text-xs">
                                    {getPlanSpec(acc.licensePlan)?.nameAr || '—'} ·{' '}
                                    {acc.licenseStatus === 'cancelled' ? 'ملغى' : 'نشط'}
                                  </td>
                                  <td className="py-3 px-2 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                                    {acc.licensePlan === 'lifetime'
                                      ? 'لا ينتهي'
                                      : days !== null
                                        ? `${days} يوم`
                                        : '—'}
                                  </td>
                                  <td className="py-3 px-2 text-end whitespace-nowrap space-x-1 space-x-reverse">
                                    <button
                                      type="button"
                                      onClick={() => handleLocalActivateDirect(acc.id)}
                                      className="rounded-md bg-forest-700 dark:bg-gold-500 px-2.5 py-1 text-xs font-semibold text-white dark:text-obsidian cursor-pointer"
                                    >
                                      تفعيل الباقة
                                    </button>
                                    {acc.licenseStatus !== 'cancelled' && (
                                      <button
                                        type="button"
                                        onClick={() => handleLocalCancelStore(acc.id)}
                                        className="rounded-md border border-red-300 dark:border-red-900 px-2.5 py-1 text-xs text-red-600 dark:text-red-400 cursor-pointer"
                                      >
                                        إلغاء
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* Local License Keys */}
              {tab === 'licenses' && !isCloudOwner && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-4 border-b border-slate-200 dark:border-forest-800 items-end">
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        الباقة
                      </label>
                      <select
                        value={newPlan}
                        onChange={(e) =>
                          setNewPlan(e.target.value as Exclude<LicensePlanId, 'trial'>)
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm text-slate-900 dark:text-[#f5f1e6]"
                      >
                        {LICENSE_PLANS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nameAr} — ${p.priceUsd} ({p.durationLabelAr})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-5">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        ربط بمتجر (اختياري)
                      </label>
                      <select
                        value={assignStoreId}
                        onChange={(e) => setAssignStoreId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm text-slate-900 dark:text-[#f5f1e6]"
                      >
                        <option value="">مفتاح حر غير مرتبط</option>
                        {localAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.storeName} ({a.username})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <button
                        type="button"
                        onClick={handleGenerateKey}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2 text-sm font-bold text-white dark:text-obsidian cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>توليد مفتاح</span>
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-forest-800 text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 px-2 text-start font-medium">المفتاح</th>
                          <th className="py-2.5 px-2 text-start font-medium">الباقة</th>
                          <th className="py-2.5 px-2 text-start font-medium">المتجر</th>
                          <th className="py-2.5 px-2 text-start font-medium">الحالة</th>
                          <th className="py-2.5 px-2 text-end font-medium">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-forest-900">
                        {licenses.map((lic) => {
                          const spec = getPlanSpec(lic.plan);
                          const waMsg = encodeURIComponent(
                            `تم إصدار مفتاح ترخيص ديناتي (${spec?.nameAr ?? lic.plan}):\n${lic.key}`
                          );
                          return (
                            <tr key={lic.key}>
                              <td className="py-2.5 px-2 font-mono text-xs text-slate-900 dark:text-[#f5f1e6]">
                                {lic.key}
                              </td>
                              <td className="py-2.5 px-2 text-xs">
                                {spec?.nameAr ?? lic.plan} · ${lic.priceUsd}
                              </td>
                              <td className="py-2.5 px-2 text-xs text-slate-500">
                                {lic.assignedStoreName || '—'}
                              </td>
                              <td className="py-2.5 px-2 text-xs">
                                {lic.status === 'active'
                                  ? 'نشط'
                                  : lic.status === 'revoked'
                                    ? 'ملغى'
                                    : 'جاهز'}
                              </td>
                              <td className="py-2.5 px-2 text-end whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleCopy(lic.key)}
                                    className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
                                  >
                                    {copiedKey === lic.key ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <a
                                    href={`https://wa.me/?text=${waMsg}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-1.5 rounded-md text-emerald-600 dark:text-gold-400 hover:bg-slate-100 dark:hover:bg-forest-900"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" />
                                  </a>
                                  {lic.status !== 'revoked' && (
                                    <button
                                      type="button"
                                      onClick={() => handleRevokeKey(lic.key)}
                                      className="p-1.5 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                                    >
                                      <Ban className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* Subscription History */}
              {tab === 'history' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-forest-800 text-xs text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-2 text-start font-medium">المتجر</th>
                        <th className="py-2.5 px-2 text-start font-medium">الباقة</th>
                        <th className="py-2.5 px-2 text-start font-medium">السعر</th>
                        <th className="py-2.5 px-2 text-start font-medium">الحالة</th>
                        <th className="py-2.5 px-2 text-start font-medium">الانتهاء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-forest-900">
                      {isCloudOwner
                        ? cloudHistory.map((h) => (
                            <tr key={h.id}>
                              <td className="py-2.5 px-2 text-xs">{h.storeName || h.email}</td>
                              <td className="py-2.5 px-2 text-xs">
                                {getPlanSpec(h.plan)?.nameAr || h.plan}
                              </td>
                              <td className="py-2.5 px-2 font-mono text-xs">${h.priceUsd}</td>
                              <td className="py-2.5 px-2 text-xs">{h.status}</td>
                              <td className="py-2.5 px-2 font-mono text-xs tabular-nums">
                                {h.plan === 'lifetime'
                                  ? 'لا ينتهي'
                                  : h.expiresAt
                                    ? formatDateAr(h.expiresAt.slice(0, 10))
                                    : '—'}
                              </td>
                            </tr>
                          ))
                        : licenses.map((l) => (
                            <tr key={l.key}>
                              <td className="py-2.5 px-2 text-xs">{l.assignedStoreName || '—'}</td>
                              <td className="py-2.5 px-2 text-xs">
                                {getPlanSpec(l.plan)?.nameAr || l.plan}
                              </td>
                              <td className="py-2.5 px-2 font-mono text-xs">${l.priceUsd}</td>
                              <td className="py-2.5 px-2 text-xs">{l.status}</td>
                              <td className="py-2.5 px-2 font-mono text-xs tabular-nums">
                                {l.plan === 'lifetime'
                                  ? 'لا ينتهي'
                                  : l.expiresAt
                                    ? formatDateAr(l.expiresAt.slice(0, 10))
                                    : '—'}
                              </td>
                            </tr>
                          ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Activity Logs */}
              {tab === 'logs' && (
                <div className="space-y-2">
                  {displayedLogs.length === 0 ? (
                    <p className="text-center py-8 text-sm text-slate-500">لا توجد أحداث مسجلة بعد.</p>
                  ) : (
                    displayedLogs.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-lg border border-slate-200 dark:border-forest-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-gold-300">
                            {log.action}
                          </span>
                          <span className="mx-2 text-slate-400">·</span>
                          <span className="text-slate-600 dark:text-slate-300">
                            {log.targetStoreName || 'النظام'}
                          </span>
                        </div>
                        <span className="font-mono text-slate-400 tabular-nums">
                          {formatDateAr(log.createdAt.slice(0, 10))} {log.createdAt.slice(11, 16)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Settings */}
              {tab === 'settings' && (
                <form onSubmit={(e) => void handleSaveSettings(e)} className="max-w-lg space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      رقم واتساب الإدارة والتفعيل اليدوي (صيغة دولية بدون +)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.supportPhone}
                      onChange={(e) => setSettings({...settings, supportPhone: e.target.value})}
                      placeholder="963944123456"
                      className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-forest-700 dark:bg-gold-500 px-5 py-2.5 text-sm font-bold text-white dark:text-obsidian cursor-pointer"
                  >
                    حفظ رقم التواصل
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
