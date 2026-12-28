import React, {useState} from 'react';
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
import {
  authenticateLocalStore,
  createStoreAccount,
  getAccounts,
  setActiveStoreId,
} from '../lib/storage';
import {formatSupabaseError, getSupabaseClient, isSupabaseConfigured} from '../lib/supabase';
import {StoreAccount} from '../types/dinati';
import {DinatiLogo} from './DinatiLogo';
import {PWAInstallButton} from './PWAInstallButton';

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
    existingAccounts.length > 0 || isSupabaseConfigured ? 'login' : 'register'
  );
  const [storeName, setStoreName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [identifier, setIdentifier] = useState(''); // Email in Supabase mode, username in local mode
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleRegister = async (e: React.FormEvent, seedSampleData = false) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setBusy(true);

    try {
      if (isSupabaseConfigured && !seedSampleData) {
        const client = getSupabaseClient();
        if (!client) throw new Error('تعذر تهيئة عميل Supabase.');
        if (!storeName.trim() || !identifier.trim() || password.length < 6) {
          setError('أدخل اسم المتجر وبريداً إلكترونياً صالحاً وكلمة مرور من 6 أحرف على الأقل.');
          return;
        }
        const {data, error: signUpErr} = await client.auth.signUp({
          email: identifier.trim().toLowerCase(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: {
              store_name: storeName.trim(),
              owner_name: ownerName.trim(),
              phone: phone.trim(),
            },
          },
        });
        if (signUpErr) {
          setError(formatSupabaseError(signUpErr));
          return;
        }
        if (data.session && data.user) {
          const account: StoreAccount = {
            id: data.user.id,
            storeName: storeName.trim(),
            ownerName: ownerName.trim() || storeName.trim(),
            phone: phone.trim(),
            username: identifier.trim().split('@')[0],
            email: data.user.email || identifier.trim(),
            role: 'merchant',
            authMode: 'supabase',
            createdAt: data.user.created_at,
            licenseKey: null,
            licensePlan: 'trial',
            licenseStatus: 'active',
            licenseExpiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
          };
          onAuthenticated(account);
          return;
        }
        setInfoMsg(
          'تم إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيد الحساب ثم سجّل الدخول.'
        );
        setMode('login');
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
      setError(formatSupabaseError(err));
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
      if (isSupabaseConfigured) {
        const client = getSupabaseClient();
        if (!client) throw new Error('تعذر تهيئة عميل Supabase.');
        const {data, error: signInErr} = await client.auth.signInWithPassword({
          email: identifier.trim().toLowerCase(),
          password,
        });
        if (signInErr || !data.user) {
          setError(formatSupabaseError(signInErr || 'بيانات الدخول غير صحيحة.'));
          return;
        }
        const [profileRes, subRes] = await Promise.all([
          client.from('profiles').select('*').eq('id', data.user.id).maybeSingle(),
          client
            .from('subscriptions')
            .select('*')
            .eq('user_id', data.user.id)
            .order('created_at', {ascending: false})
            .limit(1)
            .maybeSingle(),
        ]);

        const prof = profileRes.data;
        const sub = subRes.data;
        const account: StoreAccount = {
          id: data.user.id,
          storeName: (prof?.store_name as string) || data.user.user_metadata?.store_name || 'متجر ديناتي',
          ownerName: (prof?.owner_name as string) || data.user.user_metadata?.owner_name || '',
          phone: (prof?.phone as string) || '',
          username: (data.user.email || '').split('@')[0] || 'store',
          email: data.user.email || identifier.trim(),
          role: prof?.role === 'owner' ? 'owner' : 'merchant',
          authMode: 'supabase',
          createdAt: data.user.created_at,
          licenseKey: null,
          licensePlan: (sub?.plan as StoreAccount['licensePlan']) || 'trial',
          licenseStatus: (sub?.status as StoreAccount['licenseStatus']) || 'active',
          licenseExpiresAt: (sub?.expires_at as string | null) ?? null,
        };
        setActiveStoreId(account.id);
        onAuthenticated(account);
        return;
      }

      const res = await authenticateLocalStore(identifier, password);
      if (res.error || !res.account) {
        setError(res.error || 'اسم المستخدم أو كلمة المرور غير صحيحة.');
        return;
      }
      onAuthenticated(res.account);
    } catch (err) {
      setError(formatSupabaseError(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    if (!isSupabaseConfigured) {
      setError('استعادة كلمة المرور عبر البريد تتطلب تفعيل اتصال Supabase.');
      return;
    }
    const client = getSupabaseClient();
    if (!client) return;
    setBusy(true);
    try {
      const {error: resetErr} = await client.auth.resetPasswordForEmail(
        identifier.trim().toLowerCase(),
        {redirectTo: window.location.origin}
      );
      if (resetErr) {
        setError(formatSupabaseError(resetErr));
        return;
      }
      setInfoMsg('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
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
              {isSupabaseConfigured ? (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  <span>مزامنة سحابية عبر Supabase · عمل كامل دون إنترنت</span>
                </>
              ) : (
                <>
                  <CloudOff className="h-3.5 w-3.5" />
                  <span>وضع محلي مستقل · جاهز لربط Supabase للمزامنة السحابية</span>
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
                <span>تثبيت سعر الصرف لكل حركة حتى لا تتأثر الأرصدة والأرشيف القديم.</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-gold-600 dark:text-gold-400 mt-0.5 shrink-0" />
                <span>كشف حساب يومي وشهري وسنوي ومخصص مع الطباعة وPDF وواتساب اليدوي.</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-gold-600 dark:text-gold-400 mt-0.5 shrink-0" />
                <span>تخزين محلي فوري مع مزامنة تلقائية عند عودة الإنترنت بين Android وiOS وWindows.</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-gold-600 dark:text-gold-400 mt-0.5 shrink-0" />
                <span>باقات اشتراك واضحة بتفعيل يدوي موثق من المالك دون بوابات دفع.</span>
              </li>
            </ul>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-200 dark:border-forest-800/80 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-gold-600 dark:text-gold-400" />
              عزل كامل للبيانات لكل حساب متجر (RLS)
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">Dinati v2.0</span>
          </div>
        </section>

        {/* Auth Card */}
        <section className="lg:col-span-6 flex items-start lg:items-center justify-center">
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
                    {isSupabaseConfigured ? 'البريد الإلكتروني *' : 'اسم المستخدم *'}
                  </label>
                  <input
                    type={isSupabaseConfigured ? 'email' : 'text'}
                    required
                    dir="ltr"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={isSupabaseConfigured ? 'owner@store.com' : 'albaraka_store'}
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
                    {isSupabaseConfigured ? 'البريد الإلكتروني' : 'اسم المستخدم'}
                  </label>
                  <input
                    type={isSupabaseConfigured ? 'email' : 'text'}
                    required
                    dir="ltr"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={isSupabaseConfigured ? 'owner@store.com' : 'albaraka_store'}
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
                  {isSupabaseConfigured
                    ? 'أدخل بريدك الإلكتروني لإرسال رابط آمن لإعادة تعيين كلمة المرور.'
                    : 'استعادة كلمة المرور عبر البريد الإلكتروني تتطلب ربط مشروع Supabase في ملف البيئة (.env).'}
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
                  disabled={busy || !isSupabaseConfigured}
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
