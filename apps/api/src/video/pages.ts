/** Server-rendered Video Hub pages: each URL gets its own title, description, canonical, Open Graph, structured data and real HTML content, plus the video sitemap. */
import { Hono } from 'hono';
import type { Env } from '../env';
import { escAttr, rewriteHead, type PageMeta } from '../lib/seo';
import { CATEGORIES, REGIONS, VideoError, categoryOf, channelIndexable, channelPath, channelUploads, cleanRegion, getChannels, isChannelId, isVideoId, titleSlug, videoIndexable, videoPath, type Channel, type Video } from './youtube';
import { buildWatch, cachedHome, categoryItems } from './routes';
import { rememberChannels, rememberVideos, sitemapChannels, sitemapVideos } from './store';

export const videoPages = new Hono<{ Bindings: Env }>();

const base = (c: { env: Env }) => (c.env.APP_URL ?? '').replace(/\/$/, '');
const shellOf = (c: { req: { url: string }; env: Env }) => c.env.ASSETS!.fetch(new Request(new URL('/', c.req.url)));
const clip = (s: string, n: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '\u2026' : t; };
const e = escAttr;
const fmt = (n: number) => n.toLocaleString('en-US');
export const isoSeconds = (s: number) => `PT${Math.floor(s / 3600)}H${Math.floor((s % 3600) / 60)}M${s % 60}S`;

type Crumb = { name: string; url: string };
export const crumbLd = (cr: Crumb[]) => ({ '@type': 'BreadcrumbList', itemListElement: cr.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, item: x.url })) });
const crumbHtml = (b: string, cr: Crumb[]) => `<nav aria-label="Breadcrumb"><ol>${cr.map((x) => `<li><a href="${e(x.url.replace(b, '') || '/')}">${e(x.name)}</a></li>`).join('')}</ol></nav>`;
const cards = (items: { id: string; title: string; channelTitle?: string; channel_title?: string; thumb: string }[]) =>
  `<ul>${items.map((v) => `<li><a href="${e(videoPath(v))}"><img src="${e(v.thumb)}" alt="" width="320" height="180" loading="lazy" /> ${e(v.title)}</a> <span>${e(v.channelTitle ?? v.channel_title ?? '')}</span></li>`).join('')}</ul>`;
const catLinks = () => `<nav aria-label="Video categories"><ul>${CATEGORIES.map((c) => `<li><a href="/video/${c.slug}">${e(c.label)}</a></li>`).join('')}</ul></nav>`;

function unavailable(c: any, path: string, title: string, status: number): Promise<Response> | Response {
  const b = base(c);
  return shellOf(c).then((shell: Response) => rewriteHead(shell, { title: `${title} | VIRAL BOOST`, description: 'This page is not available right now.', url: `${b}${path}`, image: `${b}/og-image.png`, ogType: 'website', noindex: true }, status));
}

// ── RSS feed (must be registered before /video/:seg) ──
const rfc822 = (iso: string) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toUTCString() : null; };
export function videoFeedXml(b: string, cat: { slug: string; title: string; description: string }, items: { id: string; title: string; channelTitle: string; publishedAt: string; thumb: string; views: number | null }[], now = new Date()): string {
  const self = `${b}/video/feed.xml${cat.slug === 'trending' ? '' : `?category=${cat.slug}`}`;
  const rows = items.slice(0, 30).map((v) => {
    const link = `${b}${videoPath(v)}`; const date = rfc822(v.publishedAt);
    const html = `<p><a href="${link}"><img src="${v.thumb}" alt="" width="480" height="360" /></a></p><p>By ${v.channelTitle}${v.views !== null ? ` \u00b7 ${fmt(v.views)} views on YouTube` : ''}</p>`;
    return `    <item>\n      <title>${x(v.title)}</title>\n      <link>${x(link)}</link>\n      <guid isPermaLink="true">${x(link)}</guid>${date ? `\n      <pubDate>${date}</pubDate>` : ''}\n      <dc:creator>${x(v.channelTitle)}</dc:creator>\n      <media:thumbnail url="${x(v.thumb)}" />\n      <description>${x(html)}</description>\n    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/">\n  <channel>\n    <title>${x(`VIRAL BOOST Video: ${cat.title}`)}</title>\n    <link>${x(`${b}/video/${cat.slug}`)}</link>\n    <description>${x(cat.description)} Video information from YouTube.</description>\n    <language>en</language>\n    <lastBuildDate>${now.toUTCString()}</lastBuildDate>\n    <atom:link href="${x(self)}" rel="self" type="application/rss+xml" />\n${rows.join('\n')}\n  </channel>\n</rss>\n`;
}
videoPages.get('/video/feed.xml', async (c) => {
  const cat = categoryOf(c.req.query('category') ?? 'trending') ?? CATEGORIES[0];
  try {
    const section = (await cachedHome(c.env)).sections.find((s) => s.slug === cat.slug);
    return new Response(videoFeedXml(base(c), cat, section?.videos ?? []), { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=900' } });
  } catch (err) { if (err instanceof VideoError) return new Response('The feed is resting. Please try again later.', { status: 503, headers: { 'Retry-After': '900', 'Cache-Control': 'no-store' } }); throw err; }
});

// ── /video : the hub ──
videoPages.get('/video', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const b = base(c);
  let body = `<h1>VIRAL BOOST Video</h1><p>Search YouTube, watch with the official player and discover what Uganda and Africa are watching: trending, music, entertainment, comedy, sports, technology, education and African videos.</p>${catLinks()}`;
  try { const h = await cachedHome(c.env); const t = h.sections[0]; if (t) body += `<h2>${e(t.label)}</h2>${cards(t.videos.slice(0, 8))}`; } catch { /* the page still has its own words */ }
  const m: PageMeta = {
    title: 'VIRAL BOOST Video: search, watch and discover videos', url: `${b}/video`, feedUrl: `${b}/video/feed.xml`, image: `${b}/og-image.png`, ogType: 'website', bodyHtml: body,
    description: 'Search YouTube, watch with the official player and discover trending, music, comedy, sports, technology and African videos. Uganda first, the whole world welcome.',
    jsonLd: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'VIRAL BOOST Video', url: `${b}/video`, potentialAction: { '@type': 'SearchAction', target: `${b}/video/search?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
  };
  return rewriteHead(await shellOf(c), m);
});

// ── /video/:seg : a category, the search page, the download tool, or a video id without its slug ──
videoPages.get('/video/:seg', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const seg = c.req.param('seg'); const b = base(c);
  if (seg === 'search') return rewriteHead(await shellOf(c), { title: 'Search videos | VIRAL BOOST Video', description: 'Search YouTube videos and channels from Uganda and around the world.', url: `${b}/video/search`, image: `${b}/og-image.png`, ogType: 'website', noindex: true });
  if (seg === 'download') return rewriteHead(await shellOf(c), { title: 'Paste a link | VIRAL BOOST Video', description: 'Paste a video link to watch it or to download files that are free to share.', url: `${b}/video/download`, image: `${b}/og-image.png`, ogType: 'website', noindex: true });
  const cat = categoryOf(seg);
  if (cat) {
    const path = `/video/${cat.slug}`; let r;
    try { r = await categoryItems(c.env, cat, cleanRegion(c.req.query('region')) ); } catch (err) { if (err instanceof VideoError) return unavailable(c, path, cat.h1, 503); throw err; }
    const crumbs: Crumb[] = [{ name: 'Home', url: `${b}/` }, { name: 'Video', url: `${b}/video` }, { name: cat.label, url: `${b}${path}` }];
    await Promise.resolve(rememberVideos(c.env.DB, r.items, cat.slug)).catch(() => {});
    const body = `${crumbHtml(b, crumbs)}<h1>${e(cat.h1)}</h1><p>${e(cat.intro)}</p><h2>${e(r.regionLabel)}</h2>${cards(r.items)}${catLinks()}`;
    return rewriteHead(await shellOf(c), {
      title: `${cat.title} | VIRAL BOOST`, description: cat.description, url: `${b}${path}`, ogType: 'website', bodyHtml: body,
      image: r.items[0]?.thumb ?? `${b}/og-image.png`, noindex: r.items.length < 8,                    // a nearly empty list is a thin page: keep it out of search
      jsonLd: { '@context': 'https://schema.org', '@graph': [crumbLd(crumbs), { '@type': 'CollectionPage', name: cat.h1, url: `${b}${path}`, description: cat.description }] },
    });
  }
  if (isVideoId(seg)) return watch(c, seg, null);
  return unavailable(c, `/video/${encodeURIComponent(seg).slice(0, 80)}`, 'Page not found', 404);
});

// ── /video/channel/:id and /video/:id/:slug ──
videoPages.get('/video/:seg/:slug', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const seg = c.req.param('seg'); const slug = c.req.param('slug');
  if (seg === 'channel') return channelPage(c, slug);
  if (isVideoId(seg)) return watch(c, seg, slug);
  return unavailable(c, `/video/${encodeURIComponent(seg).slice(0, 40)}`, 'Page not found', 404);
});

async function watch(c: any, id: string, slug: string | null): Promise<Response> {
  const b = base(c);
  let w; try { w = await buildWatch(c.env, id); } catch (err) { if (err instanceof VideoError) return unavailable(c, `/video/${id}`, 'Video not available', err.status === 404 ? 404 : 503); throw err; }
  const v = w.video; const path = videoPath(v);
  if (slug !== titleSlug(v.title)) return c.redirect(path, 301);                                       // one address per video
  await Promise.resolve(rememberVideos(c.env.DB, [v, ...w.related])).catch(() => {}); if (w.channel) await Promise.resolve(rememberChannels(c.env.DB, [w.channel])).catch(() => {});
  const cat = w.category ? categoryOf(w.category) : undefined;
  const crumbs: Crumb[] = [{ name: 'Home', url: `${b}/` }, { name: 'Video', url: `${b}/video` }, ...(cat ? [{ name: cat.label, url: `${b}/video/${cat.slug}` }] : []), { name: clip(v.title, 60), url: `${b}${path}` }];
  const indexable = videoIndexable(v);
  const desc = clip(`${v.title} by ${v.channelTitle}. ${v.description}`, 200);
  const body = `${crumbHtml(b, crumbs)}<article><h1>${e(v.title)}</h1><p>By <a href="${e(channelPath(v.channelId))}">${e(v.channelTitle)}</a>${v.publishedAt ? ` \u00b7 ${e(v.publishedAt.slice(0, 10))}` : ''}${v.views !== null ? ` \u00b7 ${fmt(v.views)} views on YouTube` : ''}</p><img src="${e(v.thumb)}" alt="${e(v.title)}" width="480" height="270" />${v.description.slice(0, 1500).split(/\n+/).map((t) => t.trim()).filter(Boolean).slice(0, 8).map((p) => `<p>${e(p)}</p>`).join('')}</article><h2>More videos</h2>${cards(w.related.slice(0, 8))}`;
  const ld: Record<string, unknown> = { '@type': 'VideoObject', name: v.title, description: clip(v.description || v.title, 500), thumbnailUrl: [v.thumb], uploadDate: v.publishedAt, embedUrl: `https://www.youtube.com/embed/${v.id}`, url: `${b}${path}`,
    ...(v.durationSec > 0 ? { duration: isoSeconds(v.durationSec) } : {}), ...(v.views !== null ? { interactionStatistic: { '@type': 'InteractionCounter', interactionType: { '@type': 'WatchAction' }, userInteractionCount: v.views } } : {}) };
  return rewriteHead(await shellOf(c), {
    title: `${clip(v.title, 70)} | VIRAL BOOST Video`, description: desc, url: `${b}${path}`, image: v.thumb, ogType: 'video.other', bodyHtml: body, noindex: !indexable,
    jsonLd: { '@context': 'https://schema.org', '@graph': [crumbLd(crumbs), ...(indexable ? [ld] : [])] },
  });
}

async function channelPage(c: any, id: string): Promise<Response> {
  const b = base(c);
  if (!isChannelId(id)) return unavailable(c, `/video/channel/${encodeURIComponent(id).slice(0, 40)}`, 'Channel not found', 404);
  let ch: Channel | undefined; let ups: Video[] = [];
  try { [ch] = await getChannels(c.env, [id]); if (ch) ups = (await channelUploads(c.env, id)).items; } catch (err) { if (err instanceof VideoError) return unavailable(c, channelPath(id), 'Channel not available', 503); throw err; }
  if (!ch) return unavailable(c, channelPath(id), 'Channel not found', 404);
  await Promise.resolve(rememberChannels(c.env.DB, [ch])).catch(() => {}); await Promise.resolve(rememberVideos(c.env.DB, ups)).catch(() => {});
  const crumbs: Crumb[] = [{ name: 'Home', url: `${b}/` }, { name: 'Video', url: `${b}/video` }, { name: ch.title, url: `${b}${channelPath(id)}` }];
  const body = `${crumbHtml(b, crumbs)}<h1>${e(ch.title)}</h1><p>${e(clip(ch.description, 600))}</p>${ch.subscribers !== null ? `<p>${fmt(ch.subscribers)} subscribers on YouTube</p>` : ''}<h2>Recent videos</h2>${cards(ups.slice(0, 12))}`;
  return rewriteHead(await shellOf(c), {
    title: `${clip(ch.title, 60)}: videos and channel info | VIRAL BOOST Video`, description: clip(`${ch.title} on YouTube. ${ch.description || 'Watch recent videos with the official player.'}`, 200), url: `${b}${channelPath(id)}`, image: ch.thumb || `${b}/og-image.png`, ogType: 'profile',
    bodyHtml: body, noindex: !channelIndexable(ch), jsonLd: { '@context': 'https://schema.org', '@graph': [crumbLd(crumbs)] },
  });
}

// ── video sitemap ──
const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
export function videoSitemapXml(b: string, vids: { id: string; title: string; description: string; thumb: string; published_at: string; duration_sec: number; views: number | null; first_seen_at: string }[], chans: { id: string; fetched_at: string }[]): string {
  const today = new Date().toISOString().slice(0, 10);
  const pages = ['/video', ...CATEGORIES.map((c) => `/video/${c.slug}`)].map((p) => `  <url><loc>${x(b + p)}</loc><lastmod>${today}</lastmod></url>`);
  const channels = chans.map((c) => `  <url><loc>${x(b + channelPath(c.id))}</loc><lastmod>${c.fetched_at.slice(0, 10)}</lastmod></url>`);
  const videos = vids.filter((v) => v.duration_sec >= 1 && v.duration_sec <= 28800 && v.thumb && v.description.trim()).map((v) => {
    const tags = [`<video:thumbnail_loc>${x(v.thumb)}</video:thumbnail_loc>`, `<video:title>${x(v.title.slice(0, 100))}</video:title>`, `<video:description>${x(v.description.replace(/\s+/g, ' ').trim().slice(0, 2000))}</video:description>`,
      `<video:player_loc>https://www.youtube.com/embed/${x(v.id)}</video:player_loc>`, `<video:duration>${v.duration_sec}</video:duration>`, ...(v.published_at ? [`<video:publication_date>${x(v.published_at)}</video:publication_date>`] : []), ...(v.views !== null ? [`<video:view_count>${v.views}</video:view_count>`] : [])];
    return `  <url><loc>${x(b + videoPath(v))}</loc><lastmod>${v.first_seen_at.slice(0, 10)}</lastmod><video:video>${tags.join('')}</video:video></url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n${[...pages, ...channels, ...videos].join('\n')}\n</urlset>\n`;
}
videoPages.get('/video-sitemap.xml', async (c) => {
  const [vids, chans] = await Promise.all([sitemapVideos(c.env.DB), sitemapChannels(c.env.DB)]);
  return new Response(videoSitemapXml(base(c), vids, chans), { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=900' } });
});
void REGIONS;
