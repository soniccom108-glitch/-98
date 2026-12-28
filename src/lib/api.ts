import {
  AdminAccountRow,
  AdminActivityEntry,
  AdminSubscriptionHistoryRow,
  CloudBackupSummary,
  Currency,
  Customer,
  LicensePlanId,
  StoreAccount,
  StoreLedgerData,
  SyncQueueItem,
  Transaction,
} from '../types/dinati';
import { authFetch } from './firebase';

interface ApiErrorBody {
  error?: string;
}

async function parseJsonOrThrow<T>(res: Response, fallbackMessage: string): Promise<T> {
  let body: (T & ApiErrorBody) | null = null;
  try {
    body = (await res.json()) as T & ApiErrorBody;
  } catch {
    body = null;
  }
  if (!res.ok) {
    throw new Error(body?.error || fallbackMessage);
  }
  if (!body) {
    throw new Error(fallbackMessage);
  }
  return body;
}

export async function fetchPublicSettings(): Promise<{ supportPhone: string; appVersion: string } | null> {
  try {
    const res = await fetch('/api/public/settings');
    if (!res.ok) return null;
    return (await res.json()) as { supportPhone: string; appVersion: string };
  } catch {
    return null;
  }
}

export interface MeApiResponse {
  user: {
    id: string;
    uid: string;
    email: string;
    storeName: string;
    ownerName: string;
    phone: string;
    role: 'merchant' | 'owner';
    createdAt: string;
    updatedAt: string;
  };
  subscription: {
    id: string;
    plan: LicensePlanId;
    priceUsd: number;
    status: 'active' | 'expired' | 'cancelled';
    startsAt: string;
    expiresAt: string | null;
  } | null;
  supportPhone: string;
}

export async function fetchMeAccount(): Promise<{ account: StoreAccount; supportPhone: string }> {
  const res = await authFetch('/api/me');
  const data = await parseJsonOrThrow<MeApiResponse>(res, 'تعذر تحميل بيانات الحساب السحابي.');
  const account: StoreAccount = {
    id: data.user.uid,
    storeName: data.user.storeName || 'متجر ديناتي',
    ownerName: data.user.ownerName || '',
    phone: data.user.phone || '',
    username: (data.user.email || '').split('@')[0] || 'store',
    email: data.user.email,
    role: data.user.role === 'owner' ? 'owner' : 'merchant',
    authMode: 'cloud',
    createdAt: data.user.createdAt,
    updatedAt: data.user.updatedAt,
    licenseKey: null,
    licensePlan: data.subscription?.plan || 'trial',
    licenseStatus: data.subscription?.status || 'active',
    licenseExpiresAt: data.subscription?.expiresAt ?? null,
  };
  return { account, supportPhone: data.supportPhone || '' };
}

export async function updateMeProfile(patch: {
  storeName?: string;
  ownerName?: string;
  phone?: string;
}): Promise<void> {
  const res = await authFetch('/api/me', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
  await parseJsonOrThrow(res, 'تعذر تحديث بيانات المتجر.');
}

export interface SyncApiResponse {
  acceptedKeys: string[];
  currencies: (Currency & { id: string })[];
  customers: Customer[];
  transactions: Transaction[];
  syncedAt: string;
}

export async function callSyncApi(items: SyncQueueItem[]): Promise<SyncApiResponse> {
  const res = await authFetch('/api/sync', {
    method: 'POST',
    body: JSON.stringify({
      items: items.map((i) => ({
        entity: i.entity,
        entityId: i.entityId,
        operation: i.operation,
        payload: i.payload,
      })),
    }),
  });
  return parseJsonOrThrow<SyncApiResponse>(res, 'تعذر إتمام المزامنة السحابية.');
}

export async function callCreateBackupApi(
  label: string,
  payload: StoreLedgerData
): Promise<CloudBackupSummary> {
  const res = await authFetch('/api/backups', {
    method: 'POST',
    body: JSON.stringify({ label, payload }),
  });
  const data = await parseJsonOrThrow<{ backup: CloudBackupSummary }>(
    res,
    'تعذر حفظ النسخة الاحتياطية.'
  );
  return data.backup;
}

export async function callListBackupsApi(): Promise<CloudBackupSummary[]> {
  const res = await authFetch('/api/backups');
  const data = await parseJsonOrThrow<{ backups: CloudBackupSummary[] }>(
    res,
    'تعذر تحميل قائمة النسخ الاحتياطية.'
  );
  return data.backups || [];
}

export async function callRestoreBackupApi(backupId: string): Promise<StoreLedgerData> {
  const res = await authFetch(`/api/backups/${encodeURIComponent(backupId)}`);
  const data = await parseJsonOrThrow<{ payload: StoreLedgerData }>(
    res,
    'تعذر تحميل محتوى النسخة الاحتياطية.'
  );
  return data.payload;
}

export async function callAdminListAccounts(search = ''): Promise<AdminAccountRow[]> {
  const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
  const res = await authFetch(`/api/admin/accounts${qs}`);
  const data = await parseJsonOrThrow<{ accounts: AdminAccountRow[] }>(
    res,
    'تعذر تحميل قائمة الحسابات.'
  );
  return data.accounts || [];
}

export async function callAdminActivateSubscription(
  targetUserId: string,
  plan: Exclude<LicensePlanId, 'trial'>,
  notes = ''
): Promise<void> {
  const res = await authFetch('/api/admin/subscriptions/activate', {
    method: 'POST',
    body: JSON.stringify({ targetUserId: Number(targetUserId), plan, notes }),
  });
  await parseJsonOrThrow(res, 'تعذر تفعيل الاشتراك.');
}

export async function callAdminCancelSubscription(
  subscriptionId: string,
  notes = ''
): Promise<void> {
  const res = await authFetch(`/api/admin/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ notes }),
  });
  await parseJsonOrThrow(res, 'تعذر إلغاء الاشتراك.');
}

export async function callAdminSubscriptionHistory(
  targetUserId?: string
): Promise<AdminSubscriptionHistoryRow[]> {
  const qs = targetUserId ? `?userId=${encodeURIComponent(targetUserId)}` : '';
  const res = await authFetch(`/api/admin/subscriptions/history${qs}`);
  const data = await parseJsonOrThrow<{ history: AdminSubscriptionHistoryRow[] }>(
    res,
    'تعذر تحميل سجل الاشتراكات.'
  );
  return data.history || [];
}

export async function callAdminActivityLogs(limit = 100): Promise<AdminActivityEntry[]> {
  const res = await authFetch(`/api/admin/logs?limit=${encodeURIComponent(String(limit))}`);
  const data = await parseJsonOrThrow<{ logs: AdminActivityEntry[] }>(
    res,
    'تعذر تحميل سجل النشاط.'
  );
  return data.logs || [];
}

export async function callAdminUpdateSupportPhone(supportPhone: string): Promise<string> {
  const res = await authFetch('/api/admin/settings', {
    method: 'PUT',
    body: JSON.stringify({ supportPhone }),
  });
  const data = await parseJsonOrThrow<{ supportPhone: string }>(
    res,
    'تعذر حفظ رقم تواصل الإدارة.'
  );
  return data.supportPhone || '';
}
