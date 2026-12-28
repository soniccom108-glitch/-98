import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appSettings,
  currencies,
  subscriptions,
  users,
  type SubscriptionRow,
  type UserRow,
} from './schema.ts';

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
    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    const existing = existingRows[0];
    const now = new Date();

    const upsertedRows = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: cleanEmail,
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
      // Seed default SYP and USD currencies + 7-day trial subscription for new cloud accounts.
      await db
        .insert(currencies)
        .values([
          {
            id: currencyId(user.id, 'SYP'),
            userId: user.id,
            code: 'SYP',
            name: 'الليرة السورية',
            symbol: 'ل.س',
            rateToBase: '1',
            isDefault: true,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: currencyId(user.id, 'USD'),
            userId: user.id,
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
          userId: user.id,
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

    return user;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('تعذر مزامنة بيانات الحساب مع قاعدة البيانات.', { cause: error });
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
    return rows[0] || { id: 1, supportPhone: '', appVersion: 'v2.0', updatedBy: null, updatedAt: new Date() };
  } catch (error) {
    console.error('Database settings query failed:', error);
    throw new Error('تعذر تحميل إعدادات النظام.', { cause: error });
  }
}

export async function updateUserProfile(
  userId: number,
  updates: { storeName?: string; ownerName?: string; phone?: string; defaultCurrencyCode?: string }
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
