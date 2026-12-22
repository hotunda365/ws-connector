-- D1 Migration: Add avatar_url to wa_contacts
ALTER TABLE wa_contacts ADD COLUMN avatar_url TEXT;
