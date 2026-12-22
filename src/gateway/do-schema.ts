/**
 * Initializes & migrates the Durable Object's co-located SQLite tables for:
 * - panel_users: console user accounts, PBKDF2 password hashes, quotas, and scoped API keys
 * - wa_accounts: registered WhatsApp account metadata, owner_id & status
 * - wa_auth_state: Baileys Signal credentials & session keys (persisted across container restarts)
 * - wa_outbox: idempotency tracking & short-term command buffer
 */
export function initDoSchema(sql: SqlStorage): void {
	sql.exec(`
		CREATE TABLE IF NOT EXISTS panel_users (
			username TEXT PRIMARY KEY,
			display_name TEXT,
			password_hash TEXT NOT NULL,
			password_salt TEXT NOT NULL,
			api_key TEXT NOT NULL UNIQUE,
			max_wa_accounts INTEGER NOT NULL DEFAULT 5,
			active INTEGER NOT NULL DEFAULT 1,
			created_at INTEGER NOT NULL
		);

		CREATE INDEX IF NOT EXISTS idx_panel_users_apikey
			ON panel_users(api_key);

		CREATE TABLE IF NOT EXISTS wa_accounts (
			id TEXT PRIMARY KEY,
			owner_id TEXT NOT NULL DEFAULT 'admin',
			label TEXT,
			wa_name TEXT,
			phone_number TEXT,
			avatar_url TEXT,
			status TEXT NOT NULL DEFAULT 'disconnected',
			webhook_url TEXT,
			webhook_secret TEXT,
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

	// Seamless schema upgrade for existing wa_accounts tables
	const cols = sql
		.exec<{ name: string }>(`PRAGMA table_info(wa_accounts)`)
		.toArray();
	if (!cols.some((c) => c.name === 'owner_id')) {
		sql.exec(`ALTER TABLE wa_accounts ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'admin'`);
	}
	if (!cols.some((c) => c.name === 'webhook_url')) {
		sql.exec(`ALTER TABLE wa_accounts ADD COLUMN webhook_url TEXT`);
	}
	if (!cols.some((c) => c.name === 'webhook_secret')) {
		sql.exec(`ALTER TABLE wa_accounts ADD COLUMN webhook_secret TEXT`);
	}
	if (!cols.some((c) => c.name === 'avatar_url')) {
		sql.exec(`ALTER TABLE wa_accounts ADD COLUMN avatar_url TEXT`);
	}
	if (!cols.some((c) => c.name === 'wa_name')) {
		sql.exec(`ALTER TABLE wa_accounts ADD COLUMN wa_name TEXT`);
	}
	sql.exec(`CREATE INDEX IF NOT EXISTS idx_wa_accounts_owner ON wa_accounts(owner_id)`);
}
