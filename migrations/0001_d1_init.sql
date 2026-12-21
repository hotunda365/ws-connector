-- D1 Migration: Historical WhatsApp messages storage
-- Apply locally: npx wrangler d1 migrations apply ws-connector-db --local
-- Apply remote:  npx wrangler d1 migrations apply ws-connector-db --remote

CREATE TABLE IF NOT EXISTS wa_messages (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  wa_message_id TEXT NOT NULL,
  chat_jid TEXT NOT NULL,
  sender_jid TEXT NOT NULL,
  is_group INTEGER NOT NULL DEFAULT 0,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  text TEXT,
  media_key TEXT,
  media_mime TEXT,
  quoted_id TEXT,
  status TEXT NOT NULL DEFAULT 'received',
  raw_timestamp INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wa_msg_dedup
  ON wa_messages(account_id, wa_message_id);

CREATE INDEX IF NOT EXISTS idx_wa_msg_chat
  ON wa_messages(account_id, chat_jid, raw_timestamp DESC);
