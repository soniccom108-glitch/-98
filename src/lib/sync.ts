import {
  CloudBackupSummary,
  Currency,
  StoreAccount,
  StoreLedgerData,
  SyncQueueItem,
} from '../types/dinati';
import {
  callCreateBackupApi,
  callListBackupsApi,
  callRestoreBackupApi,
  callSyncApi,
} from './api';
import { isFirebaseConfigured } from './firebase';
import {
  enqueueSyncItem,
  getSyncMeta,
  listSyncQueue,
  removeSyncQueueKeys,
  setSyncMeta,
} from './offlineDb';

/**
 * Pure last-write-wins merge utility with tombstone support.
 * Used both during live cloud sync and in automated unit tests.
 */
export function mergeRecordsByUpdatedAt<
  T extends { id: string; updatedAt?: string; createdAt?: string; deletedAt?: string | null }
>(localList: T[], remoteList: T[]): T[] {
  const byId = new Map<string, T>();
  const ts = (item: T) =>
    Date.parse(item.updatedAt || item.deletedAt || item.createdAt || '1970-01-01T00:00:00.000Z') || 0;

  for (const item of localList) {
    byId.set(item.id, item);
  }
  for (const remote of remoteList) {
    const existing = byId.get(remote.id);
    if (!existing || ts(remote) >= ts(existing)) {
      byId.set(remote.id, remote);
    }
  }
  return Array.from(byId.values());
}

export function stripDeleted<T extends { deletedAt?: string | null }>(items: T[]): T[] {
  return items.filter((i) => !i.deletedAt);
}

export async function queueEntityChange(params: {
  storeId: string;
  entity: SyncQueueItem['entity'];
  entityId: string;
  operation: SyncQueueItem['operation'];
  payload: unknown;
}): Promise<void> {
  const key = `${params.storeId}:${params.entity}:${params.entityId}`;
  await enqueueSyncItem({
    key,
    storeId: params.storeId,
    entity: params.entity,
    entityId: params.entityId,
    operation: params.operation,
    payload: params.payload,
    queuedAt: new Date().toISOString(),
  });
}

export async function getPendingSyncCount(storeId: string): Promise<number> {
  const q = await listSyncQueue(storeId);
  return q.length;
}

export async function getLastSyncedAt(storeId: string): Promise<string | null> {
  return getSyncMeta(`last_sync_${storeId}`);
}

export interface SyncResult {
  ok: boolean;
  mergedData: StoreLedgerData;
  pendingCount: number;
  syncedAt: string | null;
  error?: string;
}

export async function pushAndPullCloud(
  account: StoreAccount,
  localData: StoreLedgerData
): Promise<SyncResult> {
  if (!isFirebaseConfigured || account.authMode !== 'cloud') {
    return {
      ok: false,
      mergedData: localData,
      pendingCount: 0,
      syncedAt: null,
      error: 'الحساب يعمل بالوضع المحلي حالياً.',
    };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      mergedData: localData,
      pendingCount: await getPendingSyncCount(account.id),
      syncedAt: await getLastSyncedAt(account.id),
      error: 'لا يوجد اتصال بالإنترنت حالياً.',
    };
  }

  try {
    const queue = await listSyncQueue(account.id);
    const snapshot = await callSyncApi(queue);

    // Clear only queue keys that were accepted by the server.
    const acceptedSet = new Set(snapshot.acceptedKeys);
    const processedKeys = queue
      .filter((item) => acceptedSet.has(`${item.entity}:${item.entityId}`))
      .map((item) => item.key);
    await removeSyncQueueKeys(account.id, processedKeys);

    const localCurrWithIds: (Currency & { id: string })[] = localData.currencies.map((c) => ({
      ...c,
      id: c.code,
    }));
    const mergedCurrencies = stripDeleted(
      mergeRecordsByUpdatedAt(localCurrWithIds, snapshot.currencies)
    );
    const mergedCustomers = stripDeleted(
      mergeRecordsByUpdatedAt(localData.customers, snapshot.customers)
    );
    const mergedTransactions = stripDeleted(
      mergeRecordsByUpdatedAt(localData.transactions, snapshot.transactions)
    );

    await setSyncMeta(`last_sync_${account.id}`, snapshot.syncedAt);

    return {
      ok: true,
      mergedData: {
        currencies: mergedCurrencies.length > 0 ? mergedCurrencies : localData.currencies,
        customers: mergedCustomers,
        transactions: mergedTransactions,
      },
      pendingCount: await getPendingSyncCount(account.id),
      syncedAt: snapshot.syncedAt,
    };
  } catch (err) {
    return {
      ok: false,
      mergedData: localData,
      pendingCount: await getPendingSyncCount(account.id),
      syncedAt: await getLastSyncedAt(account.id),
      error: err instanceof Error ? err.message : 'تعذرت المزامنة حالياً.',
    };
  }
}

export async function createCloudBackup(
  account: StoreAccount,
  data: StoreLedgerData,
  label = 'نسخة سحابية يدوية'
): Promise<{ ok: boolean; backup?: CloudBackupSummary; error?: string }> {
  if (!isFirebaseConfigured || account.authMode !== 'cloud') {
    return { ok: false, error: 'النسخ السحابي يتطلب تسجيل الدخول بحساب سحابي.' };
  }
  try {
    const backup = await callCreateBackupApi(label.trim() || 'نسخة سحابية', data);
    return { ok: true, backup };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر حفظ النسخة الاحتياطية.',
    };
  }
}

export async function listCloudBackups(
  account: StoreAccount
): Promise<{ ok: boolean; backups: CloudBackupSummary[]; error?: string }> {
  if (!isFirebaseConfigured || account.authMode !== 'cloud') {
    return { ok: false, backups: [], error: 'النسخ السحابي يتطلب تسجيل الدخول بحساب سحابي.' };
  }
  try {
    const backups = await callListBackupsApi();
    return { ok: true, backups };
  } catch (err) {
    return {
      ok: false,
      backups: [],
      error: err instanceof Error ? err.message : 'تعذر تحميل قائمة النسخ الاحتياطية.',
    };
  }
}

export async function restoreCloudBackupById(
  account: StoreAccount,
  backupId: string
): Promise<{ ok: boolean; data?: StoreLedgerData; error?: string }> {
  if (!isFirebaseConfigured || account.authMode !== 'cloud') {
    return { ok: false, error: 'الاستعادة السحابية تتطلب تسجيل الدخول بحساب سحابي.' };
  }
  try {
    const payload = await callRestoreBackupApi(backupId);
    if (!Array.isArray(payload.customers) || !Array.isArray(payload.transactions)) {
      return { ok: false, error: 'محتوى النسخة السحابية غير صالح.' };
    }
    return { ok: true, data: payload };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذرت الاستعادة من السحابة.',
    };
  }
}
