// Post-build step (no dependencies). For every public route it writes dist/<route>/index.html with the right
// <title>, description, canonical, Open Graph/Twitter tags, JSON-LD and a <noscript> summary, then writes sitemap.xml and robots.txt.
// Why: link previews (WhatsApp, Facebook, X) and many crawlers read the raw HTML and do not run JavaScript.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = process.env.DIST_DIR || join(root, 'dist');
const site = JSON.parse(readFileSync(join(root, 'site.config.json'), 'utf8'));
// Pages marked "hidden" stay in site.config.json (so they can come back) but are not built, listed in the sitemap or linked from the noscript menu.
site.pages = site.pages.filter((p) => !p.hidden);
const faq = JSON.parse(readFileSync(join(root, 'src/content/faq.json'), 'utf8'));
const base = (process.env.SITE_URL || site.url).replace(/\/$/, '');
if (/example/.test(base)) console.warn(`\n⚠  SITE_URL is still a placeholder (${base}). Set SITE_URL (or "url" in site.config.json) before launch so canonical links and the sitemap are correct.\n`);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonLd = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const full = (p) => base + (p === '/' ? '/' : p);

const template = readFileSync(join(dist, 'index.html'), 'utf8');
if (!template.includes('<title>')) throw new Error('dist/index.html has no <title>: run vite build first');

function graph(page) {
  if (page.path === '/') return [{ '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', name: site.name, url: base, logo: `${base}/icon-512.png`, legalName: site.legalName },
    { '@type': 'WebSite', name: site.name, url: base, description: page.description }] }];
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: full('/') }, { '@type': 'ListItem', position: 2, name: page.h1, item: full(page.path) }] };
  if (page.path === '/faq') return [crumbs, { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }];
  return [crumbs];
}

function render(page) {
  const title = page.path === '/' || page.title.includes(site.name) ? page.title : `${page.title} | ${site.name}`;
  const img = `${base}/og-image.png`;
  const head = [
    `<link rel="canonical" href="${esc(full(page.path))}" />`,
    page.noindex ? '<meta name="robots" content="noindex, nofollow" />' : '',
    `<meta property="og:url" content="${esc(full(page.path))}" />`, `<meta property="og:locale" content="${esc(site.locale)}" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`, `<meta name="twitter:description" content="${esc(page.description)}" />`, `<meta name="twitter:image" content="${esc(img)}" />`,
    ...graph(page).map(jsonLd),
  ].filter(Boolean).join('\n    ');
  const nav = site.pages.filter((p) => !p.noindex).map((p) => `<a href="${esc(p.path)}">${esc(p.h1)}</a>`).join(' · ');
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(page.description)}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(page.description)}$2`)
    .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${esc(img)}$2`)
    .replace(/<noscript>[\s\S]*?<\/noscript>/, `<noscript><h1>${esc(page.h1)}</h1><p>${esc(page.summary)}</p><nav aria-label="Site">${nav}</nav><p>This site needs JavaScript to run the app.</p></noscript>`)
    .replace('</head>', `    ${head}\n  </head>`);
  return html;
}

let written = 0;
for (const page of site.pages) {
  const file = page.path === '/' ? join(dist, 'index.html') : join(dist, page.path.slice(1), 'index.html');
  if (page.path !== '/') mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, render(page)); written++;
}

const urls = site.pages.filter((p) => !p.noindex).map((p) => `  <url><loc>${esc(full(p.path))}</loc><lastmod>${site.lastUpdated}</lastmod><priority>${p.path === '/' ? '1.0' : '0.7'}</priority></url>`).join('\n');
writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
const appPaths = ['/api/', '/dashboard', '/discover', '/campaigns', '/analytics', '/referrals', '/plans', '/shop', '/wallet', '/notifications', '/social', '/surveys', '/admin', '/video/search', '/video/download', '/music', '/market', '/orders', '/earnings', '/promote', '/settings', '/support', '/verify-email', '/reset-password', '/forgot-password'];
// Exact paths only. A bare `Disallow: /market` also blocks /marketplace, and `/social` blocks /social-media-marketing-uganda, because robots.txt matches by prefix.
const disallow = appPaths.flatMap((p) => (p.endsWith('/') ? [p] : [`${p}$`, `${p}/`, `${p}?`]));
writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n# Pictures used in search results and share previews of songs and items\nAllow: /api/music/*/cover\nAllow: /api/market/*/photo/\n${disallow.map((p) => `Disallow: ${p}`).join('\n')}\n\nSitemap: ${base}/sitemap.xml\n`);
console.log(`prerender: ${written} pages, sitemap.xml (${site.pages.filter((p) => !p.noindex).length} URLs), robots.txt  [${base}]`);
