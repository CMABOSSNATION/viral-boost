import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { useMe } from '../lib/auth';
import { compressImage } from '../lib/image';
import { fmtCount, type Track } from '../lib/player';
import { btn, btn2, card, input } from '../lib/ui';
import { Badge, Field, PageTitle, Section } from '../components/Ui';
import { Cover } from '../components/PlayerBar';

const GENRES = ['Afrobeat', 'Gospel', 'Hip hop', 'R&B', 'Dancehall', 'Reggae', 'Pop', 'Kadongo Kamu', 'Bongo Flava', 'Amapiano', 'Traditional', 'Other'];

export default function MusicStudio() {
  const me = useMe().data; const qc = useQueryClient();
  const mine = useQuery({ queryKey: ['music-mine'], queryFn: () => api<{ tracks: Track[] }>('/music/mine') });
  const [f, setF] = useState({ title: '', artist: '', genre: 'Afrobeat', rights: false });
  const [audio, setAudio] = useState<File | null>(null); const [cover, setCover] = useState<File | null>(null); const [duration, setDuration] = useState('');
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);
  const artist = f.artist || me?.username || '';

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
      fd.append('title', f.title); fd.append('artist', artist); fd.append('genre', f.genre); fd.append('rights', String(f.rights)); if (duration) fd.append('duration', duration);
      const res = await fetch('/api/music', { method: 'POST', body: fd, credentials: 'same-origin' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return setErr(d.error ?? 'Upload failed. Please try again.');
      setOk('Your song is live!'); setAudio(null); setCover(null); setDuration(''); setF({ title: '', artist: '', genre: f.genre, rights: false });
      qc.invalidateQueries({ queryKey: ['music-mine'] }); qc.invalidateQueries({ queryKey: ['music-home'] });
    } catch { setErr('Network error. Check your connection and try again.'); } finally { setBusy(false); }
  };
  const remove = async (t: Track) => {
    if (!window.confirm(`Delete "${t.title}"? This cannot be undone.`)) return;
    try { await api(`/music/${t.id}`, { method: 'DELETE' }); qc.invalidateQueries({ queryKey: ['music-mine'] }); qc.invalidateQueries({ queryKey: ['music-home'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not delete'); }
  };

  return (
    <div className="space-y-4 px-4">
      <PageTitle title="Upload music" sub="Share your song. Anyone can stream and download it free." action={<Link to="/music" className={`${btn2} !px-4 !py-2.5`}>Browse</Link>} />
      <Section title="Song details">
        <Field label="Audio file" hint="MP3, M4A or OGG, up to 15 MB"><input type="file" accept="audio/mpeg,audio/mp4,audio/ogg,.mp3,.m4a,.ogg" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-500/10 file:px-3 file:py-2 file:font-semibold file:text-brand-600 dark:file:text-brand-400" onChange={(e) => pickAudio(e.target.files?.[0] ?? null)} /></Field>
        <Field label="Cover art (optional)" hint="JPG, PNG or WEBP, up to 2 MB"><input type="file" accept="image/*" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-500/10 file:px-3 file:py-2 file:font-semibold file:text-brand-600 dark:file:text-brand-400" onChange={async (e) => { const x = e.target.files?.[0]; setCover(x ? await compressImage(x, 800) : null); }} /></Field>
        <Field label="Song title"><input className={input} value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Artist name"><input className={input} value={artist} maxLength={60} onChange={(e) => setF({ ...f, artist: e.target.value })} /></Field>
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
