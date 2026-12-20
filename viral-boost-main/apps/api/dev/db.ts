// Local stand-in for Cloudflare D1, backed by a real SQLite file (node:sqlite). DEV ONLY: never imported by the Worker.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function openDevDb(file: string) {
  mkdirSync(dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  class Stmt {
    args: unknown[] = [];
    constructor(public sql: string) {}
    bind(...a: unknown[]) {
      a.forEach((v, i) => { if (v === undefined) throw new Error(`D1_TYPE_ERROR: bind parameter ${i + 1} is undefined`); });   // D1 rejects undefined too: catch such bugs locally
      this.args = a; return this;
    }
    async first() { return ((raw.prepare(this.sql).get(...(this.args as any[])) as any) ?? null); }
    async all() { return { results: raw.prepare(this.sql).all(...(this.args as any[])) as any[], success: true, meta: {} }; }
    async run() { const r = raw.prepare(this.sql).run(...(this.args as any[])); return { results: [], success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; }
  }
  const d1 = {
    prepare: (sql: string) => new Stmt(sql),
    async exec(sql: string) { raw.exec(sql); return { count: 1, duration: 0 }; },
    // D1 runs a batch as one atomic transaction and reports meta.changes per statement. Same here (synchronous, so nothing can interleave).
    async batch(stmts: Stmt[]) {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const out = [];
        for (const s of stmts) {
          const results = raw.prepare(s.sql).all(...(s.args as any[])) as any[];
          out.push({ results, success: true, meta: { changes: Number((raw.prepare('SELECT changes() c').get() as any).c) } });
        }
        raw.exec('COMMIT'); return out;
      } catch (e) { try { raw.exec('ROLLBACK'); } catch { /* already rolled back */ } throw e; }
    },
  };
  return { raw, d1 };
}

/** Applies migrations/*.sql in order, once each. Stops loudly on the first failure (nothing half-applied). */
export function runMigrations(raw: DatabaseSync, dir: string): string[] {
  raw.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set((raw.prepare('SELECT name FROM _migrations').all() as { name: string }[]).map((r) => r.name));
  const applied: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    raw.exec('BEGIN');
    try { raw.exec(readFileSync(join(dir, f), 'utf8')); raw.prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)').run(f, new Date().toISOString()); raw.exec('COMMIT'); applied.push(f); }
    catch (e) { raw.exec('ROLLBACK'); throw new Error(`Migration ${f} failed: ${(e as Error).message}`); }
  }
  return applied;
}
