-- 007: deactivating an account (roadmap phase 6, decision record 0012).
--
-- Deactivation is instant and final. The row stays, so the repair history the other
-- people on an issue rely on keeps its author, but everything personal is erased:
--   name          -> "Former tenant" / "Former landlord" / "Former worker"
--   email         -> NULL, so the address can be used for a new account
--   password_hash -> NULL, so nobody can ever sign in to it again
--   phone, bio, company, access notes, visit times, area, photo -> gone
-- What happens to homes, issues, offers and teams is in models/deactivation.js.

ALTER TABLE users
  ADD COLUMN deactivated_at timestamptz,
  ALTER COLUMN email DROP NOT NULL,
  ALTER COLUMN password_hash DROP NOT NULL;

-- An active account always has an email and a password; a deactivated one never does.
ALTER TABLE users ADD CONSTRAINT users_deactivated_erased CHECK (
  (deactivated_at IS NULL AND email IS NOT NULL AND password_hash IS NOT NULL)
  OR (deactivated_at IS NOT NULL AND email IS NULL AND password_hash IS NULL)
);

-- A timeline entry on the person's active issues: "Former worker left FixIt".
ALTER TABLE issue_events DROP CONSTRAINT issue_events_type_check;
ALTER TABLE issue_events ADD CONSTRAINT issue_events_type_check CHECK (type IN
  ('reported', 'comment', 'status_change', 'assigned', 'unassigned', 'confirmed',
   'offer_sent', 'offer_accepted', 'offer_declined', 'offer_withdrawn', 'account_deactivated'));
