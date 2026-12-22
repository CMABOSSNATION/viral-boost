// Music library: likes, playlists, recently played and following artists, through the real routes and SQL.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { libraryRoutes } from '../src/routes/library';
import { artistKey } from '../src/lib/artistKey';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'library.db'));
const now = () => new Date().toISOString();
let n = 0;
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });

const user = (name: string, artist = false) => {
  const id = crypto.randomUUID(); n++;
  raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at,artist_status,artist_name) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, `${name}${n}@t.test`, `${name}${n}`, name, 'UG', `LB${n}${name}`, now(), now(), now(), artist ? 'approved' : null, artist ? `Artist ${name}` : null);
  return id;
};
const track = (owner: string, status = 'live') => {
  const id = crypto.randomUUID();
  raw.prepare(`INSERT INTO tracks (id,owner_id,title,artist_name,genre,audio_key,audio_mime,audio_bytes,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, owner, 'Song ' + id.slice(0, 4), 'Someone', 'Afrobeat', 'k', 'audio/mpeg', 1000, status, now(), now());
  return id;
};
const as = (uid: string | null) => {
  const app = new Hono<any>();
  app.use('*', async (c, next) => { c.set('user', uid ? { id: uid, emailVerified: true } : null); await next(); });
  app.route('/', libraryRoutes);
  return (path: string, method = 'GET', body?: unknown) => app.request(path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }, { DB: d1 } as any);
};

test('likes: like, list, unlike; hidden songs cannot be liked; guests are refused', async () => {
  const me = user('liker'); const artist = user('maker', true); const a = track(artist); const hidden = track(artist, 'hidden'); const call = as(me);
  assert.equal((await call(`/likes/${a}`, 'PUT')).status, 200);
  assert.equal((await call(`/likes/${a}`, 'PUT')).status, 200);                                   // liking twice is fine and counts once
  assert.equal((await call(`/likes/${hidden}`, 'PUT')).status, 404);
  assert.deepEqual((await (await call('/likes/ids')).json() as any).ids, [a]);
  assert.equal(((await (await call('/likes')).json()) as any).tracks.length, 1);
  await call(`/likes/${a}`, 'DELETE');
  assert.deepEqual((await (await call('/likes/ids')).json() as any).ids, []);
  assert.equal((await as(null)('/likes/ids')).status, 401);
});

test('playlists: create, add once, remove, rename, make public; other people cannot touch them', async () => {
  const me = user('plist'); const other = user('nosy'); const artist = user('maker2', true); const a = track(artist); const b = track(artist);
  const mine = as(me); const theirs = as(other); const anon = as(null);
  const made: any = await (await mine('/playlists', 'POST', { name: 'Road trip' })).json(); const id = made.id;
  assert.equal((await mine('/playlists', 'POST', { name: '   ' })).status, 400);
  assert.equal(((await (await mine(`/playlists/${id}/tracks`, 'POST', { trackId: a })).json()) as any).added, true);
  assert.equal(((await (await mine(`/playlists/${id}/tracks`, 'POST', { trackId: a })).json()) as any).added, false);   // already in it
  await mine(`/playlists/${id}/tracks`, 'POST', { trackId: b });
  const got: any = await (await mine(`/playlists/${id}`)).json();
  assert.deepEqual(got.tracks.map((t: any) => t.id), [a, b]); assert.equal(got.mine, true);
  assert.equal((await theirs(`/playlists/${id}`)).status, 404);                                       // private
  assert.equal((await theirs(`/playlists/${id}/tracks`, 'POST', { trackId: b })).status, 404);
  assert.equal((await theirs(`/playlists/${id}`, 'DELETE')).status, 200);                             // no error, but it deletes nothing
  assert.equal((await mine(`/playlists/${id}`)).status, 200);
  await mine(`/playlists/${id}`, 'PATCH', { name: 'Road trip 2', isPublic: true });
  const pub: any = await (await anon(`/playlists/${id}`)).json(); assert.equal(pub.name, 'Road trip 2'); assert.equal(pub.mine, false);
  await mine(`/playlists/${id}/tracks/${a}`, 'DELETE');
  assert.equal(((await (await mine(`/playlists/${id}`)).json()) as any).tracks.length, 1);
  const list: any = await (await mine('/playlists')).json(); assert.equal(list.playlists[0].count, 1);
  await mine(`/playlists/${id}`, 'DELETE'); assert.equal((await mine(`/playlists/${id}`)).status, 404);
});

test('recently played shows each song once, newest first', async () => {
  const me = user('listener'); const artist = user('maker3', true); const a = track(artist); const b = track(artist);
  const play = (t: string, at: string) => raw.prepare(`INSERT INTO track_plays (id,track_id,user_id,created_at) VALUES (?,?,?,?)`).run(crypto.randomUUID(), t, me, at);
  play(a, '2026-12-01T10:00:00.000Z'); play(b, '2026-12-02T10:00:00.000Z'); play(a, '2026-12-03T10:00:00.000Z');
  const r: any = await (await as(me)('/recent')).json();
  assert.deepEqual(r.tracks.map((t: any) => t.id), [a, b]);
});

test('following: only approved artists, not yourself, listed, and unfollow works', async () => {
  const me = user('fan'); const artistId = user('star', true); const plain = user('plain');
  const key = artistKey('Artist star', artistId); const call = as(me);
  assert.equal((await call(`/follow/${key}`, 'PUT')).status, 200);
  assert.equal((await call(`/follow/${artistKey('x', plain)}`, 'PUT')).status, 404);                 // not an approved artist
  assert.equal((await as(artistId)(`/follow/${key}`, 'PUT')).status, 400);                            // cannot follow yourself
  assert.equal(((await (await call('/following')).json()) as any).artists.length, 1);
  assert.equal(((await (await call('/following/ids')).json()) as any).ids.length, 1);
  await call(`/follow/${key}`, 'DELETE');
  assert.equal(((await (await call('/following')).json()) as any).artists.length, 0);
});

test('search finds songs, artists and public playlists, and ignores private ones', async () => {
  const { musicRoutes } = await import('../src/routes/music');
  const me = user('searcher'); const artistId = user('Zanzibar', true); const t = track(artistId); raw.prepare(`UPDATE tracks SET title='Zanzibar Nights' WHERE id=?`).run(t);
  const pl = as(me); const made: any = await (await pl('/playlists', 'POST', { name: 'Zanzibar mix' })).json();
  await pl(`/playlists/${made.id}/tracks`, 'POST', { trackId: t });
  const app = new Hono<any>(); app.use('*', async (c, next) => { c.set('user', null); await next(); }); app.route('/', musicRoutes);
  const search = async () => (await (await app.request('/search?q=Zanzibar', {}, { DB: d1 } as any)).json()) as any;
  let r = await search(); assert.equal(r.tracks.length, 1); assert.equal(r.artists.length, 1); assert.equal(r.playlists.length, 0);   // the playlist is private
  await pl(`/playlists/${made.id}`, 'PATCH', { isPublic: true });
  r = await search(); assert.equal(r.playlists.length, 1);
  assert.deepEqual(await (await app.request('/search?q=z', {}, { DB: d1 } as any)).json(), { tracks: [], artists: [], playlists: [], albums: [] });   // too short to search
});

test('an artist sees their own numbers', async () => {
  const { musicRoutes } = await import('../src/routes/music');
  const artistId = user('Statman', true); const fan = user('fan2'); const t = track(artistId);
  raw.prepare(`INSERT INTO track_plays (id,track_id,user_id,created_at) VALUES (?,?,?,?)`).run(crypto.randomUUID(), t, fan, now());
  raw.prepare(`INSERT INTO track_likes (user_id,track_id,created_at) VALUES (?,?,?)`).run(fan, t, now());
  raw.prepare(`INSERT INTO artist_follows (user_id,artist_key,created_at) VALUES (?,?,?)`).run(fan, artistId.replace(/-/g, '').slice(0, 8), now());
  const app = new Hono<any>(); app.use('*', async (c, next) => { c.set('user', { id: artistId, emailVerified: true }); await next(); }); app.route('/', musicRoutes);
  const r: any = await (await app.request('/artist/stats', {}, { DB: d1 } as any)).json();
  assert.equal(r.playsThisWeek, 1); assert.equal(r.followers, 1); assert.equal(r.likes, 1); assert.equal(r.listenersThisMonth, 1);
  assert.equal(r.days.length, 14); assert.equal(r.days[13].plays, 1); assert.equal(r.topSongs[0].plays, 1);
});
