import crypto from 'node:crypto';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'dinati_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

/**
 * Hash a password using Node crypto.scrypt with a random 16-byte salt.
 * Output format: scrypt:<saltHex>:<derivedKeyHex>
 */
export async function hashPasswordScrypt(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt:${salt}:${derived.toString('hex')}`;
}

/**
 * Verify a password against a stored scrypt hash using constant-time comparison.
 */
export async function verifyPasswordScrypt(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(password, salt, 64, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function generateOpaqueSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function generateRecoveryCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const group = () => {
    const bytes = crypto.randomBytes(4);
    let out = '';
    for (let i = 0; i < 4; i++) {
      out += chars[bytes[i]! % chars.length];
    }
    return out;
  };
  return `DNT-${group()}-${group()}-${group()}`;
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function timingSafeHashEquals(a: string, b: string | null | undefined): boolean {
  if (!b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

export function parseDeviceLabel(userAgent: string): string {
  const ua = userAgent || '';
  const isElectron = /Electron/i.test(ua);
  const isCapacitor = /wv|Capacitor/i.test(ua);
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Macintosh|Mac OS X/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'جهاز غير معروف';

  if (isElectron) return `${os} · تطبيق سطح المكتب`;
  if (isCapacitor) return `${os} · تطبيق الهاتف`;
  if (/Edg\//i.test(ua)) return `${os} · Edge`;
  if (/Firefox\//i.test(ua)) return `${os} · Firefox`;
  if (/Chrome\//i.test(ua)) return `${os} · Chrome`;
  if (/Safari\//i.test(ua)) return `${os} · Safari`;
  return os;
}

export function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.cookie;
  if (!raw) return null;
  const pairs = raw.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        return pair.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

export function setSessionCookie(res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(
    token
  )}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`;
  res.setHeader('Set-Cookie', cookie);
}

export function clearSessionCookie(res: Response): void {
  const cookie = `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
  res.setHeader('Set-Cookie', cookie);
}

const ALLOWED_NATIVE_ORIGINS = new Set([
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
  'http://localhost:3000',
  'app://dinati',
]);

export function isAllowedNativeOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  return ALLOWED_NATIVE_ORIGINS.has(origin);
}

/**
 * Verifies CSRF safety for cookie-authenticated state-changing requests.
 * Accepts either a same-host Origin header, an explicit allowed native origin,
 * or the custom X-Requested-With: Dinati header sent by our client wrapper.
 */
export function isCsrfSafeRequest(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  const customHeader = req.headers['x-requested-with'];
  if (typeof customHeader === 'string' && customHeader.toLowerCase() === 'dinati') {
    return true;
  }

  const origin = req.headers.origin;
  if (!origin || typeof origin !== 'string') return false;
  if (isAllowedNativeOrigin(origin)) return true;

  const forwardedHost = req.headers['x-forwarded-host'];
  const host = (typeof forwardedHost === 'string' ? forwardedHost.split(',')[0] : req.headers.host) || '';
  if (!host) return false;
  try {
    return new URL(origin).host === host.trim();
  } catch {
    return false;
  }
}
