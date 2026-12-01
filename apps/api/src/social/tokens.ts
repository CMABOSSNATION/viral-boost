import { b64url, fromB64url, sha256Hex } from '../lib/crypto';

const enc = new TextEncoder(), dec = new TextDecoder();

async function key(b64: string | undefined): Promise<CryptoKey> {
  if (!b64) throw new Error('SOCIAL_TOKEN_KEY is not configured');
  const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  if (raw.length !== 32) throw new Error('SOCIAL_TOKEN_KEY must be 32 bytes (base64)');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** AES-256-GCM with a fresh random IV per value. Format: v1.<iv>.<ciphertext+tag> */
export async function encryptToken(keyB64: string | undefined, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(keyB64), enc.encode(plain)));
  return `v1.${b64url(iv)}.${b64url(ct)}`;
}
export async function decryptToken(keyB64: string | undefined, stored: string): Promise<string> {
  const [v, iv, ct] = stored.split('.');
  if (v !== 'v1' || !iv || !ct) throw new Error('bad token format');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) as BufferSource }, await key(keyB64), fromB64url(ct) as BufferSource);
  return dec.decode(pt);
}

/** PKCE (RFC 7636), S256 method. */
export function newVerifier(): string { return b64url(crypto.getRandomValues(new Uint8Array(48))); }
export async function challengeS256(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))));
}
export { sha256Hex };
