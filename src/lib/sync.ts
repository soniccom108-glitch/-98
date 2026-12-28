import {
  CloudBackupSummary,
  Currency,
  Customer,
  StoreAccount,
  StoreLedgerData,
  SyncQueueItem,
  Transaction,
} from '../types/dinati';
import {
  enqueueSyncItem,
  getSyncMeta,
  listSyncQueue,
  removeSyncQueueKeys,
  setSyncMeta,
} from './offlineDb';
import {formatSupabaseError, getSupabaseClient, isSupabaseConfigured} from './supabase';

/**
 * Pure last-write-wins merge utility with tombstone support.
 * Used both during live Supabase sync and in automated unit tests.
 */
export function mergeRecordsByUpdatedAt<
  T extends {id: string; updatedAt?: string; createdAt?: string; deletedAt?: string | null}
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

export function stripDeleted<T extends {deletedAt?: string | null}>(items: T[]): T[] {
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

function currencyRowId(userId: string, code: string): string {
  return `${userId}_${code.trim().toUpperCase()}`;
}

export async function pushAndPullSupabase(
  account: StoreAccount,
  localData: StoreLedgerData
): Promise<SyncResult> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseConfigured || account.authMode !== 'supabase') {
    return {
      ok: false,
      mergedData: localData,
      pendingCount: 0,
      syncedAt: null,
      error: 'المزامنة السحابية غير مفعلة — أضف إعدادات Supabase في ملف البيئة.',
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
    const processedKeys: string[] = [];

    // Push currencies -> customers -> transactions to preserve FK order
    const ordered = [...queue].sort((a, b) => {
      const rank = {profile: 0, currency: 1, customer: 2, transaction: 3};
      return rank[a.entity] - rank[b.entity];
    });

    for (const item of ordered) {
      if (item.entity === 'profile') {
        const p = item.payload as Partial<StoreAccount>;
        const {error} = await client
          .from('profiles')
          .update({
            store_name: p.storeName,
            owner_name: p.ownerName,
            phone: p.phone,
            updated_at: new Date().toISOString(),
          })
          .eq('id', account.id);
        if (error) throw error;
        processedKeys.push(item.key);
      } else if (item.entity === 'currency') {
        const c = item.payload as Currency;
        const {error} = await client.from('currencies').upsert(
          {
            id: currencyRowId(account.id, c.code),
            user_id: account.id,
            code: c.code,
            name: c.name,
            symbol: c.symbol,
            rate_to_base: c.rateToBase,
            is_default: Boolean(c.isDefault),
            deleted_at: item.operation === 'delete' ? new Date().toISOString() : c.deletedAt || null,
            updated_at: c.updatedAt || new Date().toISOString(),
          },
          {onConflict: 'user_id,code'}
        );
        if (error) throw error;
        processedKeys.push(item.key);
      } else if (item.entity === 'customer') {
        const c = item.payload as Customer;
        const {error} = await client.from('customers').upsert(
          {
            id: c.id,
            user_id: account.id,
            name: c.name,
            phone: c.phone,
            address: c.address,
            notes: c.notes,
            deleted_at: item.operation === 'delete' ? c.deletedAt || new Date().toISOString() : null,
            created_at: c.createdAt,
            updated_at: c.updatedAt || new Date().toISOString(),
          },
          {onConflict: 'id'}
        );
        if (error) throw error;
        processedKeys.push(item.key);
      } else if (item.entity === 'transaction') {
        const t = item.payload as Transaction;
        const {error} = await client.from('transactions').upsert(
          {
            id: t.id,
            user_id: account.id,
            customer_id: t.customerId,
            type: t.type,
            items: t.items,
            note: t.note,
            amount: t.amount,
            currency_code: t.currencyCode,
            currency_symbol: t.currencySymbol,
            exchange_rate_snapshot: t.exchangeRateSnapshot,
            base_amount: t.baseAmount,
            tx_date: t.date,
            tx_time: t.time,
            deleted_at: item.operation === 'delete' ? t.deletedAt || new Date().toISOString() : null,
            created_at: t.createdAt,
            updated_at: t.updatedAt || new Date().toISOString(),
          },
          {onConflict: 'id'}
        );
        if (error) throw error;
        processedKeys.push(item.key);
      }
    }

    await removeSyncQueueKeys(account.id, processedKeys);

    // Pull authoritative remote state (RLS scopes automatically to auth.uid())
    const [currRes, custRes, txRes] = await Promise.all([
      client.from('currencies').select('*').eq('user_id', account.id),
      client.from('customers').select('*').eq('user_id', account.id),
      client.from('transactions').select('*').eq('user_id', account.id),
    ]);

    if (currRes.error) throw currRes.error;
    if (custRes.error) throw custRes.error;
    if (txRes.error) throw txRes.error;

    const remoteCurrencies: (Currency & {id: string})[] = (currRes.data || []).map((row) => ({
      id: row.code as string,
      code: row.code as string,
      name: row.name as string,
      symbol: row.symbol as string,
      rateToBase: Number(row.rate_to_base),
      isDefault: Boolean(row.is_default),
      updatedAt: row.updated_at as string,
      deletedAt: (row.deleted_at as string | null) ?? null,
    }));

    const remoteCustomers: Customer[] = (custRes.data || []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      phone: (row.phone as string) || '',
      address: (row.address as string) || '',
      notes: (row.notes as string) || '',
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
      deletedAt: (row.deleted_at as string | null) ?? null,
    }));

    const remoteTransactions: Transaction[] = (txRes.data || []).map((row) => ({
      id: row.id as string,
      customerId: row.customer_id as string,
      type: row.type as 'debt' | 'payment',
      items: Array.isArray(row.items) ? row.items : [],
      note: (row.note as string) || '',
      amount: Number(row.amount),
      currencyCode: row.currency_code as string,
      currencySymbol: row.currency_symbol as string,
      exchangeRateSnapshot: Number(row.exchange_rate_snapshot),
      baseAmount: Number(row.base_amount),
      date: String(row.tx_date),
      time: String(row.tx_time || '00:00'),
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
      deletedAt: (row.deleted_at as string | null) ?? null,
    }));

    const localCurrWithIds: (Currency & {id: string})[] = localData.currencies.map((c) => ({
      ...c,
      id: c.code,
    }));
    const mergedCurrencies = stripDeleted(
      mergeRecordsByUpdatedAt(localCurrWithIds, remoteCurrencies)
    );
    const mergedCustomers = stripDeleted(
      mergeRecordsByUpdatedAt(localData.customers, remoteCustomers)
    );
    const mergedTransactions = stripDeleted(
      mergeRecordsByUpdatedAt(localData.transactions, remoteTransactions)
    );

    const syncedAt = new Date().toISOString();
    await setSyncMeta(`last_sync_${account.id}`, syncedAt);

    return {
      ok: true,
      mergedData: {
        currencies: mergedCurrencies.length > 0 ? mergedCurrencies : localData.currencies,
        customers: mergedCustomers,
        transactions: mergedTransactions,
      },
      pendingCount: await getPendingSyncCount(account.id),
      syncedAt,
    };
  } catch (err) {
    return {
      ok: false,
      mergedData: localData,
      pendingCount: await getPendingSyncCount(account.id),
      syncedAt: await getLastSyncedAt(account.id),
      error: formatSupabaseError(err),
    };
  }
}

export async function createCloudBackup(
  account: StoreAccount,
  data: StoreLedgerData,
  label = 'نسخة سحابية يدوية'
): Promise<{ok: boolean; backup?: CloudBackupSummary; error?: string}> {
  const client = getSupabaseClient();
  if (!client || account.authMode !== 'supabase') {
    return {ok: false, error: 'النسخ السحابي يتطلب ربط Supabase وتسجيل الدخول السحابي.'};
  }
  const {data: inserted, error} = await client
    .from('cloud_backups')
    .insert({
      user_id: account.id,
      label: label.trim() || 'نسخة سحابية',
      app_version: '2.0.0',
      customer_count: data.customers.length,
      transaction_count: data.transactions.length,
      payload: data,
    })
    .select('id, label, app_version, customer_count, transaction_count, created_at')
    .single();
  if (error || !inserted) {
    return {ok: false, error: formatSupabaseError(error)};
  }
  return {
    ok: true,
    backup: {
      id: inserted.id as string,
      label: inserted.label as string,
      appVersion: inserted.app_version as string,
      customerCount: Number(inserted.customer_count),
      transactionCount: Number(inserted.transaction_count),
      createdAt: inserted.created_at as string,
    },
  };
}

export async function listCloudBackups(
  account: StoreAccount
): Promise<{ok: boolean; backups: CloudBackupSummary[]; error?: string}> {
  const client = getSupabaseClient();
  if (!client || account.authMode !== 'supabase') {
    return {ok: false, backups: [], error: 'النسخ السحابي يتطلب ربط Supabase.'};
  }
  const {data, error} = await client
    .from('cloud_backups')
    .select('id, label, app_version, customer_count, transaction_count, created_at')
    .eq('user_id', account.id)
    .order('created_at', {ascending: false})
    .limit(20);
  if (error) return {ok: false, backups: [], error: formatSupabaseError(error)};
  return {
    ok: true,
    backups: (data || []).map((row) => ({
      id: row.id as string,
      label: row.label as string,
      appVersion: row.app_version as string,
      customerCount: Number(row.customer_count),
      transactionCount: Number(row.transaction_count),
      createdAt: row.created_at as string,
    })),
  };
}

export async function restoreCloudBackupById(
  account: StoreAccount,
  backupId: string
): Promise<{ok: boolean; data?: StoreLedgerData; error?: string}> {
  const client = getSupabaseClient();
  if (!client || account.authMode !== 'supabase') {
    return {ok: false, error: 'الاستعادة السحابية تتطلب ربط Supabase.'};
  }
  const {data, error} = await client
    .from('cloud_backups')
    .select('payload')
    .eq('id', backupId)
    .eq('user_id', account.id)
    .single();
  if (error || !data?.payload) {
    return {ok: false, error: formatSupabaseError(error || 'لم يتم العثور على النسخة.')};
  }
  const payload = data.payload as StoreLedgerData;
  if (!Array.isArray(payload.customers) || !Array.isArray(payload.transactions)) {
    return {ok: false, error: 'محتوى النسخة السحابية غير صالح.'};
  }
  return {ok: true, data: payload};
}
