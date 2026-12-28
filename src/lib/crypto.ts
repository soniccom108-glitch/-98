/**
 * Browser-safe Web Crypto hashing helpers (SHA-256 with random salt)
 * for local offline accounts and first-run local owner passcode claim.
 * Never store plaintext passwords in new records.
 */

export function generateSalt(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashSecret(secret: string): Promise<string> {
  const salt = generateSalt(16);
  const hash = await sha256Hex(`${salt}:${secret}`);
  return `s256:${salt}:${hash}`;
}

export async function verifySecret(secret: string, storedHash: string | undefined): Promise<boolean> {
  if (!storedHash || !storedHash.startsWith('s256:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expected] = parts;
  const computed = await sha256Hex(`${salt}:${secret}`);
  if (computed.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) {
    diff |= computed.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}
