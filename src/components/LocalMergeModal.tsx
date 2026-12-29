import React from 'react';
import { CloudUpload, Database, X } from 'lucide-react';

interface LocalMergeModalProps {
  open: boolean;
  customerCount: number;
  transactionCount: number;
  storeNames: string[];
  busy?: boolean;
  onMerge: () => void;
  onSkip: () => void;
}

export const LocalMergeModal: React.FC<LocalMergeModalProps> = ({
  open,
  customerCount,
  transactionCount,
  storeNames,
  busy = false,
  onMerge,
  onSkip,
}) => {
  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-gold-500/35 bg-white dark:bg-charcoal p-6 shadow-2xl space-y-5 dinati-enter">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-full bg-forest-900/10 dark:bg-forest-900 flex items-center justify-center shrink-0">
              <Database className="h-5 w-5 text-forest-700 dark:text-gold-400" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#f5f1e6]">
                بيانات محلية موجودة على هذا الجهاز
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                اختر ما تريد فعله قبل المزامنة
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onSkip}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
            aria-label="تخطي"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200/90">
          وجدنا بيانات محفوظة محلياً على جهازك
          {storeNames.length > 0 ? ` (${storeNames.join('، ')})` : ''}. هل ترغب في نقلها ودمجها
          مع حسابك السحابي حتى تبقى محفوظة عند تغيير الجهاز؟
        </p>

        <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-200 dark:border-forest-800 text-center">
          <div>
            <p className="font-mono text-xl font-bold tabular-nums text-forest-700 dark:text-gold-300">
              {customerCount}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">عميل</p>
          </div>
          <div>
            <p className="font-mono text-xl font-bold tabular-nums text-forest-700 dark:text-gold-300">
              {transactionCount}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">حركة</p>
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onMerge}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-forest-700 dark:bg-gold-500 py-2.5 text-sm font-bold text-white dark:text-obsidian hover:bg-forest-800 dark:hover:bg-gold-400 transition-colors cursor-pointer min-h-[44px] disabled:opacity-60"
          >
            <CloudUpload className="h-4 w-4" />
            <span>{busy ? 'جاري النقل والدمج...' : 'نقل ودمج في حسابي السحابي'}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={onSkip}
            className="w-full rounded-lg border border-slate-200 dark:border-forest-800 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-forest-950 transition-colors cursor-pointer min-h-[40px]"
          >
            تخطي والبدء ببيانات الحساب السحابي فقط
          </button>
        </div>
      </div>
    </div>
  );
};
