import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalEmail, phoneKey } from '../src/lib/identity';

test('email aliases collapse to one identity', () => {
  assert.equal(canonicalEmail('Na.Me+promo@Gmail.com'), 'name@gmail.com');
  assert.equal(canonicalEmail('name@googlemail.com'), 'name@gmail.com');
  assert.equal(canonicalEmail('Sam+1@Example.org'), 'sam@example.org');
  assert.equal(canonicalEmail('first.last@example.org'), 'first.last@example.org');
});

test('Uganda phone numbers written different ways are the same number', () => {
  assert.equal(phoneKey('0771234567'), '256771234567');
  assert.equal(phoneKey('+256 771 234567'), '256771234567');
  assert.equal(phoneKey('00256771234567'), '256771234567');
  assert.equal(phoneKey('123'), null);
});
