// Video Hub: input validation, YouTube link parsing, quota and budget handling, authorised-download rules, SEO output and the 30-day data limit.
import { test, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { VideoError, chart, cleanOrder, cleanQuery, cleanRegion, channelIndexable, isChannelId, isoDuration, isVideoId, mapVideo, parseYouTubeLink, searchVideos, titleSlug, videoIndexable, videoPath } from '../src/video/youtube';
import { _md5, allowedHost, archiveFiles, archiveLicence, classifyLink, fileUrl, type Authorised } from '../src/video/sources';
import { purgeVideoCache, recentlyDiscovered, rememberVideos, sitemapVideos } from '../src/video/store';
import { crumbLd, isoSeconds, videoFeedXml, videoSitemapXml } from '../src/video/pages';
import { rewriteHead } from '../src/lib/seo';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'video.db'));
const db = d1 as unknown as D1Database;
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
const realFetch = globalThis.fetch; afterEach(() => { globalThis.fetch = realFetch; });

const ID = 'dQw4w9WgXcQ';
const raw1 = { id: ID, snippet: { title: 'A real title', description: 'x'.repeat(150), channelId: 'UC' + 'a'.repeat(22), channelTitle: 'Chan', publishedAt: '2026-01-02T03:04:05Z', thumbnails: { high: { url: 'https://i.ytimg.com/vi/x/hq.jpg' } }, categoryId: '10', liveBroadcastContent: 'none' }, contentDetails: { duration: 'PT1H2M3S' }, statistics: { viewCount: '1234', likeCount: '9' }, status: { embeddable: true } };

test('ids, search words, regions and orders are validated before anything reaches YouTube', () => {
  assert.ok(isVideoId(ID)); assert.ok(!isVideoId('short')); assert.ok(!isVideoId(`${ID}'; DROP`)); assert.ok(isChannelId('UC' + 'a'.repeat(22))); assert.ok(!isChannelId('xx'));
  assert.equal(cleanQuery('  hello   <b>world</b> \u0000 '), 'hello b world /b'); assert.equal(cleanQuery('a'), null); assert.equal(cleanQuery(42), null); assert.equal(cleanQuery('x'.repeat(500))!.length, 100);
  assert.equal(cleanRegion('ke'), 'KE'); assert.equal(cleanRegion('ZZ'), 'UG'); assert.equal(cleanRegion(undefined), 'UG');
  assert.equal(cleanOrder('viewCount'), 'viewCount'); assert.equal(cleanOrder('rating; drop'), 'relevance');
});

test('YouTube links: watch, short, shorts, embed and music links give the id; other sites and malformed ids do not', () => {
  for (const u of [`https://www.youtube.com/watch?v=${ID}&t=5`, `https://youtu.be/${ID}?si=abc`, `https://m.youtube.com/watch?v=${ID}`, `https://www.youtube.com/shorts/${ID}`, `https://www.youtube.com/embed/${ID}`, `https://music.youtube.com/watch?v=${ID}`, `youtube.com/watch?v=${ID}`]) assert.equal(parseYouTubeLink(u)?.videoId, ID, u);
  assert.equal(parseYouTubeLink(`https://evil.com/watch?v=${ID}`), null); assert.equal(parseYouTubeLink('https://www.youtube.com/watch?v=short'), null); assert.equal(parseYouTubeLink('javascript:alert(1)'), null);
  assert.equal(parseYouTubeLink('https://www.youtube.com/channel/UC' + 'b'.repeat(22))?.channelId, 'UC' + 'b'.repeat(22));
});

test('durations, slugs and video addresses', () => {
  assert.equal(isoDuration('PT1H2M3S'), 3723); assert.equal(isoDuration('PT45S'), 45); assert.equal(isoDuration('P0D'), 0); assert.equal(isoDuration(undefined), 0);
  assert.equal(titleSlug('Bobi Wine – Freedom (Official Video)!'), 'bobi-wine-freedom-official-video'); assert.equal(titleSlug('!!!'), 'video'); assert.ok(titleSlug('a'.repeat(200)).length <= 60);
  assert.equal(videoPath({ id: ID, title: 'Hello World' }), `/video/${ID}/hello-world`); assert.equal(isoSeconds(3723), 'PT1H2M3S');
});

test('API items become plain videos; missing statistics stay missing, never invented', () => {
  const v = mapVideo(raw1)!; assert.equal(v.durationSec, 3723); assert.equal(v.views, 1234); assert.equal(v.comments, null); assert.equal(v.embeddable, true); assert.equal(v.live, false);
  assert.equal(mapVideo({ id: 'bad', snippet: {} }), null); assert.equal(mapVideo(null), null);
  assert.equal(mapVideo({ ...raw1, status: { embeddable: false } })!.embeddable, false);
  assert.equal(mapVideo({ ...raw1, snippet: { ...raw1.snippet, liveBroadcastContent: 'live' } })!.live, true);
});

test('thin pages stay out of search: a page is indexable only with a real description, an embed and no live stream', () => {
  const v = mapVideo(raw1)!; assert.ok(videoIndexable(v));
  assert.ok(!videoIndexable({ ...v, description: 'short' })); assert.ok(!videoIndexable({ ...v, embeddable: false })); assert.ok(!videoIndexable({ ...v, live: true }));
  assert.ok(channelIndexable({ description: 'd'.repeat(120), videoCount: 10 })); assert.ok(!channelIndexable({ description: 'd'.repeat(120), videoCount: 1 })); assert.ok(!channelIndexable({ description: '', videoCount: 50 }));
});

test('without a key nothing is faked: the hub reports that it is not configured', async () => {
  await assert.rejects(() => chart({ DB: db } as any, { region: 'UG' }), (e: any) => e instanceof VideoError && e.code === 'not_configured' && e.status === 503);
});

test('a quota error from YouTube becomes a calm "busy" answer and the key is never in the message', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: { errors: [{ reason: 'quotaExceeded' }] } }), { status: 403 })) as any;
  await assert.rejects(() => chart({ DB: db, YOUTUBE_API_KEY: 'SECRET-KEY-123' } as any, { region: 'UG' }), (e: any) => e.code === 'quota' && e.status === 429 && !String(e.message).includes('SECRET'));
});

test('a country with no chart for a category is an empty list, not an error', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: { errors: [{ reason: 'videoChartNotFound' }] } }), { status: 404 })) as any;
  assert.deepEqual((await chart({ DB: db, YOUTUBE_API_KEY: 'k' } as any, { region: 'UG', categoryId: '10' })).items, []);
});

test('live searches are capped per day so search cannot use up the whole YouTube allowance', async () => {
  let calls = 0;
  globalThis.fetch = (async (u: string) => { calls++; const isSearch = String(u).includes('/search'); return new Response(JSON.stringify(isSearch ? { items: [{ id: { videoId: ID } }] } : { items: [raw1] }), { status: 200 }); }) as any;
  const env = { DB: db, YOUTUBE_API_KEY: 'k', YT_SEARCH_DAILY_BUDGET: '2' } as any;
  assert.equal((await searchVideos(env, { q: 'one', order: 'relevance' })).items.length, 1);
  await searchVideos(env, { q: 'two', order: 'relevance' });
  await assert.rejects(() => searchVideos(env, { q: 'three', order: 'relevance' }), (e: any) => e.code === 'budget');
  assert.equal(calls, 4);                                                                       // two searches, each one search call plus one details call; the third never left the Worker
});

test('pasted links: YouTube is watched, only two free-to-share sources can offer files, everything else is refused', () => {
  assert.deepEqual(classifyLink(`https://youtu.be/${ID}`), { kind: 'youtube', videoId: ID });
  assert.deepEqual(classifyLink('https://archive.org/details/Some_Film-1950'), { kind: 'authorised', source: 'archive', id: 'Some_Film-1950' });
  assert.deepEqual(classifyLink('https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny.webm'), { kind: 'authorised', source: 'commons', id: 'File:Big Buck Bunny.webm' });
  for (const u of ['https://example.com/video.mp4', 'http://169.254.169.254/latest/meta-data', 'https://archive.org.evil.com/details/x', 'file:///etc/passwd', 'not a link', '']) assert.equal(classifyLink(u).kind, 'unsupported', u);
  assert.equal(classifyLink('https://archive.org/details/../../etc').kind, 'unsupported');
});

test('files are fetched only from exact allow-listed hosts over https', () => {
  const u = (s: string) => new URL(s);
  assert.ok(allowedHost('archive', u('https://archive.org/download/x/y.mp4'))); assert.ok(allowedHost('archive', u('https://ia800000.us.archive.org/1/items/x/y.mp4'))); assert.ok(allowedHost('commons', u('https://upload.wikimedia.org/a.webm')));
  for (const s of ['http://archive.org/x', 'https://archive.org.evil.com/x', 'https://evilarchive.org/x', 'https://user:pw@archive.org/x', 'https://archive.org:8443/x', 'https://127.0.0.1/x']) assert.ok(!allowedHost('archive', u(s)), s);
  assert.ok(!allowedHost('commons', u('https://archive.org/x')));
});

test('Internet Archive items are offered only when marked Creative Commons or public domain', () => {
  assert.ok(archiveLicence({ licenseurl: 'https://creativecommons.org/licenses/by/4.0/' }).ok); assert.ok(archiveLicence({ licenseurl: 'https://creativecommons.org/publicdomain/zero/1.0/' }).ok); assert.ok(archiveLicence({ 'possible-copyright-status': 'NOT_IN_COPYRIGHT' }).ok);
  assert.ok(!archiveLicence({}).ok); assert.ok(!archiveLicence({ licenseurl: 'https://evil.com/creativecommons.org/licenses/by/' }).ok); assert.ok(!archiveLicence({ 'possible-copyright-status': 'UNDETERMINED' }).ok);
});

test('only real MP4/MP3-type files are listed, biggest picture first, oversized and private files left out', () => {
  const files = archiveFiles([
    { name: 'a_512kb.mp4', format: '512Kb MPEG4', size: '9000000', height: '360' }, { name: 'a.mp4', format: 'h.264', size: '40000000', height: '720' }, { name: 'a.mp3', format: 'VBR MP3', size: '3000000' },
    { name: 'a.xml', format: 'Metadata', size: '10' }, { name: 'big.mp4', format: 'MPEG4', size: String(2e9) }, { name: '../x.mp4', format: 'MPEG4', size: '5' }, { name: 'p.mp4', format: 'MPEG4', size: '5', private: 'true' }, { name: 'liar.mp3', format: 'h.264', size: '5' },
  ]);
  assert.deepEqual(files.map((f) => f.name), ['a.mp4', 'a_512kb.mp4', 'a.mp3']); assert.equal(files[0].format, 'MP4'); assert.equal(files[0].height, 720); assert.equal(files[2].kind, 'audio');
});

test('Commons file addresses use the md5 path scheme (checked against known values)', () => {
  assert.equal(_md5('abc'), '900150983cd24fb0d6963f7d28e17f72'); assert.equal(_md5(''), 'd41d8cd98f00b204e9800998ecf8427e');
  const item: Authorised = { source: 'commons', id: 'File:Example.jpg', title: 't', creator: null, license: 'CC', licenseUrl: null, pageUrl: '', thumb: null, files: [] };
  assert.equal(fileUrl(item, { name: 'Example.jpg', format: 'X', ext: 'x', size: 1, height: null, kind: 'video' }).toString(), 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg');
  assert.equal(fileUrl({ ...item, source: 'archive', id: 'my item' }, { name: 'dir/a b.mp4', format: 'MP4', ext: 'mp4', size: 1, height: null, kind: 'video' }).toString(), 'https://archive.org/download/my%20item/dir/a%20b.mp4');
});

test('the sitemap lists only videos that were really seen and qualify, with the fields Google asks for', async () => {
  const good = mapVideo(raw1)!, thin = mapVideo({ ...raw1, id: 'AAAAAAAAAAA', snippet: { ...raw1.snippet, description: 'tiny' } })!;
  await rememberVideos(db, [good, thin], 'music');
  const seen = await sitemapVideos(db); assert.deepEqual(seen.map((s) => s.id), [ID]);
  const xml = videoSitemapXml('https://viral-boost.shop', seen, [{ id: 'UC' + 'a'.repeat(22), fetched_at: '2026-12-01T00:00:00Z' }]);
  assert.match(xml, /<loc>https:\/\/viral-boost\.shop\/video\/dQw4w9WgXcQ\/a-real-title<\/loc>/); assert.match(xml, /<video:player_loc>https:\/\/www\.youtube\.com\/embed\/dQw4w9WgXcQ</); assert.match(xml, /<video:duration>3723</); assert.match(xml, /<video:view_count>1234</);
  assert.match(xml, /\/video\/music</); assert.ok(!xml.includes('AAAAAAAAAAA'));
  assert.equal((await recentlyDiscovered(db, 10)).length, 1);
});

test('YouTube data is purged after 25 days', async () => {
  raw.prepare(`UPDATE video_pages SET fetched_at=? WHERE id=?`).run(new Date(Date.now() - 26 * 86400_000).toISOString(), ID);
  await purgeVideoCache(db); assert.equal((await sitemapVideos(db)).length, 0); assert.equal(raw.prepare(`SELECT COUNT(*) AS n FROM video_pages WHERE id=?`).get(ID)!.n, 0);
});

test('page head: video data cannot break out of the HTML, and noindex is honoured', { skip: typeof (globalThis as any).HTMLRewriter === 'undefined' && 'HTMLRewriter only exists in the Workers runtime (run with wrangler dev)' }, async () => {
  const shell = new Response('<html><head><title>x</title><meta name="description" content="x"/><meta property="og:title" content="x"/><meta property="og:description" content="x"/><meta property="og:image" content="x"/><meta property="og:type" content="x"/></head><body><div id="root"></div></body></html>', { headers: { 'Content-Type': 'text/html' } });
  const evil = '</script><script>alert(1)</script>';
  const out = await rewriteHead(shell, { title: `T ${evil}`, description: 'd', url: 'https://viral-boost.shop/video/x', image: 'i', ogType: 'video.other', noindex: true, bodyHtml: '<h1>Hello</h1>', jsonLd: { '@context': 'https://schema.org', name: evil } }).text();
  assert.ok(!out.includes('<script>alert(1)')); assert.match(out, /<meta name="robots" content="noindex" \/>/); assert.match(out, /<div id="ssr-content"><h1>Hello<\/h1><\/div>/); assert.match(out, /rel="canonical"/);
  assert.equal((crumbLd([{ name: 'A', url: 'u' }]) as any).itemListElement[0].position, 1);
});

test('RSS feed: every item links to our own watch page, text is escaped, nothing is invented', () => {
  const xml = videoFeedXml('https://viral-boost.shop', { slug: 'trending', title: 'Trending videos', description: 'Popular now.' }, [
    { id: ID, title: 'Rock & <Roll> "live"', channelTitle: 'A&B', publishedAt: '2026-12-01T10:00:00Z', thumb: 'https://i.ytimg.com/vi/x/hq.jpg', views: 1500 },
    { id: 'AAAAAAAAAAA', title: 'No date', channelTitle: 'C', publishedAt: '', thumb: 'https://i.ytimg.com/vi/y/hq.jpg', views: null },
  ], new Date('2026-12-14T00:00:00Z'));
  assert.match(xml, /<rss version="2.0"/); assert.match(xml, /<link>https:\/\/viral-boost\.shop\/video\/dQw4w9WgXcQ\/rock-roll-live<\/link>/);
  assert.ok(xml.includes('Rock &amp; &lt;Roll&gt; &quot;live&quot;')); assert.ok(!xml.includes('<Roll>')); assert.match(xml, /<pubDate>Tue, 01 Dec 2026 10:00:00 GMT<\/pubDate>/);
  assert.equal((xml.match(/<pubDate>/g) ?? []).length, 1);                                   // an item with no known date gets no made-up date
  assert.match(xml, /rel="self"/); assert.equal((xml.match(/<item>/g) ?? []).length, 2);
});

test('the database is only written when needed: videos already held and fresh are not rewritten, stale ones are refreshed', async () => {
  const v = mapVideo({ ...raw1, id: 'BBBBBBBBBBB' })!;
  await rememberVideos(db, [v], 'music');
  const before = raw.prepare(`SELECT fetched_at, first_seen_at FROM video_pages WHERE id=?`).get(v.id) as any;
  await new Promise((r) => setTimeout(r, 15));
  await rememberVideos(db, [v, v], 'music');                                                           // seen again straight away: nothing written
  assert.equal((raw.prepare(`SELECT fetched_at FROM video_pages WHERE id=?`).get(v.id) as any).fetched_at, before.fetched_at);
  raw.prepare(`UPDATE video_pages SET fetched_at=? WHERE id=?`).run(new Date(Date.now() - 4 * 86400_000).toISOString(), v.id);
  await rememberVideos(db, [{ ...v, title: 'Changed title here' }], 'music');                         // older than 3 days: refreshed, and first_seen_at is kept
  const after = raw.prepare(`SELECT title, fetched_at, first_seen_at FROM video_pages WHERE id=?`).get(v.id) as any;
  assert.equal(after.title, 'Changed title here'); assert.ok(after.fetched_at > before.fetched_at); assert.equal(after.first_seen_at, before.first_seen_at);
});
