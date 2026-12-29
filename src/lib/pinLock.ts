/**
 * Client-side quick device PIN lock using salted SHA-256 (Web Crypto API).
 * Plaintext PIN is never stored anywhere.
 */
const PIN_KEY_PREFIX = 'dinati_pin_lock_v2_';

interface StoredPinRecord {
  salt: string;
  hash: string;
  length: number;
  autoLockOnLoad: boolean;
  updatedAt: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function computeSaltedHash(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}:dinati_pin_v2`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function getPinConfig(storeId: string): StoredPinRecord | null {
  try {
    const raw = localStorage.getItem(`${PIN_KEY_PREFIX}${storeId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredPinRecord;
    if (!parsed?.salt || !parsed?.hash) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isPinEnabled(storeId: string): boolean {
  return Boolean(getPinConfig(storeId));
}

export async function savePin(
  storeId: string,
  pin: string,
  autoLockOnLoad = true
): Promise<{ ok: boolean; error?: string }> {
  const clean = pin.trim();
  if (!/^\d{4,6}$/.test(clean)) {
    return { ok: false, error: 'يجب أن يتكون رمز القفل من 4 إلى 6 أرقام.' };
  }
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = bytesToHex(saltBytes);
  const hash = await computeSaltedHash(clean, salt);
  const record: StoredPinRecord = {
    salt,
    hash,
    length: clean.length,
    autoLockOnLoad,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(`${PIN_KEY_PREFIX}${storeId}`, JSON.stringify(record));
  return { ok: true };
}

export async function verifyPin(storeId: string, pin: string): Promise<boolean> {
  const cfg = getPinConfig(storeId);
  if (!cfg) return true;
  const candidate = await computeSaltedHash(pin.trim(), cfg.salt);
  return constantTimeEquals(candidate, cfg.hash);
}

export function clearPin(storeId: string): void {
  localStorage.removeItem(`${PIN_KEY_PREFIX}${storeId}`);
}
