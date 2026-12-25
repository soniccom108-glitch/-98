import {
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

export const APP_VERSION = 'v1.2';

const KEYS = {
  ACCOUNTS: 'dinati_accounts_v1',
  ACTIVE_STORE_ID: 'dinati_active_store_id_v1',
  LICENSES: 'dinati_licenses_v1',
  ADMIN: 'dinati_admin_settings_v1',
  THEME: 'dinati_theme_v1',
  storeData: (storeId: string) => `dinati_store_data_v1_${storeId}`,
};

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
    priceUsd: 25,
    durationDays: 30,
    durationLabelAr: '30 يوماً',
    recommended: true,
  },
  {
    id: 'yearly',
    nameAr: 'سنوي',
    subtitleAr: 'توفير 60% للاستخدام المستمر',
    priceUsd: 120,
    durationDays: 365,
    durationLabelAr: '365 يوماً',
  },
  {
    id: 'lifetime',
    nameAr: 'دائم',
    subtitleAr: 'دفعة واحدة مدى الحياة',
    priceUsd: 400,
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
  adminUsername: 'abood2004',
  adminPassword: 'abppd20042004',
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

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function generateLicenseKey(plan: LicensePlanId): string {
  const tag =
    plan === 'weekly' ? 'WK' : plan === 'monthly' ? 'MO' : plan === 'yearly' ? 'YR' : 'LF';
  const part = () =>
    Math.random()
      .toString(36)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .padEnd(4, 'X')
      .slice(0, 4);
  return `DNT-${tag}-${part()}-${part()}-${part()}`;
}

export function getAccounts(): StoreAccount[] {
  return safeParse<StoreAccount[]>(localStorage.getItem(KEYS.ACCOUNTS), []);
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
}

export function getLicenses(): LicenseRecord[] {
  return safeParse<LicenseRecord[]>(localStorage.getItem(KEYS.LICENSES), []);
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

export function getThemePreference(): 'light' | 'dark' {
  const val = localStorage.getItem(KEYS.THEME);
  return val === 'dark' ? 'dark' : 'light';
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  localStorage.setItem(KEYS.THEME, theme);
}

export function createStoreAccount(params: {
  storeName: string;
  ownerName: string;
  phone: string;
  username: string;
  password: string;
  seedSampleData?: boolean;
}): {account: StoreAccount; error?: string} {
  const accounts = getAccounts();
  const cleanUsername = params.username.trim().toLowerCase();
  if (!params.storeName.trim() || !cleanUsername || !params.password.trim()) {
    return {
      account: {} as StoreAccount,
      error: 'يرجى تعبئة اسم المتجر واسم المستخدم وكلمة المرور.',
    };
  }
  if (accounts.some((a) => a.username.toLowerCase() === cleanUsername)) {
    return {
      account: {} as StoreAccount,
      error: 'اسم المستخدم مسجل مسبقاً. اختر اسماً آخر أو سجّل الدخول.',
    };
  }

  const trialExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const trialKey = generateLicenseKey('weekly');
  const account: StoreAccount = {
    id: generateId('store'),
    storeName: params.storeName.trim(),
    ownerName: params.ownerName.trim() || params.storeName.trim(),
    phone: params.phone.trim(),
    username: params.username.trim(),
    password: params.password,
    createdAt: new Date().toISOString(),
    licenseKey: trialKey,
    licensePlan: 'weekly',
    licenseExpiresAt: trialExpires,
  };

  saveAccounts([account, ...accounts]);

  // Automatically register store account in the license registry
  const licenses = getLicenses();
  const record: LicenseRecord = {
    key: trialKey,
    plan: 'weekly',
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
        currencies: DEFAULT_CURRENCIES.map((c) => ({...c, updatedAt: new Date().toISOString()})),
      };
  saveStoreData(account.id, initialData);
  setActiveStoreId(account.id);

  return {account};
}

function buildSampleLedgerData(): StoreLedgerData {
  const now = new Date();
  const fmtDate = (daysAgo: number) => {
    const d = new Date(now.getTime() - daysAgo * 86400000);
    return d.toISOString().slice(0, 10);
  };
  const c1: Customer = {
    id: generateId('cust'),
    name: 'أبو محمود الحلبي',
    phone: '963944123456',
    address: 'حي السبيل — شارع السوق',
    notes: 'عميل دائم — سداد أسبوعي',
    createdAt: new Date(now.getTime() - 20 * 86400000).toISOString(),
  };
  const c2: Customer = {
    id: generateId('cust'),
    name: 'سوبرماركت النور',
    phone: '963933654321',
    address: 'شارع النيل',
    notes: 'جملة مواد غذائية',
    createdAt: new Date(now.getTime() - 12 * 86400000).toISOString(),
  };
  const c3: Customer = {
    id: generateId('cust'),
    name: 'خالد العلي',
    phone: '963955987654',
    address: 'الحمدانية — الحي الثالث',
    notes: '',
    createdAt: new Date(now.getTime() - 6 * 86400000).toISOString(),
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
      createdAt: now.toISOString(),
    },
  ];

  return {
    customers: [c1, c2, c3],
    transactions: txs,
    currencies: DEFAULT_CURRENCIES.map((c) => ({...c, updatedAt: now.toISOString()})),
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

export function isLicenseActive(account: StoreAccount): boolean {
  if (!account.licenseKey) return false;
  if (!account.licenseExpiresAt) return account.licensePlan === 'lifetime';
  return new Date(account.licenseExpiresAt).getTime() > Date.now();
}

export function getDaysRemaining(expiresAt: string | null): number | null {
  if (!expiresAt) return null;
  const diff = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / 86400000));
}

export function getPlanSpec(planId: LicensePlanId | null): LicensePlanSpec | undefined {
  if (!planId) return undefined;
  return LICENSE_PLANS.find((p) => p.id === planId);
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
  const expiresAt =
    rec.durationDays === null
      ? null
      : new Date(now.getTime() + rec.durationDays * 86400000).toISOString();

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
    licenseExpiresAt: updatedRec.expiresAt,
  };
  accounts[accIdx] = updatedAcc;
  saveAccounts(accounts);

  const planName = getPlanSpec(updatedRec.plan)?.nameAr ?? updatedRec.plan;
  return {
    ok: true,
    message: `تم تفعيل باقة «${planName}» بنجاح.`,
    updatedAccount: updatedAcc,
  };
}
