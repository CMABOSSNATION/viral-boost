import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { BLink } from './BLink';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { useMe } from '../lib/auth';
import { useLike, usePlaylists } from '../lib/library';
import { usePlayer, type Track } from '../lib/player';
import { input } from '../lib/ui';
import { Cover } from './PlayerBar';
import { GiftSheet } from './GiftSheet';
import { ShareButton } from './ShareButton';
import { Cross, Download, Flag, Gift, Heart, HeartFill, Plus, Queue, Users } from './Icons';

const row = 'flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-[15px] font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-white/5';

/** Everything you can do with one song, in a sheet: like, playlist, queue, share, download, gift the artist, report. */
export function TrackMenu({ t, onClose }: { t: Track; onClose: () => void }) {
  const me = useMe().data; const nav = useNavigate(); const qc = useQueryClient(); const { current, playNext, addToQueue } = usePlayer();
  const { liked, toggle } = useLike(t.id); const lists = usePlaylists();
  const [view, setView] = useState<'menu' | 'lists'>('menu'); const [name, setName] = useState(''); const [note, setNote] = useState(''); const [gifting, setGifting] = useState(false);
  const needLogin = () => nav('/login');
  const addTo = async (id: string, label: string) => {
    try { const r = await api<{ added: boolean }>(`/library/playlists/${id}/tracks`, { method: 'POST', body: { trackId: t.id } }); setNote(r.added ? `Added to ${label}` : `Already in ${label}`); void qc.invalidateQueries({ queryKey: ['playlists'] }); void qc.invalidateQueries({ queryKey: ['playlist', id] }); setView('menu'); }
    catch (e) { setNote(e instanceof ApiError ? e.message : 'Could not add the song'); }
  };
  const create = async () => {
    if (!name.trim()) return;
    try { const p = await api<{ id: string; name: string }>('/library/playlists', { method: 'POST', body: { name: name.trim() } }); setName(''); await addTo(p.id, p.name); }
    catch (e) { setNote(e instanceof ApiError ? e.message : 'Could not create the playlist'); }
  };
  const report = async () => {
    if (!me) { needLogin(); return; }
    if (!window.confirm('Report this song as copied, offensive or not allowed?')) return;
    try { await api(`/music/${t.id}/report`, { method: 'POST', body: {} }); setNote('Thanks, we will review it.'); } catch (e) { setNote(e instanceof ApiError ? e.message : 'Could not report'); }
  };
  return createPortal(
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`Options for ${t.title}`}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-md overflow-y-auto rounded-t-2xl bg-white p-3 pb-[calc(1rem+env(safe-area-inset-bottom))] dark:bg-ink-800">
        <div className="flex items-center gap-3 px-2 pb-2">
          <Cover src={t.cover} size={48} /><div className="min-w-0 flex-1"><p className="truncate font-bold">{t.title}</p><p className="truncate text-sm text-slate-500">{t.artist}</p></div>
          <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-lg text-slate-500"><Cross /></button>
        </div>
        {note && <p role="status" className="mx-2 mb-1 rounded-lg bg-slate-100 px-3 py-2 text-sm dark:bg-white/10">{note}</p>}
        {view === 'menu' ? (
          <div className="grid">
            <button className={row} onClick={() => { void toggle(); onClose(); }}>{liked ? <HeartFill className="text-rose-600" /> : <Heart />}{liked ? 'Remove from liked songs' : 'Like this song'}</button>
            <button className={row} onClick={() => (me ? setView('lists') : needLogin())}><Plus />Add to a playlist</button>
            {current && <button className={row} onClick={() => { playNext(t); setNote('It will play next'); }}><Queue />Play next</button>}
            <button className={row} onClick={() => { addToQueue(t); setNote(current ? 'Added to the queue' : 'Playing'); }}><Queue />{current ? 'Add to queue' : 'Play'}</button>
            {t.artistKey && <BLink to={`/artist/${t.artistKey}`} onClick={onClose} className={row}><Users />Go to the artist</BLink>}
            <ShareButton path={`/song/${t.id}`} title={`${t.title} by ${t.artist}`} text="Listen free on VIRAL BOOST" className={row} />
            <a className={row} href={t.download ?? `/api/music/${t.id}/download`} download><Download />Download free</a>
            {!t.external && me?.username !== t.owner && <button className={row} onClick={() => setGifting(true)}><Gift />Gift the artist</button>}
            {!t.external && <button className={row} onClick={report}><Flag />Report this song</button>}
          </div>
        ) : (
          <div className="px-1">
            <button className="mb-2 px-2 text-sm font-semibold text-brand-700 dark:text-brand-400" onClick={() => setView('menu')}>Back</button>
            <form className="mb-2 flex gap-2 px-2" onSubmit={(e) => { e.preventDefault(); void create(); }}>
              <input className={input} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="New playlist name" aria-label="New playlist name" /><button className="btn-primary shrink-0 !px-4 !py-2.5">Create</button>
            </form>
            {lists.isLoading ? <p className="px-3 text-sm text-slate-500">Loading…</p> : (lists.data?.playlists ?? []).length === 0 ? <p className="px-3 text-sm text-slate-500">You have no playlists yet. Name one above.</p> : (
              <ul>{lists.data!.playlists.map((p) => <li key={p.id}><button className={row} onClick={() => void addTo(p.id, p.name)}><span className="min-w-0 flex-1 truncate">{p.name}</span><span className="text-xs text-slate-500">{p.count} songs</span></button></li>)}</ul>)}
          </div>
        )}
      </div>
      {gifting && <GiftSheet t={t} onClose={() => setGifting(false)} />}
    </div>,
    document.body,
  );
}
