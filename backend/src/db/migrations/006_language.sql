-- 006: each account's language for the interface (roadmap phase 5): English, Spanish or
-- French. The web app switches to it on sign-in, so it follows the person to every device.
ALTER TABLE users ADD COLUMN language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'es', 'fr'));
