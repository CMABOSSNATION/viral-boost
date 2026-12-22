import { ArtistStats } from '../components/ArtistStats';
import { AlbumManager } from '../components/AlbumManager';
import type { AlbumBrief } from '../lib/library';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { useMe } from '../lib/auth';
import { compressImage } from '../lib/image';
import { fmtCount, type Track } from '../lib/player';
import { btn, btn2, card, input, ugx, when } from '../lib/ui';
import { Badge, Field, PageTitle, Section } from '../components/Ui';
import { Cover } from '../components/PlayerBar';

const GENRES = ['Afrobeat', 'Gospel', 'Hip hop', 'R&B', 'Dancehall', 'Reggae', 'Pop', 'Kadongo Kamu', 'Bongo Flava', 'Amapiano', 'Traditional', 'Other'];

interface ArtistMe { status: 'pending' | 'approved' | 'rejected' | null; name: string | null; bio: string | null; link: string | null; giftsCount: number; giftsTotal: number; gifts: { amount: number; message: string | null; createdAt: string; track: string; from: string }[] }

/** Anyone can listen; uploading is for approved artists, so people apply first and the admin approves. */
function ArtistApply({ data, onDone }: { data: ArtistMe; onDone: () => void }) {
  const [f, setF] = useState({ name: data.name ?? '', bio: data.bio ?? '', link: data.link ?? '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async () => {
    setErr(''); setBusy(true);
    try { await api('/music/artist/apply', { method: 'POST', body: { name: f.name, bio: f.bio, link: f.link } }); onDone(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4 px-4">
      <PageTitle title="Become an artist" sub="Only approved artists can upload music" action={<Link to="/music" className={`${btn2} !px-4 !py-2.5`}>Browse</Link>} />
      {data.status === 'pending' ? (
        <div className={`${card} space-y-2`}><p className="font-display font-bold">Your application is being reviewed</p><p className="text-sm text-slate-500">We will notify you as soon as you are approved. After that you can upload songs and receive gifts from fans.</p></div>
      ) : (<>
        {data.status === 'rejected' && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">Your last application was not approved. You can update your details and apply again.</p>}
        <Section title="Tell us about you" desc="We check each application so the music section stays genuine.">
          <Field label="Artist or stage name"><input className={input} value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="About your music" hint={`${f.bio.length}/300`}><textarea className={input} rows={3} maxLength={300} placeholder="Genre, where you perform, what you have released" value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></Field>
          <Field label="A link to your music or website (optional)" hint="Spotify, Audiomack, your website..."><input className={input} type="url" inputMode="url" placeholder="https://" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} /></Field>
        </Section>
        {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
        <button className={`${btn} w-full !py-3.5`} disabled={busy || f.name.trim().length < 2 || f.bio.trim().length < 10} onClick={submit}>{busy ? 'Sending…' : 'Apply to be an artist'}</button>
      </>)}
    </div>
  );
}

export default function MusicStudio() {
  const me = useMe().data; const qc = useQueryClient();
  const art = useQuery({ queryKey: ['artist-me'], queryFn: () => api<ArtistMe>('/music/artist/me') });
  const mine = useQuery({ queryKey: ['music-mine'], queryFn: () => api<{ tracks: Track[] }>('/music/mine') });
  const myAlbums = useQuery({ queryKey: ['my-albums'], queryFn: () => api<{ albums: AlbumBrief[] }>('/albums/mine') });
  const [albumId, setAlbumId] = useState('');
  const [f, setF] = useState({ title: '', artist: '', genre: 'Afrobeat', rights: false });
  const [audio, setAudio] = useState<File | null>(null); const [cover, setCover] = useState<File | null>(null); const [duration, setDuration] = useState('');
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);
  const artist = f.artist || art.data?.name || me?.username || '';

  const pickAudio = (file: File | null) => {
    setAudio(file); setDuration('');
    if (!file) return;
    const a = new Audio(); const url = URL.createObjectURL(file);
    a.preload = 'metadata'; a.src = url;
    a.onloadedmetadata = () => { if (Number.isFinite(a.duration)) setDuration(String(Math.round(a.duration))); URL.revokeObjectURL(url); };
    a.onerror = () => URL.revokeObjectURL(url);
    if (!f.title) setF((p) => ({ ...p, title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80) }));
  };

  const upload = async () => {
    setErr(''); setOk('');
    if (!audio) return setErr('Choose the audio file first.');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', audio); if (cover) fd.append('cover', cover);
      fd.append('title', f.title); fd.append('artist', artist); fd.append('genre', f.genre); fd.append('rights', String(f.rights)); if (duration) fd.append('duration', duration); if (albumId) fd.append('albumId', albumId);
      const res = await fetch('/api/music', { method: 'POST', body: fd, credentials: 'same-origin' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return setErr(d.error ?? 'Upload failed. Please try again.');
      setOk('Your song is live!'); setAudio(null); setCover(null); setDuration(''); setF({ title: '', artist: '', genre: f.genre, rights: false });
      qc.invalidateQueries({ queryKey: ['music-mine'] }); qc.invalidateQueries({ queryKey: ['music-home'] }); qc.invalidateQueries({ queryKey: ['my-albums'] }); if (albumId) qc.invalidateQueries({ queryKey: ['album', albumId] });
    } catch { setErr('Network error. Check your connection and try again.'); } finally { setBusy(false); }
  };
  const remove = async (t: Track) => {
    if (!window.confirm(`Delete "${t.title}"? This cannot be undone.`)) return;
    try { await api(`/music/${t.id}`, { method: 'DELETE' }); qc.invalidateQueries({ queryKey: ['music-mine'] }); qc.invalidateQueries({ queryKey: ['music-home'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not delete'); }
  };

  if (art.isLoading) return <p className="px-4 text-sm text-slate-500">Loading…</p>;
  if (art.data && art.data.status !== 'approved') return <ArtistApply data={art.data} onDone={() => qc.invalidateQueries({ queryKey: ['artist-me'] })} />;
  return (
    <div className="space-y-4 px-4">
      <PageTitle title="Upload music" sub="Share your song. Anyone can stream and download it free, and fans can gift you money." action={<Link to="/music" className={`${btn2} !px-4 !py-2.5`}>Browse</Link>} />
      {art.data?.status === 'approved' && <ArtistStats />}
      {art.data && art.data.giftsCount > 0 && (
        <section className={card}>
          <h2 className="font-display text-base font-bold">Gifts from fans</h2>
          <p className="mt-0.5 text-sm text-slate-500">{art.data.giftsCount} gifts, {ugx(art.data.giftsTotal)} received (already in your wallet)</p>
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-white/10">{art.data.gifts.slice(0, 5).map((g, i) => <li key={i} className="py-2 text-sm"><b className="tabular-nums">{ugx(g.amount)}</b> from @{g.from} for “{g.track}”{g.message ? <span className="block text-xs text-slate-500">“{g.message}”</span> : null}<span className="block text-xs text-slate-400">{when(g.createdAt)}</span></li>)}</ul>
        </section>
      )}
      <AlbumManager />
      <Section title="Song details">
        <Field label="Audio file" hint="MP3, M4A or OGG, up to 15 MB"><input type="file" accept="audio/mpeg,audio/mp4,audio/ogg,.mp3,.m4a,.ogg" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-500/10 file:px-3 file:py-2 file:font-semibold file:text-brand-600 dark:file:text-brand-400" onChange={(e) => pickAudio(e.target.files?.[0] ?? null)} /></Field>
        <Field label="Cover art (optional)" hint="JPG, PNG or WEBP, up to 2 MB"><input type="file" accept="image/*" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-500/10 file:px-3 file:py-2 file:font-semibold file:text-brand-600 dark:file:text-brand-400" onChange={async (e) => { const x = e.target.files?.[0]; setCover(x ? await compressImage(x, 800) : null); }} /></Field>
        <Field label="Song title"><input className={input} value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Artist name"><input className={input} value={artist} maxLength={60} onChange={(e) => setF({ ...f, artist: e.target.value })} /></Field>
        {(myAlbums.data?.albums.length ?? 0) > 0 && <Field label="Album (optional)"><select className={input} value={albumId} onChange={(e) => setAlbumId(e.target.value)}><option value="">Single (no album)</option>{myAlbums.data!.albums.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select></Field>}
        <Field label="Genre"><select className={input} value={f.genre} onChange={(e) => setF({ ...f, genre: e.target.value })}>{GENRES.map((g) => <option key={g}>{g}</option>)}</select></Field>
        <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={f.rights} onChange={(e) => setF({ ...f, rights: e.target.checked })} />
          <span>I own this song or have permission to share it, and I understand anyone can stream and download it for free.</span></label>
      </Section>
      {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" role="status">{ok}</p>}
      <button className={`${btn} w-full !py-3.5`} disabled={busy || !f.rights || !audio} onClick={upload}>{busy ? 'Uploading…' : 'Upload song'}</button>

      <section>
        <h2 className="mb-2 px-1 font-display text-base font-bold">Your songs</h2>
        {mine.data && mine.data.tracks.length === 0 && <p className="px-1 text-sm text-slate-500">Nothing uploaded yet.</p>}
        <ul className="space-y-2">
          {mine.data?.tracks.map((t) => (
            <li key={t.id} className={`${card} flex items-center gap-3`}>
              <Cover src={t.cover} size={48} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{t.title}</p>
                <p className="text-xs text-slate-500">{fmtCount(t.plays)} plays · {fmtCount(t.downloads)} downloads</p>
                {t.status === 'hidden' && <p className="mt-0.5"><Badge status="paused">Hidden after reports. Under review</Badge></p>}
              </div>
              <button onClick={() => remove(t)} className="shrink-0 text-sm font-semibold text-rose-600 hover:underline dark:text-rose-400">Delete</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
