import React, {useEffect, useMemo, useState} from 'react';
import {
  Check,
  Copy,
  Download,
  MessageCircle,
  Printer,
} from 'lucide-react';
import {
  buildStatementPeriodLabel,
  buildWhatsAppStatementText,
  computeBalanceByCurrency,
  computeBaseTotals,
  exportTransactionsToCsv,
  filterTransactionsByPeriod,
  formatDateAr,
  formatMoney,
  formatNumber,
  normalizePhoneForWhatsApp,
  nowDateTimeInputs,
} from '../lib/format';
import {
  Currency,
  Customer,
  StatementPeriod,
  StoreAccount,
  Transaction,
} from '../types/dinati';

interface StatementsViewProps {
  account: StoreAccount;
  customers: Customer[];
  transactions: Transaction[];
  defaultCurrency: Currency;
  initialCustomerId?: string;
}

export const StatementsView: React.FC<StatementsViewProps> = ({
  account,
  customers,
  transactions,
  defaultCurrency,
  initialCustomerId = 'all',
}) => {
  const [customerId, setCustomerId] = useState(initialCustomerId || 'all');
  const [period, setPeriod] = useState<StatementPeriod>('monthly');
  const [anchorDate, setAnchorDate] = useState(nowDateTimeInputs().date);
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(nowDateTimeInputs().date);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCustomerId(initialCustomerId || 'all');
  }, [initialCustomerId]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) || null,
    [customers, customerId]
  );

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c.name])),
    [customers]
  );

  const filtered = useMemo(() => {
    const byCust =
      customerId === 'all'
        ? transactions
        : transactions.filter((t) => t.customerId === customerId);
    return filterTransactionsByPeriod(byCust, period, anchorDate, fromDate, toDate).sort((a, b) =>
      `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
    );
  }, [transactions, customerId, period, anchorDate, fromDate, toDate]);

  const byCurrency = useMemo(() => computeBalanceByCurrency(filtered), [filtered]);
  const baseTotals = useMemo(() => computeBaseTotals(filtered), [filtered]);

  const waText = useMemo(
    () =>
      buildWhatsAppStatementText({
        storeName: account.storeName,
        customer: selectedCustomer,
        period,
        anchorDate,
        transactions: filtered,
        defaultCurrency,
      }),
    [account.storeName, selectedCustomer, period, anchorDate, filtered, defaultCurrency]
  );

  const cleanPhone = selectedCustomer ? normalizePhoneForWhatsApp(selectedCustomer.phone) : '';
  const waHref = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(waText)}`
    : `https://wa.me/?text=${encodeURIComponent(waText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(waText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6 dinati-enter">
      {/* Controls */}
      <div className="no-print rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              نطاق العميل
            </label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm text-slate-900 dark:text-[#f5f1e6]"
            >
              <option value="all">جميع العملاء (كشف المتجر العام)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              نوع الكشف
            </label>
            <div className="grid grid-cols-5 gap-0.5 rounded-lg bg-slate-100 dark:bg-obsidian p-1 text-[11px] sm:text-xs">
              {(
                [
                  {id: 'daily', label: 'يومي'},
                  {id: 'monthly', label: 'شهري'},
                  {id: 'yearly', label: 'سنوي'},
                  {id: 'custom', label: 'فترة'},
                  {id: 'all', label: 'الكل'},
                ] as {id: StatementPeriod; label: string}[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  className={`rounded-md py-2 sm:py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    period === p.id
                      ? 'bg-white dark:bg-forest-800 text-slate-900 dark:text-gold-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            {period === 'custom' ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    من تاريخ
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-2 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-[#f5f1e6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    إلى تاريخ
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-2 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-[#f5f1e6]"
                  />
                </div>
              </div>
            ) : (
              <>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  {period === 'daily'
                    ? 'اليوم'
                    : period === 'monthly'
                      ? 'الشهر'
                      : period === 'yearly'
                        ? 'السنة'
                        : 'التاريخ المرجعي'}
                </label>
                <input
                  type="date"
                  disabled={period === 'all'}
                  value={anchorDate}
                  onChange={(e) => setAnchorDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-[#f5f1e6] disabled:opacity-50"
                />
              </>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 sm:py-2 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="h-4 w-4" />
            <span>مشاركة عبر واتساب</span>
          </a>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 sm:py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-700" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'تم النسخ' : 'نسخ النص'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 sm:py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>طباعة / PDF</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportTransactionsToCsv(
                `dinati-statement-${period}-${anchorDate}.csv`,
                filtered,
                customers
              )
            }
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 sm:py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>تصدير Excel (CSV)</span>
          </button>
        </div>
      </div>

      {/* Printable A4 Statement Sheet */}
      <article className="print-sheet rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-8 space-y-5 sm:space-y-6">
        <header className="print-header-row flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-3.5 min-w-0">
            {account.logoDataUrl && (
              <img
                src={account.logoDataUrl}
                alt={account.storeName}
                className="h-14 w-14 rounded-xl object-cover border border-slate-200 dark:border-gold-500/30 bg-white shrink-0"
              />
            )}
            <div className="min-w-0">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
                {account.storeName}
              </h2>
              <p className="print-muted mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                {buildStatementPeriodLabel(period, anchorDate, fromDate, toDate)}
                {selectedCustomer ? ` · العميل: ${selectedCustomer.name}` : ''}
              </p>
              {selectedCustomer?.phone && (
                <p className="print-muted mt-0.5 text-xs font-mono text-slate-500" dir="ltr">
                  {selectedCustomer.phone}
                </p>
              )}
            </div>
          </div>
          <div className="print-muted text-end text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            <p>تاريخ الإصدار: {formatDateAr(nowDateTimeInputs().date)}</p>
            <p>عدد الحركات: {filtered.length}</p>
            {account.phone && (
              <p className="font-mono mt-0.5" dir="ltr">
                {account.phone}
              </p>
            )}
          </div>
        </header>

        {/* Summary row */}
        <div className="print-summary-grid grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <p className="print-muted text-xs text-slate-500 dark:text-slate-400">إجمالي الديون (معادل)</p>
            <p className="print-debt mt-1 font-mono text-lg sm:text-xl font-bold tabular-nums text-red-600 dark:text-red-400">
              {formatMoney(baseTotals.totalDebtBase, defaultCurrency.symbol)}
            </p>
          </div>
          <div>
            <p className="print-muted text-xs text-slate-500 dark:text-slate-400">إجمالي الدفعات (معادل)</p>
            <p className="print-payment mt-1 font-mono text-lg sm:text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatMoney(baseTotals.totalPaymentBase, defaultCurrency.symbol)}
            </p>
          </div>
          <div>
            <p className="print-muted text-xs text-slate-500 dark:text-slate-400">صافي الرصيد</p>
            <p className="mt-1 font-mono text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {formatMoney(baseTotals.netBalanceBase, defaultCurrency.symbol)}
            </p>
          </div>
        </div>

        {/* Currency breakdown if multiple */}
        {Object.keys(byCurrency).length > 0 && (
          <div className="print-muted flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            {Object.entries(byCurrency).map(([code, b]) => (
              <span key={code}>
                {code}: دين {formatMoney(b.debt, b.symbol)} · دفعات{' '}
                {formatMoney(b.payment, b.symbol)} · صافي {formatMoney(b.net, b.symbol)}
              </span>
            ))}
          </div>
        )}

        {/* Table */}
        <div className="print-table-wrap overflow-x-auto">
          <table className="w-full text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="print-nowrap py-2.5 px-2 text-start font-semibold">التاريخ والوقت</th>
                {!selectedCustomer && (
                  <th className="py-2.5 px-2 text-start font-semibold">العميل</th>
                )}
                <th className="print-nowrap py-2.5 px-2 text-start font-semibold">النوع</th>
                <th className="py-2.5 px-2 text-start font-semibold">الأصناف / البيان</th>
                <th className="print-nowrap py-2.5 px-2 text-end font-semibold">المبلغ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={selectedCustomer ? 4 : 5}
                    className="print-muted py-10 text-center text-slate-500"
                  >
                    لا توجد حركات مسجلة ضمن الفترة المحددة.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => (
                  <tr key={tx.id}>
                    <td className="print-nowrap print-muted py-2.5 px-2 whitespace-nowrap font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {formatDateAr(tx.date)} · {tx.time}
                    </td>
                    {!selectedCustomer && (
                      <td className="py-2.5 px-2 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {customerMap.get(tx.customerId) || 'عميل محذوف'}
                      </td>
                    )}
                    <td
                      className={`print-nowrap py-2.5 px-2 whitespace-nowrap text-xs font-semibold ${
                        tx.type === 'debt'
                          ? 'print-debt text-red-600 dark:text-red-400'
                          : 'print-payment text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {tx.type === 'debt' ? 'دين' : 'دفعة'}
                    </td>
                    <td className="py-2.5 px-2 text-xs text-slate-700 dark:text-slate-300">
                      {tx.items.length > 0
                        ? tx.items
                            .map((i) => `${i.name} (${i.quantity}×${formatNumber(i.unitPrice)})`)
                            .join(' · ')
                        : ''}
                      {tx.note ? (tx.items.length > 0 ? ` — ${tx.note}` : tx.note) : ''}
                      {tx.type === 'debt' && tx.dueDate
                        ? `${tx.items.length > 0 || tx.note ? ' · ' : ''}استحقاق ${formatDateAr(tx.dueDate)}`
                        : ''}
                    </td>
                    <td
                      className={`print-nowrap py-2.5 px-2 text-end whitespace-nowrap font-mono font-semibold tabular-nums ${
                        tx.type === 'debt'
                          ? 'print-debt text-red-600 dark:text-red-400'
                          : 'print-payment text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatMoney(tx.amount, tx.currencySymbol)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <footer className="print-footer pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span className="print-muted">
            {account.statementFooter?.trim() || 'شكراً لتعاملكم معنا.'}
          </span>
          <span className="print-muted text-[11px] text-slate-400">صدر عبر ديناتي 2.0</span>
        </footer>
      </article>
    </div>
  );
};
