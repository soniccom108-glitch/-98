import React, {useState} from 'react';
import {Plus, ShieldCheck, Trash2} from 'lucide-react';
import {formatDateAr, formatNumber} from '../lib/format';
import {Currency} from '../types/dinati';

interface CurrenciesViewProps {
  currencies: Currency[];
  onSaveCurrencies: (next: Currency[]) => void;
}

export const CurrenciesView: React.FC<CurrenciesViewProps> = ({
  currencies,
  onSaveCurrencies,
}) => {
  const defaultCurrency = currencies.find((c) => c.isDefault) || currencies[0];
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [rate, setRate] = useState('');
  const [error, setError] = useState('');
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});

  const handleAddCurrency = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanCode = code.trim().toUpperCase();
    const numRate = Number(rate);
    if (!cleanCode || !name.trim() || !symbol.trim() || !Number.isFinite(numRate) || numRate <= 0) {
      setError('يرجى تعبئة كافة الحقول وسعر صرف صحيح أكبر من صفر.');
      return;
    }
    if (currencies.some((c) => c.code === cleanCode)) {
      setError('رمز العملة مضاف مسبقاً.');
      return;
    }
    onSaveCurrencies([
      ...currencies,
      {
        code: cleanCode,
        name: name.trim(),
        symbol: symbol.trim(),
        rateToBase: numRate,
        isDefault: false,
        updatedAt: new Date().toISOString(),
      },
    ]);
    setCode('');
    setName('');
    setSymbol('');
    setRate('');
  };

  const handleUpdateRate = (currCode: string) => {
    const val = Number(rateDrafts[currCode]);
    if (!Number.isFinite(val) || val <= 0) return;
    onSaveCurrencies(
      currencies.map((c) =>
        c.code === currCode ? {...c, rateToBase: val, updatedAt: new Date().toISOString()} : c
      )
    );
    setRateDrafts((prev) => {
      const next = {...prev};
      delete next[currCode];
      return next;
    });
  };

  const handleDelete = (currCode: string) => {
    onSaveCurrencies(currencies.filter((c) => c.code !== currCode));
  };

  return (
    <div className="space-y-6 dinati-enter max-w-4xl">
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-sm text-slate-600 dark:text-slate-300">
        <ShieldCheck className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          العملة الأساسية الافتراضية هي <strong>{defaultCurrency.name} ({defaultCurrency.symbol})</strong>. عند تعديل سعر الصرف لأي عملة، يُطبَّق السعر الجديد على الحركات القادمة فقط بينما تبقى جميع الحركات المؤرشفة محتفظة بسعر الصرف المثبّت وقت تسجيلها.
        </p>
      </div>

      {/* Existing currencies */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {/* Mobile Touch Cards */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {currencies.map((curr) => (
            <div key={curr.code} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                    {curr.name}
                    {curr.isDefault && (
                      <span className="mr-2 text-xs font-normal text-emerald-700 dark:text-emerald-400">
                        · أساسية
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {curr.code} · {curr.symbol} · تحديث {formatDateAr(curr.updatedAt.slice(0, 10))}
                  </p>
                </div>
                {!curr.isDefault && (
                  <button
                    type="button"
                    onClick={() => handleDelete(curr.code)}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                    aria-label="حذف العملة"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              {curr.isDefault ? (
                <p className="text-xs text-slate-500 font-mono tabular-nums">سعر الأساس: 1</p>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={
                      rateDrafts[curr.code] !== undefined
                        ? rateDrafts[curr.code]
                        : String(curr.rateToBase)
                    }
                    onChange={(e) =>
                      setRateDrafts((prev) => ({
                        ...prev,
                        [curr.code]: e.target.value,
                      }))
                    }
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                  {rateDrafts[curr.code] !== undefined &&
                    Number(rateDrafts[curr.code]) !== curr.rateToBase && (
                      <button
                        type="button"
                        onClick={() => handleUpdateRate(curr.code)}
                        className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer shrink-0"
                      >
                        تحديث
                      </button>
                    )}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 text-start font-medium">العملة</th>
                <th className="py-3 px-4 text-start font-medium">الرمز</th>
                <th className="py-3 px-4 text-start font-medium">
                  سعر الصرف مقابل {defaultCurrency.symbol}
                </th>
                <th className="py-3 px-4 text-start font-medium">آخر تحديث</th>
                <th className="py-3 px-4 text-end font-medium">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {currencies.map((curr) => (
                <tr key={curr.code}>
                  <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                    {curr.name}
                    {curr.isDefault && (
                      <span className="mr-2 text-xs font-normal text-emerald-700 dark:text-emerald-400">
                        · أساسية
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                    {curr.code} · {curr.symbol}
                  </td>
                  <td className="py-3.5 px-4">
                    {curr.isDefault ? (
                      <span className="font-mono text-xs tabular-nums text-slate-500">1</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          value={
                            rateDrafts[curr.code] !== undefined
                              ? rateDrafts[curr.code]
                              : String(curr.rateToBase)
                          }
                          onChange={(e) =>
                            setRateDrafts((prev) => ({
                              ...prev,
                              [curr.code]: e.target.value,
                            }))
                          }
                          className="w-32 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                        />
                        {rateDrafts[curr.code] !== undefined &&
                          Number(rateDrafts[curr.code]) !== curr.rateToBase && (
                            <button
                              type="button"
                              onClick={() => handleUpdateRate(curr.code)}
                              className="rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 cursor-pointer"
                            >
                              تحديث
                            </button>
                          )}
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {formatDateAr(curr.updatedAt.slice(0, 10))}
                  </td>
                  <td className="py-3.5 px-4 text-end">
                    {curr.isDefault ? (
                      <span className="text-xs text-slate-400">—</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleDelete(curr.code)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                        title="حذف العملة من القائمة"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add new currency */}
      <form
        onSubmit={handleAddCurrency}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
          إضافة عملة جديدة
        </h3>
        {error && (
          <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="الرمز مثل TRY"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 text-start"
          />
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="اسم العملة (الليرة التركية)"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="العلامة (₺)"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            placeholder={`سعرها بـ ${defaultCurrency.symbol}`}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {rate && Number(rate) > 0
              ? `1 ${symbol || code || 'وحدة'} = ${formatNumber(Number(rate))} ${defaultCurrency.symbol}`
              : 'مثال: اليورو EUR · € · 15500'}
          </p>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة العملة</span>
          </button>
        </div>
      </form>
    </div>
  );
};
