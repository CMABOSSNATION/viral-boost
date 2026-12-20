-- Fingerprint of each uploaded image so the same screenshot cannot be reused as proof for another task.
ALTER TABLE uploaded_files ADD COLUMN sha256 TEXT;
CREATE INDEX idx_uploaded_files_sha256 ON uploaded_files(sha256);
