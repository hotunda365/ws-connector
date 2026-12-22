-- D1 Migration: Add contact/group display names and LID mapping
ALTER TABLE wa_messages ADD COLUMN chat_name TEXT;

CREATE TABLE IF NOT EXISTS wa_contacts (
  account_id TEXT NOT NULL,
  jid TEXT NOT NULL,
  lid TEXT,
  name TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, jid)
);

CREATE INDEX IF NOT EXISTS idx_wa_contacts_lid
  ON wa_contacts(account_id, lid);
