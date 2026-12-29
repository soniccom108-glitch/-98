export type TransactionType = 'debt' | 'payment';

export type LicensePlanId = 'trial' | 'weekly' | 'monthly' | 'annual' | 'lifetime';

export type StatementPeriod = 'daily' | 'monthly' | 'yearly' | 'custom' | 'all';

export type UserRole = 'merchant' | 'owner';

export type AuthMode = 'local' | 'cloud' | 'supabase';

export type SyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'local_only';

export type AppView =
  | 'dashboard'
  | 'customers'
  | 'ledger'
  | 'statements'
  | 'currencies'
  | 'backup'
  | 'admin';

export interface Currency {
  id?: string;
  code: string;
  name: string;
  symbol: string;
  /** How many base units (SYP) equal 1 unit of this currency. */
  rateToBase: number;
  isDefault?: boolean;
  updatedAt: string;
  deletedAt?: string | null;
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
  /** Optional YYYY-MM-DD expected payment date (for debts) */
  dueDate?: string | null;
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string | null;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  /** Optional credit limit in the store's base/default currency. */
  creditLimit?: number | null;
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string | null;
}

export type ReminderTone = 'friendly' | 'followup' | 'formal';

export interface TransactionAuditSnapshot {
  type: TransactionType;
  amount: number;
  currencyCode: string;
  currencySymbol: string;
  date: string;
  time: string;
  dueDate?: string | null;
  note: string;
  itemsCount: number;
}

export interface TransactionAuditEntry {
  id: string;
  transactionId: string;
  customerName: string;
  action: 'created' | 'updated' | 'deleted';
  beforeSnapshot: TransactionAuditSnapshot | null;
  afterSnapshot: TransactionAuditSnapshot | null;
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
  email?: string;
  passwordHash?: string;
  /** Legacy field retained solely to migrate pre-2.0 localStorage records. */
  password?: string;
  role?: UserRole;
  authMode?: AuthMode;
  authProvider?: 'google' | 'email' | 'both';
  hasPassword?: boolean;
  hasRecoveryCode?: boolean;
  currentSessionId?: string | null;
  logoDataUrl?: string | null;
  statementFooter?: string;
  createdAt: string;
  updatedAt?: string;
  licenseKey: string | null;
  licensePlan: LicensePlanId | null;
  licenseStatus?: 'active' | 'expired' | 'cancelled';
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

export interface AdminActivityEntry {
  id: string;
  actorEmail: string;
  targetStoreName: string;
  action: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AdminAccountRow {
  id: string;
  email: string;
  storeName: string;
  ownerName: string;
  phone: string;
  role: UserRole;
  createdAt: string;
  activeSubscriptionId: string | null;
  activePlan: LicensePlanId | null;
  activePriceUsd: number | null;
  activeStatus: 'active' | 'expired' | 'cancelled' | null;
  activeExpiresAt: string | null;
}

export interface AdminSubscriptionHistoryRow {
  id: string;
  userId: string;
  storeName: string;
  email: string;
  plan: LicensePlanId;
  priceUsd: number;
  status: 'active' | 'expired' | 'cancelled';
  startsAt: string;
  expiresAt: string | null;
  notes: string;
  createdAt: string;
}

export interface AdminSettings {
  ownerPassHash?: string;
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

export interface SyncStatusInfo {
  state: SyncState;
  pendingCount: number;
  lastSyncedAt: string | null;
  errorMessage: string | null;
}

export interface SyncQueueItem {
  key: string;
  storeId: string;
  entity: 'customer' | 'transaction' | 'currency' | 'profile';
  entityId: string;
  operation: 'upsert' | 'delete';
  payload: unknown;
  queuedAt: string;
}

export interface CloudBackupSummary {
  id: string;
  label: string;
  kind?: 'manual' | 'daily_auto';
  dayKey?: string | null;
  appVersion: string;
  customerCount: number;
  transactionCount: number;
  createdAt: string;
}

export interface UserSessionInfo {
  id: string;
  deviceLabel: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isCurrent: boolean;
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
    email?: string;
  };
  data: StoreLedgerData;
}
