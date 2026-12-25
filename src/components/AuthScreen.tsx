import React, {useState} from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  Eye,
  EyeOff,
  LogIn,
  ShieldCheck,
  Store,
  UserPlus,
} from 'lucide-react';
import {createStoreAccount, getAccounts, setActiveStoreId} from '../lib/storage';
import {StoreAccount} from '../types/dinati';
import {DinatiLogo} from './DinatiLogo';
import {PWAInstallButton} from './PWAInstallButton';

interface AuthScreenProps {
  onAuthenticated: (account: StoreAccount) => void;
  onOpenDownloads: () => void;
  onOpenAdmin: () => void;
  onToggleTheme: () => void;
  isDark: boolean;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  onOpenDownloads,
  onOpenAdmin,
}) => {
  const existingAccounts = getAccounts();
  const [mode, setMode] = useState<'register' | 'login'>(
    existingAccounts.length > 0 ? 'login' : 'register'
  );
  const [storeName, setStoreName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleRegister = (e: React.FormEvent, seedSampleData = false) => {
    e.preventDefault();
    setError('');
    const result = createStoreAccount({
      storeName: storeName || (seedSampleData ? 'متجر البركة التجريبي' : ''),
      ownerName: ownerName || (seedSampleData ? 'عبدالله' : ''),
      phone: phone || (seedSampleData ? '963944000111' : ''),
      username: username || (seedSampleData ? `demo${Date.now().toString().slice(-4)}` : ''),
      password: password || (seedSampleData ? '123456' : ''),
      seedSampleData,
    });
    if (result.error) {
      setError(result.error);
      return;
    }
    onAuthenticated(result.account);
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const accounts = getAccounts();
    const match = accounts.find(
      (a) =>
        a.username.trim().toLowerCase() === username.trim().toLowerCase() &&
        a.password === password
    );
    if (!match) {
      setError('اسم المستخدم أو كلمة المرور غير صحيحة.');
      return;
    }
    setActiveStoreId(match.id);
    onAuthenticated(match);
  };

  const handleQuickSwitch = (acc: StoreAccount) => {
    setUsername(acc.username);
    setMode('login');
    setError('');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Minimal clean header */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-6">
        <DinatiLogo onSecretTrigger={onOpenAdmin} size="md" />
        <div className="flex items-center gap-3">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onOpenDownloads}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>التحميل والباقات</span>
          </button>
        </div>
      </header>

      {/* Main 2-column split */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        {/* Intro / Brand side */}
        <section className="lg:col-span-6 flex flex-col justify-between py-2">
          <div>
            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
              دفتر ديون محلي · بدون إنترنت · متعدد العملات
            </p>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl lg:text-[2.6rem] font-extrabold leading-tight text-slate-900 dark:text-slate-50">
              إدارة ديون متجرك وكشوف حساب عملائك بدقة كاملة
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-400 max-w-xl">
              سجّل الديون والدفعات بالأصناف والكمية والوقت الدقيق (ساعة ودقيقة)، وشارك
              كشف الحساب مباشرة عبر واتساب أو PDF أو Excel. كل بياناتك محفوظة محلياً
              على جهازك مع حساب مستقل لكل متجر.
            </p>

            <ul className="mt-8 space-y-3.5 text-sm text-slate-700 dark:text-slate-300">
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>تثبيت سعر الصرف لحظة تسجيل كل حركة دون تعديل الأرشيف القديم.</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>كشف حساب يومي وشهري وسنوي جاهز للطباعة أو المشاركة الفورية على واتساب.</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>نسخ احتياطي واستعادة كاملة بصيغة JSON، مع دعم العمل Offline.</span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>ربط تلقائي لكل حساب متجر جديد بسجل التراخيص والاشتراكات.</span>
              </li>
            </ul>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              خصوصية تامة — البيانات لا تغادر جهازك
            </span>
            <span aria-hidden="true">·</span>
            <span>الإصدار v1.2</span>
          </div>
        </section>

        {/* Form card side */}
        <section className="lg:col-span-6 flex items-start lg:items-center justify-center">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 dinati-enter">
            {/* Mode segmented switch */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`inline-flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <UserPlus className="h-4 w-4 shrink-0" />
                <span>حساب متجر جديد</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`inline-flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <LogIn className="h-4 w-4 shrink-0" />
                <span>تسجيل الدخول</span>
              </button>
            </div>

            {error && (
              <div className="mt-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            {mode === 'register' ? (
              <form onSubmit={(e) => handleRegister(e, false)} className="mt-5 space-y-4">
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
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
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
                      placeholder="اسمك الكامل"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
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
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none text-start"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    اسم المستخدم *
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="albaraka_store"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none text-start"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    كلمة المرور *
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none text-start"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer min-h-[44px]"
                >
                  <span>إنشاء الحساب وبدء العمل</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={(e) => handleRegister(e, true)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Store className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  <span>تجربة فورية بحساب متجر جاهز مع أمثلة</span>
                </button>

                <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                  يحصل كل متجر جديد تلقائياً على فترة تجريبية لمدة 7 أيام.
                </p>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    اسم المستخدم
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="albaraka_store"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none text-start"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none text-start"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer min-h-[44px]"
                >
                  <span>دخول إلى المتجر</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>

                {existingAccounts.length > 0 && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                      الحسابات المحفوظة على هذا الجهاز
                    </p>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {existingAccounts.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => handleQuickSwitch(acc)}
                          className="w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-start hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <span className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                            {acc.storeName}
                          </span>
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
                            {acc.username}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </form>
            )}
          </div>
        </section>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-6 py-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span>ديناتي — نظام إدارة الديون المحلي للتجار</span>
        <button
          type="button"
          onClick={onOpenDownloads}
          className="hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer"
        >
          دليل التثبيت والنشر (APK · EXE · PWA)
        </button>
      </footer>
    </div>
  );
};
