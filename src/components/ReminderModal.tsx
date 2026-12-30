import React, { useMemo, useState } from 'react';
import { Check, Copy, MessageCircle, X } from 'lucide-react';
import {
  buildWhatsAppReminderText,
  buildWhatsAppStatementText,
  getCustomerOverdueSummary,
  normalizePhoneForWhatsApp,
  nowDateTimeInputs,
} from '../lib/format';
import {
  Currency,
  Customer,
  ReminderTone,
  StoreAccount,
  Transaction,
} from '../types/dinati';

interface ReminderModalProps {
  open: boolean;
  onClose: () => void;
  account: StoreAccount;
  customer: Customer | null;
  customerTransactions: Transaction[];
  defaultCurrency: Currency;
}

type TemplateOption = ReminderTone | 'statement';

export const ReminderModal: React.FC<ReminderModalProps> = ({
  open,
  onClose,
  account,
  customer,
  customerTransactions,
  defaultCurrency,
}) => {
  const [template, setTemplate] = useState<TemplateOption>('friendly');
  const [copied, setCopied] = useState(false);

  const overdue = useMemo(
    () => getCustomerOverdueSummary(customerTransactions, nowDateTimeInputs().date),
    [customerTransactions]
  );

  const messageText = useMemo(() => {
    if (!customer) return '';
    if (template === 'statement') {
      return buildWhatsAppStatementText({
        storeName: account.storeName,
        customer,
        period: 'all',
        anchorDate: nowDateTimeInputs().date,
        transactions: customerTransactions,
        defaultCurrency,
      });
    }
    return buildWhatsAppReminderText({
      tone: template,
      storeName: account.storeName,
      storePhone: account.phone,
      customer,
      customerTxs: customerTransactions,
      defaultCurrency,
      earliestDueDate: overdue.earliestDueDate,
      daysOverdue: overdue.maxDaysOverdue,
      statementFooter: account.statementFooter,
    });
  }, [template, account, customer, customerTransactions, defaultCurrency, overdue]);

  if (!open || !customer) return null;

  const cleanPhone = normalizePhoneForWhatsApp(customer.phone);
  const waHref = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`
    : `https://wa.me/?text=${encodeURIComponent(messageText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-gold-500/35 bg-white dark:bg-charcoal p-4 sm:p-6 shadow-2xl space-y-4 sm:space-y-5 dinati-enter">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6]">
              رسالة واتساب جاهزة — {customer.name}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {overdue.isOverdue
                ? `تنبيه: يوجد دين متأخر منذ ${overdue.maxDaysOverdue} يوم`
                : 'اختر أسلوب الرسالة ثم أرسلها يدوياً عبر واتساب'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-lg bg-slate-100 dark:bg-obsidian p-1 text-xs">
          {(
            [
              { id: 'friendly', label: 'تذكير ودّي' },
              { id: 'followup', label: 'متابعة لطيفة' },
              { id: 'formal', label: 'مطالبة رسمية' },
              { id: 'statement', label: 'كشف مفصّل' },
            ] as { id: TemplateOption; label: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTemplate(opt.id)}
              className={`rounded-md py-2 font-medium whitespace-nowrap cursor-pointer transition-colors ${
                template === opt.id
                  ? 'bg-white dark:bg-forest-800 text-slate-900 dark:text-gold-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <textarea
          readOnly
          value={messageText}
          rows={7}
          className="w-full rounded-xl border border-slate-200 dark:border-forest-800 bg-slate-50 dark:bg-obsidian px-4 py-3 text-xs leading-relaxed text-slate-800 dark:text-slate-200 resize-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            <MessageCircle className="h-4 w-4" />
            <span>فتح في واتساب</span>
          </a>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-forest-800 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-forest-900 cursor-pointer"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
