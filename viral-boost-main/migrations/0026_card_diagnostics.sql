-- Keep what LivePay answered when a card checkout is started, so an admin can see exactly why one failed (Admin > Cards).
ALTER TABLE card_payments ADD COLUMN provider_reply TEXT;
