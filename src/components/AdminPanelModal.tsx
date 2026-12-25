import React, {useEffect, useState} from 'react';
import {
  Ban,
  Check,
  Copy,
  KeyRound,
  Lock,
  MessageCircle,
  Plus,
  Settings,
  Shield,
  Store,
  X,
} from 'lucide-react';
import {
  formatDateAr,
  normalizePhoneForWhatsApp,
} from '../lib/format';
import {
  LICENSE_PLANS,
  generateLicenseKey,
  getAccounts,
  getAdminSettings,
  getDaysRemaining,
  getLicenses,
  getPlanSpec,
  saveAccounts,
  saveAdminSettings,
  saveLicenses,
} from '../lib/storage';
import {
  AdminSettings,
  LicensePlanId,
  LicenseRecord,
  StoreAccount,
} from '../types/dinati';

interface AdminPanelModalProps {
  open: boolean;
  onClose: () => void;
  onDataUpdated: () => void;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  open,
  onClose,
  onDataUpdated,
}) => {
  const [authenticated, setAuthenticated] = useState(false);
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginErr, setLoginErr] = useState('');

  const [tab, setTab] = useState<'licenses' | 'stores' | 'settings'>('licenses');
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [accounts, setAccounts] = useState<StoreAccount[]>([]);
  const [settings, setSettings] = useState<AdminSettings>(() => getAdminSettings());

  const [newPlan, setNewPlan] = useState<LicensePlanId>('monthly');
  const [assignStoreId, setAssignStoreId] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (open) {
      setLicenses(getLicenses());
      setAccounts(getAccounts());
      setSettings(getAdminSettings());
      setNotice('');
      setLoginErr('');
    }
  }, [open]);

  if (!open) return null;

  const refreshLists = () => {
    setLicenses(getLicenses());
    setAccounts(getAccounts());
    onDataUpdated();
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const current = getAdminSettings();
    if (
      loginUser.trim() === current.adminUsername &&
      loginPass === current.adminPassword
    ) {
      setAuthenticated(true);
      setLoginErr('');
      refreshLists();
    } else {
      setLoginErr('بيانات الدخول غير صحيحة.');
    }
  };

  const handleGenerateKey = () => {
    const spec = getPlanSpec(newPlan);
    if (!spec) return;
    const key = generateLicenseKey(newPlan);
    const now = new Date();
    const selectedStore = accounts.find((a) => a.id === assignStoreId) || null;
    const expiresAt =
      selectedStore && spec.durationDays !== null
        ? new Date(now.getTime() + spec.durationDays * 86400000).toISOString()
        : null;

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

    const updatedLicenses = [record, ...licenses];
    saveLicenses(updatedLicenses);

    if (selectedStore) {
      const updatedAccounts = accounts.map((a) =>
        a.id === selectedStore.id
          ? {
              ...a,
              licenseKey: record.key,
              licensePlan: record.plan,
              licenseExpiresAt: record.expiresAt,
            }
          : a
      );
      saveAccounts(updatedAccounts);
      setNotice(`تم توليد وتفعيل المفتاح ${key} لمتجر «${selectedStore.storeName}».`);
    } else {
      setNotice(`تم توليد مفتاح ترخيص جديد: ${key}`);
    }

    refreshLists();
  };

  const handleRevoke = (key: string) => {
    const updated = licenses.map((l) =>
      l.key === key ? {...l, status: 'revoked' as const} : l
    );
    saveLicenses(updated);
    refreshLists();
    setNotice(`تم إلغاء المفتاح ${key}.`);
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(text);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      setNotice('تعذر النسخ التلقائي — يمكنك تحديد المفتاح ونسخه يدوياً.');
    }
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    saveAdminSettings({
      ...settings,
      adminUsername: settings.adminUsername.trim() || 'abood2004',
      supportPhone: normalizePhoneForWhatsApp(settings.supportPhone),
    });
    setNotice('تم حفظ إعدادات الإدارة والروابط بنجاح.');
    onDataUpdated();
  };

  const activeCount = licenses.filter((l) => l.status === 'active').length;
  const unusedCount = licenses.filter((l) => l.status === 'unused').length;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden dinati-enter">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              لوحة الإدارة والتراخيص
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
            }}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!authenticated ? (
          <form onSubmit={handleLogin} className="p-6 sm:p-8 max-w-sm mx-auto w-full space-y-4">
            <div className="text-center mb-2">
              <div className="mx-auto mb-3 h-11 w-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                <Lock className="h-5 w-5 text-slate-700 dark:text-slate-300" />
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                أدخل بيانات مسؤول ديناتي للوصول إلى التراخيص وإعدادات النظام.
              </p>
            </div>

            {loginErr && (
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {loginErr}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                اسم المستخدم
              </label>
              <input
                type="text"
                dir="ltr"
                required
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 text-start"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                كلمة المرور
              </label>
              <input
                type="password"
                dir="ltr"
                required
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 text-start"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-slate-900 dark:bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              دخول المسؤول
            </button>
          </form>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Tabs & Summary strip */}
            <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 bg-slate-50 dark:bg-slate-950/60">
              <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => setTab('licenses')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    tab === 'licenses'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>التراخيص ({licenses.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('stores')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    tab === 'stores'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Store className="h-3.5 w-3.5" />
                  <span>المتاجر المسجلة ({accounts.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    tab === 'settings'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>الإعدادات والروابط</span>
                </button>
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                <span>نشطة: {activeCount}</span>
                <span aria-hidden="true">·</span>
                <span>غير مستخدمة: {unusedCount}</span>
              </div>
            </div>

            {notice && (
              <div className="mx-6 mt-4 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3">
                <span>{notice}</span>
                <button
                  type="button"
                  onClick={() => setNotice('')}
                  className="text-emerald-700 dark:text-emerald-300 cursor-pointer"
                  aria-label="إخفاء الإشعار"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {tab === 'licenses' && (
                <>
                  {/* Generator bar */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-5 border-b border-slate-200 dark:border-slate-800 items-end">
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        الباقة المطلوبة
                      </label>
                      <select
                        value={newPlan}
                        onChange={(e) => setNewPlan(e.target.value as LicensePlanId)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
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
                        ربط مباشر بمتجر (اختياري)
                      </label>
                      <select
                        value={assignStoreId}
                        onChange={(e) => setAssignStoreId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                      >
                        <option value="">توليد مفتاح حر (غير مرتبط)</option>
                        {accounts.map((a) => (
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
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 transition-colors cursor-pointer min-h-[38px]"
                      >
                        <Plus className="h-4 w-4" />
                        <span>توليد مفتاح</span>
                      </button>
                    </div>
                  </div>

                  {/* Licenses table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 px-2 text-start font-medium">مفتاح الترخيص</th>
                          <th className="py-2.5 px-2 text-start font-medium">الباقة</th>
                          <th className="py-2.5 px-2 text-start font-medium">الحالة</th>
                          <th className="py-2.5 px-2 text-start font-medium">المتجر</th>
                          <th className="py-2.5 px-2 text-start font-medium">الانتهاء</th>
                          <th className="py-2.5 px-2 text-end font-medium">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {licenses.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-10 text-center text-slate-500">
                              لا توجد مفاتيح تراخيص بعد.
                            </td>
                          </tr>
                        ) : (
                          licenses.map((lic) => {
                            const spec = getPlanSpec(lic.plan);
                            const waMsg = encodeURIComponent(
                              `مرحباً، تم إصدار مفتاح ترخيص تطبيق ديناتي (${spec?.nameAr ?? lic.plan}):\n${lic.key}`
                            );
                            const statusLabel =
                              lic.status === 'active'
                                ? 'مفعّل'
                                : lic.status === 'revoked'
                                  ? 'ملغى'
                                  : 'جاهز للتفعيل';
                            const statusColor =
                              lic.status === 'active'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : lic.status === 'revoked'
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-slate-600 dark:text-slate-300';
                            return (
                              <tr key={lic.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                <td className="py-3 px-2 font-mono text-xs text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                  {lic.key}
                                </td>
                                <td className="py-3 px-2 whitespace-nowrap text-slate-700 dark:text-slate-300">
                                  {spec?.nameAr ?? lic.plan} · ${lic.priceUsd}
                                </td>
                                <td className={`py-3 px-2 whitespace-nowrap font-medium text-xs ${statusColor}`}>
                                  {statusLabel}
                                </td>
                                <td className="py-3 px-2 text-slate-600 dark:text-slate-300">
                                  {lic.assignedStoreName || '—'}
                                </td>
                                <td className="py-3 px-2 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                                  {lic.expiresAt
                                    ? formatDateAr(lic.expiresAt.slice(0, 10))
                                    : lic.plan === 'lifetime'
                                      ? 'دائم'
                                      : '—'}
                                </td>
                                <td className="py-3 px-2 text-end whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(lic.key)}
                                      className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                      title="نسخ المفتاح"
                                    >
                                      {copiedKey === lic.key ? (
                                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                    <a
                                      href={`https://wa.me/?text=${waMsg}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-1.5 rounded-md text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                                      title="إرسال عبر واتساب"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5" />
                                    </a>
                                    {lic.status !== 'revoked' && (
                                      <button
                                        type="button"
                                        onClick={() => handleRevoke(lic.key)}
                                        className="p-1.5 rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                                        title="إلغاء المفتاح"
                                      >
                                        <Ban className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {tab === 'stores' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-2 text-start font-medium">المتجر</th>
                        <th className="py-2.5 px-2 text-start font-medium">اسم المستخدم</th>
                        <th className="py-2.5 px-2 text-start font-medium">الهاتف</th>
                        <th className="py-2.5 px-2 text-start font-medium">الباقة</th>
                        <th className="py-2.5 px-2 text-start font-medium">المفتاح المرتبط</th>
                        <th className="py-2.5 px-2 text-end font-medium">المتبقي</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {accounts.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-slate-500">
                            لا توجد متاجر مسجلة بعد.
                          </td>
                        </tr>
                      ) : (
                        accounts.map((acc) => {
                          const days = getDaysRemaining(acc.licenseExpiresAt);
                          return (
                            <tr key={acc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className="py-3 px-2 font-medium text-slate-900 dark:text-slate-100">
                                {acc.storeName}
                              </td>
                              <td className="py-3 px-2 font-mono text-xs text-slate-600 dark:text-slate-300">
                                {acc.username}
                              </td>
                              <td className="py-3 px-2 font-mono text-xs text-slate-600 dark:text-slate-300" dir="ltr">
                                {acc.phone || '—'}
                              </td>
                              <td className="py-3 px-2 text-slate-700 dark:text-slate-300">
                                {getPlanSpec(acc.licensePlan)?.nameAr ?? 'غير مفعّل'}
                              </td>
                              <td className="py-3 px-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                                {acc.licenseKey || '—'}
                              </td>
                              <td className="py-3 px-2 text-end font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                                {acc.licensePlan === 'lifetime'
                                  ? 'دائم'
                                  : days !== null
                                    ? `${days} يوم`
                                    : '—'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {tab === 'settings' && (
                <form onSubmit={handleSaveSettings} className="max-w-xl space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      رقم واتساب الدعم (`supportPhone` — دولي بدون +)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.supportPhone}
                      onChange={(e) => setSettings({...settings, supportPhone: e.target.value})}
                      placeholder="963944123456"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 text-start"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      رابط تحميل Android APK المباشر
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={settings.androidApkUrl}
                      onChange={(e) => setSettings({...settings, androidApkUrl: e.target.value})}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 text-start"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      رابط تحميل Windows EXE المباشر
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={settings.windowsExeUrl}
                      onChange={(e) => setSettings({...settings, windowsExeUrl: e.target.value})}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 text-start"
                    />
                  </div>
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        اسم مستخدم لوحة الإدارة
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={settings.adminUsername}
                        onChange={(e) => setSettings({...settings, adminUsername: e.target.value})}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 text-start"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        كلمة مرور لوحة الإدارة
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={settings.adminPassword}
                        onChange={(e) => setSettings({...settings, adminPassword: e.target.value})}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 text-start"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
                  >
                    حفظ الإعدادات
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
