# Patch 0026: business documents (stamps, invoices, quotations, certificates, verification)  [applies on top of 0025]

Viral Boost already had a Receipts tool. It is untouched and still works at /receipts and /my-receipts. This patch adds the missing document tools beside it and reuses what was there.

## Audit (what was found before anything was written)
Already there, kept and reused: login and sessions, the wallet (lib/money.ts), mobile-money top-up (/shop), admin settings and admin panel, QR code drawing (lib/qr.ts), rate limiting, audit log, CSV export helper, picture shrinking for logo/signature, the price-plus-free-trial pattern from Receipts, and the SEO/prerender config.
Partly there, extended: stamps (Receipts could only upload a picture; there was no designer), verification (Receipts-only, one code type), invoice-style maths (Receipts only; now shared).
Missing, built: stamp generator, invoice, quotation, certificate (single and bulk), unified public verification, revocation by owner and admin, document admin tab.
Not duplicated: no new auth, users, wallet, payments, admin system, PDF library or storage. Totals use the Receipts maths (compute/calc). "Save as PDF" is the same print dialog Receipts uses.

## Where it appears
- Home page: a "Business documents" chip in the hero and a card with the other tool cards. Public menu and footer: Documents, Verify a document.
- Logged-in app: a card on the dashboard, and the bottom tab that said "Receipts" now says "Docs" and opens the documents hub (Receipts is the first card in it; /my-receipts still works and the dashboard Receipts card is unchanged). To keep the old tab instead, change one line in components/Layout.tsx.
- Public pages: /documents, /documents/stamp, /documents/invoice, /documents/quotation, /documents/certificate, /verify and /verify/CODE. In-app: /my-documents, /my-documents/stamp|invoice|quotation|certificate and /my-documents/ID.

## Money
Same shape as Receipts: free allowance first (default 3, shared by all kinds), then the price from the wallet. Nothing is charged until the document has been saved; if charging fails the document is removed, and a failed generation never uses a free one. Prices are admin settings, not code: doc_free_trial, doc_price_invoice_ugx, doc_price_quotation_ugx, doc_price_certificate_ugx (defaults 3 / 500 / 500 / 500, change them in Admin > Documents). The stamp designer is free. Turning an accepted quotation into an invoice is an invoice, so it costs the invoice price. Bulk certificates are charged one by one and stop cleanly if the wallet runs out. Admins issue free.

## Verification
12-character code per document, shown as a QR. /verify says Valid, Revoked, Expired or Not found, checks that the stored record still matches the fingerprint taken at issue, and can compare the fingerprint printed on a copy. Every check is logged (owner sees the history). It also answers 10-character Receipts codes. The page says plainly that it confirms a record exists on Viral Boost; it does not prove the issuer's statements and cannot authenticate documents made elsewhere.

## Files
New: migrations/0023_documents.sql; apps/api/src/docs/{schema,service,routes}.ts; apps/api/tests/documents.test.ts; apps/web/src/lib/docs.ts; components/{StampArt,DocView,DocBits,DocsPromo}.tsx; pages/public/{Docs,DocMakers}.tsx; pages/AdminDocs.tsx.
Changed (small additions): apps/api/src/index.ts (2 lines), apps/api/src/routes/admin.ts (5 settings), apps/web/src/App.tsx, index.css (print rules), components/{Icons,Layout,PublicLayout}.tsx, pages/public/Home.tsx, pages/Dashboard.tsx, pages/Admin.tsx (one tab), site.config.json (6 pages).

## Deploy
1. Apply the migration (it only adds tables and 5 settings): npx wrangler d1 migrations apply <your DB> --remote
2. npm run typecheck && npm test && npm run build, then deploy as usual.
