import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  storeName: text('store_name').notNull().default('متجر ديناتي'),
  ownerName: text('owner_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('merchant'), // 'merchant' | 'owner'
  defaultCurrencyCode: text('default_currency_code').notNull().default('SYP'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  id: smallint('id').primaryKey().default(1),
  supportPhone: text('support_phone').notNull().default(''),
  appVersion: text('app_version').notNull().default('v2.0'),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    plan: text('plan').notNull(), // 'trial' | 'weekly' | 'monthly' | 'annual' | 'lifetime'
    priceUsd: numeric('price_usd', { precision: 10, scale: 2 }).notNull().default('0'),
    status: text('status').notNull().default('active'), // 'active' | 'expired' | 'cancelled'
    startsAt: timestamp('starts_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }), // null = never expires (lifetime)
    activatedBy: text('activated_by'),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('subscriptions_user_idx').on(table.userId)]
);

export const currencies = pgTable(
  'currencies',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    symbol: text('symbol').notNull(),
    rateToBase: numeric('rate_to_base', { precision: 18, scale: 6 }).notNull().default('1'),
    isDefault: boolean('is_default').notNull().default(false),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('currencies_user_code_uidx').on(table.userId, table.code),
    index('currencies_user_idx').on(table.userId),
  ]
);

export const customers = pgTable(
  'customers',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    phone: text('phone').notNull().default(''),
    address: text('address').notNull().default(''),
    notes: text('notes').notNull().default(''),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('customers_user_idx').on(table.userId)]
);

export const transactions = pgTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: text('customer_id')
      .references(() => customers.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(), // 'debt' | 'payment'
    items: jsonb('items').notNull().default([]),
    note: text('note').notNull().default(''),
    amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
    currencyCode: text('currency_code').notNull(),
    currencySymbol: text('currency_symbol').notNull(),
    exchangeRateSnapshot: numeric('exchange_rate_snapshot', { precision: 18, scale: 6 })
      .notNull()
      .default('1'),
    baseAmount: numeric('base_amount', { precision: 18, scale: 4 }).notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    time: text('time').notNull().default('00:00'), // HH:mm
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('transactions_user_idx').on(table.userId),
    index('transactions_customer_idx').on(table.customerId),
  ]
);

export const cloudBackups = pgTable(
  'cloud_backups',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    label: text('label').notNull(),
    appVersion: text('app_version').notNull().default('v2.0'),
    customerCount: integer('customer_count').notNull().default(0),
    transactionCount: integer('transaction_count').notNull().default(0),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('cloud_backups_user_idx').on(table.userId)]
);

export const adminActivityLogs = pgTable(
  'admin_activity_logs',
  {
    id: text('id').primaryKey(),
    actorUid: text('actor_uid').notNull(),
    actorEmail: text('actor_email').notNull(),
    targetUserId: integer('target_user_id'),
    targetStoreName: text('target_store_name').notNull().default(''),
    action: text('action').notNull(),
    details: jsonb('details').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('admin_activity_logs_created_idx').on(table.createdAt)]
);

export type UserRow = typeof users.$inferSelect;
export type SubscriptionRow = typeof subscriptions.$inferSelect;
export type CurrencyRow = typeof currencies.$inferSelect;
export type CustomerRow = typeof customers.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;
export type CloudBackupRow = typeof cloudBackups.$inferSelect;
export type AdminActivityLogRow = typeof adminActivityLogs.$inferSelect;
