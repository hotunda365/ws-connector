-- D1 Migration: Add sent_by audit/trace column to wa_messages
ALTER TABLE wa_messages ADD COLUMN sent_by TEXT;
