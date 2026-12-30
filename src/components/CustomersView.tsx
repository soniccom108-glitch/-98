import React, {useMemo, useState} from 'react';
import {
  FileText,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  computeBalanceByCurrency,
  computeBaseTotals,
  formatMoney,
  getCustomerOverdueSummary,
  nowDateTimeInputs,
} from '../lib/format';
import {generateId} from '../lib/storage';
import {Currency, Customer, Transaction, TransactionType} from '../types/dinati';

interface CustomersViewProps {
  storeName: string;
  customers: Customer[];
  transactions: Transaction[];
  defaultCurrency: Currency;
  onSaveCustomer: (customer: Customer) => void;
  onDeleteCustomer: (customerId: string) => void;
  onOpenNewTx: (customerId: string, type: TransactionType) => void;
  onOpenStatementForCustomer: (customerId: string) => void;
  onOpenReminderForCustomer?: (customerId: string) => void;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  transactions,
  defaultCurrency,
  onSaveCustomer,
  onDeleteCustomer,
  onOpenNewTx,
  onOpenStatementForCustomer,
  onOpenReminderForCustomer,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'overdue' | 'over_limit'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [creditLimitInput, setCreditLimitInput] = useState('');

  const today = nowDateTimeInputs().date;

  const openAdd = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setAddress('');
    setNotes('');
    setCreditLimitInput('');
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setAddress(c.address);
    setNotes(c.notes);
    setCreditLimitInput(c.creditLimit && c.creditLimit > 0 ? String(c.creditLimit) : '');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const parsedLimit = Number(creditLimitInput);
    onSaveCustomer({
      id: editing ? editing.id : generateId('cust'),
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      notes: notes.trim(),
      creditLimit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : null,
      createdAt: editing ? editing.createdAt : new Date().toISOString(),
    });
    setModalOpen(false);
  };

  const allEnriched = useMemo(() => {
    return customers.map((c) => {
      const cTxs = transactions.filter((t) => t.customerId === c.id);
      const byCurrency = computeBalanceByCurrency(cTxs);
      const base = computeBaseTotals(cTxs);
      const overdue = getCustomerOverdueSummary(cTxs, today);
      const overLimit = Boolean(
        c.creditLimit && c.creditLimit > 0 && base.netBalanceBase > c.creditLimit
      );
      return {customer: c, txs: cTxs, byCurrency, base, overdue, overLimit};
    });
  }, [customers, transactions, today]);

  const overdueCount = useMemo(
    () => allEnriched.filter((x) => x.overdue.isOverdue).length,
    [allEnriched]
  );
  const overLimitCount = useMemo(
    () => allEnriched.filter((x) => x.overLimit).length,
    [allEnriched]
  );

  const enriched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEnriched
      .filter((x) => {
        if (statusFilter === 'overdue' && !x.overdue.isOverdue) return false;
        if (statusFilter === 'over_limit' && !x.overLimit) return false;
        if (!q) return true;
        return (
          x.customer.name.toLowerCase().includes(q) ||
          x.customer.phone.toLowerCase().includes(q) ||
          x.customer.address.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.base.netBalanceBase - a.base.netBalanceBase);
  }, [allEnriched, search, statusFilter]);

  return (
    <div className="space-y-6 dinati-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم العميل أو رقم الهاتف..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pr-10 pl-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
            />
          </div>
          {(overdueCount > 0 || overLimitCount > 0 || statusFilter !== 'all') && (
            <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 text-xs">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`rounded-md px-2.5 py-1.5 font-medium cursor-pointer whitespace-nowrap ${
                  statusFilter === 'all'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                الكل ({customers.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('overdue')}
                className={`rounded-md px-2.5 py-1.5 font-medium cursor-pointer whitespace-nowrap ${
                  statusFilter === 'overdue'
                    ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-gold-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                متأخرون ({overdueCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('over_limit')}
                className={`rounded-md px-2.5 py-1.5 font-medium cursor-pointer whitespace-nowrap ${
                  statusFilter === 'over_limit'
                    ? 'bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                تجاوز السقف ({overLimitCount})
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
        >
          <UserPlus className="h-4 w-4" />
          <span>إضافة عميل</span>
        </button>
      </div>

      {enriched.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-14 text-center">
          <p className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            {customers.length === 0 ? 'لا يوجد عملاء بعد' : 'لا توجد نتائج مطابقة للبحث'}
          </p>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            {customers.length === 0
              ? 'أضف أول عميل لتبدأ بتسجيل الديون والدفعات ومشاركة كشوف الحساب.'
              : 'جرّب البحث بكلمة أخرى أو امسح حقل البحث.'}
          </p>
          {customers.length === 0 && (
            <button
              type="button"
              onClick={openAdd}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة أول عميل</span>
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {/* Mobile Touch Cards */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {enriched.map(({customer, txs, byCurrency, base, overdue, overLimit}) => {
              const currKeys = Object.keys(byCurrency);

              return (
                <div key={customer.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-base text-slate-900 dark:text-slate-100 truncate">
                        {customer.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {txs.length} حركة
                        {customer.phone ? ` · ${customer.phone}` : ''}
                      </p>
                      {(overdue.isOverdue || overLimit) && (
                        <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-gold-400">
                          {overdue.isOverdue ? `متأخر ${overdue.maxDaysOverdue} يوم` : ''}
                          {overdue.isOverdue && overLimit ? ' · ' : ''}
                          {overLimit ? (
                            <span className="text-red-600 dark:text-red-400">تجاوز سقف الدين</span>
                          ) : null}
                        </p>
                      )}
                      {currKeys.length > 1 && (
                        <p className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {currKeys.map((code) => formatMoney(byCurrency[code].net, byCurrency[code].symbol)).join(' · ')}
                        </p>
                      )}
                    </div>
                    <div className="text-end shrink-0">
                      <p
                        className={`font-mono text-base font-bold tabular-nums ${
                          base.netBalanceBase > 0
                            ? 'text-red-600 dark:text-red-400'
                            : base.netBalanceBase < 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {formatMoney(base.netBalanceBase, defaultCurrency.symbol)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {base.netBalanceBase > 0
                          ? 'دين عليه'
                          : base.netBalanceBase < 0
                            ? 'رصيد له'
                            : 'خالص'}
                      </p>
                    </div>
                  </div>

                  {confirmDeleteId === customer.id ? (
                    <div className="flex items-center justify-end gap-2 text-xs pt-1">
                      <span className="text-red-600 dark:text-red-400">حذف مع حركاته؟</span>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteCustomer(customer.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-red-600 px-3 py-2 text-white font-medium cursor-pointer"
                      >
                        تأكيد
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-5 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenNewTx(customer.id, 'debt')}
                        className="col-span-2 rounded-lg bg-red-50 dark:bg-red-950/50 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300 min-h-[42px] cursor-pointer"
                      >
                        + دين
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenNewTx(customer.id, 'payment')}
                        className="col-span-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 min-h-[42px] cursor-pointer"
                      >
                        + دفعة
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenReminderForCustomer?.(customer.id)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-emerald-700 dark:text-emerald-400 min-h-[42px] cursor-pointer"
                        title="رسائل واتساب جاهزة"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenStatementForCustomer(customer.id)}
                        className="col-span-3 rounded-lg border border-slate-200 dark:border-slate-700 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 min-h-[38px] cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>كشف حساب</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(customer)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 min-h-[38px] cursor-pointer"
                        title="تعديل"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(customer.id)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 hover:text-red-600 min-h-[38px] cursor-pointer"
                        title="حذف"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 text-start font-medium">العميل</th>
                  <th className="py-3 px-4 text-start font-medium">الهاتف والعنوان</th>
                  <th className="py-3 px-4 text-start font-medium">الأرصدة حسب العملة</th>
                  <th className="py-3 px-4 text-end font-medium">المعادل الصافي</th>
                  <th className="py-3 px-4 text-end font-medium">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {enriched.map(({customer, txs, byCurrency, base, overdue, overLimit}) => {
                  const currKeys = Object.keys(byCurrency);

                  return (
                    <tr
                      key={customer.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {customer.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {txs.length} حركة
                          {customer.creditLimit && customer.creditLimit > 0
                            ? ` · سقف ${formatMoney(customer.creditLimit, defaultCurrency.symbol)}`
                            : ''}
                          {overdue.isOverdue ? (
                            <span className="text-amber-700 dark:text-gold-400 font-medium">
                              {' '}
                              · متأخر {overdue.maxDaysOverdue} يوم
                            </span>
                          ) : null}
                          {overLimit ? (
                            <span className="text-red-600 dark:text-red-400 font-semibold">
                              {' '}
                              · تجاوز السقف
                            </span>
                          ) : null}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-mono text-xs text-slate-700 dark:text-slate-300" dir="ltr">
                          {customer.phone || '—'}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {customer.address || ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        {currKeys.length === 0 ? (
                          <span className="text-xs text-slate-400">لا توجد حركات</span>
                        ) : (
                          <div className="space-y-0.5 text-xs font-mono tabular-nums">
                            {currKeys.map((code) => {
                              const b = byCurrency[code];
                              return (
                                <div key={code} className="text-slate-700 dark:text-slate-300">
                                  {formatMoney(b.net, b.symbol)}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-end whitespace-nowrap">
                        <p
                          className={`font-mono text-sm font-semibold tabular-nums ${
                            base.netBalanceBase > 0
                              ? 'text-red-600 dark:text-red-400'
                              : base.netBalanceBase < 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {formatMoney(base.netBalanceBase, defaultCurrency.symbol)}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {base.netBalanceBase > 0
                            ? 'دين عليه'
                            : base.netBalanceBase < 0
                              ? 'رصيد له'
                              : 'خالص'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-end whitespace-nowrap">
                        {confirmDeleteId === customer.id ? (
                          <div className="inline-flex items-center gap-1.5 text-xs">
                            <span className="text-red-600 dark:text-red-400">حذف مع حركاته؟</span>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteCustomer(customer.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-md bg-red-600 px-2.5 py-1 text-white font-medium cursor-pointer"
                            >
                              تأكيد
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
                            <button
                              type="button"
                              onClick={() => onOpenNewTx(customer.id, 'debt')}
                              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                            >
                              + دين
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenNewTx(customer.id, 'payment')}
                              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer"
                            >
                              + دفعة
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenStatementForCustomer(customer.id)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="كشف حساب العميل"
                            >
                              <FileText className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenReminderForCustomer?.(customer.id)}
                              className="p-1.5 rounded-md text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer"
                              title="رسائل واتساب جاهزة"
                            >
                              <MessageCircle className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(customer)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="تعديل"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(customer.id)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                              title="حذف"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Customer Modal */}
      {modalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-xs">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-2xl dinati-enter">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {editing ? 'تعديل بيانات العميل' : 'إضافة عميل جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  اسم العميل *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="الاسم الثلاثي أو اسم المتجر"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  رقم الهاتف / واتساب
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="963944123456"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 text-start"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  العنوان
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="الحي أو الشارع"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  سقف الدين / الحد الائتماني ({defaultCurrency.symbol}) — اختياري
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  dir="ltr"
                  value={creditLimitInput}
                  onChange={(e) => setCreditLimitInput(e.target.value)}
                  placeholder="اتركه فارغاً لعدم وضع حد"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 text-start"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ملاحظات
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="موعد سداد معتاد أو تفاصيل إضافية"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  {editing ? 'حفظ التعديل' : 'حفظ العميل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
