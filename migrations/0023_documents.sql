-- Business documents: digital stamps, invoices, quotations, certificates and one public verification system for them.
-- Additive only: no existing table is touched. Prices, the free trial and switched-off templates are admin settings (Admin > Documents or Settings).
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('doc_free_trial','3',datetime('now'));
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('doc_price_invoice_ugx','500',datetime('now'));
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('doc_price_quotation_ugx','500',datetime('now'));
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('doc_price_certificate_ugx','500',datetime('now'));
INSERT OR IGNORE INTO platform_settings (key,value,updated_at) VALUES ('doc_disabled_templates','[]',datetime('now'));

-- Saved stamp designs. Only the design (a small JSON) is stored: the stamp is drawn from it, so it stays sharp at any size.
CREATE TABLE IF NOT EXISTS doc_stamps (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  config     TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_doc_stamps_user ON doc_stamps (user_id, updated_at DESC);

-- Numbering is per owner and per kind (INV-00001, QUO-00001, CERT-00001).
CREATE TABLE IF NOT EXISTS doc_counters (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind    TEXT NOT NULL CHECK (kind IN ('invoice','quotation','certificate')),
  last    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, kind)
);
-- Free generations used. One allowance shared by every document kind.
CREATE TABLE IF NOT EXISTS doc_trial (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  used    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS documents (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('invoice','quotation','certificate')),
  number        TEXT NOT NULL,
  code          TEXT NOT NULL UNIQUE,                 -- the public verification identifier printed (and QR-encoded) on the document
  currency      TEXT NOT NULL,
  party         TEXT NOT NULL DEFAULT '',             -- customer or certificate recipient, for search
  data          TEXT NOT NULL,                        -- everything printed on the document (JSON)
  subtotal      INTEGER NOT NULL DEFAULT 0,
  discount      INTEGER NOT NULL DEFAULT 0,
  tax           INTEGER NOT NULL DEFAULT 0,
  total         INTEGER NOT NULL DEFAULT 0,
  paid          INTEGER NOT NULL DEFAULT 0,           -- invoices: money received so far
  workflow      TEXT NOT NULL DEFAULT '',             -- invoice: unpaid|part_paid|paid|cancelled. quotation: open|accepted|declined|converted. certificate: empty
  status        TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','revoked')),
  revoked_reason TEXT,
  revoked_at    TEXT,
  revoked_by    TEXT,
  valid_until   TEXT,                                 -- YYYY-MM-DD: a quotation's validity or a certificate's expiry. After it the public check says Expired.
  source_id     TEXT,                                 -- the quotation an invoice was made from
  fee_ugx       INTEGER NOT NULL DEFAULT 0,
  waived        TEXT,                                 -- why no money was taken: 'trial', 'admin' or 'free'. NULL means it was paid from the wallet.
  hash          TEXT NOT NULL,                        -- SHA-256 over the content that never changes after issue
  issued_at     TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_documents_number ON documents (user_id, kind, number);
CREATE UNIQUE INDEX IF NOT EXISTS idx_documents_source ON documents (source_id) WHERE source_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_documents_user ON documents (user_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_admin ON documents (kind, status, issued_at DESC);

-- Every public check of a platform-issued document: who looked is never stored, only a hashed network id for abuse limits.
CREATE TABLE IF NOT EXISTS doc_checks (
  id         TEXT PRIMARY KEY,
  doc_id     TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  result     TEXT NOT NULL,                           -- valid | revoked | expired
  integrity  TEXT NOT NULL,                           -- intact | altered
  ip_hash    TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_doc_checks_doc ON doc_checks (doc_id, created_at DESC);
