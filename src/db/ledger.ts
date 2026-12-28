import crypto from 'node:crypto';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminActivityLogs,
  appSettings,
  cloudBackups,
  currencies,
  customers,
  subscriptions,
  transactions,
  users,
  type UserRow,
} from './schema.ts';

export const OFFICIAL_PLAN_CONFIG: Record<
  'weekly' | 'monthly' | 'annual' | 'lifetime',
  { priceUsd: string; durationDays: number | null }
> = {
  weekly: { priceUsd: '13.00', durationDays: 7 },
  monthly: { priceUsd: '35.00', durationDays: 30 },
  annual: { priceUsd: '220.00', durationDays: 365 },
  lifetime: { priceUsd: '399.00', durationDays: null },
};

function currencyRowId(userId: number, code: string): string {
  return `u${userId}_${code.trim().toUpperCase()}`;
}

function parseSafeDate(value: unknown, fallback: Date): Date {
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return fallback;
}

function parseOptionalDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

function toFiniteNumberString(value: unknown, fallback = '0', decimals = 4): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return num.toFixed(decimals);
}

export interface SyncQueuePayloadItem {
  entity: 'profile' | 'currency' | 'customer' | 'transaction';
  entityId: string;
  operation: 'upsert' | 'delete';
  payload: Record<string, unknown>;
}

export async function applySyncAndFetchSnapshot(user: UserRow, items: SyncQueuePayloadItem[]) {
  try {
    const now = new Date();
    const acceptedKeys: string[] = [];

    // Process in FK order: profile -> currency -> customer -> transaction
    const rank = { profile: 0, currency: 1, customer: 2, transaction: 3 } as const;
    const ordered = [...items].sort((a, b) => rank[a.entity] - rank[b.entity]);

    // Preload owned customer IDs so transaction mutations cannot reference another user's customer.
    const ownedCustomers = await db
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.userId, user.id));
    const ownedCustomerIds = new Set(ownedCustomers.map((c) => c.id));

    for (const item of ordered) {
      const p = item.payload || {};
      const itemKey = `${item.entity}:${item.entityId}`;

      if (item.entity === 'profile') {
        const patch: Partial<typeof users.$inferInsert> = { updatedAt: now };
        if (typeof p.storeName === 'string' && p.storeName.trim()) {
          patch.storeName = p.storeName.trim().slice(0, 120);
        }
        if (typeof p.ownerName === 'string') {
          patch.ownerName = p.ownerName.trim().slice(0, 120);
        }
        if (typeof p.phone === 'string') {
          patch.phone = p.phone.trim().slice(0, 32);
        }
        await db.update(users).set(patch).where(eq(users.id, user.id));
        acceptedKeys.push(itemKey);
      } else if (item.entity === 'currency') {
        const code = String(p.code || item.entityId || '')
          .trim()
          .toUpperCase()
          .slice(0, 12);
        if (!code) continue;
        const rowId = currencyRowId(user.id, code);
        const incomingUpdated = parseSafeDate(p.updatedAt, now);
        const deletedAt =
          item.operation === 'delete' ? parseOptionalDate(p.deletedAt) || now : parseOptionalDate(p.deletedAt);

        const existingRows = await db
          .select({ updatedAt: currencies.updatedAt, userId: currencies.userId })
          .from(currencies)
          .where(eq(currencies.id, rowId))
          .limit(1);
        const existing = existingRows[0];
        if (existing && existing.userId !== user.id) continue;
        if (!existing || incomingUpdated.getTime() >= existing.updatedAt.getTime()) {
          await db
            .insert(currencies)
            .values({
              id: rowId,
              userId: user.id,
              code,
              name: String(p.name || code).slice(0, 80),
              symbol: String(p.symbol || code).slice(0, 16),
              rateToBase: toFiniteNumberString(p.rateToBase, '1', 6),
              isDefault: Boolean(p.isDefault),
              deletedAt,
              createdAt: now,
              updatedAt: incomingUpdated,
            })
            .onConflictDoUpdate({
              target: currencies.id,
              set: {
                name: String(p.name || code).slice(0, 80),
                symbol: String(p.symbol || code).slice(0, 16),
                rateToBase: toFiniteNumberString(p.rateToBase, '1', 6),
                isDefault: Boolean(p.isDefault),
                deletedAt,
                updatedAt: incomingUpdated,
              },
              setWhere: eq(currencies.userId, user.id),
            });
        }
        acceptedKeys.push(itemKey);
      } else if (item.entity === 'customer') {
        const id = String(p.id || item.entityId || '').trim().slice(0, 120);
        if (!id) continue;
        const existingRows = await db
          .select({ updatedAt: customers.updatedAt, userId: customers.userId })
          .from(customers)
          .where(eq(customers.id, id))
          .limit(1);
        const existing = existingRows[0];
        if (existing && existing.userId !== user.id) continue;

        const incomingUpdated = parseSafeDate(p.updatedAt, now);
        const createdAt = parseSafeDate(p.createdAt, now);
        const deletedAt =
          item.operation === 'delete' ? parseOptionalDate(p.deletedAt) || now : parseOptionalDate(p.deletedAt);

        if (!existing || incomingUpdated.getTime() >= existing.updatedAt.getTime()) {
          await db
            .insert(customers)
            .values({
              id,
              userId: user.id,
              name: String(p.name || 'عميل').slice(0, 160),
              phone: String(p.phone || '').slice(0, 40),
              address: String(p.address || '').slice(0, 240),
              notes: String(p.notes || '').slice(0, 1000),
              deletedAt,
              createdAt,
              updatedAt: incomingUpdated,
            })
            .onConflictDoUpdate({
              target: customers.id,
              set: {
                name: String(p.name || 'عميل').slice(0, 160),
                phone: String(p.phone || '').slice(0, 40),
                address: String(p.address || '').slice(0, 240),
                notes: String(p.notes || '').slice(0, 1000),
                deletedAt,
                updatedAt: incomingUpdated,
              },
              setWhere: eq(customers.userId, user.id),
            });
        }
        ownedCustomerIds.add(id);
        acceptedKeys.push(itemKey);
      } else if (item.entity === 'transaction') {
        const id = String(p.id || item.entityId || '').trim().slice(0, 120);
        const custId = String(p.customerId || '').trim().slice(0, 120);
        if (!id || !custId || !ownedCustomerIds.has(custId)) continue;

        const existingRows = await db
          .select({ updatedAt: transactions.updatedAt, userId: transactions.userId })
          .from(transactions)
          .where(eq(transactions.id, id))
          .limit(1);
        const existing = existingRows[0];
        if (existing && existing.userId !== user.id) continue;

        const incomingUpdated = parseSafeDate(p.updatedAt, now);
        const createdAt = parseSafeDate(p.createdAt, now);
        const deletedAt =
          item.operation === 'delete' ? parseOptionalDate(p.deletedAt) || now : parseOptionalDate(p.deletedAt);
        const txType = p.type === 'payment' ? 'payment' : 'debt';
        const itemsArr = Array.isArray(p.items) ? p.items.slice(0, 100) : [];

        if (!existing || incomingUpdated.getTime() >= existing.updatedAt.getTime()) {
          await db
            .insert(transactions)
            .values({
              id,
              userId: user.id,
              customerId: custId,
              type: txType,
              items: itemsArr,
              note: String(p.note || '').slice(0, 1000),
              amount: toFiniteNumberString(p.amount, '0', 4),
              currencyCode: String(p.currencyCode || 'SYP').slice(0, 12),
              currencySymbol: String(p.currencySymbol || 'ل.س').slice(0, 16),
              exchangeRateSnapshot: toFiniteNumberString(p.exchangeRateSnapshot, '1', 6),
              baseAmount: toFiniteNumberString(p.baseAmount, '0', 4),
              date: String(p.date || now.toISOString().slice(0, 10)).slice(0, 10),
              time: String(p.time || '00:00').slice(0, 8),
              deletedAt,
              createdAt,
              updatedAt: incomingUpdated,
            })
            .onConflictDoUpdate({
              target: transactions.id,
              set: {
                customerId: custId,
                type: txType,
                items: itemsArr,
                note: String(p.note || '').slice(0, 1000),
                amount: toFiniteNumberString(p.amount, '0', 4),
                currencyCode: String(p.currencyCode || 'SYP').slice(0, 12),
                currencySymbol: String(p.currencySymbol || 'ل.س').slice(0, 16),
                exchangeRateSnapshot: toFiniteNumberString(p.exchangeRateSnapshot, '1', 6),
                baseAmount: toFiniteNumberString(p.baseAmount, '0', 4),
                date: String(p.date || now.toISOString().slice(0, 10)).slice(0, 10),
                time: String(p.time || '00:00').slice(0, 8),
                deletedAt,
                updatedAt: incomingUpdated,
              },
              setWhere: eq(transactions.userId, user.id),
            });
        }
        acceptedKeys.push(itemKey);
      }
    }

    const [currRows, custRows, txRows] = await Promise.all([
      db.select().from(currencies).where(eq(currencies.userId, user.id)),
      db.select().from(customers).where(eq(customers.userId, user.id)),
      db.select().from(transactions).where(eq(transactions.userId, user.id)),
    ]);

    return {
      acceptedKeys,
      currencies: currRows.map((row) => ({
        id: row.code,
        code: row.code,
        name: row.name,
        symbol: row.symbol,
        rateToBase: Number(row.rateToBase),
        isDefault: row.isDefault,
        updatedAt: row.updatedAt.toISOString(),
        deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
      })),
      customers: custRows.map((row) => ({
        id: row.id,
        name: row.name,
        phone: row.phone,
        address: row.address,
        notes: row.notes,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
      })),
      transactions: txRows.map((row) => ({
        id: row.id,
        customerId: row.customerId,
        type: row.type === 'payment' ? 'payment' : 'debt',
        items: Array.isArray(row.items) ? row.items : [],
        note: row.note,
        amount: Number(row.amount),
        currencyCode: row.currencyCode,
        currencySymbol: row.currencySymbol,
        exchangeRateSnapshot: Number(row.exchangeRateSnapshot),
        baseAmount: Number(row.baseAmount),
        date: row.date,
        time: row.time,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
      })),
      syncedAt: now.toISOString(),
    };
  } catch (error) {
    console.error('Database sync failed:', error);
    throw new Error('تعذر إتمام المزامنة السحابية مع قاعدة البيانات.', { cause: error });
  }
}

export async function createCloudBackupRow(params: {
  userId: number;
  label: string;
  payload: { customers: unknown[]; transactions: unknown[]; currencies: unknown[] };
}) {
  try {
    const id = `bkp_${crypto.randomUUID()}`;
    const rows = await db
      .insert(cloudBackups)
      .values({
        id,
        userId: params.userId,
        label: params.label.trim().slice(0, 120) || 'نسخة سحابية',
        appVersion: 'v2.0',
        customerCount: params.payload.customers.length,
        transactionCount: params.payload.transactions.length,
        payload: params.payload,
      })
      .returning({
        id: cloudBackups.id,
        label: cloudBackups.label,
        appVersion: cloudBackups.appVersion,
        customerCount: cloudBackups.customerCount,
        transactionCount: cloudBackups.transactionCount,
        createdAt: cloudBackups.createdAt,
      });
    const row = rows[0];
    return {
      id: row.id,
      label: row.label,
      appVersion: row.appVersion,
      customerCount: row.customerCount,
      transactionCount: row.transactionCount,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (error) {
    console.error('Database backup creation failed:', error);
    throw new Error('تعذر حفظ النسخة الاحتياطية في السحابة.', { cause: error });
  }
}

export async function listCloudBackupRows(userId: number) {
  try {
    const rows = await db
      .select({
        id: cloudBackups.id,
        label: cloudBackups.label,
        appVersion: cloudBackups.appVersion,
        customerCount: cloudBackups.customerCount,
        transactionCount: cloudBackups.transactionCount,
        createdAt: cloudBackups.createdAt,
      })
      .from(cloudBackups)
      .where(eq(cloudBackups.userId, userId))
      .orderBy(desc(cloudBackups.createdAt))
      .limit(25);
    return rows.map((row) => ({
      id: row.id,
      label: row.label,
      appVersion: row.appVersion,
      customerCount: row.customerCount,
      transactionCount: row.transactionCount,
      createdAt: row.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database backup listing failed:', error);
    throw new Error('تعذر جلب قائمة النسخ الاحتياطية.', { cause: error });
  }
}

export async function getCloudBackupRowById(userId: number, backupId: string) {
  try {
    const rows = await db
      .select({ payload: cloudBackups.payload })
      .from(cloudBackups)
      .where(and(eq(cloudBackups.id, backupId), eq(cloudBackups.userId, userId)))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database backup read failed:', error);
    throw new Error('تعذر قراءة النسخة الاحتياطية.', { cause: error });
  }
}

export async function adminListAccounts(search: string) {
  try {
    const cleanSearch = search.trim();
    const userRows = cleanSearch
      ? await db
          .select()
          .from(users)
          .where(
            or(
              ilike(users.storeName, `%${cleanSearch}%`),
              ilike(users.email, `%${cleanSearch}%`),
              ilike(users.phone, `%${cleanSearch}%`),
              ilike(users.ownerName, `%${cleanSearch}%`)
            )
          )
          .orderBy(desc(users.createdAt))
          .limit(200)
      : await db.select().from(users).orderBy(desc(users.createdAt)).limit(200);

    const subRows = await db
      .select()
      .from(subscriptions)
      .orderBy(desc(subscriptions.createdAt));

    const latestByUserId = new Map<number, (typeof subRows)[number]>();
    for (const s of subRows) {
      if (!latestByUserId.has(s.userId)) {
        latestByUserId.set(s.userId, s);
      }
    }

    return userRows.map((u) => {
      const s = latestByUserId.get(u.id);
      return {
        id: String(u.id),
        email: u.email,
        storeName: u.storeName,
        ownerName: u.ownerName,
        phone: u.phone,
        role: u.role === 'owner' ? 'owner' : 'merchant',
        createdAt: u.createdAt.toISOString(),
        activeSubscriptionId: s ? s.id : null,
        activePlan: s ? s.plan : null,
        activePriceUsd: s ? Number(s.priceUsd) : null,
        activeStatus: s ? s.status : null,
        activeExpiresAt: s?.expiresAt ? s.expiresAt.toISOString() : null,
      };
    });
  } catch (error) {
    console.error('Database admin accounts query failed:', error);
    throw new Error('تعذر جلب قائمة الحسابات.', { cause: error });
  }
}

export async function adminActivateSubscription(params: {
  actor: UserRow;
  targetUserId: number;
  plan: 'weekly' | 'monthly' | 'annual' | 'lifetime';
  notes: string;
}) {
  try {
    const spec = OFFICIAL_PLAN_CONFIG[params.plan];
    const targetRows = await db
      .select()
      .from(users)
      .where(eq(users.id, params.targetUserId))
      .limit(1);
    const target = targetRows[0];
    if (!target) {
      return { notFound: true as const };
    }

    const now = new Date();
    const expiresAt =
      spec.durationDays === null ? null : new Date(now.getTime() + spec.durationDays * 86400000);

    // Mark any prior active subscriptions for this user as expired before activating the new one.
    await db
      .update(subscriptions)
      .set({ status: 'expired', updatedAt: now })
      .where(and(eq(subscriptions.userId, target.id), eq(subscriptions.status, 'active')));

    const subId = `sub_${crypto.randomUUID()}`;
    await db.insert(subscriptions).values({
      id: subId,
      userId: target.id,
      plan: params.plan,
      priceUsd: spec.priceUsd,
      status: 'active',
      startsAt: now,
      expiresAt,
      activatedBy: params.actor.email,
      notes: params.notes.trim().slice(0, 300),
      createdAt: now,
      updatedAt: now,
    });

    await db.insert(adminActivityLogs).values({
      id: `log_${crypto.randomUUID()}`,
      actorUid: params.actor.uid,
      actorEmail: params.actor.email,
      targetUserId: target.id,
      targetStoreName: target.storeName,
      action: 'subscription_activated',
      details: {
        subscriptionId: subId,
        plan: params.plan,
        priceUsd: Number(spec.priceUsd),
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
      },
      createdAt: now,
    });

    return { notFound: false as const, subscriptionId: subId };
  } catch (error) {
    console.error('Database admin subscription activation failed:', error);
    throw new Error('تعذر تفعيل الاشتراك.', { cause: error });
  }
}

export async function adminCancelSubscription(params: {
  actor: UserRow;
  subscriptionId: string;
  notes: string;
}) {
  try {
    const subRows = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.id, params.subscriptionId))
      .limit(1);
    const sub = subRows[0];
    if (!sub) {
      return { notFound: true as const };
    }

    const now = new Date();
    await db
      .update(subscriptions)
      .set({
        status: 'cancelled',
        notes: params.notes.trim().slice(0, 300) || sub.notes,
        updatedAt: now,
      })
      .where(eq(subscriptions.id, sub.id));

    const targetRows = await db
      .select({ storeName: users.storeName })
      .from(users)
      .where(eq(users.id, sub.userId))
      .limit(1);

    await db.insert(adminActivityLogs).values({
      id: `log_${crypto.randomUUID()}`,
      actorUid: params.actor.uid,
      actorEmail: params.actor.email,
      targetUserId: sub.userId,
      targetStoreName: targetRows[0]?.storeName || '',
      action: 'subscription_cancelled',
      details: {
        subscriptionId: sub.id,
        plan: sub.plan,
      },
      createdAt: now,
    });

    return { notFound: false as const };
  } catch (error) {
    console.error('Database admin subscription cancellation failed:', error);
    throw new Error('تعذر إلغاء الاشتراك.', { cause: error });
  }
}

export async function adminListSubscriptionHistory(targetUserId?: number) {
  try {
    const rows = targetUserId
      ? await db
          .select({
            id: subscriptions.id,
            userId: subscriptions.userId,
            storeName: users.storeName,
            email: users.email,
            plan: subscriptions.plan,
            priceUsd: subscriptions.priceUsd,
            status: subscriptions.status,
            startsAt: subscriptions.startsAt,
            expiresAt: subscriptions.expiresAt,
            notes: subscriptions.notes,
            createdAt: subscriptions.createdAt,
          })
          .from(subscriptions)
          .innerJoin(users, eq(subscriptions.userId, users.id))
          .where(eq(subscriptions.userId, targetUserId))
          .orderBy(desc(subscriptions.createdAt))
          .limit(200)
      : await db
          .select({
            id: subscriptions.id,
            userId: subscriptions.userId,
            storeName: users.storeName,
            email: users.email,
            plan: subscriptions.plan,
            priceUsd: subscriptions.priceUsd,
            status: subscriptions.status,
            startsAt: subscriptions.startsAt,
            expiresAt: subscriptions.expiresAt,
            notes: subscriptions.notes,
            createdAt: subscriptions.createdAt,
          })
          .from(subscriptions)
          .innerJoin(users, eq(subscriptions.userId, users.id))
          .orderBy(desc(subscriptions.createdAt))
          .limit(200);

    return rows.map((r) => ({
      id: r.id,
      userId: String(r.userId),
      storeName: r.storeName,
      email: r.email,
      plan: r.plan,
      priceUsd: Number(r.priceUsd),
      status: r.status,
      startsAt: r.startsAt.toISOString(),
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
      notes: r.notes,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database subscription history query failed:', error);
    throw new Error('تعذر جلب سجل الاشتراكات.', { cause: error });
  }
}

export async function adminListActivityLogs(limit = 100) {
  try {
    const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 300);
    const rows = await db
      .select()
      .from(adminActivityLogs)
      .orderBy(desc(adminActivityLogs.createdAt))
      .limit(safeLimit);

    return rows.map((r) => ({
      id: r.id,
      actorEmail: r.actorEmail,
      targetStoreName: r.targetStoreName,
      action: r.action,
      details: (r.details as Record<string, unknown>) || {},
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database activity log query failed:', error);
    throw new Error('تعذر جلب سجل النشاط الإداري.', { cause: error });
  }
}

export async function adminUpdateSupportPhone(actor: UserRow, phone: string) {
  try {
    const cleanPhone = phone.replace(/[^\d]/g, '').slice(0, 20);
    const now = new Date();
    await db
      .insert(appSettings)
      .values({
        id: 1,
        supportPhone: cleanPhone,
        appVersion: 'v2.0',
        updatedBy: actor.email,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: appSettings.id,
        set: {
          supportPhone: cleanPhone,
          updatedBy: actor.email,
          updatedAt: now,
        },
      });

    await db.insert(adminActivityLogs).values({
      id: `log_${crypto.randomUUID()}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
      targetStoreName: 'الإعدادات',
      action: 'support_phone_updated',
      details: { supportPhone: cleanPhone },
      createdAt: now,
    });

    return cleanPhone;
  } catch (error) {
    console.error('Database support phone update failed:', error);
    throw new Error('تعذر تحديث رقم تواصل الإدارة.', { cause: error });
  }
}
