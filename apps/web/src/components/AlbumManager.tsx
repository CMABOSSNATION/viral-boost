import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { KIND_LABEL, type AlbumBrief } from '../lib/library';
import type { Track } from '../lib/player';
import { btn, btn2, card, input } from '../lib/ui';
import { Cover } from './PlayerBar';

const kinds: AlbumBrief['kind'][] = ['album', 'ep', 'single'];

/** The artist's albums: make one, choose its songs and their order, change the cover, delete it (the songs stay). */
export function AlbumManager() {
  const qc = useQueryClient();
  const albums = useQuery({ queryKey: ['my-albums'], queryFn: () => api<{ albums: AlbumBrief[] }>('/albums/mine') });
  const [title, setTitle] = useState(''); const [kind, setKind] = useState<AlbumBrief['kind']>('album'); const [year, setYear] = useState(''); const [cover, setCover] = useState<File | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [open, setOpen] = useState<string | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['my-albums'] }); void qc.invalidateQueries({ queryKey: ['music-mine'] }); void qc.invalidateQueries({ queryKey: ['music-home'] }); };
  const create = async () => {
    setErr(''); setBusy(true);
    try {
      const fd = new FormData(); fd.append('title', title); fd.append('kind', kind); if (year) fd.append('year', year); if (cover) fd.append('cover', cover);
      const res = await fetch('/api/albums', { method: 'POST', body: fd, credentials: 'same-origin' }); const d = await res.json().catch(() => ({}));
      if (!res.ok) return setErr(d.error ?? 'Could not create the album');
      setTitle(''); setYear(''); setCover(null); setOpen(d.id); refresh();
    } catch { setErr('Network error. Check your connection.'); } finally { setBusy(false); }
  };
  return (
    <section className={`${card} space-y-3`} aria-labelledby="albums-h">
      <div><h2 id="albums-h" className="text-base font-bold">Albums</h2><p className="text-sm text-slate-600 dark:text-slate-300">Group your songs into an album, EP or single. Songs you already uploaded can be added.</p></div>
      <div className="grid gap-2">
        <input className={input} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Album title" aria-label="Album title" />
        <div className="flex gap-2">
          <select className={input} value={kind} onChange={(e) => setKind(e.target.value as AlbumBrief['kind'])} aria-label="Type">{kinds.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
          <input className={input} value={year} inputMode="numeric" maxLength={4} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} placeholder="Year" aria-label="Release year" />
        </div>
        <label className="text-sm"><span className="mb-1 block text-slate-600 dark:text-slate-300">Cover art (optional, JPG, PNG or WEBP, under 2 MB)</span><input type="file" accept="image/*" onChange={(e) => setCover(e.target.files?.[0] ?? null)} className="block w-full text-sm" /></label>
        <button className={btn} disabled={busy || title.trim().length < 2} onClick={() => void create()}>{busy ? 'Creating…' : 'Create album'}</button>
        {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
      </div>
      {albums.data && albums.data.albums.length > 0 && (
        <ul className="divide-y divide-slate-200 dark:divide-white/10">
          {albums.data.albums.map((a) => (
            <li key={a.id} className="py-3">
              <div className="flex items-center gap-3"><Cover src={a.cover} size={48} /><div className="min-w-0 flex-1"><p className="truncate font-bold">{a.title}</p><p className="text-xs text-slate-500">{KIND_LABEL[a.kind]}{a.year ? ` · ${a.year}` : ''} · {a.count ?? 0} songs</p></div>
                <Link to={`/album/${a.id}`} className="text-sm font-semibold underline">View</Link>
                <button className="text-sm font-semibold text-brand-700 dark:text-brand-400" onClick={() => setOpen(open === a.id ? null : a.id)}>{open === a.id ? 'Close' : 'Manage'}</button></div>
              {open === a.id && <AlbumEditor a={a} onChanged={refresh} onDeleted={() => { setOpen(null); refresh(); }} />}
            </li>))}
        </ul>)}
    </section>
  );
}

function AlbumEditor({ a, onChanged, onDeleted }: { a: AlbumBrief; onChanged: () => void; onDeleted: () => void }) {
  const mine = useQuery({ queryKey: ['music-mine'], queryFn: () => api<{ tracks: Track[] }>('/music/mine') });
  const cur = useQuery({ queryKey: ['album', a.id], queryFn: () => api<{ tracks: Track[] }>(`/albums/${a.id}`) });
  const [err, setErr] = useState('');
  const inAlbum = (cur.data?.tracks ?? []); const ids = inAlbum.map((t) => t.id);
  const free = (mine.data?.tracks ?? []).filter((t) => !ids.includes(t.id) && t.status !== 'removed' && !t.albumId);
  const save = async (next: string[]) => {
    setErr('');
    try { await api(`/albums/${a.id}/tracks`, { method: 'PUT', body: { trackIds: next } }); await cur.refetch(); onChanged(); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save'); }
  };
  const move = (i: number, d: number) => { const n = [...ids]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j]!, n[i]!]; void save(n); };
  const del = async () => { if (!window.confirm(`Delete the album "${a.title}"? Your songs stay and become singles.`)) return; try { await api(`/albums/${a.id}`, { method: 'DELETE', body: {} }); onDeleted(); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not delete'); } };
  const newCover = async (f: File | null) => {
    if (!f) return; setErr('');
    const fd = new FormData(); fd.append('cover', f);
    const res = await fetch(`/api/albums/${a.id}/cover`, { method: 'POST', body: fd, credentials: 'same-origin' }); const d = await res.json().catch(() => ({}));
    if (!res.ok) setErr(d.error ?? 'Could not change the cover'); else onChanged();
  };
  return (
    <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-white/5">
      <div><p className="mb-1 text-sm font-bold">Songs, in order</p>
        {inAlbum.length === 0 ? <p className="text-sm text-slate-600 dark:text-slate-300">No songs yet. Add some below.</p> : (
          <ol className="space-y-1">{inAlbum.map((t, i) => (
            <li key={t.id} className="flex items-center gap-2 text-sm"><span className="w-5 text-slate-500">{i + 1}</span><span className="min-w-0 flex-1 truncate">{t.title}</span>
              <button aria-label={`Move ${t.title} up`} disabled={i === 0} onClick={() => move(i, -1)} className="px-2 py-1 disabled:opacity-30">Up</button>
              <button aria-label={`Move ${t.title} down`} disabled={i === inAlbum.length - 1} onClick={() => move(i, 1)} className="px-2 py-1 disabled:opacity-30">Down</button>
              <button aria-label={`Remove ${t.title} from the album`} onClick={() => void save(ids.filter((x) => x !== t.id))} className="px-2 py-1 text-red-700">Remove</button></li>))}</ol>)}
      </div>
      {free.length > 0 && <label className="block text-sm"><span className="mb-1 block font-bold">Add a song you already uploaded</span>
        <select className={input} value="" onChange={(e) => { if (e.target.value) void save([...ids, e.target.value]); }}><option value="">Choose a song…</option>{free.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>}
      <p className="text-xs text-slate-600 dark:text-slate-300">To add a new song straight into this album, pick the album when you upload it below.</p>
      <label className="block text-sm"><span className="mb-1 block font-bold">Change the cover</span><input type="file" accept="image/*" onChange={(e) => void newCover(e.target.files?.[0] ?? null)} className="block w-full text-sm" /></label>
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
      <button className={`${btn2} !px-3 !py-2 text-sm text-red-700`} onClick={() => void del()}>Delete album</button>
    </div>
  );
}
