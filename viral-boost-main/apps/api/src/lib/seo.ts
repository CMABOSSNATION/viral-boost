/** Search and share-preview data for the public song and item pages. Pure helpers plus one HTMLRewriter step used by the Worker. */

export interface PageMeta {
  title: string; description: string; url: string; image: string; ogType: string;
  jsonLd?: Record<string, unknown>; noindex?: boolean;
  /** Real page content for crawlers and link previews that do not run JavaScript; React replaces it once the app loads. */
  bodyHtml?: string;
  /** RSS/Atom feed to advertise to readers and crawlers. */
  feedUrl?: string;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
export const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** JSON for a <script type="application/ld+json"> block: "<" is escaped so the data can never close the script tag. */
export const jsonLdSafe = (o: unknown) => JSON.stringify(o).replace(/</g, '\\u003c');
const fmt = (n: number) => n.toLocaleString('en-US');

export function songMeta(base: string, t: { id: string; title: string; artist_name: string; genre: string; plays: number; downloads: number; duration_sec?: number | null; cover_key?: string | null; created_at: string }): PageMeta {
  const url = `${base}/song/${t.id}`;
  const image = t.cover_key ? `${base}/api/music/${t.id}/cover` : `${base}/og-image.png`;
  const description = clip(`Listen to "${t.title}" by ${t.artist_name} free on VIRAL BOOST. ${t.genre} · ${fmt(t.plays)} plays. Stream or download it, and gift the artist.`, 200);
  return {
    title: `${t.title} by ${t.artist_name} | VIRAL BOOST`, description, url, image, ogType: 'music.song',
    jsonLd: {
      '@context': 'https://schema.org', '@type': 'MusicRecording', name: t.title, url, image, genre: t.genre, datePublished: t.created_at.slice(0, 10),
      byArtist: { '@type': 'MusicGroup', name: t.artist_name },
      ...(t.duration_sec ? { duration: `PT${Math.floor(t.duration_sec / 60)}M${t.duration_sec % 60}S` } : {}),
      interactionStatistic: { '@type': 'InteractionCounter', interactionType: 'https://schema.org/ListenAction', userInteractionCount: t.plays },
      audio: { '@type': 'AudioObject', contentUrl: `${base}/api/music/${t.id}/audio`, encodingFormat: 'audio/mpeg' },
    },
  };
}

export function itemMeta(base: string, l: { id: string; title: string; description: string; price_ugx: number; location: string; category: string; condition: string; status: string; photos: number }): PageMeta {
  const url = `${base}/item/${l.id}`;
  const image = l.photos > 0 ? `${base}/api/market/${l.id}/photo/0` : `${base}/og-image.png`;
  const price = l.price_ugx >= 500 ? `UGX ${fmt(l.price_ugx)}` : 'Price on request';
  const description = clip(`${price} · ${l.location}. ${oneLine(l.description)}`, 200);
  return {
    title: `${l.title} (${price}) | VIRAL BOOST`, description, url, image, ogType: 'product',
    jsonLd: {
      '@context': 'https://schema.org', '@type': 'Product', name: l.title, description: clip(oneLine(l.description), 500), image, category: l.category,
      itemCondition: l.condition === 'new' ? 'https://schema.org/NewCondition' : l.condition === 'used' ? 'https://schema.org/UsedCondition' : undefined,
      offers: { '@type': 'Offer', url, priceCurrency: 'UGX', price: l.price_ugx, availability: l.status === 'active' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut' },
    },
  };
}

/** Put the page's own title, description, preview picture and structured data into the site's HTML shell. */
export function rewriteHead(shell: Response, m: PageMeta, status = 200): Response {
  const set = (value: string) => ({ element(e: any) { e.setAttribute('content', value); } });
  const extra =
    `<link rel="canonical" href="${escAttr(m.url)}" />` +
    `<meta property="og:url" content="${escAttr(m.url)}" />` +
    `<meta name="twitter:title" content="${escAttr(m.title)}" />` +
    `<meta name="twitter:description" content="${escAttr(m.description)}" />` +
    `<meta name="twitter:image" content="${escAttr(m.image)}" />` +
    (m.noindex ? '<meta name="robots" content="noindex" />' : '') +
    (m.feedUrl ? `<link rel="alternate" type="application/rss+xml" title="${escAttr(m.title)}" href="${escAttr(m.feedUrl)}" />` : '') +
    (m.jsonLd ? `<script type="application/ld+json">${jsonLdSafe(m.jsonLd)}</script>` : '');
  const out = new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(m.title); } })
    .on('meta[name="description"]', set(m.description))
    .on('meta[property="og:title"]', set(m.title))
    .on('meta[property="og:description"]', set(m.description))
    .on('meta[property="og:image"]', set(m.image))
    .on('meta[property="og:type"]', set(m.ogType))
    .on('link[rel="canonical"]', { element(e) { e.remove(); } })
    .on('meta[property="og:url"]', { element(e) { e.remove(); } })
    .on('meta[name="robots"]', { element(e) { e.remove(); } })
    .on('head', { element(e) { e.append(extra, { html: true }); } })
    .on('div#root', { element(e) { if (m.bodyHtml) e.append(`<div id="ssr-content">${m.bodyHtml}</div>`, { html: true }); } })
    .transform(shell);
  const headers = new Headers(out.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8'); headers.set('Cache-Control', status === 200 ? 'public, max-age=300' : 'no-store');
  headers.delete('Content-Length');
  return new Response(out.body, { status, headers });
}

/** Add the song and item URLs to the static sitemap (placed just before </urlset>). */
export function sitemapWith(xml: string, urls: { loc: string; lastmod?: string }[]): string {
  const add = urls.map((u) => `  <url><loc>${escAttr(u.loc)}</loc>${u.lastmod ? `<lastmod>${escAttr(u.lastmod)}</lastmod>` : ''}<priority>0.6</priority></url>`).join('\n');
  return xml.includes('</urlset>') ? xml.replace('</urlset>', `${add}\n</urlset>`) : xml;
}

export function artistMeta(base: string, a: { key: string; name: string; bio: string | null; songs: number; plays: number }): PageMeta {
  const url = `${base}/artist/${a.key}`;
  const description = clip(`${a.name}${a.bio ? `: ${oneLine(a.bio)}` : ''} Listen free, download and gift ${a.name} on VIRAL BOOST. ${a.songs} song${a.songs === 1 ? '' : 's'}, ${fmt(a.plays)} plays.`, 200);
  return { title: `${a.name}: songs, downloads and gifts | VIRAL BOOST`, description, url, image: `${base}/og-image.png`, ogType: 'profile', jsonLd: { '@context': 'https://schema.org', '@type': 'MusicGroup', name: a.name, url, ...(a.bio ? { description: clip(oneLine(a.bio), 300) } : {}) } };
}

export function castingMeta(base: string, p: { id: string; title: string; description: string; location: string; kindLabel: string; pay: string }): PageMeta {
  const url = `${base}/casting/${p.id}`;
  return { title: `${p.title} (${p.location}) | VIRAL BOOST Casting`, description: clip(`${p.kindLabel} wanted in ${p.location}. ${p.pay}. ${oneLine(p.description)}`, 200), url, image: `${base}/og-image.png`, ogType: 'article' };
}

export function gigMeta(base: string, g: { id: string; title: string; description: string; location: string; categoryLabel: string; budgetUgx: number }): PageMeta {
  const url = `${base}/gig/${g.id}`;
  return { title: `${g.title} (${g.location}) | Gigs on VIRAL BOOST`, description: clip(`${g.categoryLabel} gig in ${g.location}. Budget UGX ${g.budgetUgx.toLocaleString('en-US')}. ${oneLine(g.description)}`, 200), url, image: `${base}/og-image.png`, ogType: 'article' };
}

export function serviceMeta(base: string, s: { id: string; title: string; description: string; location: string; categoryLabel: string; provider: string; fromUgx: number; rating: number | null; reviews: number }): PageMeta {
  const url = `${base}/service/${s.id}`;
  return {
    title: `${s.title} in ${s.location} | VIRAL BOOST`, description: clip(`${s.categoryLabel} by ${s.provider} in ${s.location}, from UGX ${s.fromUgx.toLocaleString('en-US')}. ${oneLine(s.description)}`, 200), url, image: `${base}/og-image.png`, ogType: 'article',
    jsonLd: { '@context': 'https://schema.org', '@type': 'Service', name: s.title, description: clip(oneLine(s.description), 300), serviceType: s.categoryLabel, areaServed: s.location, url, provider: { '@type': 'Person', name: s.provider },
      offers: { '@type': 'Offer', priceCurrency: 'UGX', price: s.fromUgx, url }, ...(s.reviews > 0 && s.rating ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: s.rating, reviewCount: s.reviews } } : {}) },
  };
}

export function providerMeta(base: string, p: { username: string; completed: number; rating: number | null; reviews: number }): PageMeta {
  const url = `${base}/provider/${p.username}`;
  return { title: `${p.username}: services and reviews | VIRAL BOOST`, description: clip(`${p.username} on VIRAL BOOST. ${p.completed} job${p.completed === 1 ? '' : 's'} completed${p.rating ? `, rated ${p.rating} out of 5 from ${p.reviews} review${p.reviews === 1 ? '' : 's'}` : ''}.`, 200), url, image: `${base}/og-image.png`, ogType: 'profile' };
}
