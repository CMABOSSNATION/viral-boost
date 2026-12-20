import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isForbiddenOrigin, jsonTooLarge, safePage, weakPassword, MAX_JSON_BYTES } from '../src/lib/security';
import { normalizeUgPhone } from '../src/payments/phone';

const allowed = ['https://viral-boost.shop', 'https://www.viral-boost.shop'];

test('CSRF guard: reads are free; writes need our own origin; a browser-marked cross-site write with no Origin is refused', () => {
  const f = (o: Partial<Parameters<typeof isForbiddenOrigin>[0]>) => isForbiddenOrigin({ method: 'POST', allowed, ...o });
  assert.equal(f({ method: 'GET', origin: 'https://evil.test' }), false);
  assert.equal(f({ origin: 'https://viral-boost.shop' }), false);
  assert.equal(f({ origin: 'https://evil.test' }), true);
  assert.equal(f({ origin: 'null' }), true);                                // sandboxed iframes / data: pages
  assert.equal(f({ origin: 'https://viral-boost.shop.evil.test' }), true);
  assert.equal(f({ origin: undefined, fetchSite: 'cross-site' }), true);
  assert.equal(f({ origin: undefined, fetchSite: 'same-site' }), true);
  assert.equal(f({ origin: undefined, fetchSite: 'same-origin' }), false);
  assert.equal(f({ origin: undefined, fetchSite: undefined }), false);      // curl / server-to-server carry no cookies of a victim
  assert.equal(f({ method: 'DELETE', origin: 'https://evil.test' }), true);
});

test('oversized JSON bodies are refused, uploads are not affected', () => {
  assert.equal(jsonTooLarge('application/json', String(MAX_JSON_BYTES + 1)), true);
  assert.equal(jsonTooLarge('application/json; charset=utf-8', '120'), false);
  assert.equal(jsonTooLarge('multipart/form-data; boundary=x', '15000000'), false);
  assert.equal(jsonTooLarge(undefined, '999999'), false);
});

test('page numbers can never reach SQL as NaN, Infinity, negatives or huge values', () => {
  for (const [v, want] of [[undefined, 0], ['abc', 0], ['-4', 0], ['Infinity', 0], ['2.9', 2], ['7', 7], ['99999999', 1000], [NaN, 0]] as const) assert.equal(safePage(v), want, String(v));
});

test('passwords: 8+ characters, not common, not the email or username', () => {
  assert.ok(weakPassword('abc123'));
  assert.ok(weakPassword('1234567'));
  assert.ok(weakPassword('password'));
  assert.ok(weakPassword('aaaaaaaaaa'));
  assert.ok(weakPassword('raphael90', { email: 'raphael90@gmail.com' }));
  assert.ok(weakPassword('myusername', { username: 'MyUsername' }));
  assert.equal(weakPassword('Tr0ub4dor&3x'), null);
  assert.equal(weakPassword('correct horse battery'), null);
});

test('mobile numbers: only real Uganda mobile formats become a number we will send a prompt to', () => {
  assert.equal(normalizeUgPhone('+256 771 234 567'), '0771234567');
  assert.equal(normalizeUgPhone('256771234567'), '0771234567');
  for (const bad of ['', '0771234', '07712345678', '0871234567', '+254712345678', "0771234567'; DROP TABLE users;--", '0771234567\n0772222222']) assert.equal(normalizeUgPhone(bad), null, bad);
});
