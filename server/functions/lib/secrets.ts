/**
 * Hashing for PINs, setup codes and visit tokens. Web Crypto only (no Node APIs),
 * so it runs in the default Convex runtime.
 */

const enc = new TextEncoder();
const PBKDF2_ITERATIONS = 100_000;

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function derive(secret: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
  return new Uint8Array(bits);
}

/** "pbkdf2$100000$<salt>$<hash>" */
export async function hashSecret(secret: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(secret, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toB64(salt)}$${toB64(hash)}`;
}

export async function verifySecret(secret: string, stored: string | undefined): Promise<boolean> {
  // Unknown account: do the same work so timing does not reveal which Staff IDs exist.
  const parts = (stored ?? '').split('$');
  const known = parts.length === 4 && parts[0] === 'pbkdf2';
  const iterations = known ? Number(parts[1]) : PBKDF2_ITERATIONS;
  const salt = known ? fromB64(parts[2]) : new Uint8Array(16);
  const expected = known ? fromB64(parts[3]) : new Uint8Array(32);
  const actual = await derive(secret, salt, iterations);
  let diff = actual.length ^ expected.length;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ (expected[i] ?? 0);
  return known && diff === 0;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export function randomCode(length = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
export function randomToken(length = 32): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]).join('');
}

/** Codes are stored as SHA-256 of "<scope>:<code>" so a stolen table cannot be replayed. */
export const hashCode = (scope: string, code: string) => sha256Hex(`${scope}:${code.trim().toUpperCase()}`);
