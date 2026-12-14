/**
 * Authorised download sources. Only places that publish files for public sharing, through their own public APIs:
 *   - Internet Archive items that carry a Creative Commons / public-domain mark
 *   - Wikimedia Commons files (free-licensed by rule)
 * YouTube videos are NOT here: they are watched with YouTube's official player and never extracted or downloaded.
 * Files are streamed through our Worker from exact, allow-listed hosts only (no open proxy).
 */
import { parseYouTubeLink } from './youtube';

export type SourceKind = 'archive' | 'commons';
export interface DownloadFile { name: string; format: string; ext: string; size: number | null; height: number | null; kind: 'video' | 'audio' }
export interface Authorised { source: SourceKind; id: string; title: string; creator: string | null; license: string; licenseUrl: string | null; pageUrl: string; thumb: string | null; files: DownloadFile[] }
export type Resolved =
  | { kind: 'youtube'; videoId: string }
  | { kind: 'youtube-channel'; channelId: string }
  | { kind: 'authorised'; source: SourceKind; id: string }
  | { kind: 'unsupported'; message: string };

export const MAX_FILE_BYTES = 1_000_000_000;       // 1 GB
export const UA = 'ViralBoostVideo/1.0 (+https://viral-boost.shop)';
const ARCHIVE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

export function allowedHost(source: SourceKind, u: URL): boolean {
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  const h = u.hostname.toLowerCase();
  return source === 'archive' ? h === 'archive.org' || h.endsWith('.archive.org') : h === 'upload.wikimedia.org';
}

/** Work out what a pasted link is. Never fetches anything. */
export function classifyLink(raw: string): Resolved {
  const text = (raw ?? '').trim().slice(0, 500);
  if (!text) return { kind: 'unsupported', message: 'Paste a link first.' };
  const yt = parseYouTubeLink(text);
  if (yt?.videoId) return { kind: 'youtube', videoId: yt.videoId };
  if (yt?.channelId) return { kind: 'youtube-channel', channelId: yt.channelId };
  let u: URL; try { u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return { kind: 'unsupported', message: 'That does not look like a link.' }; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'archive.org') {
    const m = /^\/(?:details|download|embed|metadata)\/([^/?#]+)/.exec(u.pathname);
    const id = m ? decodeURIComponent(m[1]) : '';
    if (ARCHIVE_ID.test(id)) return { kind: 'authorised', source: 'archive', id };
  }
  if (host === 'commons.wikimedia.org') {
    const m = /^\/wiki\/(File:[^?#]+)/i.exec(u.pathname);
    if (m) { const t = safeTitle(decodeURIComponent(m[1])); if (t) return { kind: 'authorised', source: 'commons', id: t }; }
  }
  if (host === 'upload.wikimedia.org' && u.pathname.startsWith('/wikipedia/commons/')) {
    const last = decodeURIComponent(u.pathname.split('/').pop() ?? ''); const t = safeTitle(`File:${last}`);
    if (t) return { kind: 'authorised', source: 'commons', id: t };
  }
  if (host.includes('youtube') || host.includes('youtu.be')) return { kind: 'unsupported', message: 'That YouTube link is not a video or channel page we can open.' };
  return { kind: 'unsupported', message: 'That site is not supported. Downloads are only offered from Internet Archive and Wikimedia Commons items that are free to share.' };
}
const safeTitle = (t: string): string | null => { const s = t.replace(/_/g, ' ').trim(); return /^File:[^|<>{}[\]#]{1,200}$/.test(s) ? s : null; };

const ARCHIVE_FORMATS: [RegExp, string, string, 'video' | 'audio'][] = [
  [/^(mpeg4|h\.264( hd)?|512kb mpeg4)$/i, 'MP4', 'mp4', 'video'], [/^ogg video$/i, 'OGV', 'ogv', 'video'], [/^webm$/i, 'WEBM', 'webm', 'video'],
  [/^(vbr mp3|mp3|128kbps mp3|64kbps mp3|192kbps mp3|256kbps mp3)$/i, 'MP3', 'mp3', 'audio'], [/^ogg vorbis$/i, 'OGG', 'ogg', 'audio'],
];

/** Free to share? Creative Commons or an explicit public-domain mark. "No known copyright" text alone is not enough. */
export function archiveLicence(meta: any): { ok: boolean; label: string; url: string | null } {
  const url = typeof meta?.licenseurl === 'string' ? meta.licenseurl : null;
  if (url && /^https?:\/\/creativecommons\.org\/(publicdomain|licenses)\//i.test(url)) {
    const pd = /publicdomain/i.test(url); const m = /licenses\/([a-z-]+)\/([\d.]+)/i.exec(url);
    return { ok: true, label: pd ? 'Public domain (CC0 / mark)' : m ? `CC ${m[1].toUpperCase()} ${m[2]}` : 'Creative Commons', url };
  }
  if (String(meta?.['possible-copyright-status'] ?? '').toUpperCase() === 'NOT_IN_COPYRIGHT') return { ok: true, label: 'Public domain (not in copyright)', url };
  return { ok: false, label: '', url };
}

export function archiveFiles(files: any[]): DownloadFile[] {
  const out: DownloadFile[] = [];
  for (const f of files ?? []) {
    const name = String(f?.name ?? ''); if (!name || name.startsWith('/') || name.includes('..') || String(f?.private) === 'true') continue;
    const rule = ARCHIVE_FORMATS.find(([re]) => re.test(String(f.format ?? ''))); if (!rule) continue;
    if (!name.toLowerCase().endsWith('.' + rule[2])) continue;
    const size = Number(f.size); const h = Number(f.height);
    if (Number.isFinite(size) && size > MAX_FILE_BYTES) continue;
    out.push({ name, format: rule[1], ext: rule[2], size: Number.isFinite(size) && size > 0 ? size : null, height: Number.isFinite(h) && h > 0 ? h : null, kind: rule[3] });
  }
  return out.sort((a, b) => (b.height ?? 0) - (a.height ?? 0) || (b.size ?? 0) - (a.size ?? 0)).slice(0, 12);
}

async function getJson(url: string): Promise<any | null> {
  const key = new Request(url); const cache: Cache | undefined = (globalThis as any).caches?.default;
  const hit = cache ? await cache.match(key) : undefined; if (hit) return hit.json();
  let res: Response; try { res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } }); } catch { return null; }
  if (!res.ok) return null;
  const json = await res.json().catch(() => null);
  if (json && cache) await cache.put(key, new Response(JSON.stringify(json), { headers: { 'Cache-Control': 'public, max-age=3600', 'Content-Type': 'application/json' } }));
  return json;
}
const text = (v: unknown): string => (Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '')).replace(/<[^>]*>/g, '').trim();

export type Lookup = { item: Authorised } | { refused: string } | null;

export async function lookupAuthorised(source: SourceKind, id: string): Promise<Lookup> {
  if (source === 'archive') {
    if (!ARCHIVE_ID.test(id)) return null;
    const j = await getJson(`https://archive.org/metadata/${encodeURIComponent(id)}`); if (!j?.metadata) return null;
    const m = j.metadata;
    if (!['movies', 'audio'].includes(String(m.mediatype))) return { refused: 'This item is not a video or audio item.' };
    if (String(m['access-restricted-item']) === 'true') return { refused: 'This item is restricted and cannot be downloaded here.' };
    const lic = archiveLicence(m);
    if (!lic.ok) return { refused: 'The uploader has not marked this item as free to share, so we do not offer a download. You can still open it on archive.org.' };
    const files = archiveFiles(j.files);
    if (!files.length) return { refused: 'No MP4 or MP3 file is available for this item.' };
    return { item: { source, id, title: text(m.title) || id, creator: text(m.creator) || null, license: lic.label, licenseUrl: lic.url, pageUrl: `https://archive.org/details/${encodeURIComponent(id)}`, thumb: `https://archive.org/services/img/${encodeURIComponent(id)}`, files } };
  }
  const t = safeTitle(id); if (!t) return null;
  const j = await getJson(`https://commons.wikimedia.org/w/api.php?action=query&format=json&redirects=1&titles=${encodeURIComponent(t)}&prop=imageinfo&iiprop=url%7Csize%7Cmime%7Cmediatype%7Cextmetadata&iiextmetadatafilter=LicenseShortName%7CLicenseUrl%7CArtist%7CObjectName`);
  const page: any = j?.query?.pages ? Object.values(j.query.pages)[0] : null; const info = page?.imageinfo?.[0];
  if (!info) return null;
  const mime = String(info.mime ?? ''); const map: Record<string, [string, string, 'video' | 'audio']> = { 'video/webm': ['WEBM', 'webm', 'video'], 'video/ogg': ['OGV', 'ogv', 'video'], 'video/mp4': ['MP4', 'mp4', 'video'], 'audio/ogg': ['OGG', 'ogg', 'audio'], 'application/ogg': ['OGG', 'ogg', 'audio'], 'audio/mpeg': ['MP3', 'mp3', 'audio'], 'audio/flac': ['FLAC', 'flac', 'audio'], 'audio/wav': ['WAV', 'wav', 'audio'] };
  const f = map[mime]; if (!f) return { refused: 'This file is not a video or audio file.' };
  let fu: URL; try { fu = new URL(info.url); } catch { return null; }
  if (!allowedHost('commons', fu)) return null;
  const ext = info.extmetadata ?? {}; const size = Number(info.size); if (size > MAX_FILE_BYTES) return { refused: 'This file is too large to download here.' };
  const base = String(page.title ?? t).replace(/^File:/, '');
  return { item: { source, id: t, title: text(ext.ObjectName?.value) || base.replace(/\.[^.]+$/, ''), creator: text(ext.Artist?.value) || null, license: text(ext.LicenseShortName?.value) || 'Free licence (see Commons page)', licenseUrl: text(ext.LicenseUrl?.value) || null,
    pageUrl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(page.title ?? t).replace(/ /g, '_'))}`, thumb: null,
    files: [{ name: base, format: f[0], ext: f[1], size: Number.isFinite(size) ? size : null, height: Number(info.height) || null, kind: f[2] }] } };
}

/** Where the bytes live. Built only from a file name that the source itself listed. */
export function fileUrl(item: Authorised, file: DownloadFile): URL {
  return item.source === 'archive'
    ? new URL(`https://archive.org/download/${encodeURIComponent(item.id)}/${file.name.split('/').map(encodeURIComponent).join('/')}`)
    : new URL(`https://upload.wikimedia.org/wikipedia/commons/${commonsPath(file.name)}`);
}
/** Commons stores a file under md5(name)[0]/md5(name)[0..2]/name. */
function commonsPath(name: string): string { const n = name.replace(/ /g, '_'); const h = md5(n); return `${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(n)}`; }

/** Open the file and stream it. Redirects are followed by hand so every hop is checked against the allow-list. */
export async function openFile(item: Authorised, file: DownloadFile, range: string | null): Promise<Response> {
  let url = fileUrl(item, file);
  for (let hop = 0; hop < 4; hop++) {
    if (!allowedHost(item.source, url)) return new Response('Blocked', { status: 502 });
    const res = await fetch(url.toString(), { redirect: 'manual', headers: { 'User-Agent': UA, ...(range && /^bytes=\d*-\d*$/.test(range) ? { Range: range } : {}) } });
    if (res.status >= 300 && res.status < 400) { const loc = res.headers.get('Location'); if (!loc) return new Response('Bad redirect', { status: 502 }); try { url = new URL(loc, url); } catch { return new Response('Bad redirect', { status: 502 }); } continue; }
    return res;
  }
  return new Response('Too many redirects', { status: 502 });
}

export const downloadName = (item: Authorised, file: DownloadFile): string => {
  const base = item.title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'download';
  return `${base}${file.height ? `-${file.height}p` : ''}.${file.ext}`;
};

// ─── tiny MD5 (Commons file paths are md5-based; Workers' crypto.subtle has md5 but only async, and this keeps fileUrl() pure and testable) ───
function md5(str: string): string {
  const bytes = new TextEncoder().encode(str); const n = bytes.length; const words: number[] = [];
  for (let i = 0; i < n; i++) words[i >> 2] = (words[i >> 2] ?? 0) | (bytes[i] << ((i % 4) * 8));
  words[n >> 2] = (words[n >> 2] ?? 0) | (0x80 << ((n % 4) * 8));
  const len = (((n + 8) >> 6) + 1) * 16; for (let i = 0; i < len; i++) words[i] = words[i] ?? 0;
  words[len - 2] = n * 8;
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let o = 0; o < len; o += 16) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number, g: number;
      if (i < 16) { F = (B & C) | (~B & D); g = i; } else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; } else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; } else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + words[o + g]) | 0; A = D; D = C; C = B;
      const s = S[(i >> 4) * 4 + (i % 4)]; B = (B + ((F << s) | (F >>> (32 - s)))) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  const hex = (x: number) => Array.from({ length: 4 }, (_, i) => ((x >>> (i * 8)) & 255).toString(16).padStart(2, '0')).join('');
  return hex(a0) + hex(b0) + hex(c0) + hex(d0);
}
export const _md5 = md5;
