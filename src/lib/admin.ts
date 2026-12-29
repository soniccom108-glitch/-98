import {
  AdminAccountRow,
  AdminActivityEntry,
  AdminSubscriptionHistoryRow,
  LicensePlanId,
} from '../types/dinati';
import {
  callAdminActivateSubscription,
  callAdminActivityLogs,
  callAdminCancelSubscription,
  callAdminIssueRecoveryCode,
  callAdminListAccounts,
  callAdminSubscriptionHistory,
  callAdminUpdateSupportPhone,
} from './api';

export async function issueAdminRecoveryCode(
  targetUserId: string
): Promise<{ ok: boolean; recoveryCode?: string; storeName?: string; email?: string; error?: string }> {
  try {
    const data = await callAdminIssueRecoveryCode(targetUserId);
    return { ok: true, ...data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر إصدار رمز استعادة.',
    };
  }
}

export async function fetchAdminAccounts(
  search = ''
): Promise<{ ok: boolean; rows: AdminAccountRow[]; error?: string }> {
  try {
    const rows = await callAdminListAccounts(search);
    return { ok: true, rows };
  } catch (err) {
    return {
      ok: false,
      rows: [],
      error: err instanceof Error ? err.message : 'تعذر تحميل قائمة الحسابات.',
    };
  }
}

export async function activateAdminSubscription(
  targetUserId: string,
  plan: Exclude<LicensePlanId, 'trial'>,
  notes = ''
): Promise<{ ok: boolean; error?: string }> {
  try {
    await callAdminActivateSubscription(targetUserId, plan, notes);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر تفعيل الاشتراك.',
    };
  }
}

export async function cancelAdminSubscription(
  subscriptionId: string,
  notes = ''
): Promise<{ ok: boolean; error?: string }> {
  try {
    await callAdminCancelSubscription(subscriptionId, notes);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر إلغاء الاشتراك.',
    };
  }
}

export async function fetchAdminSubscriptionHistory(
  targetUserId?: string
): Promise<{ ok: boolean; rows: AdminSubscriptionHistoryRow[]; error?: string }> {
  try {
    const rows = await callAdminSubscriptionHistory(targetUserId);
    return { ok: true, rows };
  } catch (err) {
    return {
      ok: false,
      rows: [],
      error: err instanceof Error ? err.message : 'تعذر تحميل سجل الاشتراكات.',
    };
  }
}

export async function updateAdminSupportPhone(
  phone: string
): Promise<{ ok: boolean; supportPhone?: string; error?: string }> {
  try {
    const supportPhone = await callAdminUpdateSupportPhone(phone);
    return { ok: true, supportPhone };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر حفظ رقم التواصل.',
    };
  }
}

export async function fetchAdminActivityLogs(
  limit = 100
): Promise<{ ok: boolean; rows: AdminActivityEntry[]; error?: string }> {
  try {
    const rows = await callAdminActivityLogs(limit);
    return { ok: true, rows };
  } catch (err) {
    return {
      ok: false,
      rows: [],
      error: err instanceof Error ? err.message : 'تعذر تحميل سجل النشاط.',
    };
  }
}
