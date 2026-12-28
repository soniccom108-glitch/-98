import {
  AdminActivityEntry,
  AdminSettings,
  BackupPayload,
  Currency,
  Customer,
  LicensePlanId,
  LicensePlanSpec,
  LicenseRecord,
  StoreAccount,
  StoreLedgerData,
  Transaction,
} from '../types/dinati';
import {hashSecret, verifySecret} from './crypto';
import {idbSaveLedger} from './offlineDb';

export const APP_VERSION = 'v2.0';

const KEYS = {
  ACCOUNTS: 'dinati_accounts_v1',
  ACTIVE_STORE_ID: 'dinati_active_store_id_v1',
  LICENSES: 'dinati_licenses_v1',
  ADMIN: 'dinati_admin_settings_v2',
  ADMIN_LOGS: 'dinati_admin_logs_v2',
  THEME: 'dinati_theme_v2',
  storeData: (storeId: string) => `dinati_store_data_v1_${storeId}`,
};

/** Exact Dinati 2.0 subscription plans — manual verification outside the app only. */
export const LICENSE_PLANS: LicensePlanSpec[] = [
  {
    id: 'weekly',
    nameAr: 'أسبوعي',
    subtitleAr: 'للتجربة العملية السريعة',
    priceUsd: 13,
    durationDays: 7,
    durationLabelAr: '7 أيام',
  },
  {
    id: 'monthly',
    nameAr: 'شهري',
    subtitleAr: 'للمتاجر الصغيرة والمتوسطة',
    priceUsd: 35,
    durationDays: 30,
    durationLabelAr: '30 يوماً',
    recommended: true,
  },
  {
    id: 'annual',
    nameAr: 'سنوي',
    subtitleAr: 'خيار التوفير للاستخدام المستمر',
    priceUsd: 220,
    durationDays: 365,
    durationLabelAr: '365 يوماً',
  },
  {
    id: 'lifetime',
    nameAr: 'دائم',
    subtitleAr: 'دفعة واحدة — لا ينتهي أبداً',
    priceUsd: 399,
    durationDays: null,
    durationLabelAr: 'مدى الحياة',
  },
];

export const DEFAULT_CURRENCIES: Currency[] = [
  {
    code: 'SYP',
    name: 'الليرة السورية',
    symbol: 'ل.س',
    rateToBase: 1,
    isDefault: true,
    updatedAt: new Date().toISOString(),
  },
  {
    code: 'USD',
    name: 'الدولار الأمريكي',
    symbol: '$',
    rateToBase: 14500,
    isDefault: false,
    updatedAt: new Date().toISOString(),
  },
];

export const DEFAULT_ADMIN_SETTINGS: AdminSettings = {
  supportPhone: '',
  androidApkUrl: '',
  windowsExeUrl: '',
  appVersion: APP_VERSION,
};

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizePlanId(plan: string | null | undefined): LicensePlanId | null {
  if (!plan) return null;
  if (plan === 'yearly') return 'annual';
  if (
    plan === 'trial' ||
    plan === 'weekly' ||
    plan === 'monthly' ||
    plan === 'annual' ||
    plan === 'lifetime'
  ) {
    return plan;
  }
  return null;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function generateLicenseKey(plan: LicensePlanId): string {
  const tag =
    plan === 'trial'
      ? 'TR'
      : plan === 'weekly'
        ? 'WK'
        : plan === 'monthly'
          ? 'MO'
          : plan === 'annual'
            ? 'YR'
            : 'LF';
  const part = () => {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
  };
  return `DNT-${tag}-${part()}-${part()}-${part()}`;
}

export function getAccounts(): StoreAccount[] {
  const list = safeParse<StoreAccount[]>(localStorage.getItem(KEYS.ACCOUNTS), []);
  return list.map((acc) => ({
    ...acc,
    licensePlan: normalizePlanId(acc.licensePlan),
  }));
}

export function saveAccounts(accounts: StoreAccount[]): void {
  localStorage.setItem(KEYS.ACCOUNTS, JSON.stringify(accounts));
}

export function getActiveStoreId(): string | null {
  return localStorage.getItem(KEYS.ACTIVE_STORE_ID);
}

export function setActiveStoreId(storeId: string | null): void {
  if (storeId) {
    localStorage.setItem(KEYS.ACTIVE_STORE_ID, storeId);
  } else {
    localStorage.removeItem(KEYS.ACTIVE_STORE_ID);
  }
}

export function getStoreData(storeId: string): StoreLedgerData {
  const raw = safeParse<StoreLedgerData | null>(localStorage.getItem(KEYS.storeData(storeId)), null);
  if (!raw || !Array.isArray(raw.currencies) || raw.currencies.length === 0) {
    const initial: StoreLedgerData = {
      customers: [],
      transactions: [],
      currencies: DEFAULT_CURRENCIES.map((c) => ({...c, updatedAt: new Date().toISOString()})),
    };
    saveStoreData(storeId, initial);
    return initial;
  }
  return {
    customers: Array.isArray(raw.customers) ? raw.customers : [],
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    currencies: raw.currencies,
  };
}

export function saveStoreData(storeId: string, data: StoreLedgerData): void {
  localStorage.setItem(KEYS.storeData(storeId), JSON.stringify(data));
  void idbSaveLedger(storeId, data);
}

export function getLicenses(): LicenseRecord[] {
  const list = safeParse<LicenseRecord[]>(localStorage.getItem(KEYS.LICENSES), []);
  return list.map((l) => ({...l, plan: normalizePlanId(l.plan) || 'weekly'}));
}

export function saveLicenses(licenses: LicenseRecord[]): void {
  localStorage.setItem(KEYS.LICENSES, JSON.stringify(licenses));
}

export function getAdminSettings(): AdminSettings {
  const saved = safeParse<Partial<AdminSettings>>(localStorage.getItem(KEYS.ADMIN), {});
  return {
    ...DEFAULT_ADMIN_SETTINGS,
    ...saved,
  };
}

export function saveAdminSettings(settings: AdminSettings): void {
  localStorage.setItem(KEYS.ADMIN, JSON.stringify(settings));
}

export function getLocalAdminLogs(): AdminActivityEntry[] {
  return safeParse<AdminActivityEntry[]>(localStorage.getItem(KEYS.ADMIN_LOGS), []);
}

export function appendLocalAdminLog(entry: Omit<AdminActivityEntry, 'id' | 'createdAt'>): void {
  const logs = getLocalAdminLogs();
  const next: AdminActivityEntry = {
    id: generateId('log'),
    createdAt: new Date().toISOString(),
    ...entry,
  };
  localStorage.setItem(KEYS.ADMIN_LOGS, JSON.stringify([next, ...logs].slice(0, 200)));
}

/** Dark obsidian theme is the Dinati 2.0 default. */
export function getThemePreference(): 'light' | 'dark' {
  const val = localStorage.getItem(KEYS.THEME);
  return val === 'light' ? 'light' : 'dark';
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  localStorage.setItem(KEYS.THEME, theme);
}

export async function createStoreAccount(params: {
  storeName: string;
  ownerName: string;
  phone: string;
  username: string;
  email?: string;
  password: string;
  seedSampleData?: boolean;
}): Promise<{account: StoreAccount; error?: string}> {
  const accounts = getAccounts();
  const cleanUsername = params.username.trim().toLowerCase();
  if (!params.storeName.trim() || !cleanUsername || !params.password.trim()) {
    return {
      account: {} as StoreAccount,
      error: 'يرجى تعبئة اسم المتجر واسم المستخدم وكلمة المرور.',
    };
  }
  if (params.password.length < 6) {
    return {
      account: {} as StoreAccount,
      error: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.',
    };
  }
  if (accounts.some((a) => a.username.toLowerCase() === cleanUsername)) {
    return {
      account: {} as StoreAccount,
      error: 'اسم المستخدم مسجل مسبقاً. اختر اسماً آخر أو سجّل الدخول.',
    };
  }

  const nowIso = new Date().toISOString();
  const trialExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const trialKey = generateLicenseKey('trial');
  const passwordHash = await hashSecret(params.password);

  const account: StoreAccount = {
    id: generateId('store'),
    storeName: params.storeName.trim(),
    ownerName: params.ownerName.trim() || params.storeName.trim(),
    phone: params.phone.trim(),
    username: params.username.trim(),
    email: params.email?.trim() || undefined,
    passwordHash,
    role: 'merchant',
    authMode: 'local',
    createdAt: nowIso,
    updatedAt: nowIso,
    licenseKey: trialKey,
    licensePlan: 'trial',
    licenseStatus: 'active',
    licenseExpiresAt: trialExpires,
  };

  saveAccounts([account, ...accounts]);

  const licenses = getLicenses();
  const record: LicenseRecord = {
    key: trialKey,
    plan: 'trial',
    priceUsd: 0,
    durationDays: 7,
    status: 'active',
    assignedStoreId: account.id,
    assignedStoreName: account.storeName,
    createdAt: account.createdAt,
    activatedAt: account.createdAt,
    expiresAt: trialExpires,
  };
  saveLicenses([record, ...licenses]);

  const initialData: StoreLedgerData = params.seedSampleData
    ? buildSampleLedgerData()
    : {
        customers: [],
        transactions: [],
        currencies: DEFAULT_CURRENCIES.map((c) => ({...c, updatedAt: nowIso})),
      };
  saveStoreData(account.id, initialData);
  setActiveStoreId(account.id);

  return {account};
}

export async function authenticateLocalStore(
  username: string,
  password: string
): Promise<{account?: StoreAccount; error?: string}> {
  const accounts = getAccounts();
  const cleanUser = username.trim().toLowerCase();
  const idx = accounts.findIndex((a) => a.username.trim().toLowerCase() === cleanUser);
  if (idx === -1) {
    return {error: 'اسم المستخدم أو كلمة المرور غير صحيحة.'};
  }
  const acc = accounts[idx];

  let ok = false;
  if (acc.passwordHash) {
    ok = await verifySecret(password, acc.passwordHash);
  } else if (acc.password && acc.password === password) {
    // Seamless migration of legacy plaintext local accounts to salted SHA-256 hash
    ok = true;
    const upgraded: StoreAccount = {
      ...acc,
      passwordHash: await hashSecret(password),
      password: undefined,
      updatedAt: new Date().toISOString(),
    };
    accounts[idx] = upgraded;
    saveAccounts(accounts);
    setActiveStoreId(upgraded.id);
    return {account: upgraded};
  }

  if (!ok) {
    return {error: 'اسم المستخدم أو كلمة المرور غير صحيحة.'};
  }
  setActiveStoreId(acc.id);
  return {account: acc};
}

function buildSampleLedgerData(): StoreLedgerData {
  const now = new Date();
  const fmtDate = (daysAgo: number) => {
    const d = new Date(now.getTime() - daysAgo * 86400000);
    return d.toISOString().slice(0, 10);
  };
  const iso = now.toISOString();
  const c1: Customer = {
    id: generateId('cust'),
    name: 'أبو محمود الحلبي',
    phone: '963944123456',
    address: 'حي السبيل — شارع السوق',
    notes: 'عميل دائم — سداد أسبوعي',
    createdAt: new Date(now.getTime() - 20 * 86400000).toISOString(),
    updatedAt: iso,
  };
  const c2: Customer = {
    id: generateId('cust'),
    name: 'سوبرماركت النور',
    phone: '963933654321',
    address: 'شارع النيل',
    notes: 'جملة مواد غذائية',
    createdAt: new Date(now.getTime() - 12 * 86400000).toISOString(),
    updatedAt: iso,
  };
  const c3: Customer = {
    id: generateId('cust'),
    name: 'خالد العلي',
    phone: '963955987654',
    address: 'الحمدانية — الحي الثالث',
    notes: '',
    createdAt: new Date(now.getTime() - 6 * 86400000).toISOString(),
    updatedAt: iso,
  };

  const txs: Transaction[] = [
    {
      id: generateId('tx'),
      customerId: c1.id,
      type: 'debt',
      items: [
        {id: generateId('it'), name: 'سكر أبيض (كيس 10 كغ)', quantity: 2, unitPrice: 120000},
        {id: generateId('it'), name: 'زيت نباتي (4 لتر)', quantity: 1, unitPrice: 95000},
      ],
      note: 'طلبية بداية الأسبوع',
      amount: 335000,
      currencyCode: 'SYP',
      currencySymbol: 'ل.س',
      exchangeRateSnapshot: 1,
      baseAmount: 335000,
      date: fmtDate(4),
      time: '10:35',
      createdAt: new Date(now.getTime() - 4 * 86400000).toISOString(),
      updatedAt: iso,
    },
    {
      id: generateId('tx'),
      customerId: c1.id,
      type: 'payment',
      items: [],
      note: 'دفعة نقدية على الحساب',
      amount: 150000,
      currencyCode: 'SYP',
      currencySymbol: 'ل.س',
      exchangeRateSnapshot: 1,
      baseAmount: 150000,
      date: fmtDate(1),
      time: '17:20',
      createdAt: new Date(now.getTime() - 1 * 86400000).toISOString(),
      updatedAt: iso,
    },
    {
      id: generateId('tx'),
      customerId: c2.id,
      type: 'debt',
      items: [
        {id: generateId('it'), name: 'كرتونة شاي أسود', quantity: 1, unitPrice: 45},
        {id: generateId('it'), name: 'قهوة برازيلية (5 كغ)', quantity: 2, unitPrice: 38},
      ],
      note: 'فاتورة جملة بالدولار',
      amount: 121,
      currencyCode: 'USD',
      currencySymbol: '$',
      exchangeRateSnapshot: 14500,
      baseAmount: 121 * 14500,
      date: fmtDate(2),
      time: '14:15',
      createdAt: new Date(now.getTime() - 2 * 86400000).toISOString(),
      updatedAt: iso,
    },
    {
      id: generateId('tx'),
      customerId: c3.id,
      type: 'debt',
      items: [
        {id: generateId('it'), name: 'أرز بسمتي (5 كغ)', quantity: 2, unitPrice: 110000},
      ],
      note: 'تسليم مباشر',
      amount: 220000,
      currencyCode: 'SYP',
      currencySymbol: 'ل.س',
      exchangeRateSnapshot: 1,
      baseAmount: 220000,
      date: fmtDate(0),
      time: '09:40',
      createdAt: iso,
      updatedAt: iso,
    },
  ];

  return {
    customers: [c1, c2, c3],
    transactions: txs,
    currencies: DEFAULT_CURRENCIES.map((c) => ({...c, updatedAt: iso})),
  };
}

export function buildBackupPayload(account: StoreAccount, data: StoreLedgerData): BackupPayload {
  return {
    app: 'dinati',
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    store: {
      storeName: account.storeName,
      ownerName: account.ownerName,
      phone: account.phone,
      username: account.username,
      email: account.email,
    },
    data,
  };
}

export function validateBackupPayload(raw: unknown): {valid: boolean; data?: StoreLedgerData; error?: string} {
  if (!raw || typeof raw !== 'object') {
    return {valid: false, error: 'صيغة ملف JSON غير صالحة.'};
  }
  const obj = raw as Partial<BackupPayload>;
  if (obj.app !== 'dinati' || !obj.data) {
    return {valid: false, error: 'هذا الملف ليس نسخة احتياطية صادرة من تطبيق ديناتي.'};
  }
  const {customers, transactions, currencies} = obj.data;
  if (!Array.isArray(customers) || !Array.isArray(transactions) || !Array.isArray(currencies)) {
    return {valid: false, error: 'بيانات النسخة الاحتياطية غير مكتملة.'};
  }
  if (currencies.length === 0) {
    return {valid: false, error: 'يجب أن تحتوي النسخة الاحتياطية على عملة واحدة على الأقل.'};
  }
  return {valid: true, data: {customers, transactions, currencies}};
}

export function isLicenseActive(
  account: Pick<StoreAccount, 'licensePlan' | 'licenseExpiresAt' | 'licenseStatus'>
): boolean {
  if (account.licenseStatus === 'cancelled' || account.licenseStatus === 'expired') {
    return false;
  }
  if (account.licensePlan === 'lifetime') {
    return true;
  }
  if (!account.licenseExpiresAt) return false;
  return new Date(account.licenseExpiresAt).getTime() > Date.now();
}

export function getDaysRemaining(
  expiresAt: string | null,
  plan?: LicensePlanId | null
): number | null {
  if (plan === 'lifetime') return null;
  if (!expiresAt) return null;
  const diff = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / 86400000));
}

export function getPlanSpec(planId: LicensePlanId | string | null): LicensePlanSpec | undefined {
  const norm = normalizePlanId(planId);
  if (!norm) return undefined;
  if (norm === 'trial') {
    return {
      id: 'trial',
      nameAr: 'تجريبي',
      subtitleAr: 'فترة تجربة تلقائية',
      priceUsd: 0,
      durationDays: 7,
      durationLabelAr: '7 أيام',
    };
  }
  return LICENSE_PLANS.find((p) => p.id === norm);
}

export function calculateSubscriptionExpiry(
  planId: LicensePlanId,
  fromDate: Date = new Date()
): string | null {
  if (planId === 'lifetime') return null;
  const spec = getPlanSpec(planId);
  const days = spec?.durationDays ?? 7;
  return new Date(fromDate.getTime() + days * 86400000).toISOString();
}

export function activateLicenseForStore(
  storeId: string,
  rawKey: string
): {ok: boolean; message: string; updatedAccount?: StoreAccount} {
  const key = rawKey.trim().toUpperCase();
  if (!key) return {ok: false, message: 'يرجى إدخال مفتاح الترخيص.'};

  const licenses = getLicenses();
  const idx = licenses.findIndex((l) => l.key.toUpperCase() === key);
  if (idx === -1) {
    return {ok: false, message: 'مفتاح الترخيص غير موجود. تواصل مع الدعم للحصول على مفتاح صالح.'};
  }
  const rec = licenses[idx];
  if (rec.status === 'revoked') {
    return {ok: false, message: 'تم إلغاء هذا المفتاح مسبقاً.'};
  }
  if (rec.assignedStoreId && rec.assignedStoreId !== storeId) {
    return {ok: false, message: 'هذا المفتاح مربوط بمتجر آخر بالفعل.'};
  }

  const accounts = getAccounts();
  const accIdx = accounts.findIndex((a) => a.id === storeId);
  if (accIdx === -1) {
    return {ok: false, message: 'تعذر العثور على الحساب النشط.'};
  }

  const now = new Date();
  const expiresAt = calculateSubscriptionExpiry(rec.plan, now);

  const updatedRec: LicenseRecord = {
    ...rec,
    status: 'active',
    assignedStoreId: storeId,
    assignedStoreName: accounts[accIdx].storeName,
    activatedAt: now.toISOString(),
    expiresAt,
  };
  licenses[idx] = updatedRec;
  saveLicenses(licenses);

  const updatedAcc: StoreAccount = {
    ...accounts[accIdx],
    licenseKey: updatedRec.key,
    licensePlan: updatedRec.plan,
    licenseStatus: 'active',
    licenseExpiresAt: updatedRec.expiresAt,
    updatedAt: now.toISOString(),
  };
  accounts[accIdx] = updatedAcc;
  saveAccounts(accounts);

  appendLocalAdminLog({
    actorEmail: 'owner_local',
    targetStoreName: updatedAcc.storeName,
    action: 'license_key_activated',
    details: {key: updatedRec.key, plan: updatedRec.plan},
  });

  const planName = getPlanSpec(updatedRec.plan)?.nameAr ?? updatedRec.plan;
  return {
    ok: true,
    message: `تم تفعيل باقة «${planName}» بنجاح.`,
    updatedAccount: updatedAcc,
  };
}
