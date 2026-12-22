import { BLink } from './BLink';
import { Cover } from './PlayerBar';
import { KIND_LABEL, type AlbumBrief } from '../lib/library';

/** One album as a square card: cover, title, and who made it. */
export function AlbumCard({ a, showArtist = true }: { a: AlbumBrief; showArtist?: boolean }) {
  return (
    <BLink to={`/album/${a.id}`} className="block w-36 shrink-0" aria-label={`${a.title}, ${KIND_LABEL[a.kind]}${a.artist ? ` by ${a.artist}` : ''}`}>
      <Cover src={a.cover} size={144} />
      <span className="mt-1.5 block truncate text-sm font-bold">{a.title}</span>
      <span className="block truncate text-xs text-slate-500">{showArtist && a.artist ? `${a.artist} · ` : ''}{KIND_LABEL[a.kind]}{a.year ? ` · ${a.year}` : ''}</span>
    </BLink>
  );
}

/** A row of album cards that scrolls sideways. */
export function AlbumShelf({ title, albums, showArtist = true }: { title: string; albums: AlbumBrief[]; showArtist?: boolean }) {
  if (!albums.length) return null;
  return (
    <section aria-label={title}>
      <h2 className="mb-2 text-lg font-bold">{title}</h2>
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1">{albums.map((a) => <AlbumCard key={a.id} a={a} showArtist={showArtist} />)}</div>
    </section>
  );
}
