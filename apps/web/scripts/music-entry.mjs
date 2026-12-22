// Post-build step (no dependencies). Writes dist/m/index.html: the same app, but its page head points at the Viral Boost Music manifest,
// so a phone that opens /m/ offers to install "Viral Boost Music" as its own app, separate from the main site.
// Run BEFORE prerender.mjs, which overwrites dist/index.html with the home page.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = process.env.DIST_DIR || join(root, 'dist');
const src = join(dist, 'index.html');
if (!existsSync(src)) throw new Error('dist/index.html not found: run vite build first');
let html = readFileSync(src, 'utf8');
const swap = (re, to, what) => { if (!re.test(html)) throw new Error(`music entry: could not find ${what} in index.html`); html = html.replace(re, to); };
swap(/<title>[^<]*<\/title>/, '<title>Viral Boost Music</title>', 'the title');
swap(/<meta name="description"[^>]*>/, '<meta name="description" content="Stream and download free Ugandan music. Playlists, albums and your favourite artists." />', 'the description');
swap(/<meta name="theme-color"[^>]*>/, '<meta name="theme-color" content="#0f7f4e" />\n    <meta name="robots" content="noindex" />\n    <meta name="apple-mobile-web-app-capable" content="yes" />\n    <meta name="mobile-web-app-capable" content="yes" />\n    <meta name="apple-mobile-web-app-title" content="VB Music" />', 'the theme colour');
swap(/<link rel="apple-touch-icon"[^>]*>/, '<link rel="apple-touch-icon" href="/music-apple-touch.png" />', 'the apple touch icon');
swap(/<link rel="manifest"[^>]*>/, '<link rel="manifest" href="/music.webmanifest" />', 'the manifest link');
html = html.replace(/<meta property="og:[^>]*>\s*/g, '').replace(/<meta name="twitter:[^>]*>\s*/g, '');
mkdirSync(join(dist, 'm'), { recursive: true });
writeFileSync(join(dist, 'm', 'index.html'), html);
console.log('music entry written: dist/m/index.html');
