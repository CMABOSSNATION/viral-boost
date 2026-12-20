// Withdrawals: only earned money can leave. Run against the real SQL and migrations.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { applyMoney, moneyBalance, withdrawableUgx } from '../src/lib/money';
import { applyLedger } from '../src/lib/wallet';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'wd.db'));
const db = d1 as unknown as D1Database;
const now = () => new Date().toISOString();
let n = 0;
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });

function user(name: string) {
  const id = crypto.randomUUID(); n++;
  raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(id, `${name}${n}@t.test`, `${name}${n}`, name, 'UG', `WD${n}${name}`, now(), now(), now());
  return id;
}
const topUp = (u: string, amount: number) => applyLedger(db, { userId: u, type: 'purchase', amount, reference: `dpay:${crypto.randomUUID()}`, description: 'Top up' });
const earn = (u: string, amount: number) => applyMoney(db, { userId: u, amount, type: 'sale', reference: `sale:${crypto.randomUUID()}`, description: 'Sale' });
const spend = (u: string, amount: number) => applyMoney(db, { userId: u, amount: -amount, type: 'withdrawal', reference: `doc:${crypto.randomUUID()}`, description: 'Document' });

test('money a person added cannot be withdrawn', async () => {
  const u = user('topper'); await topUp(u, 50_000);
  assert.equal(await moneyBalance(db, u), 50_000);
  assert.equal(await withdrawableUgx(db, u), 0);
});

test('earned money can be withdrawn, top-ups stay locked', async () => {
  const u = user('seller'); await topUp(u, 20_000); await earn(u, 10_000);
  assert.equal(await withdrawableUgx(db, u), 10_000);
});

test('a withdrawal uses up the earnings and cannot be repeated', async () => {
  const u = user('twice'); await topUp(u, 20_000); await earn(u, 10_000);
  await applyMoney(db, { userId: u, amount: -10_000, type: 'withdrawal', reference: 'wd:one', description: 'Withdrawal' });
  assert.equal(await withdrawableUgx(db, u), 0);
});

test('spending uses top-ups first, then earnings', async () => {
  const u = user('spender'); await topUp(u, 20_000); await earn(u, 10_000);
  await spend(u, 25_000);                         // 20,000 of top-up + 5,000 of earnings
  assert.equal(await moneyBalance(db, u), 5_000);
  assert.equal(await withdrawableUgx(db, u), 5_000);
});

test('a rejected withdrawal gives the money back to withdraw again', async () => {
  const u = user('rejected'); await earn(u, 8_000);
  await applyMoney(db, { userId: u, amount: -8_000, type: 'withdrawal', reference: 'wd:two', description: 'Withdrawal' });
  assert.equal(await withdrawableUgx(db, u), 0);
  await applyMoney(db, { userId: u, amount: 8_000, type: 'withdrawal_reversal', reference: 'wdrev:two', description: 'Returned' });
  assert.equal(await withdrawableUgx(db, u), 8_000);
});

test('earning a refund of your own spending does not create withdrawable money', async () => {
  const u = user('refund'); await topUp(u, 10_000); await spend(u, 10_000);
  await applyMoney(db, { userId: u, amount: 10_000, type: 'refund', reference: `refund:${crypto.randomUUID()}`, description: 'Refund' });
  assert.equal(await withdrawableUgx(db, u), 0);
});
