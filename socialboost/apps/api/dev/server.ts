// Runs the REAL Worker code (src/index.ts) on plain Node, with a SQLite file instead of D1.
// Used for local testing on machines where Cloudflare's workerd can't run (e.g. Termux on Android).
import { serve } from '@hono/node-server';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/index';
import { openDevDb, runMigrations } from './db';
import { handleDev, installOutboxCapture, type Email } from './devtools';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = join(root, '..', '..', 'migrations');

function loadVars(file: string): Record<string, string> {
  if (!existsSync(file)) { console.error(`\nMissing ${file}\nCreate it from .dev.vars.example (the launcher script does this for you).\n`); process.exit(1); }
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return out;
}

const vars = loadVars(join(root, '.dev.vars'));
const { raw, d1 } = openDevDb(join(root, '.dev-data', 'dev.db'));
const applied = runMigrations(raw, migrationsDir);
console.log(applied.length ? `Applied migrations: ${applied.join(', ')}` : 'Database is up to date.');

const env: any = { ...vars, DB: d1, ENVIRONMENT: 'dev' };      // FILES (R2) is intentionally absent: image uploads stay disabled locally
const outbox: Email[] = []; installOutboxCapture(outbox);
const ctx = { waitUntil: (p: Promise<unknown>) => { p.catch((e) => console.error('background task failed:', e)); }, passThroughOnException() {} };
const runCron = async () => { await (worker as any).scheduled({ cron: '* * * * *', scheduledTime: Date.now(), type: 'scheduled' }, env, ctx); };
setInterval(() => { runCron().catch((e) => console.error('cron failed:', e)); }, 30_000);
setTimeout(() => { runCron().catch(() => {}); }, 5_000);

const port = Number(process.env.PORT ?? 8787);
serve({
  port, hostname: '127.0.0.1',
  fetch: async (req: Request) => {
    const t0 = Date.now();
    // Cloudflare adds the client IP; locally we let you pick a "network" via the dev_ip cookie (see /dev/ip).
    const ip = /(?:^|;\s*)dev_ip=([0-9.]+)/.exec(req.headers.get('cookie') ?? '')?.[1] ?? '10.0.0.1';
    try { req.headers.set('CF-Connecting-IP', ip); } catch { /* immutable headers: IP-based checks will see one network */ }
    const res = (await handleDev(req, { env, raw, outbox, runCron })) ?? (await (worker as any).fetch(req, env, ctx));
    const p = new URL(req.url).pathname;
    if (p.startsWith('/api/') && p !== '/api/health') console.log(`${req.method} ${p} -> ${res.status} (${Date.now() - t0} ms)`);
    return res;
  },
}, () => {
  console.log(`\nAPI ready on http://127.0.0.1:${port}   (dev tools: http://127.0.0.1:${port}/dev)\n`);
});
