export type TransactionType = 'debt' | 'payment';

export type LicensePlanId = 'weekly' | 'monthly' | 'yearly' | 'lifetime';

export type StatementPeriod = 'daily' | 'monthly' | 'yearly' | 'all';

export type AppView =
  | 'dashboard'
  | 'customers'
  | 'ledger'
  | 'statements'
  | 'currencies'
  | 'backup'
  | 'downloads';

export interface Currency {
  code: string;
  name: string;
  symbol: string;
  /** How many base units (SYP) equal 1 unit of this currency. */
  rateToBase: number;
  isDefault?: boolean;
  updatedAt: string;
}

export interface TransactionItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface Transaction {
  id: string;
  customerId: string;
  type: TransactionType;
  items: TransactionItem[];
  note: string;
  amount: number;
  currencyCode: string;
  currencySymbol: string;
  /** Snapshot of exchange rate to base currency at transaction creation time. */
  exchangeRateSnapshot: number;
  /** Frozen base-currency equivalent so rate changes never alter archived balances. */
  baseAmount: number;
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm */
  time: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  createdAt: string;
}

export interface StoreLedgerData {
  customers: Customer[];
  transactions: Transaction[];
  currencies: Currency[];
}

export interface StoreAccount {
  id: string;
  storeName: string;
  ownerName: string;
  phone: string;
  username: string;
  password: string;
  createdAt: string;
  licenseKey: string | null;
  licensePlan: LicensePlanId | null;
  licenseExpiresAt: string | null;
}

export interface LicenseRecord {
  key: string;
  plan: LicensePlanId;
  priceUsd: number;
  durationDays: number | null;
  status: 'active' | 'unused' | 'revoked';
  assignedStoreId: string | null;
  assignedStoreName: string | null;
  createdAt: string;
  activatedAt: string | null;
  expiresAt: string | null;
}

export interface AdminSettings {
  adminUsername: string;
  adminPassword: string;
  supportPhone: string;
  androidApkUrl: string;
  windowsExeUrl: string;
  appVersion: string;
}

export interface LicensePlanSpec {
  id: LicensePlanId;
  nameAr: string;
  subtitleAr: string;
  priceUsd: number;
  durationDays: number | null;
  durationLabelAr: string;
  recommended?: boolean;
}

export interface BackupPayload {
  app: 'dinati';
  version: string;
  exportedAt: string;
  store: {
    storeName: string;
    ownerName: string;
    phone: string;
    username: string;
  };
  data: StoreLedgerData;
}
