/**
 * Initializes the Durable Object's co-located SQLite tables for:
 * - wa_accounts: registered WhatsApp account metadata & status
 * - wa_auth_state: Baileys Signal credentials & session keys (persisted across container restarts)
 * - wa_outbox: idempotency tracking & short-term command buffer
 */
export function initDoSchema(sql: SqlStorage): void {
	sql.exec(`
		CREATE TABLE IF NOT EXISTS wa_accounts (
			id TEXT PRIMARY KEY,
			label TEXT,
			phone_number TEXT,
			status TEXT NOT NULL DEFAULT 'disconnected',
			last_connected_at INTEGER,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS wa_auth_state (
			account_id TEXT NOT NULL,
			key_type TEXT NOT NULL,
			key_id TEXT NOT NULL,
			data TEXT NOT NULL,
			updated_at INTEGER NOT NULL,
			PRIMARY KEY (account_id, key_type, key_id)
		);

		CREATE INDEX IF NOT EXISTS idx_wa_auth_account
			ON wa_auth_state(account_id);

		CREATE TABLE IF NOT EXISTS wa_outbox (
			idempotency_key TEXT PRIMARY KEY,
			account_id TEXT NOT NULL,
			payload TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'queued',
			wa_message_id TEXT,
			error TEXT,
			created_at INTEGER NOT NULL
		);

		CREATE INDEX IF NOT EXISTS idx_wa_outbox_status
			ON wa_outbox(status, created_at ASC);
	`);
}
