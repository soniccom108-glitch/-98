import crypto from 'node:crypto';
import { and, desc, eq, gt, isNull, ne } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appSettings,
  currencies,
  subscriptions,
  userSessions,
  users,
  type SubscriptionRow,
  type UserRow,
} from './schema.ts';
import { SESSION_TTL_MS, parseDeviceLabel } from '../lib/serverAuth.ts';

const DEFAULT_OWNER_EMAIL = 'aabwaljwd261@gmail.com';

function isConfiguredOwnerEmail(email: string, emailVerified: boolean): boolean {
  if (!email || !emailVerified) return false;
  const configured = (process.env['OWNER_EMAIL'] || DEFAULT_OWNER_EMAIL).trim().toLowerCase();
  if (!configured) return false;
  return email.trim().toLowerCase() === configured;
}

function currencyId(userId: number, code: string): string {
  return `u${userId}_${code.trim().toUpperCase()}`;
}

async function seedNewUserDefaults(userId: number, now: Date): Promise<void> {
  await db
    .insert(currencies)
    .values([
      {
        id: currencyId(userId, 'SYP'),
        userId,
        code: 'SYP',
        name: 'الليرة السورية',
        symbol: 'ل.س',
        rateToBase: '1',
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: currencyId(userId, 'USD'),
        userId,
        code: 'USD',
        name: 'الدولار الأمريكي',
        symbol: '$',
        rateToBase: '14500',
        isDefault: false,
        createdAt: now,
        updatedAt: now,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(subscriptions)
    .values({
      id: `sub_${crypto.randomUUID()}`,
      userId,
      plan: 'trial',
      priceUsd: '0',
      status: 'active',
      startsAt: now,
      expiresAt: new Date(now.getTime() + 7 * 86400000),
      activatedBy: 'system',
      notes: 'فترة تجريبية تلقائية عند إنشاء الحساب',
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();
}

/**
 * Atomic upsert for verified Google/Firebase accounts.
 * Unifies with an existing direct email account when email_verified is true so the merchant keeps one ledger.
 */
export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
}): Promise<UserRow> {
  const cleanEmail = params.email.trim().toLowerCase();
  const shouldBeOwner = isConfiguredOwnerEmail(cleanEmail, params.emailVerified);
  const fallbackName = params.displayName?.trim() || cleanEmail.split('@')[0] || 'متجر ديناتي';

  try {
    const byUidRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    let existing = byUidRows[0];
    const now = new Date();

    // Link existing direct email/password account when Google confirms ownership of the same email.
    if (!existing && params.emailVerified && cleanEmail) {
      const byEmailRows = await db
        .select()
        .from(users)
        .where(eq(users.email, cleanEmail))
        .limit(1);
      const emailUser = byEmailRows[0];
      if (emailUser) {
        const updatedRows = await db
          .update(users)
          .set({
            uid: params.uid,
            authProvider: emailUser.passwordHash ? 'both' : 'google',
            ...(shouldBeOwner ? { role: 'owner' } : {}),
            updatedAt: now,
          })
          .where(eq(users.id, emailUser.id))
          .returning();
        if (updatedRows[0]) return updatedRows[0];
      }
    }

    const upsertedRows = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: cleanEmail,
        authProvider: 'google',
        storeName: existing?.storeName || fallbackName,
        ownerName: existing?.ownerName || params.displayName?.trim() || '',
        role: shouldBeOwner ? 'owner' : existing?.role || 'merchant',
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          ...(shouldBeOwner ? { role: 'owner' } : {}),
          updatedAt: now,
        },
      })
      .returning();

    const user = upsertedRows[0];
    if (!user) {
      throw new Error('Failed to persist user profile.');
    }

    if (!existing) {
      await seedNewUserDefaults(user.id, now);
    }

    return user;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('تعذر مزامنة بيانات الحساب مع قاعدة البيانات.', { cause: error });
  }
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database user lookup failed:', error);
    throw new Error('تعذر البحث عن الحساب حالياً.', { cause: error });
  }
}

/**
 * Registers a direct email + password account on the app server.
 * Note: OWNER_EMAIL elevation is intentionally reserved for verified Google sign-in only.
 */
export async function registerEmailUser(params: {
  email: string;
  passwordHash: string;
  recoveryCodeHash: string;
  storeName: string;
  ownerName: string;
  phone: string;
}): Promise<{ conflict: true } | { conflict: false; user: UserRow }> {
  const cleanEmail = params.email.trim().toLowerCase();
  try {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (existing[0]) {
      return { conflict: true };
    }

    const now = new Date();
    const uid = `email_${crypto.randomUUID()}`;
    const inserted = await db
      .insert(users)
      .values({
        uid,
        email: cleanEmail,
        passwordHash: params.passwordHash,
        recoveryCodeHash: params.recoveryCodeHash,
        authProvider: 'email',
        storeName: params.storeName.trim().slice(0, 120) || 'متجر ديناتي',
        ownerName: params.ownerName.trim().slice(0, 120),
        phone: params.phone.trim().slice(0, 32),
        role: 'merchant',
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const user = inserted[0];
    if (!user) throw new Error('Insert returned no user row.');
    await seedNewUserDefaults(user.id, now);
    return { conflict: false, user };
  } catch (error) {
    console.error('Database email registration failed:', error);
    throw new Error('تعذر إنشاء الحساب حالياً. حاول مرة أخرى.', { cause: error });
  }
}

export async function updateUserPassword(params: {
  userId: number;
  passwordHash: string;
  recoveryCodeHash?: string;
}): Promise<UserRow> {
  try {
    const existingRows = await db
      .select({ authProvider: users.authProvider })
      .from(users)
      .where(eq(users.id, params.userId))
      .limit(1);
    const currentProvider = existingRows[0]?.authProvider || 'email';
    const nextProvider = currentProvider === 'google' ? 'both' : currentProvider;

    const patch: Partial<typeof users.$inferInsert> = {
      passwordHash: params.passwordHash,
      authProvider: nextProvider,
      updatedAt: new Date(),
    };
    if (params.recoveryCodeHash) {
      patch.recoveryCodeHash = params.recoveryCodeHash;
    }

    const rows = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, params.userId))
      .returning();
    if (!rows[0]) throw new Error('User not found.');
    return rows[0];
  } catch (error) {
    console.error('Database password update failed:', error);
    throw new Error('تعذر تحديث كلمة المرور.', { cause: error });
  }
}

export async function updateUserRecoveryCodeHash(
  userId: number,
  recoveryCodeHash: string
): Promise<void> {
  try {
    await db
      .update(users)
      .set({ recoveryCodeHash, updatedAt: new Date() })
      .where(eq(users.id, userId));
  } catch (error) {
    console.error('Database recovery code update failed:', error);
    throw new Error('تعذر تحديث رمز الاستعادة.', { cause: error });
  }
}

export async function createSessionRow(params: {
  userId: number;
  tokenHash: string;
  userAgent: string;
}) {
  try {
    const now = new Date();
    const id = `sess_${crypto.randomUUID()}`;
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    const deviceLabel = parseDeviceLabel(params.userAgent);
    const rows = await db
      .insert(userSessions)
      .values({
        id,
        userId: params.userId,
        tokenHash: params.tokenHash,
        deviceLabel,
        userAgent: params.userAgent.slice(0, 300),
        createdAt: now,
        lastActiveAt: now,
        expiresAt,
      })
      .returning();
    return rows[0]!;
  } catch (error) {
    console.error('Database session creation failed:', error);
    throw new Error('تعذر إنشاء جلسة الدخول.', { cause: error });
  }
}

export async function findValidSessionByTokenHash(tokenHash: string): Promise<{
  sessionId: string;
  user: UserRow;
} | null> {
  try {
    const now = new Date();
    const rows = await db
      .select({
        sessionId: userSessions.id,
        lastActiveAt: userSessions.lastActiveAt,
        user: users,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(
        and(
          eq(userSessions.tokenHash, tokenHash),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now)
        )
      )
      .limit(1);

    const hit = rows[0];
    if (!hit) return null;

    // Throttle lastActiveAt writes to once every 5 minutes
    if (now.getTime() - hit.lastActiveAt.getTime() > 5 * 60 * 1000) {
      void db
        .update(userSessions)
        .set({ lastActiveAt: now })
        .where(eq(userSessions.id, hit.sessionId))
        .catch(() => {});
    }

    return { sessionId: hit.sessionId, user: hit.user };
  } catch (error) {
    console.error('Database session verification failed:', error);
    throw new Error('تعذر التحقق من الجلسة حالياً.', { cause: error });
  }
}

export async function listActiveSessionsForUser(userId: number, currentSessionId?: string) {
  try {
    const now = new Date();
    const rows = await db
      .select({
        id: userSessions.id,
        deviceLabel: userSessions.deviceLabel,
        createdAt: userSessions.createdAt,
        lastActiveAt: userSessions.lastActiveAt,
        expiresAt: userSessions.expiresAt,
      })
      .from(userSessions)
      .where(
        and(
          eq(userSessions.userId, userId),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now)
        )
      )
      .orderBy(desc(userSessions.lastActiveAt))
      .limit(50);

    return rows.map((r) => ({
      id: r.id,
      deviceLabel: r.deviceLabel,
      createdAt: r.createdAt.toISOString(),
      lastActiveAt: r.lastActiveAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
      isCurrent: Boolean(currentSessionId && r.id === currentSessionId),
    }));
  } catch (error) {
    console.error('Database sessions listing failed:', error);
    throw new Error('تعذر تحميل قائمة الأجهزة النشطة.', { cause: error });
  }
}

export async function revokeSessionById(userId: number, sessionId: string): Promise<boolean> {
  try {
    const rows = await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, userId)))
      .returning({ id: userSessions.id });
    return Boolean(rows[0]);
  } catch (error) {
    console.error('Database session revoke failed:', error);
    throw new Error('تعذر إنهاء الجلسة.', { cause: error });
  }
}

export async function revokeOtherSessionsForUser(
  userId: number,
  keepSessionId?: string
): Promise<number> {
  try {
    const cond = keepSessionId
      ? and(
          eq(userSessions.userId, userId),
          ne(userSessions.id, keepSessionId),
          isNull(userSessions.revokedAt)
        )
      : and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt));

    const rows = await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(cond)
      .returning({ id: userSessions.id });
    return rows.length;
  } catch (error) {
    console.error('Database revoke-other-sessions failed:', error);
    throw new Error('تعذر إنهاء الجلسات الأخرى.', { cause: error });
  }
}

export async function revokeSessionByTokenHash(tokenHash: string): Promise<void> {
  try {
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(eq(userSessions.tokenHash, tokenHash));
  } catch (error) {
    console.error('Database token logout failed:', error);
  }
}

export async function getLatestSubscriptionForUser(userId: number): Promise<SubscriptionRow | null> {
  try {
    const rows = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database subscription query failed:', error);
    throw new Error('تعذر تحميل حالة الاشتراك.', { cause: error });
  }
}

export async function getAppSettingsRow() {
  try {
    const rows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.id, 1))
      .limit(1);
    return (
      rows[0] || {
        id: 1,
        supportPhone: '',
        appVersion: 'v2.0',
        updatedBy: null,
        updatedAt: new Date(),
      }
    );
  } catch (error) {
    console.error('Database settings query failed:', error);
    throw new Error('تعذر تحميل إعدادات النظام.', { cause: error });
  }
}

const ALLOWED_LOGO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_LOGO_DATA_URL_LEN = 350_000;

export async function updateUserProfile(
  userId: number,
  updates: {
    storeName?: string;
    ownerName?: string;
    phone?: string;
    defaultCurrencyCode?: string;
    logoDataUrl?: string | null;
    statementFooter?: string;
  }
): Promise<UserRow> {
  try {
    const now = new Date();
    const patch: Partial<typeof users.$inferInsert> = { updatedAt: now };
    if (typeof updates.storeName === 'string' && updates.storeName.trim()) {
      patch.storeName = updates.storeName.trim().slice(0, 120);
    }
    if (typeof updates.ownerName === 'string') {
      patch.ownerName = updates.ownerName.trim().slice(0, 120);
    }
    if (typeof updates.phone === 'string') {
      patch.phone = updates.phone.trim().slice(0, 32);
    }
    if (typeof updates.defaultCurrencyCode === 'string' && updates.defaultCurrencyCode.trim()) {
      patch.defaultCurrencyCode = updates.defaultCurrencyCode.trim().toUpperCase().slice(0, 12);
    }
    if (updates.logoDataUrl === null || updates.logoDataUrl === '') {
      patch.logoDataUrl = null;
    } else if (typeof updates.logoDataUrl === 'string') {
      const trimmed = updates.logoDataUrl.trim();
      if (trimmed.length <= MAX_LOGO_DATA_URL_LEN && ALLOWED_LOGO_RE.test(trimmed)) {
        patch.logoDataUrl = trimmed;
      }
    }
    if (typeof updates.statementFooter === 'string') {
      patch.statementFooter = updates.statementFooter.trim().slice(0, 400);
    }

    const rows = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, userId))
      .returning();
    if (!rows[0]) throw new Error('Account not found.');
    return rows[0];
  } catch (error) {
    console.error('Database profile update failed:', error);
    throw new Error('تعذر تحديث بيانات المتجر.', { cause: error });
  }
}
