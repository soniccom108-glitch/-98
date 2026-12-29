import React, {useMemo, useState} from 'react';
import {Download, History, Pencil, Plus, Receipt, Search, Trash2} from 'lucide-react';
import {
  daysOverdueFromDate,
  exportTransactionsToCsv,
  formatDateAr,
  formatMoney,
  formatNumber,
  nowDateTimeInputs,
} from '../lib/format';
import {Currency, Customer, Transaction} from '../types/dinati';

interface LedgerViewProps {
  customers: Customer[];
  transactions: Transaction[];
  currencies: Currency[];
  defaultCurrency: Currency;
  onAddNew: () => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (txId: string) => void;
  onOpenReceipt?: (tx: Transaction) => void;
  onOpenAuditTrail?: () => void;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  customers,
  transactions,
  currencies,
  defaultCurrency,
  onAddNew,
  onEdit,
  onDelete,
  onOpenReceipt,
  onOpenAuditTrail,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'debt' | 'payment'>('all');
  const [customerFilter, setCustomerFilter] = useState('all');
  const [currencyFilter, setCurrencyFilter] = useState('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = nowDateTimeInputs().date;
  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c.name])),
    [customers]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...transactions]
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (customerFilter !== 'all' && tx.customerId !== customerFilter) return false;
        if (currencyFilter !== 'all' && tx.currencyCode !== currencyFilter) return false;
        if (!q) return true;
        const cName = (customerMap.get(tx.customerId) || '').toLowerCase();
        const itemsStr = tx.items.map((i) => i.name.toLowerCase()).join(' ');
        return (
          cName.includes(q) ||
          tx.note.toLowerCase().includes(q) ||
          itemsStr.includes(q) ||
          tx.date.includes(q)
        );
      })
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  }, [transactions, typeFilter, customerFilter, currencyFilter, search, customerMap]);

  return (
    <div className="space-y-5 dinati-enter">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[210px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالعميل أو الصنف أو التاريخ..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pr-9 pl-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 text-xs">
            {(['all', 'debt', 'payment'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t === 'all' ? 'الكل' : t === 'debt' ? 'ديون' : 'دفعات'}
              </button>
            ))}
          </div>

          <select
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="all">كل العملاء</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="all">كل العملات</option>
            {currencies.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              exportTransactionsToCsv(
                `dinati-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
                filtered,
                customers
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>تصدير Excel</span>
          </button>

          {onOpenAuditTrail && (
            <button
              type="button"
              onClick={onOpenAuditTrail}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-gold-500/40 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-gold-300 hover:bg-slate-50 dark:hover:bg-forest-900 whitespace-nowrap cursor-pointer"
            >
              <History className="h-3.5 w-3.5" />
              <span>سجل التعديلات</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              لا توجد حركات مسجلة
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              سجّل ديناً أو دفعة جديدة مع الأصناف والتاريخ والوقت الدقيق.
            </p>
            <button
              type="button"
              onClick={onAddNew}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>تسجيل حركة جديدة</span>
            </button>
          </div>
        ) : (
          <>
          {/* Mobile Touch Cards */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((tx) => (
              <div key={tx.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {customerMap.get(tx.customerId) || 'عميل محذوف'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {formatDateAr(tx.date)} · {tx.time} ·{' '}
                      <span
                        className={`font-sans font-semibold ${
                          tx.type === 'debt'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {tx.type === 'debt' ? 'دين عليه' : 'دفعة مقبوضة'}
                      </span>
                    </p>
                  </div>
                  <div className="text-end shrink-0">
                    <p
                      className={`font-mono text-sm font-bold tabular-nums ${
                        tx.type === 'debt'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatMoney(tx.amount, tx.currencySymbol)}
                    </p>
                    {tx.currencyCode !== defaultCurrency.code && (
                      <p className="font-mono text-[11px] tabular-nums text-slate-400">
                        ≈ {formatMoney(tx.baseAmount, defaultCurrency.symbol)}
                      </p>
                    )}
                  </div>
                </div>
                {(tx.items.length > 0 || tx.note) && (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {tx.items
                      .map((it) => `${it.name} (${it.quantity}×${formatNumber(it.unitPrice)})`)
                      .join(' · ')}
                    {tx.note ? (tx.items.length > 0 ? ` — ${tx.note}` : tx.note) : ''}
                  </p>
                )}
                {tx.type === 'debt' && tx.dueDate && (
                  <p
                    className={`text-[11px] font-mono tabular-nums ${
                      daysOverdueFromDate(tx.dueDate, today) > 0
                        ? 'text-red-600 dark:text-red-400 font-semibold'
                        : 'text-amber-700 dark:text-gold-400'
                    }`}
                  >
                    استحقاق: {formatDateAr(tx.dueDate)}
                    {daysOverdueFromDate(tx.dueDate, today) > 0
                      ? ` (متأخر ${daysOverdueFromDate(tx.dueDate, today)} يوم)`
                      : ''}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2 pt-1">
                  {confirmDeleteId === tx.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(tx.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs text-white font-medium cursor-pointer"
                      >
                        تأكيد الحذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </>
                  ) : (
                    <>
                      {onOpenReceipt && (
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(tx)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-gold-500/40 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-gold-300 min-h-[36px] cursor-pointer"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          <span>إيصال</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEdit(tx)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[36px] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>تعديل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(tx.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-red-600 dark:text-red-400 min-h-[36px] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 text-start font-medium">التاريخ والوقت</th>
                  <th className="py-3 px-4 text-start font-medium">العميل</th>
                  <th className="py-3 px-4 text-start font-medium">النوع</th>
                  <th className="py-3 px-4 text-start font-medium">الأصناف / البيان</th>
                  <th className="py-3 px-4 text-end font-medium">المبلغ</th>
                  <th className="py-3 px-4 text-end font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((tx) => (
                  <tr
                    key={tx.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      <div>{formatDateAr(tx.date)}</div>
                      <div className="text-slate-400">{tx.time}</div>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {customerMap.get(tx.customerId) || 'عميل محذوف'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          tx.type === 'debt'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {tx.type === 'debt' ? 'دين عليه' : 'دفعة مقبوضة'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 max-w-xs">
                      {tx.items.length > 0 ? (
                        <div className="text-xs leading-relaxed">
                          {tx.items
                            .map(
                              (it) =>
                                `${it.name} (${it.quantity}×${formatNumber(it.unitPrice)})`
                            )
                            .join(' · ')}
                        </div>
                      ) : null}
                      {tx.note && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {tx.note}
                        </div>
                      )}
                      {tx.type === 'debt' && tx.dueDate && (
                        <div
                          className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                            daysOverdueFromDate(tx.dueDate, today) > 0
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : 'text-amber-700 dark:text-gold-400'
                          }`}
                        >
                          استحقاق: {formatDateAr(tx.dueDate)}
                          {daysOverdueFromDate(tx.dueDate, today) > 0
                            ? ` (متأخر ${daysOverdueFromDate(tx.dueDate, today)} يوم)`
                            : ''}
                        </div>
                      )}
                      {tx.items.length === 0 && !tx.note && !tx.dueDate && (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap">
                      <div
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          tx.type === 'debt'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatMoney(tx.amount, tx.currencySymbol)}
                      </div>
                      {tx.currencyCode !== defaultCurrency.code && (
                        <div className="font-mono text-[11px] tabular-nums text-slate-400">
                          ≈ {formatMoney(tx.baseAmount, defaultCurrency.symbol)} · بسعر{' '}
                          {formatNumber(tx.exchangeRateSnapshot)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap">
                      {confirmDeleteId === tx.id ? (
                        <div className="inline-flex items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              onDelete(tx.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-md bg-red-600 px-2.5 py-1 text-white font-medium cursor-pointer"
                          >
                            حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          {onOpenReceipt && (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(tx)}
                              className="p-1.5 rounded-md text-emerald-700 dark:text-gold-300 hover:bg-emerald-50 dark:hover:bg-forest-900 cursor-pointer"
                              title={tx.type === 'payment' ? 'سند قبض / إيصال' : 'إشعار دين'}
                            >
                              <Receipt className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEdit(tx)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="تعديل"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(tx.id)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                            title="حذف"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </div>
  );
};
