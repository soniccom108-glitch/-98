import React, {useEffect, useState} from 'react';
import {AlertTriangle, Plus, Trash2, X} from 'lucide-react';
import {computeBaseTotals, formatMoney, formatNumber, nowDateTimeInputs} from '../lib/format';
import {generateId} from '../lib/storage';
import {
  Currency,
  Customer,
  Transaction,
  TransactionItem,
  TransactionType,
} from '../types/dinati';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  customers: Customer[];
  transactions?: Transaction[];
  currencies: Currency[];
  defaultCustomerId?: string;
  defaultType?: TransactionType;
  editingTx?: Transaction | null;
  onSave: (tx: Transaction) => void;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  onClose,
  customers,
  transactions = [],
  currencies,
  defaultCustomerId,
  defaultType = 'debt',
  editingTx = null,
  onSave,
}) => {
  const defaultCurrency = currencies.find((c) => c.isDefault) || currencies[0];

  const [customerId, setCustomerId] = useState('');
  const [type, setType] = useState<TransactionType>('debt');
  const [currencyCode, setCurrencyCode] = useState(defaultCurrency?.code || 'SYP');
  const [useItems, setUseItems] = useState(true);
  const [items, setItems] = useState<TransactionItem[]>([]);
  const [manualAmount, setManualAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editingTx) {
      setCustomerId(editingTx.customerId);
      setType(editingTx.type);
      setCurrencyCode(editingTx.currencyCode);
      setUseItems(editingTx.items.length > 0);
      setItems(editingTx.items.map((it) => ({...it})));
      setManualAmount(String(editingTx.amount));
      setNote(editingTx.note);
      setDate(editingTx.date);
      setTime(editingTx.time);
      setDueDate(editingTx.dueDate || '');
    } else {
      const dt = nowDateTimeInputs();
      setCustomerId(defaultCustomerId || customers[0]?.id || '');
      setType(defaultType);
      setCurrencyCode(defaultCurrency?.code || 'SYP');
      const startWithItems = defaultType === 'debt';
      setUseItems(startWithItems);
      setItems(
        startWithItems
          ? [{id: generateId('it'), name: '', quantity: 1, unitPrice: 0}]
          : []
      );
      setManualAmount('');
      setNote('');
      setDate(dt.date);
      setTime(dt.time);
      setDueDate('');
    }
  }, [open, editingTx, defaultCustomerId, defaultType, customers, defaultCurrency]);

  if (!open) return null;

  const selectedCurrency =
    currencies.find((c) => c.code === currencyCode) || defaultCurrency;

  // Preserve historical exchange rate snapshot when editing same currency
  const effectiveRate =
    editingTx && editingTx.currencyCode === currencyCode
      ? editingTx.exchangeRateSnapshot
      : selectedCurrency?.rateToBase || 1;

  const itemsTotal = items.reduce(
    (sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0),
    0
  );
  const finalAmount = useItems ? itemsTotal : Number(manualAmount) || 0;
  const selectedCustomer = customers.find((c) => c.id === customerId) || null;
  const creditLimit =
    selectedCustomer?.creditLimit && selectedCustomer.creditLimit > 0
      ? selectedCustomer.creditLimit
      : null;
  const currentCustomerBalanceBase = selectedCustomer
    ? computeBaseTotals(
        transactions.filter(
          (t) => t.customerId === selectedCustomer.id && (!editingTx || t.id !== editingTx.id)
        )
      ).netBalanceBase
    : 0;
  const projectedBalanceBase =
    type === 'debt'
      ? currentCustomerBalanceBase + finalAmount * effectiveRate
      : currentCustomerBalanceBase - finalAmount * effectiveRate;
  const exceedsCreditLimit =
    type === 'debt' &&
    creditLimit !== null &&
    finalAmount > 0 &&
    projectedBalanceBase > creditLimit;

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {id: generateId('it'), name: '', quantity: 1, unitPrice: 0},
    ]);
  };

  const handleUpdateItem = (
    id: string,
    field: 'name' | 'quantity' | 'unitPrice',
    value: string
  ) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        if (field === 'name') return {...it, name: value};
        return {...it, [field]: Number(value) || 0};
      })
    );
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleTypeChange = (next: TransactionType) => {
    setType(next);
    if (!editingTx) {
      if (next === 'payment') {
        setUseItems(false);
      } else {
        setUseItems(true);
        if (items.length === 0) {
          setItems([{id: generateId('it'), name: '', quantity: 1, unitPrice: 0}]);
        }
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!customerId) {
      setError('يرجى اختيار العميل أولاً.');
      return;
    }
    if (finalAmount <= 0) {
      setError('يجب أن يكون المبلغ أكبر من صفر.');
      return;
    }
    const cleanItems = useItems
      ? items
          .filter((it) => it.name.trim() !== '' && it.quantity > 0 && it.unitPrice > 0)
          .map((it) => ({...it, name: it.name.trim()}))
      : [];

    if (useItems && cleanItems.length === 0) {
      setError('أدخل صنفاً واحداً على الأقل مع الكمية والسعر، أو انتقل إلى وضع المبلغ المباشر.');
      return;
    }

    const tx: Transaction = {
      id: editingTx ? editingTx.id : generateId('tx'),
      customerId,
      type,
      items: cleanItems,
      note: note.trim(),
      amount: Number(finalAmount.toFixed(2)),
      currencyCode: selectedCurrency.code,
      currencySymbol:
        editingTx && editingTx.currencyCode === selectedCurrency.code
          ? editingTx.currencySymbol
          : selectedCurrency.symbol,
      exchangeRateSnapshot: effectiveRate,
      baseAmount: Number((finalAmount * effectiveRate).toFixed(2)),
      date,
      time,
      dueDate: type === 'debt' && dueDate.trim() ? dueDate.trim() : null,
      createdAt: editingTx ? editingTx.createdAt : new Date().toISOString(),
    };

    onSave(tx);
    onClose();
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 sm:p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden dinati-enter">
        <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
            {editingTx ? 'تعديل الحركة المسجلة' : 'تسجيل حركة جديدة'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Type switch */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => handleTypeChange('debt')}
              className={`rounded-md py-2 text-sm font-semibold transition-colors cursor-pointer ${
                type === 'debt'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              دين عليه
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('payment')}
              className={`rounded-md py-2 text-sm font-semibold transition-colors cursor-pointer ${
                type === 'payment'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              دفعة مقبوضة
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                العميل *
              </label>
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="">اختر العميل</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                العملة
              </label>
              <select
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              >
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.symbol})
                  </option>
                ))}
              </select>
              {selectedCurrency && !selectedCurrency.isDefault && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  سعر الصرف المثبّت للحركة: 1 {selectedCurrency.symbol} ={' '}
                  {formatNumber(effectiveRate)} {defaultCurrency.symbol}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 sm:gap-4">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                التاريخ
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 sm:px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                الوقت الدقيق (ساعة : دقيقة)
              </label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          </div>

          {type === 'debt' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                تاريخ الاستحقاق المتوقع (اختياري)
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full sm:w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          )}

          {/* Entry mode toggle */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                تفاصيل المبلغ
              </span>
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setUseItems(true);
                    if (items.length === 0) {
                      setItems([{id: generateId('it'), name: '', quantity: 1, unitPrice: 0}]);
                    }
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    useItems
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  بالأصناف والكمية
                </button>
                <button
                  type="button"
                  onClick={() => setUseItems(false)}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    !useItems
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  مبلغ مباشر
                </button>
              </div>
            </div>

            {useItems ? (
              <div className="space-y-2.5">
                {items.map((it) => {
                  const lineSum = (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0);
                  return (
                    <div
                      key={it.id}
                      className="grid grid-cols-12 gap-2 items-center"
                    >
                      <input
                        type="text"
                        placeholder="اسم الصنف"
                        value={it.name}
                        onChange={(e) => handleUpdateItem(it.id, 'name', e.target.value)}
                        className="col-span-12 sm:col-span-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        placeholder="الكمية"
                        value={it.quantity || ''}
                        onChange={(e) => handleUpdateItem(it.id, 'quantity', e.target.value)}
                        className="col-span-4 sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        placeholder="سعر المفرد"
                        value={it.unitPrice || ''}
                        onChange={(e) => handleUpdateItem(it.id, 'unitPrice', e.target.value)}
                        className="col-span-5 sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                      />
                      <div className="col-span-3 sm:col-span-2 flex items-center justify-end gap-1">
                        <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 truncate">
                          {formatNumber(lineSum)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(it.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                          aria-label="حذف الصنف"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline pt-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>إضافة صنف آخر</span>
                </button>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  المبلغ ({selectedCurrency.symbol})
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  required
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              ملاحظات إضافية
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثال: رقم الفاتورة أو اسم المستلم"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {exceedsCreditLimit && creditLimit !== null && (
            <div className="rounded-lg border border-amber-300 dark:border-gold-500/50 bg-amber-50 dark:bg-forest-950 px-3.5 py-2.5 text-xs text-amber-900 dark:text-gold-300 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-gold-400" />
              <p className="leading-relaxed">
                تنبيه سقف الدين: رصيد «{selectedCustomer?.name}» سيصل إلى{' '}
                <strong className="font-mono tabular-nums">
                  {formatMoney(projectedBalanceBase, defaultCurrency.symbol)}
                </strong>{' '}
                وهو يتجاوز الحد الائتماني المحدد (
                <strong className="font-mono tabular-nums">
                  {formatMoney(creditLimit, defaultCurrency.symbol)}
                </strong>
                ). يمكنك المتابعة إذا رغبت بذلك.
              </p>
            </div>
          )}

          {/* Summary line */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">الإجمالي النهائي</p>
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                {formatMoney(finalAmount, selectedCurrency.symbol)}
              </p>
              {!selectedCurrency.isDefault && finalAmount > 0 && (
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  المعادل المثبّت: {formatMoney(finalAmount * effectiveRate, defaultCurrency.symbol)}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
              >
                {editingTx ? 'حفظ التعديلات' : 'حفظ الحركة'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
