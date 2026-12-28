import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Moon,
  ShieldCheck,
  Store,
  Sun,
  UserPlus,
} from 'lucide-react';
import { fetchMeAccount, updateMeProfile } from '../lib/api';
import {
  formatFirebaseError,
  isFirebaseConfigured,
  registerWithEmail,
  sendPasswordReset,
  signInWithEmail,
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
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  onOpenAdmin,
  onToggleTheme,
  isDark,
}) => {
  const existingAccounts = getAccounts();
  const [mode, setMode] = useState<'register' | 'login' | 'reset'>(
    existingAccounts.length > 0 || isFirebaseConfigured ? 'login' : 'register'
  );
  const [storeName, setStoreName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const completeCloudLogin = async (profilePatch?: {
    storeName?: string;
    ownerName?: string;
    phone?: string;
  }) => {
    // First call ensures the user record exists on the server.
    const initial = await fetchMeAccount();
    if (profilePatch && (profilePatch.storeName || profilePatch.ownerName || profilePatch.phone)) {
      await updateMeProfile(profilePatch).catch(() => {});
    }
    const fresh = profilePatch ? await fetchMeAccount() : initial;
    if (fresh.supportPhone) {
      saveAdminSettings({ ...getAdminSettings(), supportPhone: fresh.supportPhone });
    }
    setActiveStoreId(fresh.account.id);
    onAuthenticated(fresh.account);
  };

  const handleGoogleLogin = async () => {
    setError('');
    setInfoMsg('');
    setBusy(true);
    try {
      await signInWithGoogle();
      await completeCloudLogin();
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
      if (isFirebaseConfigured && !seedSampleData) {
        if (!storeName.trim() || !identifier.trim() || password.length < 6) {
          setError('أدخل اسم المتجر وبريداً إلكترونياً صالحاً وكلمة مرور من 6 أحرف على الأقل.');
          return;
        }
        await registerWithEmail(identifier, password, ownerName || storeName);
        await completeCloudLogin({
          storeName: storeName.trim(),
          ownerName: ownerName.trim(),
          phone: phone.trim(),
        });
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
      setError(formatFirebaseError(err));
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
      if (isFirebaseConfigured && identifier.includes('@')) {
        await signInWithEmail(identifier, password);
        await completeCloudLogin();
        return;
      }

      // Allow local offline accounts to sign in using username without internet.
      const res = await authenticateLocalStore(identifier, password);
      if (res.error || !res.account) {
        if (isFirebaseConfigured && !identifier.includes('@')) {
          setError('أدخل البريد الإلكتروني لحسابك السحابي، أو استخدم زر الدخول عبر Google.');
        } else {
          setError(res.error || 'بيانات الدخول غير صحيحة.');
        }
        return;
      }
      onAuthenticated(res.account);
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    if (!isFirebaseConfigured) {
      setError('استعادة كلمة المرور عبر البريد غير متاحة في الوضع المحلي.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordReset(identifier);
      setInfoMsg('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
    } catch (err) {
      setError(formatFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleQuickSwitch = (acc: StoreAccount) => {
    setIdentifier(acc.username);
    setMode('login');
    setError('');
    setInfoMsg('');
  };

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-obsidian text-slate-900 dark:text-[#f5f1e6] flex flex-col">
      {/* Top header */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-4">
        <DinatiLogo onSecretTrigger={onOpenAdmin} size="md" />
        <div className="flex items-center gap-2.5">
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

      {/* Main 2-column split */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        {/* Brand column */}
        <section className="lg:col-span-6 flex flex-col justify-between py-2">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-forest-700 dark:text-gold-400">
              {isFirebaseConfigured ? (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  <span>مزامنة سحابية آمنة · عمل كامل دون إنترنت</span>
                </>
              ) : (
                <>
                  <CloudOff className="h-3.5 w-3.5" />
                  <span>وضع محلي مستقل على هذا الجهاز</span>
                </>
              )}
            </div>

            <h1 className="mt-4 font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-extrabold leading-tight text-slate-900 dark:text-[#f8f5ed]">
              دفتر ديون متجرك بدقة مالية ومزامنة عبر كل أجهزتك
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300/85 max-w-xl">
              سجّل الديون والدفعات الجزئية والكاملة بالأصناف والتاريخ والوقت الدقيق، مع تثبيت
              سعر الصرف لحظة كل حركة، ومشاركة كشوف الحساب يدوياً عبر واتساب أو PDF أو Excel.
            </p>

            <ul className="mt-8 space-y-3.5 text-sm text-slate-700 dark:text-slate-200/90">
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-gold-600 dark:text-gold-400 mt-0.5 shrink-0" />
                <span>ادخل بنفس الحساب على الويندوز والموبايل وتتم مزامنة كل بياناتك تلقائياً.</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-gold-600 dark:text-gold-400 mt-0.5 shrink-0" />
                <span>تثبيت سعر الصرف لكل حركة حتى لا تتأثر الأرصدة والأرشيف القديم.</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-gold-600 dark:text-gold-400 mt-0.5 shrink-0" />
                <span>كشف حساب يومي وشهري وسنوي ومخصص مع الطباعة وPDF وواتساب اليدوي.</span>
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
        <section className="lg:col-span-6 flex items-start lg:items-center justify-center">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 sm:p-8 shadow-xl dinati-enter">
            {/* Primary Google Cloud Sign-In */}
            {isFirebaseConfigured && mode !== 'reset' && (
              <div className="mb-5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGoogleLogin()}
                  className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg border border-slate-300 dark:border-gold-500/50 bg-white dark:bg-forest-950 py-2.5 text-sm font-bold text-slate-900 dark:text-gold-300 hover:bg-slate-50 dark:hover:bg-forest-900 transition-colors cursor-pointer min-h-[44px] disabled:opacity-60"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                  <span>{busy ? 'جاري الاتصال...' : 'المتابعة بحساب Google (مزامنة سحابية)'}</span>
                </button>
                <div className="mt-4 flex items-center gap-3 text-[11px] text-slate-400">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-forest-800" />
                  <span>أو بالبريد الإلكتروني وكلمة المرور</span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-forest-800" />
                </div>
              </div>
            )}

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
                    {isFirebaseConfigured ? 'البريد الإلكتروني *' : 'اسم المستخدم *'}
                  </label>
                  <input
                    type={isFirebaseConfigured ? 'email' : 'text'}
                    required
                    dir="ltr"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={isFirebaseConfigured ? 'owner@store.com' : 'albaraka_store'}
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
                  <span>{busy ? 'جاري الإنشاء...' : 'إنشاء الحساب وبدء العمل'}</span>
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
                    {isFirebaseConfigured ? 'البريد الإلكتروني (أو اسم مستخدم محلي)' : 'اسم المستخدم'}
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={isFirebaseConfigured ? 'owner@store.com' : 'albaraka_store'}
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
                  {isFirebaseConfigured
                    ? 'أدخل بريدك الإلكتروني لإرسال رابط آمن لإعادة تعيين كلمة المرور.'
                    : 'استعادة كلمة المرور عبر البريد الإلكتروني متاحة للحسابات السحابية فقط.'}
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
                <button
                  type="submit"
                  disabled={busy || !isFirebaseConfigured}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-forest-700 dark:bg-gold-500 py-2.5 text-sm font-bold text-white dark:text-obsidian hover:bg-forest-800 dark:hover:bg-gold-400 disabled:opacity-50 cursor-pointer"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>{busy ? 'جاري الإرسال...' : 'إرسال رابط الاستعادة'}</span>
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
