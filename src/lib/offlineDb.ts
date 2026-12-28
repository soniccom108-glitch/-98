import {StoreLedgerData, SyncQueueItem} from '../types/dinati';

/**
 * Durable offline storage layer for Dinati 2.0.
 * Uses IndexedDB on Web / PWA / Electron for high capacity and transactional writes,
 * with transparent fallback to localStorage if IndexedDB is unavailable.
 * Native Capacitor Android/iOS builds persist the IndexedDB / WebView database locally
 * alongside the same deterministic sync queue interface.
 */

const DB_NAME = 'dinati_offline_db_v2';
const DB_VERSION = 1;
const STORE_LEDGERS = 'ledgers';
const STORE_QUEUE = 'sync_queue';
const STORE_META = 'meta';

let dbPromise: Promise<IDBDatabase> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_LEDGERS)) {
          db.createObjectStore(STORE_LEDGERS);
        }
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          db.createObjectStore(STORE_QUEUE, {keyPath: 'key'});
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

const queueFallbackKey = (storeId: string) => `dinati_sync_queue_v2_${storeId}`;
const metaFallbackKey = (key: string) => `dinati_meta_v2_${key}`;

export async function idbSaveLedger(storeId: string, data: StoreLedgerData): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_LEDGERS, 'readwrite');
      tx.objectStore(STORE_LEDGERS).put(data, storeId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Graceful fallback — localStorage mirror handles persistence
  }
}

export async function idbLoadLedger(storeId: string): Promise<StoreLedgerData | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    return await new Promise<StoreLedgerData | null>((resolve, reject) => {
      const tx = db.transaction(STORE_LEDGERS, 'readonly');
      const req = tx.objectStore(STORE_LEDGERS).get(storeId);
      req.onsuccess = () => resolve((req.result as StoreLedgerData) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function enqueueSyncItem(item: SyncQueueItem): Promise<void> {
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        // Deduplicate by composite key so repeated offline edits merge cleanly
        tx.objectStore(STORE_QUEUE).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      // fall through to localStorage
    }
  }
  try {
    const existing = JSON.parse(
      localStorage.getItem(queueFallbackKey(item.storeId)) || '[]'
    ) as SyncQueueItem[];
    const filtered = existing.filter((q) => q.key !== item.key);
    localStorage.setItem(queueFallbackKey(item.storeId), JSON.stringify([...filtered, item]));
  } catch {
    // ignore quota errors safely
  }
}

export async function listSyncQueue(storeId: string): Promise<SyncQueueItem[]> {
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      const all = await new Promise<SyncQueueItem[]>((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, 'readonly');
        const req = tx.objectStore(STORE_QUEUE).getAll();
        req.onsuccess = () => resolve((req.result as SyncQueueItem[]) || []);
        req.onerror = () => reject(req.error);
      });
      return all
        .filter((i) => i.storeId === storeId)
        .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
    } catch {
      // fall through
    }
  }
  try {
    return JSON.parse(
      localStorage.getItem(queueFallbackKey(storeId)) || '[]'
    ) as SyncQueueItem[];
  } catch {
    return [];
  }
}

export async function removeSyncQueueKeys(storeId: string, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        const store = tx.objectStore(STORE_QUEUE);
        for (const k of keys) store.delete(k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      // fall through
    }
  }
  try {
    const set = new Set(keys);
    const existing = JSON.parse(
      localStorage.getItem(queueFallbackKey(storeId)) || '[]'
    ) as SyncQueueItem[];
    localStorage.setItem(
      queueFallbackKey(storeId),
      JSON.stringify(existing.filter((q) => !set.has(q.key)))
    );
  } catch {
    // ignore
  }
}

export async function setSyncMeta(key: string, value: string): Promise<void> {
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readwrite');
        tx.objectStore(STORE_META).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      // fall through
    }
  }
  try {
    localStorage.setItem(metaFallbackKey(key), value);
  } catch {
    // ignore
  }
}

export async function getSyncMeta(key: string): Promise<string | null> {
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      return await new Promise<string | null>((resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readonly');
        const req = tx.objectStore(STORE_META).get(key);
        req.onsuccess = () => resolve((req.result as string) || null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      // fall through
    }
  }
  try {
    return localStorage.getItem(metaFallbackKey(key));
  } catch {
    return null;
  }
}
