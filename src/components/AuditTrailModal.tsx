import React, { useEffect, useState } from 'react';
import { History, RefreshCw, X } from 'lucide-react';
import { fetchCloudAuditLogs } from '../lib/api';
import { getLocalAuditLogs } from '../lib/audit';
import { formatDateAr, formatMoney } from '../lib/format';
import { StoreAccount, TransactionAuditEntry, TransactionAuditSnapshot } from '../types/dinati';

interface AuditTrailModalProps {
  open: boolean;
  onClose: () => void;
  account: StoreAccount;
}

function summarizeSnapshot(snap: TransactionAuditSnapshot | null): string {
  if (!snap) return '—';
  const kind = snap.type === 'payment' ? 'دفعة' : 'دين';
  const parts = [
    `${kind} ${formatMoney(snap.amount, snap.currencySymbol)}`,
    formatDateAr(snap.date),
  ];
  if (snap.dueDate) parts.push(`استحقاق ${formatDateAr(snap.dueDate)}`);
  if (snap.note) parts.push(snap.note);
  return parts.join(' · ');
}

export const AuditTrailModal: React.FC<AuditTrailModalProps> = ({
  open,
  onClose,
  account,
}) => {
  const [entries, setEntries] = useState<TransactionAuditEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadEntries = async () => {
    setError('');
    if (account.authMode === 'cloud') {
      setBusy(true);
      try {
        const cloudLogs = await fetchCloudAuditLogs(150);
        setEntries(cloudLogs.length > 0 ? cloudLogs : getLocalAuditLogs(account.id));
      } catch (err) {
        setEntries(getLocalAuditLogs(account.id));
        setError(err instanceof Error ? err.message : '');
      } finally {
        setBusy(false);
      }
      return;
    }
    setEntries(getLocalAuditLogs(account.id));
  };

  useEffect(() => {
    if (!open) return;
    void loadEntries();
  }, [open, account.id, account.authMode]);

  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-gold-500/35 bg-white dark:bg-charcoal shadow-2xl overflow-hidden dinati-enter">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-forest-800 bg-slate-50 dark:bg-forest-950 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-gold-600 dark:text-gold-400" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#f5f1e6]">
                سجل تعديلات الحركات (تاريخ المراجعة)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                يوثّق كل إضافة أو تعديل أو حذف مع القيمة السابقة والجديدة لمنع أي لبس
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadEntries()}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-forest-900 cursor-pointer"
              aria-label="تحديث السجل"
            >
              <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-forest-900 cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {error && (
            <p className="text-xs text-amber-700 dark:text-gold-300">
              تم عرض السجل المحلي مؤقتاً ({error}).
            </p>
          )}
          {entries.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              لا توجد تعديلات مسجلة بعد. سيبدأ التسجيل تلقائياً مع كل حركة جديدة أو تعديل أو حذف.
            </div>
          ) : (
            entries.map((entry) => {
              const label =
                entry.action === 'created'
                  ? 'إضافة حركة'
                  : entry.action === 'deleted'
                    ? 'حذف حركة'
                    : 'تعديل حركة';
              const toneClass =
                entry.action === 'created'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : entry.action === 'deleted'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-amber-700 dark:text-gold-400';

              return (
                <div
                  key={entry.id}
                  className="rounded-xl border border-slate-200 dark:border-forest-800 bg-slate-50/50 dark:bg-obsidian/60 p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`font-bold ${toneClass}`}>{label}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-semibold text-slate-900 dark:text-[#f5f1e6]">
                        {entry.customerName || 'عميل'}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-slate-400">
                      {formatDateAr(entry.createdAt.slice(0, 10))} {entry.createdAt.slice(11, 16)}
                    </span>
                  </div>
                  {entry.beforeSnapshot && (
                    <p className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      قبل: {summarizeSnapshot(entry.beforeSnapshot)}
                    </p>
                  )}
                  {entry.afterSnapshot && (
                    <p className="text-slate-800 dark:text-slate-200 font-mono tabular-nums">
                      {entry.beforeSnapshot ? 'بعد: ' : 'التفاصيل: '}
                      {summarizeSnapshot(entry.afterSnapshot)}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
