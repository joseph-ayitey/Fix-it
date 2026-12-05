-- 005: profiles (roadmap phase 5).
--
-- Everyone: an optional phone number and profile photo. Then one set of fields per role:
--   workers   a short bio and whether they're taking new jobs;
--   landlords a company name;
--   tenants   notes for workers on how to get in, and the best times to visit.
-- Who may see which field is decided in the code (models/users.js, models/issues.js):
-- phone numbers and access notes only reach people who share an active issue.

ALTER TABLE users
  ADD COLUMN phone        text,
  ADD COLUMN bio          text,
  ADD COLUMN available    boolean NOT NULL DEFAULT true,
  ADD COLUMN company      text,
  ADD COLUMN access_notes text,
  ADD COLUMN visit_times  text;

ALTER TABLE users ADD CONSTRAINT users_bio_only_workers CHECK (bio IS NULL OR role = 'worker');
ALTER TABLE users ADD CONSTRAINT users_company_only_landlords CHECK (company IS NULL OR role = 'landlord');
ALTER TABLE users ADD CONSTRAINT users_access_only_tenants
  CHECK ((access_notes IS NULL AND visit_times IS NULL) OR role = 'tenant');

-- The photo lives in its own table, so loading a user (on every request) never reads it.
-- Stored in the database like issue photos (decision record 0009).
CREATE TABLE user_photos (
  user_id    integer     PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  data       bytea       NOT NULL,
  mime_type  text        NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  size_bytes integer     NOT NULL CHECK (size_bytes > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
