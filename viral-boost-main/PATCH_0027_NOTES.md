# Patch 0027: documents, round 2  [applies on top of 0026]

- Free trial is now ONE free invoice, ONE free quotation and ONE free certificate per person (counted separately). Receipts are unchanged. Admin setting doc_free_trial means "free of each type" (Admin > Documents).
- Everything can be designed and previewed for free, with a PREVIEW mark. Printing, PDF, PNG and sharing exist only on a document you have issued (free trial or paid from the wallet).
- Stamp: free to design and see; downloading (PNG, PDF, use on Receipts) is unlocked by paying once for that exact design (setting doc_price_stamp_ugx, default 500). Editing the design locks it again. Admins are free.
- Website text removed from generated documents (invoice, quotation, certificate footers and the business website line). The QR code, code and fingerprint stay.
- New migration 0024_documents_per_kind.sql (works whether 0023 ran or not). Tests: 15 pass.
