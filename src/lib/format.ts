import {Currency, Customer, StatementPeriod, Transaction} from '../types/dinati';

export function formatNumber(value: number, maxDecimals = 2): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: maxDecimals,
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function formatMoney(value: number, symbol: string): string {
  return `${formatNumber(value)} ${symbol}`;
}

export function formatDateAr(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function nowDateTimeInputs(): {date: string; time: string} {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
}

export function normalizePhoneForWhatsApp(phone: string): string {
  return phone.replace(/[^0-9]/g, '');
}

export function roundMoney(value: number): number {
  const num = Number.isFinite(value) ? value : 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function filterTransactionsByPeriod(
  transactions: Transaction[],
  period: StatementPeriod,
  anchorDate: string,
  fromDate?: string,
  toDate?: string
): Transaction[] {
  if (period === 'all') return transactions;
  if (period === 'custom') {
    return transactions.filter((t) => {
      if (fromDate && t.date < fromDate) return false;
      if (toDate && t.date > toDate) return false;
      return true;
    });
  }
  if (!anchorDate) return transactions;
  if (period === 'daily') {
    return transactions.filter((t) => t.date === anchorDate);
  }
  if (period === 'monthly') {
    const ym = anchorDate.slice(0, 7);
    return transactions.filter((t) => t.date.startsWith(ym));
  }
  const y = anchorDate.slice(0, 4);
  return transactions.filter((t) => t.date.startsWith(y));
}

export function computeBalanceByCurrency(
  transactions: Transaction[]
): Record<string, {symbol: string; debt: number; payment: number; net: number}> {
  const map: Record<string, {symbol: string; debt: number; payment: number; net: number}> = {};
  for (const tx of transactions) {
    if (!map[tx.currencyCode]) {
      map[tx.currencyCode] = {symbol: tx.currencySymbol, debt: 0, payment: 0, net: 0};
    }
    if (tx.type === 'debt') {
      map[tx.currencyCode].debt = roundMoney(map[tx.currencyCode].debt + tx.amount);
      map[tx.currencyCode].net = roundMoney(map[tx.currencyCode].net + tx.amount);
    } else {
      map[tx.currencyCode].payment = roundMoney(map[tx.currencyCode].payment + tx.amount);
      map[tx.currencyCode].net = roundMoney(map[tx.currencyCode].net - tx.amount);
    }
  }
  return map;
}

export function computeBaseTotals(transactions: Transaction[]): {
  totalDebtBase: number;
  totalPaymentBase: number;
  netBalanceBase: number;
} {
  let totalDebtBase = 0;
  let totalPaymentBase = 0;
  for (const tx of transactions) {
    if (tx.type === 'debt') {
      totalDebtBase += tx.baseAmount;
    } else {
      totalPaymentBase += tx.baseAmount;
    }
  }
  totalDebtBase = roundMoney(totalDebtBase);
  totalPaymentBase = roundMoney(totalPaymentBase);
  return {
    totalDebtBase,
    totalPaymentBase,
    netBalanceBase: roundMoney(totalDebtBase - totalPaymentBase),
  };
}

export function buildStatementPeriodLabel(
  period: StatementPeriod,
  anchorDate: string,
  fromDate?: string,
  toDate?: string
): string {
  if (period === 'all') return 'كشف حساب شامل (جميع الفترات)';
  if (period === 'custom') {
    const f = fromDate ? formatDateAr(fromDate) : 'البداية';
    const t = toDate ? formatDateAr(toDate) : 'اليوم';
    return `كشف حساب مخصص (${f} — ${t})`;
  }
  if (period === 'daily') return `كشف حساب يومي (${formatDateAr(anchorDate)})`;
  if (period === 'monthly') return `كشف حساب شهري (${anchorDate.slice(0, 7)})`;
  return `كشف حساب سنوي (${anchorDate.slice(0, 4)})`;
}

export function buildWhatsAppStatementText(params: {
  storeName: string;
  customer: Customer | null;
  period: StatementPeriod;
  anchorDate: string;
  transactions: Transaction[];
  defaultCurrency: Currency;
}): string {
  const {storeName, customer, period, anchorDate, transactions, defaultCurrency} = params;
  const lines: string[] = [];
  lines.push(`*${storeName}* — تطبيق ديناتي`);
  lines.push(buildStatementPeriodLabel(period, anchorDate));
  if (customer) {
    lines.push(`العميل: ${customer.name}`);
  }
  lines.push('------------------------');

  const sorted = [...transactions].sort((a, b) =>
    `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
  );

  for (const tx of sorted.slice(-40)) {
    const label = tx.type === 'debt' ? 'دين' : 'دفعة';
    const itemsSummary =
      tx.items.length > 0
        ? tx.items.map((it) => `${it.name} (${it.quantity}×${formatNumber(it.unitPrice)})`).join('، ')
        : tx.note || label;
    lines.push(
      `• ${formatDateAr(tx.date)} ${tx.time} | ${label}: ${formatMoney(tx.amount, tx.currencySymbol)} — ${itemsSummary}`
    );
  }

  if (sorted.length > 40) {
    lines.push(`(... عرض آخر 40 حركة من أصل ${sorted.length})`);
  }

  lines.push('------------------------');
  const byCurrency = computeBalanceByCurrency(transactions);
  const codes = Object.keys(byCurrency);
  if (codes.length === 0) {
    lines.push('لا توجد حركات مسجلة ضمن هذه الفترة.');
  } else {
    for (const code of codes) {
      const b = byCurrency[code];
      lines.push(
        `الرصيد (${code}): دين ${formatMoney(b.debt, b.symbol)} | دفعات ${formatMoney(b.payment, b.symbol)} | الصافي ${formatMoney(b.net, b.symbol)}`
      );
    }
  }
  const baseTotals = computeBaseTotals(transactions);
  if (codes.length > 1) {
    lines.push(
      `المعادل الإجمالي (${defaultCurrency.symbol}): ${formatMoney(baseTotals.netBalanceBase, defaultCurrency.symbol)}`
    );
  }
  lines.push('شكراً لتعاملكم معنا.');
  return lines.join('\n');
}

export function daysOverdueFromDate(dueDate: string, todayIso: string): number {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return 0;
  const due = Date.parse(`${dueDate}T00:00:00Z`);
  const today = Date.parse(`${todayIso}T00:00:00Z`);
  if (Number.isNaN(due) || Number.isNaN(today)) return 0;
  const diff = Math.floor((today - due) / 86_400_000);
  return diff > 0 ? diff : 0;
}

export function getCustomerOverdueSummary(
  customerTxs: Transaction[],
  todayIso: string
): { isOverdue: boolean; maxDaysOverdue: number; earliestDueDate: string | null } {
  const base = computeBaseTotals(customerTxs);
  if (base.netBalanceBase <= 0) {
    return { isOverdue: false, maxDaysOverdue: 0, earliestDueDate: null };
  }
  let earliest: string | null = null;
  let maxDays = 0;
  for (const tx of customerTxs) {
    if (tx.type !== 'debt' || !tx.dueDate) continue;
    const days = daysOverdueFromDate(tx.dueDate, todayIso);
    if (days > 0) {
      if (days > maxDays) {
        maxDays = days;
        earliest = tx.dueDate;
      }
    }
  }
  return { isOverdue: maxDays > 0, maxDaysOverdue: maxDays, earliestDueDate: earliest };
}

export function buildWhatsAppReminderText(params: {
  tone: 'friendly' | 'followup' | 'formal';
  storeName: string;
  storePhone?: string;
  customer: Customer;
  customerTxs: Transaction[];
  defaultCurrency: Currency;
  earliestDueDate?: string | null;
  daysOverdue?: number;
  statementFooter?: string;
}): string {
  const {
    tone,
    storeName,
    storePhone,
    customer,
    customerTxs,
    defaultCurrency,
    earliestDueDate,
    daysOverdue = 0,
    statementFooter,
  } = params;

  const byCurrency = computeBalanceByCurrency(customerTxs);
  const codes = Object.keys(byCurrency);
  const base = computeBaseTotals(customerTxs);
  const lastPayment = [...customerTxs]
    .filter((t) => t.type === 'payment')
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))[0];

  const balanceLine =
    codes.length === 1
      ? formatMoney(byCurrency[codes[0]].net, byCurrency[codes[0]].symbol)
      : `${formatMoney(base.netBalanceBase, defaultCurrency.symbol)} (معادل)`;

  const duePart =
    earliestDueDate && daysOverdue > 0
      ? `\nتاريخ الاستحقاق: ${formatDateAr(earliestDueDate)} (متأخر ${daysOverdue} يوم).`
      : earliestDueDate
        ? `\nتاريخ الاستحقاق: ${formatDateAr(earliestDueDate)}.`
        : '';

  const lastPayPart = lastPayment
    ? `\nآخر دفعة مسجلة: ${formatMoney(lastPayment.amount, lastPayment.currencySymbol)} بتاريخ ${formatDateAr(lastPayment.date)}.`
    : '';

  const footer = statementFooter?.trim() ? `\n${statementFooter.trim()}` : '';

  if (tone === 'friendly') {
    return [
      `السلام عليكم أستاذ ${customer.name}، تحية طيبة من *${storeName}* 🌿`,
      `نود الاطمئنان عليكم وإشعاركم بأن رصيدكم الحالي هو: *${balanceLine}*.${duePart}${lastPayPart}`,
      `شاكرين حسن تعاونكم ونتشرف بخدمتكم دائماً.${footer}`,
    ].join('\n');
  }

  if (tone === 'followup') {
    return [
      `مرحباً أستاذ ${customer.name} — متابعة ودّية من *${storeName}*.`,
      `نذكّركم بلطف بمستحق الرصيد المتبقي وقدره *${balanceLine}*.${duePart}${lastPayPart}`,
      `يرجى إعلامنا بالموعد المناسب لكم للسداد، ولكم جزيل الشكر.${footer}`,
    ].join('\n');
  }

  return [
    `*إشعار مطالبة رسمي — ${storeName}*`,
    `إلى السيد/ة: ${customer.name}`,
    `نحيطكم علماً بأن الرصيد المستحق بذمتكم حتى تاريخ ${formatDateAr(nowDateTimeInputs().date)} هو: *${balanceLine}*.${duePart}${lastPayPart}`,
    storePhone ? `للتنسيق والتسوية يرجى التواصل على: ${storePhone}` : 'يرجى المبادرة بالتسوية في أقرب وقت ممكن.',
    `مع فائق الاحترام والتقدير.${footer}`,
  ].join('\n');
}

export function exportTransactionsToCsv(
  filename: string,
  transactions: Transaction[],
  customers: Customer[]
): void {
  const customerMap = new Map(customers.map((c) => [c.id, c.name]));
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const headers = [
    'التاريخ',
    'الوقت',
    'العميل',
    'النوع',
    'الأصناف / البيان',
    'المبلغ',
    'العملة',
    'سعر الصرف وقت التسجيل',
    'المعادل بالعملة الأساسية',
  ];

  const rows = [...transactions]
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
    .map((tx) => {
      const itemsText =
        tx.items.length > 0
          ? tx.items.map((it) => `${it.name} (${it.quantity}x${it.unitPrice})`).join(' | ')
          : tx.note || '';
      return [
        tx.date,
        tx.time,
        customerMap.get(tx.customerId) || 'عميل محذوف',
        tx.type === 'debt' ? 'دين عليه' : 'دفعة مقبوضة',
        itemsText + (tx.items.length > 0 && tx.note ? ` — ${tx.note}` : ''),
        tx.amount,
        tx.currencyCode,
        tx.exchangeRateSnapshot,
        tx.baseAmount,
      ]
        .map(escape)
        .join(',');
    });

  // Prepend UTF-8 BOM so Microsoft Excel renders Arabic text cleanly
  const csvContent = '\uFEFF' + [headers.map(escape).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
  downloadBlob(blob, filename);
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  downloadBlob(blob, filename);
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], {type: 'text/plain;charset=utf-8;'});
  downloadBlob(blob, filename);
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
