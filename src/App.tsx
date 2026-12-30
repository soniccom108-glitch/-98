import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ArrowRightLeft,
  Cloud,
  CloudOff,
  Coins,
  DatabaseBackup,
  FileText,
  LayoutDashboard,
  Lock,
  LogOut,
  Moon,
  Plus,
  ReceiptText,
  RefreshCw,
  Shield,
  Sun,
  Users,
} from 'lucide-react';
import {AdminPanelModal} from './components/AdminPanelModal';
import {AuditTrailModal} from './components/AuditTrailModal';
import {AuthScreen} from './components/AuthScreen';
import {BackupView} from './components/BackupView';
import {CurrenciesView} from './components/CurrenciesView';
import {CustomersView} from './components/CustomersView';
import {DashboardView} from './components/DashboardView';
import {DinatiLogo} from './components/DinatiLogo';
import {LedgerView} from './components/LedgerView';
import {LocalMergeModal} from './components/LocalMergeModal';
import {OfflineIndicator} from './components/OfflineIndicator';
import {PinLockOverlay} from './components/PinLockOverlay';
import {PWAInstallButton} from './components/PWAInstallButton';
import {ReceiptModal} from './components/ReceiptModal';
import {ReminderModal} from './components/ReminderModal';
import {StatementsView} from './components/StatementsView';
import {TransactionModal} from './components/TransactionModal';
import { onAuthStateChanged } from 'firebase/auth';
import {
  canUseCloudApi,
  fetchMeAccount,
  fetchPublicSettings,
  logoutServerSession,
  tryFetchCurrentSession,
} from './lib/api';
import { appendLocalAuditLog, toAuditSnapshot } from './lib/audit';
import {
  auth,
  consumeGoogleRedirectResult,
  formatFirebaseError,
  isFirebaseConfigured,
  logOutFirebase,
} from './lib/firebase';
import { getPinConfig } from './lib/pinLock';
import {
  getAccounts,
  getActiveStoreId,
  getAdminSettings,
  getDaysRemaining,
  getPlanSpec,
  getStoreData,
  getThemePreference,
  isLicenseActive,
  saveAdminSettings,
  saveStoreData,
  saveThemePreference,
  setActiveStoreId,
} from './lib/storage';
import {
  getLastSyncedAt,
  getPendingSyncCount,
  pushAndPullCloud,
  queueEntityChange,
} from './lib/sync';
import {
  AppView,
  Currency,
  Customer,
  StoreAccount,
  StoreLedgerData,
  SyncStatusInfo,
  Transaction,
  TransactionType,
} from './types/dinati';

const NAV_ITEMS: {id: AppView; label: string; icon: React.ComponentType<{className?: string}>}[] = [
  {id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard},
  {id: 'customers', label: 'العملاء', icon: Users},
  {id: 'ledger', label: 'سجل الحركات', icon: ReceiptText},
  {id: 'statements', label: 'كشوف الحساب', icon: FileText},
  {id: 'currencies', label: 'العملات', icon: Coins},
  {id: 'backup', label: 'النسخ والاشتراك', icon: DatabaseBackup},
];

const VIEW_TITLES: Record<AppView, string> = {
  dashboard: 'لوحة المتجر',
  customers: 'إدارة العملاء',
  ledger: 'سجل الديون والدفعات',
  statements: 'كشوف الحساب',
  currencies: 'العملات وأسعار الصرف',
  backup: 'النسخ الاحتياطي والاشتراك',
  admin: 'مركز إدارة المالك',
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
    if (!id) return {customers: [], transactions: [], currencies: []};
    return getStoreData(id);
  });

  const [view, setView] = useState<AppView>('dashboard');
  const [adminOpen, setAdminOpen] = useState(false);

  const [syncInfo, setSyncInfo] = useState<SyncStatusInfo>({
    state: canUseCloudApi() ? 'idle' : 'local_only',
    pendingCount: 0,
    lastSyncedAt: null,
    errorMessage: null,
  });
  const [authRedirectError, setAuthRedirectError] = useState<string>('');

  // One-time prompt state before merging local device data into a cloud account
  const [mergePrompt, setMergePrompt] = useState<{
    targetAccount: StoreAccount;
    storeNames: string[];
    currencies: Currency[];
    customers: Customer[];
    transactions: Transaction[];
  } | null>(null);
  const [mergeBusy, setMergeBusy] = useState(false);

  // Transaction modal state
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txDefaultCustomerId, setTxDefaultCustomerId] = useState<string | undefined>(undefined);
  const [txDefaultType, setTxDefaultType] = useState<TransactionType>('debt');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [statementCustomerId, setStatementCustomerId] = useState<string>('all');

  // Receipt, reminder, audit trail & quick PIN lock state
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [reminderCustomerId, setReminderCustomerId] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [pinVersion, setPinVersion] = useState(0);
  const [isPinLocked, setIsPinLocked] = useState<boolean>(() => {
    const id = getActiveStoreId();
    if (!id) return false;
    const cfg = getPinConfig(id);
    return Boolean(cfg?.autoLockOnLoad);
  });

  const activePinConfig = useMemo(() => {
    if (!activeAccount) return null;
    void pinVersion;
    return getPinConfig(activeAccount.id);
  }, [activeAccount, pinVersion]);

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

  // Load non-sensitive public support phone once on mount
  useEffect(() => {
    void fetchPublicSettings().then((settings) => {
      if (settings?.supportPhone) {
        saveAdminSettings({ ...getAdminSettings(), supportPhone: settings.supportPhone });
      }
    });
  }, []);

  const checkLocalMergeCandidate = useCallback((cloudAccount: StoreAccount) => {
    if (cloudAccount.authMode !== 'cloud') return;
    const flagKey = `dinati_merge_prompted_${cloudAccount.id}`;
    if (localStorage.getItem(flagKey)) return;

    const localAccounts = getAccounts().filter((a) => a.authMode !== 'cloud');
    if (localAccounts.length === 0) return;

    const storeNames: string[] = [];
    const currencyMap = new Map<string, Currency>();
    const customerMap = new Map<string, Customer>();
    const txMap = new Map<string, Transaction>();

    for (const loc of localAccounts) {
      const store = getStoreData(loc.id);
      const hasRecords = store.customers.length > 0 || store.transactions.length > 0;
      if (!hasRecords) continue;
      storeNames.push(loc.storeName);
      for (const c of store.currencies) {
        if (!currencyMap.has(c.code)) currencyMap.set(c.code, c);
      }
      for (const cust of store.customers) {
        if (!customerMap.has(cust.id)) customerMap.set(cust.id, cust);
      }
      for (const tx of store.transactions) {
        if (!txMap.has(tx.id)) txMap.set(tx.id, tx);
      }
    }

    if (customerMap.size > 0 || txMap.size > 0) {
      setMergePrompt({
        targetAccount: cloudAccount,
        storeNames,
        currencies: Array.from(currencyMap.values()),
        customers: Array.from(customerMap.values()),
        transactions: Array.from(txMap.values()),
      });
    }
  }, []);

  // Restore persistent session from either server HttpOnly cookie (direct email login) or Firebase Auth (Google)
  useEffect(() => {
    let active = true;

    const applyCloudSession = (account: StoreAccount, supportPhone: string) => {
      if (!active) return;
      if (supportPhone) {
        saveAdminSettings({ ...getAdminSettings(), supportPhone });
      }
      setActiveStoreId(account.id);
      setActiveAccount((prev) => (prev?.id === account.id ? { ...prev, ...account } : account));
      setLedgerData(getStoreData(account.id));
      checkLocalMergeCandidate(account);
    };

    if (canUseCloudApi()) {
      void tryFetchCurrentSession().then((res) => {
        if (res) {
          applyCloudSession(res.account, res.supportPhone);
        }
      });
    }

    if (!isFirebaseConfigured) {
      return () => {
        active = false;
      };
    }

    // Complete mobile/PWA Google redirect sign-in if returning from accounts.google.com
    void consumeGoogleRedirectResult()
      .then(async (redirectUser) => {
        if (!redirectUser || !active) return;
        try {
          const { account, supportPhone } = await fetchMeAccount();
          applyCloudSession(account, supportPhone);
        } catch (err) {
          if (active) setAuthRedirectError(formatFirebaseError(err));
        }
      })
      .catch((err) => {
        if (active) setAuthRedirectError(formatFirebaseError(err));
      });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user || !active) return;
      try {
        const { account, supportPhone } = await fetchMeAccount();
        applyCloudSession(account, supportPhone);
      } catch {
        // Offline or server unreachable — keep any locally cached data usable
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [checkLocalMergeCandidate]);

  // Secret keyboard shortcut Ctrl+Alt+A for Owner Admin Center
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

  const triggerSync = useCallback(
    async (accountOverride?: StoreAccount, dataOverride?: StoreLedgerData) => {
      const acc = accountOverride ?? activeAccount;
      const currentData = dataOverride ?? ledgerData;
      if (!acc) return;
      if (!canUseCloudApi() || acc.authMode !== 'cloud') {
        setSyncInfo({
          state: 'local_only',
          pendingCount: 0,
          lastSyncedAt: null,
          errorMessage: null,
        });
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncInfo({
          state: 'offline',
          pendingCount: await getPendingSyncCount(acc.id),
          lastSyncedAt: await getLastSyncedAt(acc.id),
          errorMessage: null,
        });
        return;
      }
      setSyncInfo((prev) => ({...prev, state: 'syncing', errorMessage: null}));
      const res = await pushAndPullCloud(acc, currentData);
      if (res.ok) {
        saveStoreData(acc.id, res.mergedData);
        setLedgerData(res.mergedData);
        setSyncInfo({
          state: 'synced',
          pendingCount: res.pendingCount,
          lastSyncedAt: res.syncedAt,
          errorMessage: null,
        });
      } else {
        setSyncInfo({
          state: navigator.onLine ? 'error' : 'offline',
          pendingCount: res.pendingCount,
          lastSyncedAt: res.syncedAt,
          errorMessage: res.error || null,
        });
      }
    },
    [activeAccount, ledgerData]
  );

  // Auto-sync on connectivity return & account switch
  useEffect(() => {
    if (!activeAccount) return;
    if (activeAccount.authMode === 'cloud' && canUseCloudApi()) {
      void triggerSync(activeAccount, getStoreData(activeAccount.id));
    }
    const onOnline = () => void triggerSync();
    const onOffline = () => setSyncInfo((prev) => ({...prev, state: 'offline'}));
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [activeAccount?.id, activeAccount?.authMode]);

  const syncAccountFromStorage = useCallback(() => {
    if (!activeAccount) return;
    if (activeAccount.authMode === 'cloud') {
      void fetchMeAccount()
        .then(({ account, supportPhone }) => {
          if (supportPhone) {
            saveAdminSettings({ ...getAdminSettings(), supportPhone });
          }
          setActiveAccount(account);
        })
        .catch(() => {});
      void triggerSync();
      return;
    }
    const fresh = getAccounts().find((a) => a.id === activeAccount.id);
    if (fresh) setActiveAccount(fresh);
  }, [activeAccount, triggerSync]);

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
    const initialData = getStoreData(acc.id);
    setActiveAccount(acc);
    setLedgerData(initialData);
    setView('dashboard');
    if (acc.authMode === 'cloud') {
      checkLocalMergeCandidate(acc);
      void triggerSync(acc, initialData);
    }
  };

  const handleConfirmLocalMerge = async () => {
    if (!mergePrompt) return;
    setMergeBusy(true);
    const { targetAccount, currencies, customers, transactions } = mergePrompt;
    const nowIso = new Date().toISOString();
    const existing = getStoreData(targetAccount.id);

    const currByCode = new Map<string, Currency>();
    for (const c of existing.currencies) currByCode.set(c.code, c);
    for (const c of currencies) {
      if (!currByCode.has(c.code)) {
        currByCode.set(c.code, { ...c, updatedAt: nowIso });
      }
    }
    const custById = new Map<string, Customer>();
    for (const c of existing.customers) custById.set(c.id, c);
    for (const c of customers) {
      if (!custById.has(c.id)) {
        custById.set(c.id, { ...c, updatedAt: nowIso, deletedAt: null });
      }
    }
    const txById = new Map<string, Transaction>();
    for (const t of existing.transactions) txById.set(t.id, t);
    for (const t of transactions) {
      if (!txById.has(t.id)) {
        txById.set(t.id, { ...t, updatedAt: nowIso, deletedAt: null });
      }
    }

    const mergedData: StoreLedgerData = {
      currencies: Array.from(currByCode.values()),
      customers: Array.from(custById.values()),
      transactions: Array.from(txById.values()),
    };

    saveStoreData(targetAccount.id, mergedData);
    setLedgerData(mergedData);

    await Promise.all([
      ...mergedData.currencies.map((c) =>
        queueEntityChange({
          storeId: targetAccount.id,
          entity: 'currency',
          entityId: c.code,
          operation: 'upsert',
          payload: c,
        })
      ),
      ...mergedData.customers.map((c) =>
        queueEntityChange({
          storeId: targetAccount.id,
          entity: 'customer',
          entityId: c.id,
          operation: 'upsert',
          payload: c,
        })
      ),
      ...mergedData.transactions.map((t) =>
        queueEntityChange({
          storeId: targetAccount.id,
          entity: 'transaction',
          entityId: t.id,
          operation: 'upsert',
          payload: t,
        })
      ),
    ]);

    localStorage.setItem(`dinati_merge_prompted_${targetAccount.id}`, 'merged');
    setMergeBusy(false);
    setMergePrompt(null);
    await triggerSync(targetAccount, mergedData);
  };

  const handleSkipLocalMerge = () => {
    if (mergePrompt) {
      localStorage.setItem(`dinati_merge_prompted_${mergePrompt.targetAccount.id}`, 'skipped');
    }
    setMergePrompt(null);
  };

  const handleLogout = async () => {
    if (activeAccount?.authMode === 'cloud') {
      await logoutServerSession();
      if (isFirebaseConfigured) {
        await logOutFirebase().catch(() => {});
      }
    }
    setMergePrompt(null);
    setActiveStoreId(null);
    setActiveAccount(null);
    setLedgerData({customers: [], transactions: [], currencies: []});
  };

  const handleSaveCustomer = (customer: Customer) => {
    const stamped: Customer = {...customer, updatedAt: new Date().toISOString(), deletedAt: null};
    updateStoreData((prev) => {
      const exists = prev.customers.some((c) => c.id === stamped.id);
      return {
        ...prev,
        customers: exists
          ? prev.customers.map((c) => (c.id === stamped.id ? stamped : c))
          : [stamped, ...prev.customers],
      };
    });
    if (activeAccount?.authMode === 'cloud') {
      void queueEntityChange({
        storeId: activeAccount.id,
        entity: 'customer',
        entityId: stamped.id,
        operation: 'upsert',
        payload: stamped,
      }).then(() => void triggerSync());
    }
  };

  const handleDeleteCustomer = (customerId: string) => {
    const target = ledgerData.customers.find((c) => c.id === customerId);
    const nowIso = new Date().toISOString();
    updateStoreData((prev) => ({
      ...prev,
      customers: prev.customers.filter((c) => c.id !== customerId),
      transactions: prev.transactions.filter((t) => t.customerId !== customerId),
    }));
    if (activeAccount?.authMode === 'cloud' && target) {
      void queueEntityChange({
        storeId: activeAccount.id,
        entity: 'customer',
        entityId: customerId,
        operation: 'delete',
        payload: {...target, deletedAt: nowIso, updatedAt: nowIso},
      }).then(() => void triggerSync());
    }
  };

  const handleSaveTransaction = (tx: Transaction) => {
    const existing = ledgerData.transactions.find((t) => t.id === tx.id) || null;
    const stamped: Transaction = {...tx, updatedAt: new Date().toISOString(), deletedAt: null};
    const customerName =
      ledgerData.customers.find((c) => c.id === stamped.customerId)?.name || 'عميل';

    updateStoreData((prev) => {
      const exists = prev.transactions.some((t) => t.id === stamped.id);
      return {
        ...prev,
        transactions: exists
          ? prev.transactions.map((t) => (t.id === stamped.id ? stamped : t))
          : [stamped, ...prev.transactions],
      };
    });

    if (activeAccount) {
      appendLocalAuditLog({
        storeId: activeAccount.id,
        transactionId: stamped.id,
        customerName,
        action: existing ? 'updated' : 'created',
        beforeSnapshot: existing ? toAuditSnapshot(existing) : null,
        afterSnapshot: toAuditSnapshot(stamped),
      });
    }

    if (activeAccount?.authMode === 'cloud') {
      void queueEntityChange({
        storeId: activeAccount.id,
        entity: 'transaction',
        entityId: stamped.id,
        operation: 'upsert',
        payload: stamped,
      }).then(() => void triggerSync());
    }

    // Automatically open payment receipt voucher when a new payment is recorded
    if (!existing && stamped.type === 'payment') {
      setReceiptTx(stamped);
    }
  };

  const handleDeleteTransaction = (txId: string) => {
    const target = ledgerData.transactions.find((t) => t.id === txId);
    const nowIso = new Date().toISOString();
    const customerName = target
      ? ledgerData.customers.find((c) => c.id === target.customerId)?.name || 'عميل'
      : 'عميل';

    updateStoreData((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== txId),
    }));

    if (activeAccount && target) {
      appendLocalAuditLog({
        storeId: activeAccount.id,
        transactionId: txId,
        customerName,
        action: 'deleted',
        beforeSnapshot: toAuditSnapshot(target),
        afterSnapshot: null,
      });
    }

    if (activeAccount?.authMode === 'cloud' && target) {
      void queueEntityChange({
        storeId: activeAccount.id,
        entity: 'transaction',
        entityId: txId,
        operation: 'delete',
        payload: {...target, deletedAt: nowIso, updatedAt: nowIso},
      }).then(() => void triggerSync());
    }
  };

  const handleSaveCurrencies = (nextCurrencies: Currency[]) => {
    const nowIso = new Date().toISOString();
    const stamped = nextCurrencies.map((c) => ({...c, updatedAt: c.updatedAt || nowIso}));
    updateStoreData((prev) => ({...prev, currencies: stamped}));
    if (activeAccount?.authMode === 'cloud') {
      void Promise.all(
        stamped.map((c) =>
          queueEntityChange({
            storeId: activeAccount.id,
            entity: 'currency',
            entityId: c.code,
            operation: 'upsert',
            payload: c,
          })
        )
      ).then(() => void triggerSync());
    }
  };

  const handleRestoreData = (nextData: StoreLedgerData) => {
    const nowIso = new Date().toISOString();
    const stampedData: StoreLedgerData = {
      currencies: nextData.currencies.map((c) => ({...c, updatedAt: nowIso, deletedAt: null})),
      customers: nextData.customers.map((c) => ({...c, updatedAt: nowIso, deletedAt: null})),
      transactions: nextData.transactions.map((t) => ({...t, updatedAt: nowIso, deletedAt: null})),
    };
    updateStoreData(() => stampedData);
    if (activeAccount?.authMode === 'cloud') {
      void Promise.all([
        ...stampedData.currencies.map((c) =>
          queueEntityChange({
            storeId: activeAccount.id,
            entity: 'currency',
            entityId: c.code,
            operation: 'upsert',
            payload: c,
          })
        ),
        ...stampedData.customers.map((c) =>
          queueEntityChange({
            storeId: activeAccount.id,
            entity: 'customer',
            entityId: c.id,
            operation: 'upsert',
            payload: c,
          })
        ),
        ...stampedData.transactions.map((t) =>
          queueEntityChange({
            storeId: activeAccount.id,
            entity: 'transaction',
            entityId: t.id,
            operation: 'upsert',
            payload: t,
          })
        ),
      ]).then(() => void triggerSync(activeAccount, stampedData));
    }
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

  if (!activeAccount) {
    return (
      <>
        <AuthScreen
          onAuthenticated={handleAuthenticated}
          onOpenAdmin={() => setAdminOpen(true)}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          isDark={theme === 'dark'}
          initialError={authRedirectError}
        />
        <AdminPanelModal
          open={adminOpen}
          onClose={() => setAdminOpen(false)}
          onDataUpdated={syncAccountFromStorage}
          currentAccount={null}
        />
        <OfflineIndicator />
      </>
    );
  }

  const planSpec = getPlanSpec(activeAccount.licensePlan);
  const daysLeft = getDaysRemaining(activeAccount.licenseExpiresAt, activeAccount.licensePlan);
  const activeSub = isLicenseActive(activeAccount);

  return (
    <div className="dinati-app-shell min-h-dvh bg-stone-50 dark:bg-obsidian text-slate-900 dark:text-[#f5f1e6] flex">
      {/* Desktop Sidebar (256px) */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-l border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-forest-800">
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
                    ? 'bg-emerald-50 dark:bg-forest-900 text-forest-800 dark:text-gold-300 border border-transparent dark:border-gold-500/25'
                    : 'text-slate-600 dark:text-slate-300/80 hover:bg-slate-100 dark:hover:bg-forest-950 hover:text-slate-900 dark:hover:text-[#f5f1e6]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {activeAccount.role === 'owner' && (
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium text-gold-600 dark:text-gold-400 hover:bg-gold-500/10 cursor-pointer"
            >
              <Shield className="h-4 w-4 shrink-0" />
              <span>مركز إدارة المالك</span>
            </button>
          )}
        </nav>

        {/* Active store info & switch */}
        <div className="p-4 border-t border-slate-200 dark:border-forest-800 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-slate-900 dark:text-[#f5f1e6] truncate">
              {activeAccount.storeName}
            </p>
            <p className="mt-0.5 text-slate-500 dark:text-gold-400/90 tabular-nums">
              {planSpec?.nameAr || 'تجريبي'}
              {activeAccount.licensePlan === 'lifetime'
                ? ' · دائم'
                : !activeSub
                  ? ' · غير نشط'
                  : daysLeft !== null
                    ? ` · ${daysLeft} يوم`
                    : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-forest-800 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span>تبديل / خروج</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-forest-800 text-slate-600 dark:text-gold-400 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
              aria-label="تبديل المظهر"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="dinati-content-wrap flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Bar */}
        <header className="no-print sticky top-0 z-30 min-h-14 lg:h-16 pt-[env(safe-area-inset-top)] bg-white/95 dark:bg-charcoal/95 backdrop-blur-md border-b border-slate-200 dark:border-forest-800 px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="lg:hidden shrink-0">
              <DinatiLogo onSecretTrigger={() => setAdminOpen(true)} size="sm" showText={false} />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base lg:text-lg font-bold text-slate-900 dark:text-[#f5f1e6] truncate">
                {VIEW_TITLES[view]}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 truncate">
                {activeAccount.storeName} · {activeAccount.email || activeAccount.username}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Compact Cloud Sync Status Control (visible on mobile & desktop) */}
            <button
              type="button"
              onClick={() => void triggerSync()}
              title={
                syncInfo.errorMessage ||
                (syncInfo.state === 'syncing'
                  ? 'جاري المزامنة...'
                  : syncInfo.state === 'synced'
                    ? 'متزامن'
                    : syncInfo.state === 'offline'
                      ? `أوفلاين (${syncInfo.pendingCount})`
                      : syncInfo.state === 'error'
                        ? 'تعذرت المزامنة'
                        : 'حفظ محلي')
              }
              aria-label="مزامنة البيانات"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-forest-800 p-2 sm:px-2.5 sm:py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
            >
              {syncInfo.state === 'syncing' ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-gold-400" />
              ) : syncInfo.state === 'synced' ? (
                <Cloud className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-slate-400" />
              )}
              <span className="hidden sm:inline">
                {syncInfo.state === 'syncing'
                  ? 'مزامنة...'
                  : syncInfo.state === 'synced'
                    ? 'متزامن'
                    : syncInfo.state === 'offline'
                      ? `أوفلاين (${syncInfo.pendingCount})`
                      : syncInfo.state === 'error'
                        ? 'تعذرت المزامنة'
                        : 'محلي'}
              </span>
            </button>

            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>

            {activePinConfig && (
              <button
                type="button"
                onClick={() => setIsPinLocked(true)}
                className="p-2 rounded-lg border border-slate-200 dark:border-gold-500/35 text-slate-600 dark:text-gold-400 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
                title="قفل التطبيق الآن"
                aria-label="قفل التطبيق الآن"
              >
                <Lock className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => openNewTransaction(undefined, 'debt')}
              className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg bg-forest-700 dark:bg-gold-500 px-2.5 sm:px-3.5 lg:px-4 py-2 text-xs lg:text-sm font-bold text-white dark:text-obsidian hover:bg-forest-800 dark:hover:bg-gold-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>
                حركة<span className="hidden sm:inline"> جديدة</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              className="lg:hidden p-1.5 sm:p-2 rounded-lg text-slate-600 dark:text-gold-400 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
              aria-label="تبديل المظهر"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="lg:hidden p-1.5 sm:p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
              aria-label="تسجيل الخروج"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Active View Body */}
        <main className="dinati-main flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-4 lg:px-8 py-5 sm:py-6 pb-[calc(5.75rem+env(safe-area-inset-bottom))] lg:pb-10">
          {(view === 'backup' || view === 'currencies') && (
            <div className="no-print lg:hidden mb-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 dark:bg-forest-950 p-1 text-xs">
              {(
                [
                  {id: 'currencies', label: 'العملات'},
                  {id: 'backup', label: 'النسخ والاشتراك'},
                ] as {id: AppView; label: string}[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setView(tab.id)}
                  className={`rounded-md py-2 font-medium whitespace-nowrap cursor-pointer ${
                    view === tab.id
                      ? 'bg-white dark:bg-forest-800 text-slate-900 dark:text-gold-300 shadow-xs'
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
              onOpenReminderForCustomer={(id) => setReminderCustomerId(id)}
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
              onOpenReminderForCustomer={(id) => setReminderCustomerId(id)}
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
              onOpenReceipt={(tx) => setReceiptTx(tx)}
              onOpenAuditTrail={() => setAuditOpen(true)}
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
              onForceLogout={() => void handleLogout()}
              onLockNow={() => setIsPinLocked(true)}
              onPinConfigChanged={() => setPinVersion((v) => v + 1)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="التنقل الرئيسي"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 min-h-16 pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-charcoal/95 backdrop-blur-md border-t border-slate-200 dark:border-forest-800 grid grid-cols-5 items-center"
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
              ? view === 'backup' || view === 'currencies'
              : view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`flex flex-col items-center justify-center gap-1 h-full min-h-[44px] transition-colors cursor-pointer ${
                active
                  ? 'text-forest-700 dark:text-gold-400'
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
        transactions={ledgerData.transactions}
        currencies={ledgerData.currencies}
        defaultCustomerId={txDefaultCustomerId}
        defaultType={txDefaultType}
        editingTx={editingTx}
        onSave={handleSaveTransaction}
      />

      <ReceiptModal
        open={Boolean(receiptTx)}
        onClose={() => setReceiptTx(null)}
        account={activeAccount}
        transaction={receiptTx}
        customer={
          receiptTx
            ? ledgerData.customers.find((c) => c.id === receiptTx.customerId) || null
            : null
        }
        customerTransactions={
          receiptTx
            ? ledgerData.transactions.filter((t) => t.customerId === receiptTx.customerId)
            : []
        }
        defaultCurrency={defaultCurrency}
      />

      <ReminderModal
        open={Boolean(reminderCustomerId)}
        onClose={() => setReminderCustomerId(null)}
        account={activeAccount}
        customer={
          reminderCustomerId
            ? ledgerData.customers.find((c) => c.id === reminderCustomerId) || null
            : null
        }
        customerTransactions={
          reminderCustomerId
            ? ledgerData.transactions.filter((t) => t.customerId === reminderCustomerId)
            : []
        }
        defaultCurrency={defaultCurrency}
      />

      <AuditTrailModal
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        account={activeAccount}
      />

      <AdminPanelModal
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
        onDataUpdated={syncAccountFromStorage}
        currentAccount={activeAccount}
      />

      <LocalMergeModal
        open={Boolean(mergePrompt)}
        customerCount={mergePrompt?.customers.length || 0}
        transactionCount={mergePrompt?.transactions.length || 0}
        storeNames={mergePrompt?.storeNames || []}
        busy={mergeBusy}
        onMerge={() => void handleConfirmLocalMerge()}
        onSkip={handleSkipLocalMerge}
      />

      {isPinLocked && activePinConfig && (
        <PinLockOverlay
          storeId={activeAccount.id}
          storeName={activeAccount.storeName}
          pinLength={activePinConfig.length}
          onUnlock={() => setIsPinLocked(false)}
          onSwitchAccount={() => {
            setIsPinLocked(false);
            void handleLogout();
          }}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
