import { Transaction, TransactionAuditEntry, TransactionAuditSnapshot } from '../types/dinati';
import { generateId } from './storage';

const AUDIT_KEY_PREFIX = 'dinati_tx_audit_v2_';
const MAX_LOCAL_AUDIT_ENTRIES = 200;

export function toAuditSnapshot(tx: Transaction): TransactionAuditSnapshot {
  return {
    type: tx.type,
    amount: tx.amount,
    currencyCode: tx.currencyCode,
    currencySymbol: tx.currencySymbol,
    date: tx.date,
    time: tx.time,
    dueDate: tx.dueDate || null,
    note: tx.note || '',
    itemsCount: tx.items.length,
  };
}

export function getLocalAuditLogs(storeId: string): TransactionAuditEntry[] {
  try {
    const raw = localStorage.getItem(`${AUDIT_KEY_PREFIX}${storeId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TransactionAuditEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendLocalAuditLog(params: {
  storeId: string;
  transactionId: string;
  customerName: string;
  action: 'created' | 'updated' | 'deleted';
  beforeSnapshot: TransactionAuditSnapshot | null;
  afterSnapshot: TransactionAuditSnapshot | null;
}): void {
  const existing = getLocalAuditLogs(params.storeId);
  const entry: TransactionAuditEntry = {
    id: generateId('aud'),
    transactionId: params.transactionId,
    customerName: params.customerName || 'عميل',
    action: params.action,
    beforeSnapshot: params.beforeSnapshot,
    afterSnapshot: params.afterSnapshot,
    createdAt: new Date().toISOString(),
  };
  const next = [entry, ...existing].slice(0, MAX_LOCAL_AUDIT_ENTRIES);
  try {
    localStorage.setItem(`${AUDIT_KEY_PREFIX}${params.storeId}`, JSON.stringify(next));
  } catch {
    // Storage quota full — silently keep ledger operational
  }
}
