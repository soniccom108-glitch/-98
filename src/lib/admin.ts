import {
  AdminAccountRow,
  AdminActivityEntry,
  AdminSubscriptionHistoryRow,
  LicensePlanId,
} from '../types/dinati';
import {formatSupabaseError, getSupabaseClient} from './supabase';

export async function fetchAdminAccounts(
  search = ''
): Promise<{ok: boolean; rows: AdminAccountRow[]; error?: string}> {
  const client = getSupabaseClient();
  if (!client) return {ok: false, rows: [], error: 'Supabase غير مُعد بعد.'};
  const {data, error} = await client.rpc('admin_list_accounts', {p_search: search});
  if (error) return {ok: false, rows: [], error: formatSupabaseError(error)};
  return {
    ok: true,
    rows: ((data as Record<string, unknown>[]) || []).map((r) => ({
      id: String(r.id),
      email: String(r.email || ''),
      storeName: String(r.store_name || ''),
      ownerName: String(r.owner_name || ''),
      phone: String(r.phone || ''),
      role: r.role === 'owner' ? 'owner' : 'merchant',
      createdAt: String(r.created_at),
      activeSubscriptionId: (r.active_subscription_id as string | null) ?? null,
      activePlan: (r.active_plan as LicensePlanId | null) ?? null,
      activePriceUsd: r.active_price_usd != null ? Number(r.active_price_usd) : null,
      activeStatus: (r.active_status as 'active' | 'expired' | 'cancelled' | null) ?? null,
      activeExpiresAt: (r.active_expires_at as string | null) ?? null,
    })),
  };
}

export async function activateAdminSubscription(
  targetUserId: string,
  plan: Exclude<LicensePlanId, 'trial'>,
  notes = ''
): Promise<{ok: boolean; error?: string}> {
  const client = getSupabaseClient();
  if (!client) return {ok: false, error: 'Supabase غير مُعد بعد.'};
  const {error} = await client.rpc('admin_activate_subscription', {
    p_target_user_id: targetUserId,
    p_plan: plan,
    p_notes: notes,
  });
  if (error) return {ok: false, error: formatSupabaseError(error)};
  return {ok: true};
}

export async function cancelAdminSubscription(
  subscriptionId: string,
  notes = ''
): Promise<{ok: boolean; error?: string}> {
  const client = getSupabaseClient();
  if (!client) return {ok: false, error: 'Supabase غير مُعد بعد.'};
  const {error} = await client.rpc('admin_cancel_subscription', {
    p_subscription_id: subscriptionId,
    p_notes: notes,
  });
  if (error) return {ok: false, error: formatSupabaseError(error)};
  return {ok: true};
}

export async function fetchAdminSubscriptionHistory(
  targetUserId?: string
): Promise<{ok: boolean; rows: AdminSubscriptionHistoryRow[]; error?: string}> {
  const client = getSupabaseClient();
  if (!client) return {ok: false, rows: [], error: 'Supabase غير مُعد بعد.'};
  const {data, error} = await client.rpc('admin_list_subscription_history', {
    p_target_user_id: targetUserId || null,
  });
  if (error) return {ok: false, rows: [], error: formatSupabaseError(error)};
  return {
    ok: true,
    rows: ((data as Record<string, unknown>[]) || []).map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      storeName: String(r.store_name || ''),
      email: String(r.email || ''),
      plan: (r.plan as LicensePlanId) || 'trial',
      priceUsd: Number(r.price_usd ?? 0),
      status: (r.status as 'active' | 'expired' | 'cancelled') || 'active',
      startsAt: String(r.starts_at),
      expiresAt: (r.expires_at as string | null) ?? null,
      notes: String(r.notes || ''),
      createdAt: String(r.created_at),
    })),
  };
}

export async function updateAdminSupportPhone(
  phone: string
): Promise<{ok: boolean; supportPhone?: string; error?: string}> {
  const client = getSupabaseClient();
  if (!client) return {ok: false, error: 'Supabase غير مُعد بعد.'};
  const {data, error} = await client.rpc('admin_update_support_phone', {p_phone: phone});
  if (error) return {ok: false, error: formatSupabaseError(error)};
  return {ok: true, supportPhone: String((data as {support_phone?: string})?.support_phone ?? '')};
}

export async function fetchAdminActivityLogs(
  limit = 100
): Promise<{ok: boolean; rows: AdminActivityEntry[]; error?: string}> {
  const client = getSupabaseClient();
  if (!client) return {ok: false, rows: [], error: 'Supabase غير مُعد بعد.'};
  const {data, error} = await client.rpc('admin_list_activity_logs', {p_limit: limit});
  if (error) return {ok: false, rows: [], error: formatSupabaseError(error)};
  return {
    ok: true,
    rows: ((data as Record<string, unknown>[]) || []).map((r) => ({
      id: String(r.id),
      actorEmail: String(r.actor_email || ''),
      targetStoreName: String(r.target_store_name || ''),
      action: String(r.action || ''),
      details: (r.details as Record<string, unknown>) || {},
      createdAt: String(r.created_at),
    })),
  };
}
