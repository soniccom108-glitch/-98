import {describe, expect, it} from 'vitest';
import {hashSecret, verifySecret} from '../src/lib/crypto';
import {
  buildStatementPeriodLabel,
  buildWhatsAppStatementText,
  computeBalanceByCurrency,
  computeBaseTotals,
  filterTransactionsByPeriod,
  normalizePhoneForWhatsApp,
  roundMoney,
} from '../src/lib/format';
import {
  LICENSE_PLANS,
  calculateSubscriptionExpiry,
  isLicenseActive,
  normalizePlanId,
  validateBackupPayload,
} from '../src/lib/storage';
import {mergeRecordsByUpdatedAt, stripDeleted} from '../src/lib/sync';
import {Currency, Customer, Transaction} from '../src/types/dinati';

const syp: Currency = {
  code: 'SYP',
  name: 'الليرة السورية',
  symbol: 'ل.س',
  rateToBase: 1,
  isDefault: true,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const sampleCust: Customer = {
  id: 'cust_1',
  name: 'متجر النور',
  phone: '+963 944-123-456',
  address: 'حلب',
  notes: '',
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('Dinati 2.0 financial calculations', () => {
  it('calculates debts, partial/full payments, and multi-currency balances accurately', () => {
    const txs: Transaction[] = [
      {
        id: 'tx_1',
        customerId: 'cust_1',
        type: 'debt',
        items: [],
        note: 'فاتورة 1',
        amount: 100.1,
        currencyCode: 'USD',
        currencySymbol: '$',
        exchangeRateSnapshot: 14000,
        baseAmount: 1401400,
        date: '2026-05-01',
        time: '10:00',
        createdAt: '2026-05-01T10:00:00.000Z',
      },
      {
        id: 'tx_2',
        customerId: 'cust_1',
        type: 'debt',
        items: [],
        note: 'فاتورة 2',
        amount: 0.2,
        currencyCode: 'USD',
        currencySymbol: '$',
        exchangeRateSnapshot: 15000,
        baseAmount: 3000,
        date: '2026-05-05',
        time: '11:00',
        createdAt: '2026-05-05T11:00:00.000Z',
      },
      {
        id: 'tx_3',
        customerId: 'cust_1',
        type: 'payment',
        items: [],
        note: 'دفعة جزئية',
        amount: 50.3,
        currencyCode: 'USD',
        currencySymbol: '$',
        exchangeRateSnapshot: 14000,
        baseAmount: 704200,
        date: '2026-05-10',
        time: '14:30',
        createdAt: '2026-05-10T14:30:00.000Z',
      },
    ];

    const byCurr = computeBalanceByCurrency(txs);
    expect(byCurr.USD.debt).toBe(100.3);
    expect(byCurr.USD.payment).toBe(50.3);
    expect(byCurr.USD.net).toBe(50);

    const base = computeBaseTotals(txs);
    expect(base.totalDebtBase).toBe(1404400);
    expect(base.totalPaymentBase).toBe(704200);
    expect(base.netBalanceBase).toBe(700200);
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
  });

  it('filters transactions across daily, monthly, yearly, custom ranges, and all', () => {
    const txs = [
      {date: '2025-12-31'},
      {date: '2026-03-01'},
      {date: '2026-03-15'},
      {date: '2026-04-02'},
    ] as Transaction[];

    expect(filterTransactionsByPeriod(txs, 'daily', '2026-03-15')).toHaveLength(1);
    expect(filterTransactionsByPeriod(txs, 'monthly', '2026-03-01')).toHaveLength(2);
    expect(filterTransactionsByPeriod(txs, 'yearly', '2026-03-01')).toHaveLength(3);
    expect(filterTransactionsByPeriod(txs, 'custom', '', '2026-03-01', '2026-04-02')).toHaveLength(3);
    expect(filterTransactionsByPeriod(txs, 'all', '')).toHaveLength(4);
    expect(buildStatementPeriodLabel('custom', '', '2026-03-01', '2026-03-31')).toContain(
      '01/03/2026'
    );
  });

  it('normalizes phone numbers and generates manual WhatsApp statement text', () => {
    expect(normalizePhoneForWhatsApp('+963 944-123-456')).toBe('963944123456');
    const txt = buildWhatsAppStatementText({
      storeName: 'متجر البركة',
      customer: sampleCust,
      period: 'all',
      anchorDate: '2026-05-01',
      transactions: [],
      defaultCurrency: syp,
    });
    expect(txt).toContain('متجر البركة');
    expect(txt).toContain('متجر النور');
  });
});

describe('Dinati 2.0 subscriptions & plans', () => {
  it('enforces exact required subscription prices ($13/$35/$220/$399)', () => {
    const byId = Object.fromEntries(LICENSE_PLANS.map((p) => [p.id, p.priceUsd]));
    expect(byId).toEqual({
      weekly: 13,
      monthly: 35,
      annual: 220,
      lifetime: 399,
    });
  });

  it('ensures lifetime subscriptions never expire and cancelled/expired subscriptions deactivate', () => {
    expect(calculateSubscriptionExpiry('lifetime')).toBeNull();
    expect(
      isLicenseActive({licensePlan: 'lifetime', licenseExpiresAt: null, licenseStatus: 'active'})
    ).toBe(true);
    expect(
      isLicenseActive({
        licensePlan: 'lifetime',
        licenseExpiresAt: null,
        licenseStatus: 'cancelled',
      })
    ).toBe(false);
    expect(
      isLicenseActive({
        licensePlan: 'monthly',
        licenseExpiresAt: '2020-01-01T00:00:00.000Z',
        licenseStatus: 'active',
      })
    ).toBe(false);
    expect(normalizePlanId('yearly')).toBe('annual');
  });
});

describe('Dinati 2.0 sync, conflict resolution, and backup validation', () => {
  it('deduplicates records, applies last-write-wins, and honors soft-delete tombstones', () => {
    const local = [
      {id: 'a', name: 'قديم', updatedAt: '2026-05-01T10:00:00.000Z', deletedAt: null},
      {id: 'b', name: 'محذوف', updatedAt: '2026-05-02T10:00:00.000Z', deletedAt: '2026-05-02T10:00:00.000Z'},
    ];
    const remote = [
      {id: 'a', name: 'حديث من جهاز آخر', updatedAt: '2026-05-03T10:00:00.000Z', deletedAt: null},
      {id: 'b', name: 'نسخة أقدم', updatedAt: '2026-05-01T09:00:00.000Z', deletedAt: null},
      {id: 'c', name: 'عميل سحابي جديد', updatedAt: '2026-05-03T12:00:00.000Z', deletedAt: null},
    ];
    const merged = mergeRecordsByUpdatedAt(local, remote);
    expect(merged).toHaveLength(3);
    expect(merged.find((r) => r.id === 'a')?.name).toBe('حديث من جهاز آخر');
    const active = stripDeleted(merged);
    expect(active.map((r) => r.id).sort()).toEqual(['a', 'c']);
  });

  it('rejects malformed or non-Dinati backup files', () => {
    expect(validateBackupPayload({app: 'other'}).valid).toBe(false);
    expect(
      validateBackupPayload({
        app: 'dinati',
        data: {customers: [], transactions: [], currencies: []},
      }).valid
    ).toBe(false);
    expect(
      validateBackupPayload({
        app: 'dinati',
        data: {customers: [sampleCust], transactions: [], currencies: [syp]},
      }).valid
    ).toBe(true);
  });
});

describe('Dinati 2.0 Web Crypto password hashing', () => {
  it('hashes with random salt and verifies accurately without plaintext storage', async () => {
    const hash1 = await hashSecret('StrongPass!23');
    const hash2 = await hashSecret('StrongPass!23');
    expect(hash1).not.toBe(hash2);
    expect(hash1).not.toContain('StrongPass!23');
    expect(await verifySecret('StrongPass!23', hash1)).toBe(true);
    expect(await verifySecret('WrongPassword', hash1)).toBe(false);
  });
});
