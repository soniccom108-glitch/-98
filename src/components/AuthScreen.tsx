import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Cloud,
  CloudOff,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Moon,
  Server,
  ShieldCheck,
  Store,
  Sun,
  UserPlus,
} from 'lucide-react';
import {
  canUseCloudApi,
  fetchMeAccount,
  getApiBaseUrl,
  isNativeRuntime,
  loginWithServerEmail,
  registerWithServerEmail,
  resetPasswordWithRecoveryCode,
  saveApiBaseUrl,
} from '../lib/api';
import {
  formatFirebaseError,
  isEmbeddedWebView,
  isFirebaseConfigured,
  signInWithGoogle,
} from '../lib/firebase';
import {
  authenticateLocalStore,
  createStoreAccount,
  getAccounts,
  getAdminSettings,
  saveAdminSettings,
  setActiveStoreId,
} from '../lib/storage';
import { StoreAccount } from '../types/dinati';
import { DinatiLogo } from './DinatiLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  onAuthenticated: (account: StoreAccount) => void;
  onOpenAdmin: () => void;
  onToggleTheme: () => void;
  isDark: boolean;
  initialError?: string;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  onOpenAdmin,
  onToggleTheme,
  isDark,
  initialError,
}) => {
  const existingAccounts = getAccounts();
  const cloudAvailable = canUseCloudApi();
  const inEmbeddedWebView = isEmbeddedWebView();

  const [mode, setMode] = useState<'register' | 'login' | 'reset'>(
    existingAccounts.length > 0 || cloudAvailable ? 'login' : 'register'
  );
  const [storeName, setStoreName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError || '');
  const [infoMsg, setInfoMsg] = useState('');

  React.useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  // One-time recovery code interstitial shown after direct email registration or password reset
  const [pendingRecovery, setPendingRecovery] = useState<{
    account: StoreAccount;
    code: string;
    isReset?: boolean;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Optional server URL configuration for standalone Android / Windows builds
  const [showServerConfig, setShowServerConfig] = useState(isNativeRuntime() && !getApiBaseUrl());
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBaseUrl());
  const [serverUrlMsg, setServerUrlMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const finalizeCloudLogin = (account: StoreAccount, supportPhone: string, recoveryCode?: string) => {
    if (supportPhone) {
      saveAdminSettings({ ...getAdminSettings(), supportPhone });
    }
    setActiveStoreId(account.id);
    if (recoveryCode) {
      setPendingRecovery({ account, code: recoveryCode });
      return;
    }
    onAuthenticated(account);
  };

  const handleGoogleLogin = async () => {
    setError('');
    setInfoMsg('');
    if (!canUseCloudApi()) {
      setError('أضف رابط الخادم السحابي أولاً من إعدادات الاتصال بالأسفل.');
      setShowServerConfig(true);
      return;
    }
    setBusy(true);
    try {
      const flow = await signInWithGoogle();
      if (flow === 'redirect') {
        setInfoMsg('جاري تحويلك لإكمال تسجيل الدخول بحساب Google...');
        return;
      }
      const { account, supportPhone } = await fetchMeAccount();
      finalizeCloudLogin(account, supportPhone);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent, seedSampleData = false) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setBusy(true);

    try {
      if (!seedSampleData && canUseCloudApi()) {
        if (!storeName.trim() || !identifier.includes('@') || password.length < 6) {
          setError('أدخل اسم المتجر وبريداً إلكترونياً صالحاً وكلمة مرور من 6 أحرف على الأقل.');
          return;
        }
        const res = await registerWithServerEmail({
          email: identifier.trim().toLowerCase(),
          password,
          storeName: storeName.trim(),
          ownerName: ownerName.trim(),
          phone: phone.trim(),
        });
        finalizeCloudLogin(res.account, res.supportPhone, res.recoveryCode);
        return;
      }

      const result = await createStoreAccount({
        storeName: storeName || (seedSampleData ? 'متجر البركة التجريبي' : ''),
        ownerName: ownerName || (seedSampleData ? 'صاحب المتجر' : ''),
        phone: phone || (seedSampleData ? '963944000111' : ''),
        username: identifier || (seedSampleData ? `demo${Date.now().toString().slice(-4)}` : ''),
        email: identifier.includes('@') ? identifier.trim() : undefined,
        password: password || (seedSampleData ? '123456' : ''),
        seedSampleData,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      onAuthenticated(result.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الحساب حالياً.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setBusy(true);

    try {
      if (canUseCloudApi() && identifier.includes('@')) {
        const res = await loginWithServerEmail(identifier, password);
        finalizeCloudLogin(res.account, res.supportPhone);
        return;
      }

      // Allow offline local accounts to sign in using username without internet.
      const res = await authenticateLocalStore(identifier, password);
      if (res.error || !res.account) {
        if (canUseCloudApi() && !identifier.includes('@')) {
          setError('أدخل البريد الإلكتروني لحسابك السحابي، أو استخدم زر الدخول عبر Google.');
        } else {
          setError(res.error || 'بيانات الدخول غير صحيحة.');
        }
        return;
      }
      onAuthenticated(res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول حالياً.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    if (!canUseCloudApi()) {
      setError('أضف رابط الخادم السحابي أولاً لاستعادة الحساب.');
      return;
    }
    if (!identifier.includes('@') || !recoveryInput.trim() || password.length < 6) {
      setError('أدخل البريد الإلكتروني ورمز الاستعادة وكلمة مرور جديدة من 6 أحرف على الأقل.');
      return;
    }
    setBusy(true);
    try {
      const res = await resetPasswordWithRecoveryCode({
        email: identifier.trim().toLowerCase(),
        recoveryCode: recoveryInput.trim(),
        newPassword: password,
      });
      if (res.supportPhone) {
        saveAdminSettings({ ...getAdminSettings(), supportPhone: res.supportPhone });
      }
      setActiveStoreId(res.account.id);
      setPendingRecovery({
        account: res.account,
        code: res.recoveryCode || '',
        isReset: true,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إعادة تعيين كلمة المرور.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveServerUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const res = saveApiBaseUrl(serverUrlInput);
    if (!res.ok) {
      setServerUrlMsg({ ok: false, text: res.error || 'رابط غير صالح.' });
      return;
    }
    setServerUrlInput(res.value);
    setServerUrlMsg({
      ok: true,
      text: res.value ? 'تم حفظ رابط الخادم السحابي بنجاح.' : 'تمت العودة للرابط الافتراضي.',
    });
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setInfoMsg('حدد الرمز وانسخه يدوياً لحفظه في مكان آمن.');
    }
  };

  const handleQuickSwitch = (acc: StoreAccount) => {
    setIdentifier(acc.username);
    setMode('login');
    setError('');
    setInfoMsg('');
  };

  if (pendingRecovery) {
    return (
      <div className="min-h-dvh bg-stone-50 dark:bg-obsidian text-slate-900 dark:text-[#f5f1e6] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-gold-500/40 bg-white dark:bg-charcoal p-6 sm:p-8 shadow-2xl space-y-5 dinati-enter">
          <div className="text-center space-y-2">
            <div className="mx-auto h-12 w-12 rounded-full bg-forest-900/10 dark:bg-forest-900 flex items-center justify-center">
              <KeyRound className="h-6 w-6 text-forest-700 dark:text-gold-400" />
            </div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-[#f8f5ed]">
              {pendingRecovery.isReset ? 'تم تحديث كلمة المرور بنجاح' : 'احفظ رمز الاستعادة الاحتياطي'}
            </h1>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              يظهر هذا الرمز مرة واحدة فقط. احتفظ به في مكان آمن لاستعادة حسابك إذا نسيت كلمة
              المرور دون فقدان أي عميل أو حركة.
            </p>
          </div>

          {pendingRecovery.code && (
            <div className="rounded-xl border border-slate-200 dark:border-gold-500/35 bg-slate-50 dark:bg-obsidian p-4 flex items-center justify-between gap-3">
              <span
                dir="ltr"
                className="font-mono text-base font-bold tracking-wider text-forest-700 dark:text-gold-300 select-all"
              >
                {pendingRecovery.code}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyCode(pendingRecovery.code)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-forest-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer shrink-0"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCode ? 'تم النسخ' : 'نسخ'}</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              const acc = pendingRecovery.account;
              setPendingRecovery(null);
              onAuthenticated(acc);
            }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-forest-700 dark:bg-gold-500 py-2.5 text-sm font-bold text-white dark:text-obsidian hover:bg-forest-800 dark:hover:bg-gold-400 cursor-pointer min-h-[44px]"
          >
            <span>حفظت الرمز، الدخول إلى المتجر</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-stone-50 dark:bg-obsidian text-slate-900 dark:text-[#f5f1e6] flex flex-col">
      {/* Top header */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:py-5 flex items-center justify-between gap-3">
        <DinatiLogo onSecretTrigger={onOpenAdmin} size="md" />
        <div className="flex items-center gap-2">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal text-slate-600 dark:text-gold-400 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
            aria-label="تبديل المظهر"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main 2-column split (auth card first on mobile so users reach login immediately) */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        {/* Brand column */}
        <section className="order-2 lg:order-1 lg:col-span-6 flex flex-col justify-between py-2">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-forest-700 dark:text-gold-400">
              {cloudAvailable ? (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  <span>دخول مباشر بالإيميل أو Google · نسخة سحابية يومية تلقائية</span>
                </>
              ) : (
                <>
                  <CloudOff className="h-3.5 w-3.5" />
                  <span>وضع محلي مستقل — اربط رابط الخادم لتفعيل المزامنة السحابية</span>
                </>
              )}
            </div>

            <h1 className="mt-4 font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-extrabold leading-tight text-slate-900 dark:text-[#f8f5ed]">
              دفتر ديون متجرك محفوظ دائماً حتى لو غيّرت جهازك
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300/85 max-w-xl">
              سجّل بحسابك عبر البريد الإلكتروني وكلمة المرور مباشرة على خادم التطبيق أو عبر
              Google. تُحفظ جميع بيانات العملاء والديون والدفعات تلقائياً مع نسخ يومي محمي.
            </p>

            <ul className="mt-8 space-y-3.5 text-sm text-slate-700 dark:text-slate-200/90">
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-gold-600 dark:text-gold-400 mt-0.5 shrink-0" />
                <span>دخول مباشر بالإيميل وكلمة المرور يعمل حتى بدون خدمات خارجية محجوبة.</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-gold-600 dark:text-gold-400 mt-0.5 shrink-0" />
                <span>مزامنة فورية ونسخة سحابية يومية تلقائية تحمي سجلاتك عند حذف التطبيق.</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-gold-600 dark:text-gold-400 mt-0.5 shrink-0" />
                <span>إدارة الأجهزة والجلسات النشطة وتغيير كلمة المرور ورمز الاستعادة من حسابك.</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-gold-600 dark:text-gold-400 mt-0.5 shrink-0" />
                <span>باقات اشتراك واضحة ($13 · $35 · $220 · $399) بتفعيل يدوي من المالك.</span>
              </li>
            </ul>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-200 dark:border-forest-800/80 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-gold-600 dark:text-gold-400" />
              عزل كامل ومشفّر لبيانات كل متجر
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">Dinati v2.0</span>
          </div>
        </section>

        {/* Auth Card */}
        <section className="order-1 lg:order-2 lg:col-span-6 flex items-start lg:items-center justify-center">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 sm:p-8 shadow-xl dinati-enter">
            {/* Mode segmented switch */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-obsidian p-1 border border-transparent dark:border-forest-800/70">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setInfoMsg('');
                }}
                className={`inline-flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white dark:bg-forest-900 text-slate-900 dark:text-gold-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <UserPlus className="h-4 w-4 shrink-0" />
                <span>حساب جديد</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfoMsg('');
                }}
                className={`inline-flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'login' || mode === 'reset'
                    ? 'bg-white dark:bg-forest-900 text-slate-900 dark:text-gold-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <LogIn className="h-4 w-4 shrink-0" />
                <span>تسجيل الدخول</span>
              </button>
            </div>

            {error && (
              <div className="mt-4 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            {infoMsg && (
              <div className="mt-4 rounded-lg border border-emerald-200 dark:border-gold-500/40 bg-emerald-50 dark:bg-forest-950 px-3.5 py-2.5 text-sm text-emerald-800 dark:text-gold-300">
                {infoMsg}
              </div>
            )}

            {mode === 'register' && (
              <form onSubmit={(e) => void handleRegister(e, false)} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    اسم المتجر *
                  </label>
                  <input
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="مثال: سوبرماركت البركة"
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#f5f1e6] focus:border-gold-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      اسم المالك
                    </label>
                    <input
                      type="text"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="الاسم الكامل"
                      className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#f5f1e6] focus:border-gold-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      رقم الهاتف (واتساب)
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="963944000000"
                      className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] focus:border-gold-500 focus:outline-none text-start"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {cloudAvailable ? 'البريد الإلكتروني *' : 'اسم المستخدم *'}
                  </label>
                  <input
                    type={cloudAvailable ? 'email' : 'text'}
                    required
                    dir="ltr"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={cloudAvailable ? 'owner@store.com' : 'albaraka_store'}
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] focus:border-gold-500 focus:outline-none text-start"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    كلمة المرور * (6 أحرف على الأقل)
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian pl-10 pr-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] focus:border-gold-500 focus:outline-none text-start"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-gold-400 cursor-pointer"
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-forest-700 dark:bg-gold-500 py-2.5 text-sm font-bold text-white dark:text-obsidian hover:bg-forest-800 dark:hover:bg-gold-400 transition-colors cursor-pointer min-h-[44px] disabled:opacity-60"
                >
                  <span>{busy ? 'جاري الإنشاء...' : 'إنشاء الحساب وحفظ البيانات سحابياً'}</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={(e) => void handleRegister(e, true)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-forest-800 bg-slate-50 dark:bg-forest-950/70 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-forest-900 transition-colors cursor-pointer"
                >
                  <Store className="h-4 w-4 text-gold-600 dark:text-gold-400" />
                  <span>تجربة فورية محلية ببيانات جاهزة</span>
                </button>
              </form>
            )}

            {mode === 'login' && (
              <form onSubmit={(e) => void handleLogin(e)} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {cloudAvailable ? 'البريد الإلكتروني (أو اسم مستخدم محلي)' : 'اسم المستخدم'}
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={cloudAvailable ? 'owner@store.com' : 'albaraka_store'}
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] focus:border-gold-500 focus:outline-none text-start"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      كلمة المرور
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError('');
                        setInfoMsg('');
                      }}
                      className="text-[11px] font-medium text-gold-600 dark:text-gold-400 hover:underline cursor-pointer"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian pl-10 pr-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] focus:border-gold-500 focus:outline-none text-start"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-gold-400 cursor-pointer"
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-forest-700 dark:bg-gold-500 py-2.5 text-sm font-bold text-white dark:text-obsidian hover:bg-forest-800 dark:hover:bg-gold-400 transition-colors cursor-pointer min-h-[44px] disabled:opacity-60"
                >
                  <span>{busy ? 'جاري الدخول...' : 'دخول إلى المتجر'}</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>

                {existingAccounts.length > 0 && (
                  <div className="pt-4 border-t border-slate-200 dark:border-forest-800/80">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                      الحسابات المحلية المحفوظة على هذا الجهاز
                    </p>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {existingAccounts.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => handleQuickSwitch(acc)}
                          className="w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-start hover:bg-slate-100 dark:hover:bg-forest-950 transition-colors cursor-pointer"
                        >
                          <span className="text-sm font-medium text-slate-800 dark:text-[#f5f1e6] truncate">
                            {acc.storeName}
                          </span>
                          <span className="text-xs font-mono text-slate-500 dark:text-gold-400/80 shrink-0">
                            {acc.username}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={(e) => void handlePasswordReset(e)} className="mt-5 space-y-4">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  أدخل بريدك الإلكتروني ورمز الاستعادة الاحتياطي الذي حفظته عند التسجيل لتعيين
                  كلمة مرور جديدة. إذا فقدت الرمز، تواصل مع إدارة التطبيق عبر واتساب لإصدار رمز
                  جديد لك.
                </p>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    البريد الإلكتروني
                  </label>
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="owner@store.com"
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    رمز الاستعادة الاحتياطي
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={recoveryInput}
                    onChange={(e) => setRecoveryInput(e.target.value)}
                    placeholder="DNT-XXXX-XXXX-XXXX"
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    كلمة المرور الجديدة (6 أحرف على الأقل)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !cloudAvailable}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-forest-700 dark:bg-gold-500 py-2.5 text-sm font-bold text-white dark:text-obsidian hover:bg-forest-800 dark:hover:bg-gold-400 disabled:opacity-50 cursor-pointer"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>{busy ? 'جاري التحديث...' : 'تعيين كلمة المرور والدخول'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setInfoMsg('');
                  }}
                  className="w-full text-center text-xs text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
                >
                  العودة إلى تسجيل الدخول
                </button>
              </form>
            )}

            {/* Equal-prominence Google Cloud Sign-In */}
            {isFirebaseConfigured && mode !== 'reset' && (
              <div className="mt-5">
                <div className="mb-4 flex items-center gap-3 text-[11px] text-slate-400">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-forest-800" />
                  <span>أو المتابعة السريعة</span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-forest-800" />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGoogleLogin()}
                  className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg border border-slate-300 dark:border-gold-500/45 bg-white dark:bg-forest-950 py-2.5 text-sm font-bold text-slate-900 dark:text-gold-300 hover:bg-slate-50 dark:hover:bg-forest-900 transition-colors cursor-pointer min-h-[44px] disabled:opacity-60"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                  <span>المتابعة بحساب Google</span>
                </button>
                {inEmbeddedWebView && (
                  <p className="mt-2 text-[11px] leading-relaxed text-center text-amber-700 dark:text-gold-400/90">
                    في تطبيق الجوال أو المتصفح المدمج: استخدم البريد الإلكتروني وكلمة المرور مباشرة،
                    وإذا كان حسابك عبر Google فقط أضف له كلمة مرور من إعدادات الحساب على الويب.
                  </p>
                )}
              </div>
            )}

            {/* Collapsible server URL setting for Android / Windows standalone builds */}
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-forest-800/70">
              <button
                type="button"
                onClick={() => setShowServerConfig((v) => !v)}
                className="w-full flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 hover:text-gold-500 cursor-pointer"
              >
                <Server className="h-3.5 w-3.5" />
                <span>إعداد رابط الخادم (Android / Windows)</span>
              </button>
              {showServerConfig && (
                <form onSubmit={handleSaveServerUrl} className="mt-3 space-y-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={serverUrlInput}
                    onChange={(e) => setServerUrlInput(e.target.value)}
                    placeholder="https://your-dinati-app.example.com"
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-xs font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="submit"
                      className="rounded-lg bg-forest-700 dark:bg-forest-800 px-3 py-1.5 text-xs font-semibold text-white dark:text-gold-300 cursor-pointer"
                    >
                      حفظ الرابط
                    </button>
                    {serverUrlMsg && (
                      <span
                        className={`text-[11px] ${
                          serverUrlMsg.ok
                            ? 'text-emerald-600 dark:text-gold-300'
                            : 'text-red-500'
                        }`}
                      >
                        {serverUrlMsg.text}
                      </span>
                    )}
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-6 py-5 border-t border-slate-200 dark:border-forest-800/70 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span>ديناتي 2.0 — إدارة الديون وكشوف الحساب للتجار</span>
        <span className="font-mono">v2.0</span>
      </footer>
    </div>
  );
};
