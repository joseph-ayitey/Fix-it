-- 004: photos stored in the database instead of on disk.
--
-- Photos are stored in the database itself (decision record 0009), not as files on the
-- server's disk: hosts like Vercel have no disk that survives a restart, and a photo in
-- the same transaction as its issue can never be left half-saved.
--
-- Photos uploaded before this migration keep data = NULL and are still read from
-- UPLOAD_DIR, where they were saved.
ALTER TABLE issue_photos ADD COLUMN data bytea;
