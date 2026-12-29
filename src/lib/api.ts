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
  TransactionAuditEntry,
  UserSessionInfo,
} from '../types/dinati';
import { auth, isFirebaseConfigured } from './firebase';

const SERVER_URL_STORAGE_KEY = 'dinati_server_base_url_v2';

// Native cross-origin session token held strictly in memory (never written to localStorage).
let inMemoryNativeToken: string | null = null;

export function setInMemoryNativeToken(token: string | null): void {
  inMemoryNativeToken = token;
}

export function isNativeRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  return proto === 'app:' || proto === 'capacitor:' || proto === 'file:';
}

export function getApiBaseUrl(): string {
  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';
  if (typeof window === 'undefined') return envUrl.replace(/\/+$/, '');
  const saved = (localStorage.getItem(SERVER_URL_STORAGE_KEY) || '').trim();
  const chosen = saved || envUrl;
  return chosen.replace(/\/+$/, '');
}

export function saveApiBaseUrl(rawUrl: string): { ok: boolean; error?: string; value: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    return { ok: true, value: '' };
  }
  try {
    const parsed = new URL(trimmed);
    const isLocalhost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(isLocalhost && parsed.protocol === 'http:')) {
      return {
        ok: false,
        value: trimmed,
        error: 'يجب أن يبدأ رابط الخادم بـ https:// لحماية بياناتك.',
      };
    }
    const clean = `${parsed.protocol}//${parsed.host}`;
    localStorage.setItem(SERVER_URL_STORAGE_KEY, clean);
    return { ok: true, value: clean };
  } catch {
    return { ok: false, value: trimmed, error: 'صيغة رابط الخادم غير صالحة.' };
  }
}

export function buildApiUrl(path: string): string {
  const base = getApiBaseUrl();
  return base ? `${base}${path}` : path;
}

export function canUseCloudApi(): boolean {
  if (isNativeRuntime()) {
    return Boolean(getApiBaseUrl());
  }
  return true;
}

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

/**
 * Unified API request helper supporting:
 * 1) HttpOnly Partitioned session cookie (direct email/password login on web/PWA)
 * 2) Firebase ID token Bearer header (Google Sign-In)
 * 3) In-memory Bearer token (cross-origin Android/Windows builds)
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'Dinati');
  if (isNativeRuntime()) {
    headers.set('X-Dinati-Client', 'native');
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // Prefer in-memory native token when set, otherwise attach Firebase ID token if a Google user is active.
  if (!headers.has('Authorization')) {
    if (inMemoryNativeToken) {
      headers.set('Authorization', `Bearer ${inMemoryNativeToken}`);
    } else if (isFirebaseConfigured && auth.currentUser) {
      try {
        const token = await auth.currentUser.getIdToken();
        if (token) headers.set('Authorization', `Bearer ${token}`);
      } catch {
        // Proceed and allow HttpOnly cookie session if available
      }
    }
  }

  return fetch(buildApiUrl(path), {
    ...init,
    headers,
    credentials: 'include',
  });
}

export async function fetchPublicSettings(): Promise<{ supportPhone: string; appVersion: string } | null> {
  if (!canUseCloudApi()) return null;
  try {
    const res = await fetch(buildApiUrl('/api/public/settings'));
    if (!res.ok) return null;
    return (await res.json()) as { supportPhone: string; appVersion: string };
  } catch {
    return null;
  }
}

export interface AuthUserPayload {
  id: string;
  uid: string;
  email: string;
  storeName: string;
  ownerName: string;
  phone: string;
  role: 'merchant' | 'owner';
  authProvider: 'google' | 'email' | 'both';
  hasPassword: boolean;
  hasRecoveryCode: boolean;
  logoDataUrl?: string | null;
  statementFooter?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MeApiResponse {
  user: AuthUserPayload;
  subscription: {
    id: string;
    plan: LicensePlanId;
    priceUsd: number;
    status: 'active' | 'expired' | 'cancelled';
    startsAt: string;
    expiresAt: string | null;
  } | null;
  supportPhone: string;
  currentSessionId?: string | null;
  recoveryCode?: string;
  sessionToken?: string;
}

function mapMeResponse(data: MeApiResponse): {
  account: StoreAccount;
  supportPhone: string;
  recoveryCode?: string;
} {
  if (data.sessionToken) {
    setInMemoryNativeToken(data.sessionToken);
  }
  const account: StoreAccount = {
    id: data.user.uid,
    storeName: data.user.storeName || 'متجر ديناتي',
    ownerName: data.user.ownerName || '',
    phone: data.user.phone || '',
    username: (data.user.email || '').split('@')[0] || 'store',
    email: data.user.email,
    role: data.user.role === 'owner' ? 'owner' : 'merchant',
    authMode: 'cloud',
    authProvider: data.user.authProvider,
    hasPassword: data.user.hasPassword,
    hasRecoveryCode: data.user.hasRecoveryCode,
    currentSessionId: data.currentSessionId ?? null,
    logoDataUrl: data.user.logoDataUrl ?? null,
    statementFooter: data.user.statementFooter ?? '',
    createdAt: data.user.createdAt,
    updatedAt: data.user.updatedAt,
    licenseKey: null,
    licensePlan: data.subscription?.plan || 'trial',
    licenseStatus: data.subscription?.status || 'active',
    licenseExpiresAt: data.subscription?.expiresAt ?? null,
  };
  return {
    account,
    supportPhone: data.supportPhone || '',
    recoveryCode: data.recoveryCode,
  };
}

export async function registerWithServerEmail(params: {
  email: string;
  password: string;
  storeName: string;
  ownerName: string;
  phone: string;
}) {
  const res = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<MeApiResponse>(res, 'تعذر إنشاء الحساب حالياً.');
  return mapMeResponse(data);
}

export async function loginWithServerEmail(email: string, password: string) {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  const data = await parseJsonOrThrow<MeApiResponse>(res, 'تعذر تسجيل الدخول حالياً.');
  return mapMeResponse(data);
}

export async function logoutServerSession(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // Ignore offline logout error
  } finally {
    setInMemoryNativeToken(null);
  }
}

export async function resetPasswordWithRecoveryCode(params: {
  email: string;
  recoveryCode: string;
  newPassword: string;
}) {
  const res = await apiFetch('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<MeApiResponse>(res, 'تعذر إعادة تعيين كلمة المرور.');
  return mapMeResponse(data);
}

export async function fetchMeAccount(): Promise<{ account: StoreAccount; supportPhone: string }> {
  const res = await apiFetch('/api/me');
  const data = await parseJsonOrThrow<MeApiResponse>(res, 'تعذر تحميل بيانات الحساب السحابي.');
  return mapMeResponse(data);
}

export async function tryFetchCurrentSession(): Promise<{
  account: StoreAccount;
  supportPhone: string;
} | null> {
  if (!canUseCloudApi()) return null;
  try {
    const res = await apiFetch('/api/me');
    if (res.status === 401 || !res.ok) return null;
    const data = (await res.json()) as MeApiResponse;
    return mapMeResponse(data);
  } catch {
    return null;
  }
}

export async function updateMeProfile(patch: {
  storeName?: string;
  ownerName?: string;
  phone?: string;
  logoDataUrl?: string | null;
  statementFooter?: string;
}): Promise<AuthUserPayload> {
  const res = await apiFetch('/api/me', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
  const data = await parseJsonOrThrow<{ user: AuthUserPayload }>(res, 'تعذر تحديث بيانات المتجر.');
  return data.user;
}

export async function fetchCloudAuditLogs(limit = 150): Promise<TransactionAuditEntry[]> {
  const res = await apiFetch(`/api/audit-logs?limit=${encodeURIComponent(String(limit))}`);
  const data = await parseJsonOrThrow<{ logs: TransactionAuditEntry[] }>(
    res,
    'تعذر تحميل سجل تعديلات الحركات.'
  );
  return data.logs || [];
}

export async function changeServerPassword(params: {
  currentPassword: string;
  newPassword: string;
  revokeOthers?: boolean;
}): Promise<{ user: AuthUserPayload; recoveryCode?: string }> {
  const res = await apiFetch('/api/me/password', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow<{ user: AuthUserPayload; recoveryCode?: string }>(
    res,
    'تعذر تحديث كلمة المرور.'
  );
}

export async function regenerateRecoveryCode(): Promise<string> {
  const res = await apiFetch('/api/me/recovery-code', { method: 'POST' });
  const data = await parseJsonOrThrow<{ recoveryCode: string }>(
    res,
    'تعذر توليد رمز استعادة جديد.'
  );
  return data.recoveryCode;
}

export async function fetchActiveSessions(): Promise<UserSessionInfo[]> {
  const res = await apiFetch('/api/sessions');
  const data = await parseJsonOrThrow<{ sessions: UserSessionInfo[] }>(
    res,
    'تعذر تحميل قائمة الأجهزة النشطة.'
  );
  return data.sessions || [];
}

export async function revokeSessionByIdApi(sessionId: string): Promise<{ revokedCurrent: boolean }> {
  const res = await apiFetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
  return parseJsonOrThrow<{ revokedCurrent: boolean }>(res, 'تعذر إنهاء الجلسة.');
}

export async function revokeOtherSessionsApi(): Promise<number> {
  const res = await apiFetch('/api/sessions/revoke-others', { method: 'POST' });
  const data = await parseJsonOrThrow<{ revokedCount: number }>(
    res,
    'تعذر إنهاء الجلسات الأخرى.'
  );
  return data.revokedCount || 0;
}

export interface SyncApiResponse {
  acceptedKeys: string[];
  currencies: (Currency & { id: string })[];
  customers: Customer[];
  transactions: Transaction[];
  syncedAt: string;
  autoBackupCreated?: boolean;
}

export async function callSyncApi(items: SyncQueueItem[]): Promise<SyncApiResponse> {
  const res = await apiFetch('/api/sync', {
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
  const res = await apiFetch('/api/backups', {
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
  const res = await apiFetch('/api/backups');
  const data = await parseJsonOrThrow<{ backups: CloudBackupSummary[] }>(
    res,
    'تعذر تحميل قائمة النسخ الاحتياطية.'
  );
  return data.backups || [];
}

export async function callRestoreBackupApi(backupId: string): Promise<StoreLedgerData> {
  const res = await apiFetch(`/api/backups/${encodeURIComponent(backupId)}`);
  const data = await parseJsonOrThrow<{ payload: StoreLedgerData }>(
    res,
    'تعذر تحميل محتوى النسخة الاحتياطية.'
  );
  return data.payload;
}

export async function callAdminListAccounts(search = ''): Promise<AdminAccountRow[]> {
  const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
  const res = await apiFetch(`/api/admin/accounts${qs}`);
  const data = await parseJsonOrThrow<{ accounts: AdminAccountRow[] }>(
    res,
    'تعذر تحميل قائمة الحسابات.'
  );
  return data.accounts || [];
}

export async function callAdminIssueRecoveryCode(
  targetUserId: string
): Promise<{ recoveryCode: string; storeName: string; email: string }> {
  const res = await apiFetch(`/api/admin/users/${encodeURIComponent(targetUserId)}/recovery-code`, {
    method: 'POST',
  });
  return parseJsonOrThrow<{ recoveryCode: string; storeName: string; email: string }>(
    res,
    'تعذر إصدار رمز استعادة لهذا الحساب.'
  );
}

export async function callAdminActivateSubscription(
  targetUserId: string,
  plan: Exclude<LicensePlanId, 'trial'>,
  notes = ''
): Promise<void> {
  const res = await apiFetch('/api/admin/subscriptions/activate', {
    method: 'POST',
    body: JSON.stringify({ targetUserId: Number(targetUserId), plan, notes }),
  });
  await parseJsonOrThrow(res, 'تعذر تفعيل الاشتراك.');
}

export async function callAdminCancelSubscription(
  subscriptionId: string,
  notes = ''
): Promise<void> {
  const res = await apiFetch(`/api/admin/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ notes }),
  });
  await parseJsonOrThrow(res, 'تعذر إلغاء الاشتراك.');
}

export async function callAdminSubscriptionHistory(
  targetUserId?: string
): Promise<AdminSubscriptionHistoryRow[]> {
  const qs = targetUserId ? `?userId=${encodeURIComponent(targetUserId)}` : '';
  const res = await apiFetch(`/api/admin/subscriptions/history${qs}`);
  const data = await parseJsonOrThrow<{ history: AdminSubscriptionHistoryRow[] }>(
    res,
    'تعذر تحميل سجل الاشتراكات.'
  );
  return data.history || [];
}

export async function callAdminActivityLogs(limit = 100): Promise<AdminActivityEntry[]> {
  const res = await apiFetch(`/api/admin/logs?limit=${encodeURIComponent(String(limit))}`);
  const data = await parseJsonOrThrow<{ logs: AdminActivityEntry[] }>(
    res,
    'تعذر تحميل سجل النشاط.'
  );
  return data.logs || [];
}

export async function callAdminUpdateSupportPhone(supportPhone: string): Promise<string> {
  const res = await apiFetch('/api/admin/settings', {
    method: 'PUT',
    body: JSON.stringify({ supportPhone }),
  });
  const data = await parseJsonOrThrow<{ supportPhone: string }>(
    res,
    'تعذر حفظ رقم تواصل الإدارة.'
  );
  return data.supportPhone || '';
}
