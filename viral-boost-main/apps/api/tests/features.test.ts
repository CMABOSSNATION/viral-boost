import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURES, hiddenPath } from '../src/lib/features';

test('social promotion, video and withdrawal switches are off', () => {
  assert.equal(FEATURES.socialPromos, false);
  assert.equal(FEATURES.youtubeVideo, false);
  assert.equal(FEATURES.withdrawals, false);
});

test('member-facing social promotion paths answer not found', () => {
  for (const p of ['/api/campaigns', '/api/campaigns/abc/start', '/api/campaign-config', '/api/participations/mine', '/api/social/accounts', '/api/surveys', '/api/referrals', '/api/business/overview', '/api/pay/campaign', '/api/video/home']) {
    assert.equal(hiddenPath(p), 'Not found', p);
  }
});

test('everything else, including admin tools and the other payments, stays reachable', () => {
  for (const p of ['/api/admin/campaigns', '/api/admin/withdrawals', '/api/admin/surveys', '/api/music/home', '/api/market', '/api/gigs', '/api/pay/boost', '/api/pay/gift', '/api/sms/quote', '/api/wallet', '/api/campaignsfoo']) {
    assert.equal(hiddenPath(p), null, p);
  }
});
