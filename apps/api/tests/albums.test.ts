// Albums: an approved artist groups their songs in order; anyone can play or save the album; songs stay if the album goes.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { albumRoutes } from '../src/routes/albums';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'albums.db'));
const now = () => new Date().toISOString();
const store = new Map<string, Uint8Array>();
const FILES = { put: async (k: string, v: Uint8Array) => { store.set(k, v); }, get: async (k: string) => (store.has(k) ? { body: store.get(k) } : null), delete: async (k: string) => { store.delete(k); } };
let n = 0;
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });

const user = (name: string, artist: boolean) => {
  const id = crypto.randomUUID(); n++;
  raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,created_at,updated_at,artist_status,artist_name) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, `${name}${n}@t.test`, `${name}${n}`, name, 'UG', `AL${n}${name}`, now(), now(), now(), artist ? 'approved' : null, artist ? `Artist ${name}` : null);
  return id;
};
const track = (owner: string, title: string, status = 'live') => {
  const id = crypto.randomUUID();
  raw.prepare(`INSERT INTO tracks (id,owner_id,title,artist_name,genre,audio_key,audio_mime,audio_bytes,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, owner, title, 'Someone', 'Afrobeat', 'k', 'audio/mpeg', 1000, status, now(), now());
  return id;
};
const as = (uid: string | null) => {
  const app = new Hono<any>();
  app.use('*', async (c, next) => { c.set('user', uid ? { id: uid, emailVerified: true } : null); await next(); });
  app.route('/', albumRoutes);
  return (path: string, method = 'GET', body?: unknown) => app.request(path, { method, headers: body instanceof FormData || body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) }, { DB: d1, FILES } as any);
};
const form = (o: Record<string, string>, cover = false) => {
  const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v);
  if (cover) f.set('cover', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])], 'c.png', { type: 'image/png' }));
  return f;
};

test('only approved artists can make albums', async () => {
  assert.equal((await as(user('fan', false))('/', 'POST', form({ title: 'My album' }))).status, 403);
  assert.equal((await as(null)('/', 'POST', form({ title: 'x' }))).status, 401);
});

test('an artist builds an album, in order, with only their own songs', async () => {
  const a = user('maker', true); const other = user('rival', true); const call = as(a);
  const s1 = track(a, 'One'); const s2 = track(a, 'Two'); const s3 = track(a, 'Three'); const foreign = track(other, 'Not mine');
  const made: any = await (await call('/', 'POST', form({ title: 'First Light', kind: 'ep', year: '2026' }))).json(); const id = made.id; assert.ok(id);
  assert.equal((await call('/', 'POST', form({ title: 'A' }))).status, 400);                                          // title too short
  assert.equal((await call(`/${id}/tracks`, 'PUT', { trackIds: [s1, foreign] })).status, 400);                        // cannot add someone else's song
  assert.equal((await call(`/${id}/tracks`, 'PUT', { trackIds: [s3, s1, s2] })).status, 200);
  const got: any = await (await as(null)(`/${id}`)).json();
  assert.deepEqual(got.tracks.map((t: any) => t.title), ['Three', 'One', 'Two']); assert.equal(got.kind, 'ep'); assert.equal(got.year, 2026); assert.equal(got.mine, false);
  await call(`/${id}/tracks`, 'PUT', { trackIds: [s2] });                                                              // removing is the same call
  assert.deepEqual(((await (await as(null)(`/${id}`)).json()) as any).tracks.map((t: any) => t.title), ['Two']);
  assert.equal((raw.prepare(`SELECT album_id FROM tracks WHERE id=?`).get(s1) as any).album_id, null);
});

test('hidden songs and empty albums are not shown to the public', async () => {
  const a = user('maker2', true); const call = as(a); const live = track(a, 'Live'); const hidden = track(a, 'Hidden', 'hidden');
  const id = ((await (await call('/', 'POST', form({ title: 'Mixed' }))).json()) as any).id;
  assert.equal((await as(null)(`/${id}`)).status, 404);                                                                // empty: nothing to show yet
  await call(`/${id}/tracks`, 'PUT', { trackIds: [live, hidden] });
  assert.equal(((await (await as(null)(`/${id}`)).json()) as any).tracks.length, 1);
  assert.equal(((await (await call(`/${id}`)).json()) as any).tracks.length, 2);                                       // the artist sees both
});

test('a song with no cover shows the album cover', async () => {
  const a = user('maker3', true); const call = as(a); const s = track(a, 'Covered');
  const id = ((await (await call('/', 'POST', form({ title: 'Covers' }, true))).json()) as any).id;
  await call(`/${id}/tracks`, 'PUT', { trackIds: [s] });
  const got: any = await (await as(null)(`/${id}`)).json();
  assert.equal(got.cover, `/api/albums/${id}/cover`); assert.equal(got.tracks[0].cover, `/api/albums/${id}/cover`);
  assert.equal((await as(null)(`/${id}/cover`)).status, 200);
});

test('saving an album, then deleting it leaves the songs as singles', async () => {
  const a = user('maker4', true); const fan = user('fan4', false); const s = track(a, 'Stays');
  const id = ((await (await as(a)('/', 'POST', form({ title: 'Going' }))).json()) as any).id;
  await as(a)(`/${id}/tracks`, 'PUT', { trackIds: [s] });
  assert.equal((await as(fan)(`/${id}/save`, 'PUT')).status, 200);
  assert.equal(((await (await as(fan)('/saved')).json()) as any).albums.length, 1);
  assert.equal(((await (await as(fan)(`/${id}`)).json()) as any).saved, true);
  assert.equal((await as(fan)(`/${id}`, 'DELETE')).status, 404);                                                       // not the owner
  assert.equal((await as(a)(`/${id}`, 'DELETE')).status, 200);
  assert.equal((raw.prepare(`SELECT status, album_id FROM tracks WHERE id=?`).get(s) as any).album_id, null);
  assert.equal((raw.prepare(`SELECT status FROM tracks WHERE id=?`).get(s) as any).status, 'live');
});
