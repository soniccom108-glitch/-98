import React, {useMemo} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  FileText,
  MessageCircle,
  Plus,
  UserPlus,
} from 'lucide-react';
import {
  computeBalanceByCurrency,
  computeBaseTotals,
  formatDateAr,
  formatMoney,
  getCustomerOverdueSummary,
  nowDateTimeInputs,
} from '../lib/format';
import {AppView, Currency, Customer, Transaction, TransactionType} from '../types/dinati';

interface DashboardViewProps {
  customers: Customer[];
  transactions: Transaction[];
  defaultCurrency: Currency;
  onNavigate: (view: AppView) => void;
  onOpenNewTx: (customerId?: string, type?: TransactionType) => void;
  onOpenStatementForCustomer: (customerId: string) => void;
  onOpenReminderForCustomer?: (customerId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  customers,
  transactions,
  defaultCurrency,
  onNavigate,
  onOpenNewTx,
  onOpenStatementForCustomer,
  onOpenReminderForCustomer,
}) => {
  const today = nowDateTimeInputs().date;

  const stats = useMemo(() => {
    const totals = computeBaseTotals(transactions);
    const byCurrency = computeBalanceByCurrency(transactions);
    const todayTxs = transactions.filter((t) => t.date === today);
    const todayTotals = computeBaseTotals(todayTxs);

    const topDebtors = customers
      .map((c) => {
        const cTxs = transactions.filter((t) => t.customerId === c.id);
        const cBase = computeBaseTotals(cTxs);
        return {customer: c, net: cBase.netBalanceBase, count: cTxs.length};
      })
      .filter((x) => x.net > 0)
      .sort((a, b) => b.net - a.net)
      .slice(0, 5);

    const overdueDebtors = customers
      .map((c) => {
        const cTxs = transactions.filter((t) => t.customerId === c.id);
        const cBase = computeBaseTotals(cTxs);
        const overdue = getCustomerOverdueSummary(cTxs, today);
        return {customer: c, net: cBase.netBalanceBase, overdue};
      })
      .filter((x) => x.overdue.isOverdue && x.net > 0)
      .sort((a, b) => b.overdue.maxDaysOverdue - a.overdue.maxDaysOverdue)
      .slice(0, 6);

    const recentTxs = [...transactions]
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
      .slice(0, 6);

    return {
      totals,
      byCurrency,
      todayTxsCount: todayTxs.length,
      todayTotals,
      topDebtors,
      overdueDebtors,
      recentTxs,
    };
  }, [customers, transactions, today]);

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c.name])),
    [customers]
  );

  const currencyCodes = Object.keys(stats.byCurrency);

  return (
    <div className="space-y-8 dinati-enter">
      {/* KPI row — single-elevation hairline cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            صافي الديون المستحقة (لك)
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {formatMoney(stats.totals.netBalanceBase, defaultCurrency.symbol)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            معادل {defaultCurrency.name}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            إجمالي الديون المسجلة
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-red-600 dark:text-red-400">
            {formatMoney(stats.totals.totalDebtBase, defaultCurrency.symbol)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            اليوم: {formatMoney(stats.todayTotals.totalDebtBase, defaultCurrency.symbol)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            إجمالي الدفعات المقبوضة
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatMoney(stats.totals.totalPaymentBase, defaultCurrency.symbol)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            اليوم: {formatMoney(stats.todayTotals.totalPaymentBase, defaultCurrency.symbol)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            العملاء والحركات
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {customers.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {transactions.length} حركة · {stats.todayTxsCount} اليوم
          </p>
        </div>
      </section>

      {/* Currency breakdown hairline strip if multiple currencies used */}
      {currencyCodes.length > 1 && (
        <section className="flex flex-wrap items-center gap-x-8 gap-y-2 py-3.5 px-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            توزيع الأرصدة حسب العملة:
          </span>
          {currencyCodes.map((code) => {
            const b = stats.byCurrency[code];
            return (
              <span key={code} className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {code}: صافي {formatMoney(b.net, b.symbol)}
              </span>
            );
          })}
        </section>
      )}

      {/* Quick actions row */}
      <section className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => onOpenNewTx(undefined, 'debt')}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>تسجيل دين جديد</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenNewTx(undefined, 'payment')}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <span>تسجيل دفعة</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <UserPlus className="h-4 w-4" />
          <span>إدارة العملاء</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('statements')}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <FileText className="h-4 w-4" />
          <span>إصدار كشف حساب</span>
        </button>
      </section>

      {/* Overdue Debts Alert Panel */}
      {stats.overdueDebtors.length > 0 && (
        <section className="rounded-xl border border-amber-300/80 dark:border-gold-500/40 bg-amber-50/70 dark:bg-forest-950/60 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-amber-200 dark:border-gold-500/25 flex items-center justify-between gap-3">
            <h2 className="font-display text-sm font-bold text-amber-900 dark:text-gold-300 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-gold-400" />
              <span>المتأخرون عن السداد ({stats.overdueDebtors.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs font-medium text-amber-900 dark:text-gold-300 hover:underline cursor-pointer"
            >
              إدارة الكل
            </button>
          </div>
          <div className="divide-y divide-amber-200/60 dark:divide-forest-900">
            {stats.overdueDebtors.map(({customer, net, overdue}) => (
              <div
                key={customer.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-[#f5f1e6] truncate">
                    {customer.name}
                  </p>
                  <p className="text-amber-800 dark:text-gold-400/90 tabular-nums">
                    متأخر {overdue.maxDaysOverdue} يوم
                    {overdue.earliestDueDate ? ` · استحقاق ${formatDateAr(overdue.earliestDueDate)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-sm font-bold tabular-nums text-red-600 dark:text-red-400">
                    {formatMoney(net, defaultCurrency.symbol)}
                  </span>
                  {onOpenReminderForCustomer && (
                    <button
                      type="button"
                      onClick={() => onOpenReminderForCustomer(customer.id)}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 text-white font-medium hover:bg-emerald-800 cursor-pointer"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>تذكير</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenStatementForCustomer(customer.id)}
                    className="p-1.5 rounded-md border border-amber-300 dark:border-gold-500/40 text-amber-900 dark:text-gold-300 cursor-pointer"
                    title="كشف حساب"
                  >
                    <FileText className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main 2-column content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Recent transactions */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              آخر الحركات المسجلة
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              <span>عرض السجل الكامل</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          </div>
          {stats.recentTxs.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400 flex-1 flex flex-col items-center justify-center">
              <p>لم تُسجل أي حركات مالية بعد.</p>
              <button
                type="button"
                onClick={() => (customers.length === 0 ? onNavigate('customers') : onOpenNewTx())}
                className="mt-3 text-emerald-700 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
              >
                {customers.length === 0 ? 'أضف أول عميل للبدء' : 'سجّل أول حركة الآن'}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.recentTxs.map((tx) => (
                <div
                  key={tx.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {customerMap.get(tx.customerId) || 'عميل محذوف'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                      {formatDateAr(tx.date)} · {tx.time} ·{' '}
                      {tx.type === 'debt' ? 'دين عليه' : 'دفعة مقبوضة'}
                      {tx.items.length > 0 ? ` · ${tx.items.length} أصناف` : tx.note ? ` · ${tx.note}` : ''}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-sm font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                      tx.type === 'debt'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {tx.type === 'debt' ? '+' : '−'}
                    {formatMoney(tx.amount, tx.currencySymbol)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Top debtors */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              أعلى الأرصدة المستحقة
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              كل العملاء
            </button>
          </div>
          {stats.topDebtors.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400 flex-1 flex items-center justify-center">
              لا توجد أرصدة مدينة حالياً.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.topDebtors.map(({customer, net, count}) => (
                <div
                  key={customer.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {customer.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {count} حركة
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono text-sm font-semibold tabular-nums text-red-600 dark:text-red-400">
                      {formatMoney(net, defaultCurrency.symbol)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenStatementForCustomer(customer.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      title="كشف حساب"
                    >
                      <FileText className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
