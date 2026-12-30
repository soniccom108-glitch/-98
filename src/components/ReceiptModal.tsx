import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  MessageCircle,
  Share2,
  X,
} from 'lucide-react';
import {
  computeBaseTotals,
  formatDateAr,
  formatMoney,
  formatNumber,
  normalizePhoneForWhatsApp,
} from '../lib/format';
import { Currency, Customer, StoreAccount, Transaction } from '../types/dinati';

interface ReceiptModalProps {
  open: boolean;
  onClose: () => void;
  account: StoreAccount;
  transaction: Transaction | null;
  customer: Customer | null;
  customerTransactions: Transaction[];
  defaultCurrency: Currency;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

async function renderReceiptToPngBlob(params: {
  account: StoreAccount;
  tx: Transaction;
  customer: Customer | null;
  remainingBalanceBase: number;
  defaultCurrency: Currency;
}): Promise<Blob | null> {
  const { account, tx, customer, remainingBalanceBase, defaultCurrency } = params;
  const width = 900;
  const pad = 56;
  const contentWidth = width - pad * 2;
  const isPayment = tx.type === 'payment';
  const titleText = isPayment ? 'سند قبض دفعة' : 'إشعار تسجيل دين';

  // Estimate height based on items/note/footer
  const itemsLines = tx.items.length;
  const height = 820 + Math.min(itemsLines, 12) * 34 + (account.statementFooter ? 60 : 0);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.direction = 'rtl';

  // Outer card background (crisp printable white)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Top forest/obsidian banner with gold accent bar
  ctx.fillStyle = '#0c1f18';
  ctx.fillRect(0, 0, width, 185);
  ctx.fillStyle = '#c9a24b';
  ctx.fillRect(0, 185, width, 6);

  // Optional store logo (strictly verified data URL)
  let textRightEdge = width - pad;
  if (account.logoDataUrl && /^data:image\/(png|jpeg|webp);base64,/.test(account.logoDataUrl)) {
    try {
      const img = new Image();
      img.src = account.logoDataUrl;
      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });
      if (img.naturalWidth > 0) {
        const size = 96;
        ctx.save();
        ctx.beginPath();
        drawRoundRect(ctx, width - pad - size, 44, size, size, 16);
        ctx.clip();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(width - pad - size, 44, size, size);
        ctx.drawImage(img, width - pad - size, 44, size, size);
        ctx.restore();
        textRightEdge = width - pad - size - 24;
      }
    } catch {
      // Skip logo if invalid
    }
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#f5f1e6';
  ctx.font = 'bold 34px "Cairo", "Tajawal", sans-serif';
  ctx.fillText(account.storeName || 'متجر ديناتي', textRightEdge, 92);

  ctx.fillStyle = '#dfbe6d';
  ctx.font = '600 22px "Cairo", "Tajawal", sans-serif';
  ctx.fillText(titleText, textRightEdge, 132);

  if (account.phone) {
    ctx.fillStyle = '#b9c8c0';
    ctx.font = '18px monospace';
    ctx.fillText(account.phone, textRightEdge, 162);
  }

  // Receipt reference number on left side of banner
  ctx.textAlign = 'left';
  ctx.fillStyle = '#dfbe6d';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(`#${tx.id.slice(-8).toUpperCase()}`, pad, 84);
  ctx.fillStyle = '#d3ddd8';
  ctx.font = '18px monospace';
  ctx.fillText(`${formatDateAr(tx.date)}  ${tx.time}`, pad, 120);

  // Body rows
  let y = 250;
  ctx.textAlign = 'right';

  // Highlighted amount box
  ctx.fillStyle = isPayment ? '#ecfdf5' : '#fef2f2';
  ctx.strokeStyle = isPayment ? '#a7f3d0' : '#fecaca';
  ctx.lineWidth = 2;
  ctx.beginPath();
  drawRoundRect(ctx, pad, y, contentWidth, 128, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '600 20px "Cairo", "Tajawal", sans-serif';
  ctx.fillText(isPayment ? 'المبلغ المقبوض' : 'قيمة الدين المسجل', width - pad - 28, y + 44);

  ctx.fillStyle = isPayment ? '#047857' : '#b91c1c';
  ctx.font = 'bold 44px "Cairo", "Tajawal", monospace';
  ctx.fillText(formatMoney(tx.amount, tx.currencySymbol), width - pad - 28, y + 98);

  y += 176;

  // Detail lines
  const drawRow = (label: string, value: string, valueColor = '#0f172a') => {
    ctx.fillStyle = '#64748b';
    ctx.font = '20px "Cairo", "Tajawal", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(label, width - pad, y);
    ctx.fillStyle = valueColor;
    ctx.font = 'bold 22px "Cairo", "Tajawal", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(value, pad, y);
    y += 22;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
    y += 38;
  };

  drawRow('العميل', customer?.name || 'عميل');
  if (customer?.phone) {
    drawRow('هاتف العميل', customer.phone, '#334155');
  }
  drawRow('التاريخ والوقت', `${formatDateAr(tx.date)} · ${tx.time}`);
  if (!isPayment && tx.dueDate) {
    drawRow('تاريخ الاستحقاق', formatDateAr(tx.dueDate), '#b45309');
  }
  drawRow(
    'الرصيد الصافي المتبقي (معادل)',
    formatMoney(remainingBalanceBase, defaultCurrency.symbol),
    remainingBalanceBase > 0 ? '#b91c1c' : '#047857'
  );

  // Items
  if (tx.items.length > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 20px "Cairo", "Tajawal", sans-serif';
    ctx.fillText('الأصناف:', width - pad, y);
    y += 32;
    ctx.font = '19px "Cairo", "Tajawal", sans-serif';
    ctx.fillStyle = '#475569';
    for (const it of tx.items.slice(0, 12)) {
      const line = `• ${it.name} — ${it.quantity} × ${formatNumber(it.unitPrice)} = ${formatNumber(
        it.quantity * it.unitPrice
      )} ${tx.currencySymbol}`;
      ctx.fillText(line, width - pad, y);
      y += 32;
    }
    y += 12;
  }

  // Note
  if (tx.note.trim()) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 19px "Cairo", "Tajawal", sans-serif';
    ctx.fillText('ملاحظات:', width - pad, y);
    y += 30;
    ctx.fillStyle = '#334155';
    ctx.font = '19px "Cairo", "Tajawal", sans-serif';
    const noteLines = wrapCanvasText(ctx, tx.note.trim(), contentWidth);
    for (const l of noteLines.slice(0, 3)) {
      ctx.fillText(l, width - pad, y);
      y += 28;
    }
    y += 12;
  }

  // Footer
  const footerY = height - 44;
  ctx.strokeStyle = '#c9a24b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, footerY - 56);
  ctx.lineTo(width - pad, footerY - 56);
  ctx.stroke();

  ctx.textAlign = 'center';
  if (account.statementFooter?.trim()) {
    ctx.fillStyle = '#334155';
    ctx.font = '18px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(account.statementFooter.trim().slice(0, 100), width / 2, footerY - 26);
  }
  ctx.fillStyle = '#64748b';
  ctx.font = '16px "Cairo", "Tajawal", sans-serif';
  ctx.fillText('صدر عبر تطبيق ديناتي 2.0', width / 2, footerY + 6);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  open,
  onClose,
  account,
  transaction,
  customer,
  customerTransactions,
  defaultCurrency,
}) => {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const remainingBalanceBase = useMemo(() => {
    return computeBaseTotals(customerTransactions).netBalanceBase;
  }, [customerTransactions]);

  if (!open || !transaction) return null;

  const isPayment = transaction.type === 'payment';
  const refNo = transaction.id.slice(-8).toUpperCase();

  const receiptText = [
    `*${isPayment ? 'سند قبض دفعة' : 'إشعار تسجيل دين'} — ${account.storeName}*`,
    `رقم المرجع: #${refNo}`,
    `العميل: ${customer?.name || 'عميل'}`,
    `التاريخ: ${formatDateAr(transaction.date)} ${transaction.time}`,
    `المبلغ: *${formatMoney(transaction.amount, transaction.currencySymbol)}*`,
    transaction.items.length > 0
      ? `الأصناف: ${transaction.items.map((i) => `${i.name} (${i.quantity}×${formatNumber(i.unitPrice)})`).join('، ')}`
      : null,
    transaction.dueDate && !isPayment
      ? `تاريخ الاستحقاق: ${formatDateAr(transaction.dueDate)}`
      : null,
    transaction.note ? `ملاحظات: ${transaction.note}` : null,
    `الرصيد الصافي المتبقي: ${formatMoney(remainingBalanceBase, defaultCurrency.symbol)}`,
    account.statementFooter?.trim() || 'شكراً لتعاملكم معنا.',
  ]
    .filter(Boolean)
    .join('\n');

  const cleanPhone = customer ? normalizePhoneForWhatsApp(customer.phone) : '';
  const waHref = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(receiptText)}`
    : `https://wa.me/?text=${encodeURIComponent(receiptText)}`;

  const handleDownloadPng = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      const blob = await renderReceiptToPngBlob({
        account,
        tx: transaction,
        customer,
        remainingBalanceBase,
        defaultCurrency,
      });
      if (!blob) {
        setStatusMsg('تعذر إنشاء صورة الإيصال.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dinati-receipt-${refNo}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setStatusMsg('تم حفظ صورة الإيصال بنجاح — يمكنك إرسالها عبر واتساب مباشرة.');
    } finally {
      setBusy(false);
    }
  };

  const handleShareImage = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      const blob = await renderReceiptToPngBlob({
        account,
        tx: transaction,
        customer,
        remainingBalanceBase,
        defaultCurrency,
      });
      if (!blob) {
        setStatusMsg('تعذر تجهيز الصورة.');
        return;
      }
      const file = new File([blob], `dinati-receipt-${refNo}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${isPayment ? 'سند قبض' : 'إشعار دين'} #${refNo}`,
          text: receiptText,
          files: [file],
        });
      } else {
        await handleDownloadPng();
      }
    } catch {
      // User cancelled share sheet
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setStatusMsg('تعذر النسخ التلقائي.');
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-gold-500/35 bg-white dark:bg-charcoal shadow-2xl dinati-enter">
        {/* Preview Voucher */}
        <div className="bg-forest-950 text-[#f5f1e6] px-6 py-5 border-b-2 border-gold-500 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {account.logoDataUrl && (
              <img
                src={account.logoDataUrl}
                alt={account.storeName}
                className="h-12 w-12 rounded-xl object-cover bg-white shrink-0 border border-gold-500/40"
              />
            )}
            <div className="min-w-0">
              <p className="font-display text-lg font-bold truncate">{account.storeName}</p>
              <p className="text-xs text-gold-300 font-semibold">
                {isPayment ? 'سند قبض دفعة' : 'إشعار تسجيل دين'}
              </p>
              <p className="text-[11px] font-mono text-slate-300/80 mt-0.5">#{refNo}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:bg-forest-900 cursor-pointer shrink-0"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div
            className={`rounded-xl border px-4 py-3 text-center ${
              isPayment
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40'
                : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40'
            }`}
          >
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isPayment ? 'المبلغ المقبوض' : 'قيمة الدين المسجل'}
            </p>
            <p
              className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                isPayment
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {formatMoney(transaction.amount, transaction.currencySymbol)}
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-forest-900 text-xs">
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">العميل</span>
              <span className="font-semibold text-slate-900 dark:text-[#f5f1e6]">
                {customer?.name || 'عميل'}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">التاريخ والوقت</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {formatDateAr(transaction.date)} · {transaction.time}
              </span>
            </div>
            {!isPayment && transaction.dueDate && (
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">تاريخ الاستحقاق</span>
                <span className="font-mono tabular-nums text-amber-700 dark:text-gold-300">
                  {formatDateAr(transaction.dueDate)}
                </span>
              </div>
            )}
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">الرصيد المتبقي</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  remainingBalanceBase > 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatMoney(remainingBalanceBase, defaultCurrency.symbol)}
              </span>
            </div>
            {transaction.items.length > 0 && (
              <div className="py-2 space-y-1">
                <span className="text-slate-500 dark:text-slate-400 block">الأصناف</span>
                {transaction.items.map((it) => (
                  <p
                    key={it.id}
                    className="text-slate-700 dark:text-slate-200 font-mono tabular-nums"
                  >
                    • {it.name} ({it.quantity}×{formatNumber(it.unitPrice)})
                  </p>
                ))}
              </div>
            )}
            {transaction.note && (
              <div className="py-2">
                <span className="text-slate-500 dark:text-slate-400 block mb-0.5">ملاحظات</span>
                <p className="text-slate-700 dark:text-slate-200">{transaction.note}</p>
              </div>
            )}
          </div>

          {account.statementFooter && (
            <p className="text-center text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-forest-900">
              {account.statementFooter}
            </p>
          )}

          {statusMsg && (
            <p className="text-xs text-emerald-700 dark:text-gold-300 text-center font-medium">
              {statusMsg}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDownloadPng()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-forest-700 dark:bg-gold-500 py-2.5 text-xs font-bold text-white dark:text-obsidian cursor-pointer disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              <span>تحميل صورة PNG</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleShareImage()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-gold-500/40 py-2.5 text-xs font-semibold text-slate-800 dark:text-gold-300 hover:bg-slate-50 dark:hover:bg-forest-900 cursor-pointer disabled:opacity-60"
            >
              <Share2 className="h-4 w-4" />
              <span>مشاركة الصورة</span>
            </button>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <MessageCircle className="h-4 w-4" />
              <span>إرسال نص واتساب</span>
            </a>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-forest-800 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-forest-900 cursor-pointer"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'تم النسخ' : 'نسخ النص'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
