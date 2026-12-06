import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemMeta, jsonLdSafe, sitemapWith, songMeta } from '../src/lib/seo';

const track = { id: 't1', title: 'Sunrise </script><b>', artist_name: 'DJ Star', genre: 'Afrobeat', plays: 1200, downloads: 5, duration_sec: 185, cover_key: 'music/x.jpg', created_at: '2026-12-01T10:00:00Z' };

test('song page data has the artist, an absolute picture and a canonical address', () => {
  const m = songMeta('https://viral-boost.shop', track);
  assert.equal(m.url, 'https://viral-boost.shop/song/t1');
  assert.equal(m.image, 'https://viral-boost.shop/api/music/t1/cover');
  assert.match(m.title, /DJ Star/);
  assert.ok(m.description.length <= 200);
  assert.equal((m.jsonLd as any)['@type'], 'MusicRecording');
});

test('structured data can never close its own script tag', () => {
  const safe = jsonLdSafe(songMeta('https://viral-boost.shop', track).jsonLd);
  assert.ok(!safe.includes('</script>'));
  assert.ok(!safe.includes('<'));
});

test('item page data shows price, availability and falls back to the site image', () => {
  const base = { id: 'i1', title: 'Phone', description: 'A good phone\nin  great shape', price_ugx: 250000, location: 'Kampala', category: 'Phones & electronics', condition: 'used', photos: 0 };
  const sale = itemMeta('https://viral-boost.shop', { ...base, status: 'active' });
  assert.match(sale.description, /UGX 250,000/);
  assert.equal(sale.image, 'https://viral-boost.shop/og-image.png');
  assert.equal((sale.jsonLd as any).offers.availability, 'https://schema.org/InStock');
  assert.equal((itemMeta('https://viral-boost.shop', { ...base, status: 'sold' }).jsonLd as any).offers.availability, 'https://schema.org/SoldOut');
});

test('sitemap gets the song and item pages added before the closing tag', () => {
  const out = sitemapWith('<urlset><url><loc>https://viral-boost.shop/</loc></url></urlset>', [{ loc: 'https://viral-boost.shop/song/t1', lastmod: '2026-12-01' }]);
  assert.ok(out.includes('<loc>https://viral-boost.shop/song/t1</loc>'));
  assert.ok(out.trim().endsWith('</urlset>'));
  assert.equal(sitemapWith('not xml', [{ loc: 'x' }]), 'not xml');
});
