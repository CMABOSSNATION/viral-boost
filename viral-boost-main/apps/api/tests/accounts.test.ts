// Passwords and usernames accept any characters; a repeated username is never refused.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { hashPassword, verifyPassword } from '../src/lib/crypto';
import { cleanHandle, handleProblem, normalizePassword, passwordCandidates, passwordProblem, uniqueHandle } from '../src/lib/accounts';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'acct.db'));
const db = d1 as unknown as D1Database;
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
let n = 0;
function user(username: string) { const id = crypto.randomUUID(); n++; const t = new Date().toISOString(); raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(id, `a${n}@t.test`, username, 'A', 'UG', `AA${n}`, t, t, t); return id; }

test('any password from 6 to 256 characters is fine: spaces, symbols, emoji, other alphabets, plain digits', () => {
  for (const pw of ['123456', 'password', 'aaaaaa', '      ', 'pässwörd', 'ÿ😀😀😀😀😀', 'パスワードです', 'pass word with spaces', '!@#$%^&*()_+{}|:"<>?', 'x'.repeat(256)]) assert.equal(passwordProblem(pw), null, pw);
  assert.equal(passwordProblem('12345'), 'Password must be at least 6 characters');
  assert.equal(passwordProblem('😀😀😀😀😀'), 'Password must be at least 6 characters');     // 5 characters, not 10 bytes
  assert.ok(passwordProblem('x'.repeat(257)));
});

test('the same password typed two ways (composed or decomposed accents) still logs in, and old accounts still work', async () => {
  const composed = 'caf\u00e9-2027', decomposed = 'cafe\u0301-2027';
  assert.notEqual(composed, decomposed); assert.equal(normalizePassword(decomposed), composed);
  const hash = await hashPassword(normalizePassword(composed));
  for (const typed of [composed, decomposed]) { let ok = false; for (const c of passwordCandidates(typed)) { ok = await verifyPassword(c, hash); if (ok) break; } assert.ok(ok, typed); }
  const old = await hashPassword(decomposed);                  // an account made before this change was hashed exactly as typed
  let ok = false; for (const c of passwordCandidates(decomposed)) { ok = await verifyPassword(c, old); if (ok) break; } assert.ok(ok);
  let wrong = false; for (const c of passwordCandidates('caf\u00e9-2028')) wrong = wrong || (await verifyPassword(c, hash)); assert.equal(wrong, false);
});

test('usernames take any characters except the few that break links or hide who someone is', () => {
  for (const u of ['jo', 'John Smith', 'Mama Joy ❤️', 'Nakato_Amina', 'mukasa.ben', 'مرحبا', '李小龍', 'a-b+c=d', "o'neil", 'Ünal', '12', '😀😀']) assert.equal(handleProblem(u), null, u);
  assert.ok(handleProblem('a')); assert.ok(handleProblem('x'.repeat(31)));
  for (const u of ['a/b', 'a?b', 'a#b', 'a%b', 'a<b', 'a\\b', 'ab\u200bcd', 'ab\u202ecd', 'ab\u0007']) assert.ok(handleProblem(u), JSON.stringify(u));
  assert.equal(cleanHandle('  Mama   JOY  '), 'mama joy');
});

test('a repeated or reserved username is never refused: the person gets the name with a few digits', async () => {
  user('mukasa');
  const second = await uniqueHandle(db, 'Mukasa'); assert.match(second, /^mukasa-\d{4}$/);
  user(second); const third = await uniqueHandle(db, 'MUKASA'); assert.match(third, /^mukasa-\d{4}$/); assert.notEqual(third, second);
  assert.equal(await uniqueHandle(db, 'brand new name'), 'brand new name');
  assert.match(await uniqueHandle(db, 'Admin'), /^admin-\d{4}$/);                       // reserved names can never be the plain handle
  user('x'.repeat(30)); assert.match(await uniqueHandle(db, 'x'.repeat(30)), /^x{24}-\d{4}$/);               // stays inside the 40-character profile lookup
  const me = user('keepme'); assert.equal(await uniqueHandle(db, 'keepme', me), 'keepme');   // keeping your own name is not a clash
});
