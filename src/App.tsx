import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ArrowRightLeft,
  Coins,
  DatabaseBackup,
  Download,
  FileText,
  LayoutDashboard,
  LogOut,
  Moon,
  Plus,
  ReceiptText,
  Sun,
  Users,
} from 'lucide-react';
import {AdminPanelModal} from './components/AdminPanelModal';
import {AuthScreen} from './components/AuthScreen';
import {BackupView} from './components/BackupView';
import {CurrenciesView} from './components/CurrenciesView';
import {CustomersView} from './components/CustomersView';
import {DashboardView} from './components/DashboardView';
import {DinatiLogo} from './components/DinatiLogo';
import {DownloadsGuideView} from './components/DownloadsGuideView';
import {LedgerView} from './components/LedgerView';
import {OfflineIndicator} from './components/OfflineIndicator';
import {PWAInstallButton} from './components/PWAInstallButton';
import {StatementsView} from './components/StatementsView';
import {TransactionModal} from './components/TransactionModal';
import {
  getAccounts,
  getActiveStoreId,
  getDaysRemaining,
  getPlanSpec,
  getStoreData,
  getThemePreference,
  saveStoreData,
  saveThemePreference,
  setActiveStoreId,
} from './lib/storage';
import {
  AppView,
  Currency,
  Customer,
  StoreAccount,
  StoreLedgerData,
  Transaction,
  TransactionType,
} from './types/dinati';

const NAV_ITEMS: {id: AppView; label: string; icon: React.ComponentType<{className?: string}>}[] = [
  {id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard},
  {id: 'customers', label: 'العملاء', icon: Users},
  {id: 'ledger', label: 'سجل الحركات', icon: ReceiptText},
  {id: 'statements', label: 'كشوف الحساب', icon: FileText},
  {id: 'currencies', label: 'العملات', icon: Coins},
  {id: 'backup', label: 'النسخ والترخيص', icon: DatabaseBackup},
  {id: 'downloads', label: 'التحميل والنشر', icon: Download},
];

const VIEW_TITLES: Record<AppView, string> = {
  dashboard: 'لوحة المتجر',
  customers: 'إدارة العملاء',
  ledger: 'سجل الديون والدفعات',
  statements: 'كشوف الحساب',
  currencies: 'العملات وأسعار الصرف',
  backup: 'النسخ الاحتياطي والترخيص',
  downloads: 'التحميل والباقات ودليل النشر',
};

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getThemePreference());
  const [activeAccount, setActiveAccount] = useState<StoreAccount | null>(() => {
    const id = getActiveStoreId();
    if (!id) return null;
    return getAccounts().find((a) => a.id === id) || null;
  });
  const [ledgerData, setLedgerData] = useState<StoreLedgerData>(() => {
    const id = getActiveStoreId();
    if (!id) {
      return {customers: [], transactions: [], currencies: []};
    }
    return getStoreData(id);
  });

  const [view, setView] = useState<AppView>('dashboard');
  const [guestDownloadsOpen, setGuestDownloadsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  // Transaction modal state
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txDefaultCustomerId, setTxDefaultCustomerId] = useState<string | undefined>(undefined);
  const [txDefaultType, setTxDefaultType] = useState<TransactionType>('debt');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  // Statement target customer shortcut
  const [statementCustomerId, setStatementCustomerId] = useState<string>('all');

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  // Secret keyboard shortcut Ctrl+Alt+A for Admin Panel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setAdminOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const syncAccountFromStorage = useCallback(() => {
    if (!activeAccount) return;
    const fresh = getAccounts().find((a) => a.id === activeAccount.id);
    if (fresh) {
      setActiveAccount(fresh);
    }
  }, [activeAccount]);

  const updateStoreData = useCallback(
    (updater: (prev: StoreLedgerData) => StoreLedgerData) => {
      if (!activeAccount) return;
      setLedgerData((prev) => {
        const next = updater(prev);
        saveStoreData(activeAccount.id, next);
        return next;
      });
    },
    [activeAccount]
  );

  const defaultCurrency = useMemo<Currency>(() => {
    return (
      ledgerData.currencies.find((c) => c.isDefault) ||
      ledgerData.currencies[0] || {
        code: 'SYP',
        name: 'الليرة السورية',
        symbol: 'ل.س',
        rateToBase: 1,
        isDefault: true,
        updatedAt: new Date().toISOString(),
      }
    );
  }, [ledgerData.currencies]);

  const handleAuthenticated = (acc: StoreAccount) => {
    setActiveAccount(acc);
    setLedgerData(getStoreData(acc.id));
    setGuestDownloadsOpen(false);
    setView('dashboard');
  };

  const handleLogout = () => {
    setActiveStoreId(null);
    setActiveAccount(null);
    setLedgerData({customers: [], transactions: [], currencies: []});
  };

  const handleSaveCustomer = (customer: Customer) => {
    updateStoreData((prev) => {
      const exists = prev.customers.some((c) => c.id === customer.id);
      return {
        ...prev,
        customers: exists
          ? prev.customers.map((c) => (c.id === customer.id ? customer : c))
          : [customer, ...prev.customers],
      };
    });
  };

  const handleDeleteCustomer = (customerId: string) => {
    updateStoreData((prev) => ({
      ...prev,
      customers: prev.customers.filter((c) => c.id !== customerId),
      transactions: prev.transactions.filter((t) => t.customerId !== customerId),
    }));
  };

  const handleSaveTransaction = (tx: Transaction) => {
    updateStoreData((prev) => {
      const exists = prev.transactions.some((t) => t.id === tx.id);
      return {
        ...prev,
        transactions: exists
          ? prev.transactions.map((t) => (t.id === tx.id ? tx : t))
          : [tx, ...prev.transactions],
      };
    });
  };

  const handleDeleteTransaction = (txId: string) => {
    updateStoreData((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== txId),
    }));
  };

  const handleSaveCurrencies = (nextCurrencies: Currency[]) => {
    updateStoreData((prev) => ({...prev, currencies: nextCurrencies}));
  };

  const handleRestoreData = (nextData: StoreLedgerData) => {
    updateStoreData(() => nextData);
  };

  const openNewTransaction = (customerId?: string, type: TransactionType = 'debt') => {
    setEditingTx(null);
    setTxDefaultCustomerId(customerId);
    setTxDefaultType(type);
    setTxModalOpen(true);
  };

  const openEditTransaction = (tx: Transaction) => {
    setEditingTx(tx);
    setTxDefaultCustomerId(tx.customerId);
    setTxDefaultType(tx.type);
    setTxModalOpen(true);
  };

  const openStatementForCustomer = (customerId: string) => {
    setStatementCustomerId(customerId);
    setView('statements');
  };

  // Guest / unauthenticated screen (or Downloads view before login)
  if (!activeAccount) {
    return (
      <>
        {guestDownloadsOpen ? (
          <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
            <header className="w-full max-w-5xl mx-auto px-6 py-5 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800">
              <DinatiLogo onSecretTrigger={() => setAdminOpen(true)} />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="تبديل المظهر"
                >
                  {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setGuestDownloadsOpen(false)}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                >
                  دخول للتطبيق
                </button>
              </div>
            </header>
            <main className="w-full max-w-5xl mx-auto px-6 py-8">
              <DownloadsGuideView onBackToApp={() => setGuestDownloadsOpen(false)} />
            </main>
          </div>
        ) : (
          <AuthScreen
            onAuthenticated={handleAuthenticated}
            onOpenDownloads={() => setGuestDownloadsOpen(true)}
            onOpenAdmin={() => setAdminOpen(true)}
            onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            isDark={theme === 'dark'}
          />
        )}
        <AdminPanelModal
          open={adminOpen}
          onClose={() => setAdminOpen(false)}
          onDataUpdated={syncAccountFromStorage}
        />
        <OfflineIndicator />
      </>
    );
  }

  const planSpec = getPlanSpec(activeAccount.licensePlan);
  const daysLeft = getDaysRemaining(activeAccount.licenseExpiresAt);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar (256px) */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <DinatiLogo onSecretTrigger={() => setAdminOpen(true)} size="md" />
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active store info & switch */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeAccount.storeName}
            </p>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400 tabular-nums">
              {planSpec?.nameAr || 'تجريبي'}
              {activeAccount.licensePlan === 'lifetime'
                ? ' · دائم'
                : daysLeft !== null
                  ? ` · متبقي ${daysLeft} يوم`
                  : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span>تبديل / خروج</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="تبديل المظهر"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Bar (compact 56px-64px) */}
        <header className="no-print sticky top-0 z-30 h-14 lg:h-16 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <DinatiLogo onSecretTrigger={() => setAdminOpen(true)} size="sm" showText={false} />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base lg:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                {VIEW_TITLES[view]}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 truncate">
                {activeAccount.storeName} · {activeAccount.username}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => openNewTransaction(undefined, 'debt')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 lg:px-4 py-2 text-xs lg:text-sm font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>حركة جديدة</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="تبديل المظهر"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="تسجيل الخروج"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Active View Body */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 py-6 pb-24 lg:pb-10">
          {(view === 'backup' || view === 'currencies' || view === 'downloads') && (
            <div className="no-print lg:hidden mb-5 grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1 text-xs">
              {(
                [
                  {id: 'currencies', label: 'العملات'},
                  {id: 'backup', label: 'النسخ والترخيص'},
                  {id: 'downloads', label: 'التحميل والنشر'},
                ] as {id: AppView; label: string}[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setView(tab.id)}
                  className={`rounded-md py-2 font-medium whitespace-nowrap cursor-pointer ${
                    view === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
          {view === 'dashboard' && (
            <DashboardView
              customers={ledgerData.customers}
              transactions={ledgerData.transactions}
              defaultCurrency={defaultCurrency}
              onNavigate={setView}
              onOpenNewTx={openNewTransaction}
              onOpenStatementForCustomer={openStatementForCustomer}
            />
          )}
          {view === 'customers' && (
            <CustomersView
              storeName={activeAccount.storeName}
              customers={ledgerData.customers}
              transactions={ledgerData.transactions}
              defaultCurrency={defaultCurrency}
              onSaveCustomer={handleSaveCustomer}
              onDeleteCustomer={handleDeleteCustomer}
              onOpenNewTx={openNewTransaction}
              onOpenStatementForCustomer={openStatementForCustomer}
            />
          )}
          {view === 'ledger' && (
            <LedgerView
              customers={ledgerData.customers}
              transactions={ledgerData.transactions}
              currencies={ledgerData.currencies}
              defaultCurrency={defaultCurrency}
              onAddNew={() => openNewTransaction(undefined, 'debt')}
              onEdit={openEditTransaction}
              onDelete={handleDeleteTransaction}
            />
          )}
          {view === 'statements' && (
            <StatementsView
              account={activeAccount}
              customers={ledgerData.customers}
              transactions={ledgerData.transactions}
              defaultCurrency={defaultCurrency}
              initialCustomerId={statementCustomerId}
            />
          )}
          {view === 'currencies' && (
            <CurrenciesView
              currencies={ledgerData.currencies}
              onSaveCurrencies={handleSaveCurrencies}
            />
          )}
          {view === 'backup' && (
            <BackupView
              account={activeAccount}
              data={ledgerData}
              onRestoreData={handleRestoreData}
              onAccountUpdated={(updated) => setActiveAccount(updated)}
            />
          )}
          {view === 'downloads' && (
            <DownloadsGuideView activeStoreName={activeAccount.storeName} />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (5 compact thumb tabs, <= 64px height) */}
      <nav
        aria-label="التنقل الرئيسي"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center"
      >
        {(
          [
            {id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard},
            {id: 'customers', label: 'العملاء', icon: Users},
            {id: 'ledger', label: 'الحركات', icon: ReceiptText},
            {id: 'statements', label: 'الكشوف', icon: FileText},
            {id: 'backup', label: 'المزيد', icon: DatabaseBackup},
          ] as {id: AppView; label: string; icon: React.ComponentType<{className?: string}>}[]
        ).map((item) => {
          const Icon = item.icon;
          const active =
            item.id === 'backup'
              ? view === 'backup' || view === 'currencies' || view === 'downloads'
              : view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`flex flex-col items-center justify-center gap-1 h-full min-h-[44px] transition-colors cursor-pointer ${
                active
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[11px] font-medium whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <TransactionModal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        customers={ledgerData.customers}
        currencies={ledgerData.currencies}
        defaultCustomerId={txDefaultCustomerId}
        defaultType={txDefaultType}
        editingTx={editingTx}
        onSave={handleSaveTransaction}
      />

      <AdminPanelModal
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
        onDataUpdated={syncAccountFromStorage}
      />

      <OfflineIndicator />
    </div>
  );
}
