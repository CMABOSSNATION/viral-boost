// Casting board and artist pages: posting rules, scam screening, applying, moderation, expiry, and the SQL behind artist pages and the weekly chart.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDevDb, runMigrations } from '../dev/db';
import { createPost, listPosts, getPublicPost, apply, minePosts, closePost, report, moderate, expireCasting, validatePost, CastingError } from '../src/casting/service';
import { artistKey, artistPrefix, slugify } from '../src/lib/artistKey';

const here = dirname(fileURLToPath(import.meta.url));
const { raw, d1 } = openDevDb(join(mkdtempSync(join(tmpdir(), 'sb-')), 'casting.db'));
const db = d1 as unknown as D1Database;
const now = () => new Date().toISOString(); let n = 0;
before(() => { runMigrations(raw, join(here, '..', '..', '..', 'migrations')); });
function user(artist = false) { const id = crypto.randomUUID(); n++; raw.prepare(`INSERT INTO users (id,email,username,full_name,country,referral_code,email_verified_at,artist_status,artist_name,artist_bio,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, `c${n}@t.test`, `cast${n}`, 'C', 'UG', `CA${n}`, now(), artist ? 'approved' : null, artist ? `Star ${n}` : null, artist ? 'Afrobeat singer from Entebbe' : null, now(), now()); return id; }
const good = { kind: 'dancer', title: 'Dancers for a music video', description: 'We need six dancers for a two day music video shoot in Entebbe. Afrobeat and dancehall experience helps.', location: 'Entebbe', payType: 'paid', payUgx: 50000 };

test('artist keys: readable name, id prefix decides, junk is refused', () => {
  const id = '3f9a1c2b-1111-2222-3333-444455556666';
  assert.equal(artistKey('José Chameleone!', id), 'jose-chameleone-3f9a1c2b'); assert.equal(artistPrefix('jose-chameleone-3f9a1c2b'), '3f9a1c2b');
  assert.equal(artistPrefix('x'), null); assert.equal(artistPrefix('name-ZZZZZZZZ'), null); assert.equal(artistPrefix("a-3f9a1c2b'; DROP TABLE users"), null); assert.equal(slugify('!!!'), 'artist');
});

test('an approved artist posts live at once; anyone else waits for an admin; the public sees only live posts', async () => {
  const a = user(true), b = user();
  const live = await createPost(db, a, good); assert.equal(live.status, 'live');
  const pend = await createPost(db, b, { ...good, title: 'Actors for a short film' }); assert.equal(pend.status, 'pending');
  assert.ok((await listPosts(db, { page: 0 })).posts.some((p) => p.id === live.id)); assert.ok(!(await listPosts(db, { page: 0 })).posts.some((p) => p.id === pend.id));
  assert.equal(await getPublicPost(db, pend.id, null), null);                      // not public yet
  assert.ok(await getPublicPost(db, pend.id, b));                                  // but the poster can see it
  await moderate(db, pend.id, 'live'); assert.ok(await getPublicPost(db, pend.id, null));
  assert.equal((await listPosts(db, { page: 0, kind: 'dancer' })).posts.every((p) => p.kind === 'dancer'), true);
});

test('scam, adult, money, contact details and bad dates are refused', () => {
  const bad = (o: object) => assert.throws(() => validatePost({ ...good, ...o } as any), CastingError);
  bad({ description: 'Pay a registration fee of 20000 to audition for this great role in our film' });
  bad({ description: 'Send us money on mobile money to secure your place in this video shoot' });
  bad({ description: 'Looking for nude models for an adult film shoot in Kampala this month' });
  bad({ description: 'Call 0771234567 now to join our dance crew for the shoot happening next week' });
  bad({ description: 'Contact us on WhatsApp to join our dance crew for the shoot happening next week' });
  bad({ description: 'Visit https://example.com to join our dance crew for the shoot happening soon' });
  bad({ title: 'x' }); bad({ kind: 'plumber' }); bad({ payType: 'paid', payUgx: 5 }); bad({ deadline: '2020-01-01' }); bad({ deadline: '2099-01-01' }); bad({ location: '' });
  assert.doesNotThrow(() => validatePost({ ...good, payType: 'negotiable', payUgx: null, deadline: new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10) }));
});

test('limits: three open posts per person', async () => {
  const u = user(true);
  for (let i = 0; i < 3; i++) await createPost(db, u, { ...good, title: `Role number ${i} for dancers` });
  await assert.rejects(() => createPost(db, u, good), (e: any) => e.status === 409);
});

test('applying: once only, not to your own post, contact details reach only the poster', async () => {
  const poster = user(true), fan = user(); const p = await createPost(db, poster, good);
  await assert.rejects(() => apply(db, p.id, poster, { message: 'I would love this role', phone: '0771234567' }), (e: any) => e.status === 400);
  await assert.rejects(() => apply(db, p.id, fan, { message: 'short', phone: '0771234567' }), (e: any) => e.status === 400);
  await assert.rejects(() => apply(db, p.id, fan, { message: 'I have danced for five years', phone: '12345' }), (e: any) => e.status === 400);
  await apply(db, p.id, fan, { message: 'I have danced for five years', phone: '+256 771 234 567' });
  await assert.rejects(() => apply(db, p.id, fan, { message: 'I have danced for five years', phone: '0771234567' }), (e: any) => e.status === 409);
  const mine = await minePosts(db, poster); const m = mine.find((x) => x.id === p.id)!;
  assert.equal(m.applicants.length, 1); assert.equal(m.applicants[0].phone, '0771234567'); assert.equal(m.applications, 1);
  const pub = JSON.stringify(await getPublicPost(db, p.id, fan)); assert.ok(!pub.includes('0771234567'));
  assert.equal((raw.prepare(`SELECT COUNT(*) c FROM notifications WHERE user_id=? AND type='casting_application'`).get(poster) as any).c, 1);
});

test('three reports hide a post, closing and expiry take it off the board', async () => {
  const poster = user(true); const p = await createPost(db, poster, good);
  for (let i = 0; i < 3; i++) await report(db, p.id, user(), 'spam');
  assert.equal(await getPublicPost(db, p.id, null), null);
  const q = await createPost(db, poster, { ...good, title: 'Another dancers call' }); await closePost(db, q.id, poster);
  await assert.rejects(() => apply(db, q.id, user(), { message: 'I have danced for five years', phone: '0771234567' }), (e: any) => e.status === 404);
  const r = await createPost(db, poster, { ...good, title: 'Third dancers call' }); raw.prepare(`UPDATE casting_posts SET expires_at=? WHERE id=?`).run(new Date(Date.now() - 1000).toISOString(), r.id);
  await expireCasting(db); assert.equal((raw.prepare(`SELECT status FROM casting_posts WHERE id=?`).get(r.id) as any).status, 'expired'); assert.equal(await getPublicPost(db, r.id, null), null);
});

test('rejecting needs a reason and tells the poster', async () => {
  const b = user(); const p = await createPost(db, b, good);
  await assert.rejects(() => moderate(db, p.id, 'rejected', ''), (e: any) => e.status === 400);
  await moderate(db, p.id, 'rejected', 'Please describe the role in more detail');
  assert.equal((raw.prepare(`SELECT COUNT(*) c FROM notifications WHERE user_id=? AND type='casting_rejected'`).get(b) as any).c, 1);
});

test('artist page and weekly chart SQL: only approved artists, only last 7 days, ranked by plays', () => {
  const a = user(true), other = user(); const mk = (o: string, t: string) => { const id = crypto.randomUUID(); raw.prepare(`INSERT INTO tracks (id,owner_id,title,artist_name,genre,audio_key,audio_mime,audio_bytes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, o, t, 'X', 'Pop', 'k', 'audio/mpeg', 1, now(), now()); return id; };
  const t1 = mk(a, 'Hit'), t2 = mk(a, 'Other'), t3 = mk(other, 'Not artist');
  const play = (t: string, daysAgo: number) => raw.prepare(`INSERT INTO track_plays (id,track_id,user_id,ip_hash,created_at) VALUES (?,?,?,?,?)`).run(crypto.randomUUID(), t, null, 'x', new Date(Date.now() - daysAgo * 86400_000).toISOString());
  for (let i = 0; i < 3; i++) play(t1, 1); play(t2, 2); play(t2, 30); play(t3, 1);
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
  const songs = raw.prepare(`SELECT t.id, COUNT(p.id) AS week_plays FROM track_plays p JOIN tracks t ON t.id=p.track_id JOIN users u ON u.id=t.owner_id WHERE p.created_at>? AND t.status='live' GROUP BY t.id ORDER BY week_plays DESC`).all(weekAgo) as any[];
  assert.equal(songs[0].id, t1); assert.equal(songs[0].week_plays, 3); assert.equal(songs.find((s) => s.id === t2).week_plays, 1);
  const artists = raw.prepare(`SELECT u.id, COUNT(p.id) AS week_plays FROM track_plays p JOIN tracks t ON t.id=p.track_id JOIN users u ON u.id=t.owner_id WHERE p.created_at>? AND t.status='live' AND u.artist_status='approved' GROUP BY u.id ORDER BY week_plays DESC LIMIT 10`).all(weekAgo) as any[];
  assert.ok(artists.some((x) => x.id === a) && !artists.some((x) => x.id === other));
  const found = raw.prepare(`SELECT id FROM users WHERE id LIKE ?1 AND artist_status='approved' AND status='active' LIMIT 1`).get(artistPrefix(artistKey('Z', a))! + '%') as any; assert.equal(found.id, a);
  assert.equal(raw.prepare(`SELECT id FROM users WHERE id LIKE ?1 AND artist_status='approved' LIMIT 1`).get(artistPrefix(artistKey('Z', other))! + '%'), undefined);
});
