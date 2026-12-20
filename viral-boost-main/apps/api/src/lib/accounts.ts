/**
 * Passwords and usernames that accept ANY characters, so nobody is turned away at sign-up.
 *  - Passwords: any letters, digits, spaces, symbols or emoji, from 6 to 256 characters. No "too easy to guess" list and no composition rules.
 *    They are stored hashed in a normalised (NFC) form, so the same password typed on two different phones matches.
 *  - Usernames: any characters too, and the same name can be chosen by many people. Each account still needs its own handle
 *    (profile links use it), so if the name is already taken we add a few digits for the person instead of refusing them.
 */
export const RESERVED = new Set(['admin', 'administrator', 'support', 'root', 'system', 'socialboost', 'viralboost', 'viral', 'moderator', 'help', 'staff', 'api', 'null']);
const chars = (s: string) => Array.from(s).length;

// What stays out of a username: control and invisible characters (they let people fake or hide names) and the few characters that would break a profile link.
const BAD_HANDLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff9-\ufffb/\\?#%<>]/;
export const cleanHandle = (raw: string) => raw.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
export function handleProblem(raw: string): string | null {
  const h = cleanHandle(raw);
  if (chars(h) < 2) return 'Username must be at least 2 characters';
  if (chars(h) > 30) return 'Username can be at most 30 characters';
  if (BAD_HANDLE.test(h)) return 'Username cannot contain / \\ ? # % < > or hidden characters';
  return null;
}
const take = (s: string, n: number) => Array.from(s).slice(0, n).join('');
const digits = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b % 10).join('');

/** The wanted name if it is free, otherwise the same name with a short number after it. Never refuses a name for being taken or reserved. */
export async function uniqueHandle(db: D1Database, wanted: string, exceptUserId?: string): Promise<string> {
  const base = cleanHandle(wanted);
  for (let i = 0; i < 12; i++) {
    const candidate = i === 0 ? base : `${take(base, 24)}-${digits(i < 6 ? 4 : 6)}`;
    if (i === 0 && RESERVED.has(candidate)) continue;
    const row = await db.prepare(`SELECT id FROM users WHERE username=?`).bind(candidate).first<{ id: string }>();
    if (!row || row.id === exceptUserId) return candidate;
  }
  return `${take(base, 18)}-${digits(10)}`;
}

export const passwordProblem = (pw: string): string | null => (chars(pw) < 6 ? 'Password must be at least 6 characters' : chars(pw) > 256 ? 'Password can be at most 256 characters' : null);
/** What gets hashed when a password is set. */
export const normalizePassword = (pw: string) => pw.normalize('NFC');
/** What to try at login: the normalised form first, then exactly what was typed (accounts made before this change were hashed as typed). */
export const passwordCandidates = (pw: string) => Array.from(new Set([normalizePassword(pw), pw]));
