import { Container } from '@cloudflare/containers';
import { initDoSchema } from './do-schema';
import type {
	AccountRecord,
	AccountStatus,
	AuthStateEntry,
	AuthStateUpsertBatch,
	ClientCommand,
	PresenceInput,
	SendMessageInput,
	SendMessageResult,
	ServerEvent,
} from '../shared/types';

export interface GatewayEnv extends Env {
	API_TOKEN?: string;
	INTERNAL_TOKEN?: string;
}

interface QrCacheEntry {
	qr: string;
	updatedAt: number;
}

export class WhatsAppHub extends Container<GatewayEnv> {
	defaultPort = 8080;
	sleepAfter = '10m';
	enableInternet = true;

	private qrCache = new Map<string, QrCacheEntry>();

	constructor(ctx: ConstructorParameters<typeof Container<GatewayEnv>>[0], env: GatewayEnv) {
		super(ctx, env);
		this.envVars = {
			GATEWAY_URL: env.GATEWAY_PUBLIC_URL ?? 'http://localhost:8787',
			INTERNAL_TOKEN: env.INTERNAL_TOKEN ?? 'dev-internal-token',
			PORT: '8080',
		};
		ctx.blockConcurrencyWhile(async () => {
			initDoSchema(this.ctx.storage.sql);
		});
	}

	private get db(): SqlStorage {
		return this.ctx.storage.sql;
	}

	private hasActiveAccounts(): boolean {
		const row = this.db
			.exec<{ cnt: number }>(
				`SELECT COUNT(*) AS cnt FROM wa_accounts WHERE status != 'logged_out'`
			)
			.one();
		return (row?.cnt ?? 0) > 0;
	}

	override async onStart(): Promise<void> {
		// Restore all accounts that are not explicitly logged out
		const accounts = this.db
			.exec<{ id: string }>(
				`SELECT id FROM wa_accounts WHERE status != 'logged_out'`
			)
			.toArray();

		for (const acc of accounts) {
			try {
				await this.containerFetch(
					`http://container/internal/accounts/${encodeURIComponent(acc.id)}/start`,
					{ method: 'POST' }
				);
			} catch (err) {
				console.error(
					JSON.stringify({
						event: 'restore_account_failed',
						accountId: acc.id,
						error: String(err),
					})
				);
			}
		}

		// Attempt to drain queued outbox messages
		await this.drainOutbox();
	}

	override async onActivityExpired(): Promise<void> {
		if (this.hasActiveAccounts()) {
			this.renewActivityTimeout();
			return;
		}
		await this.stop();
	}

	override async onError(error: unknown): Promise<void> {
		console.error(
			JSON.stringify({
				event: 'container_error',
				error: error instanceof Error ? error.message : String(error),
			})
		);
	}

	override async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname;
		const method = request.method;

		// 1. Public WebSocket endpoint for Apps / Agents
		if (path === '/ws' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
			return this.handleWebSocketUpgrade(url);
		}

		// 2. Internal bridge endpoints (called by the Container or Cron)
		if (path === '/internal/keepalive' && method === 'POST') {
			return this.handleKeepAlive();
		}

		const authMatch = path.match(/^\/internal\/auth\/([^/]+)$/);
		if (authMatch) {
			const accountId = decodeURIComponent(authMatch[1]);
			if (method === 'GET') return this.handleGetAuthState(accountId);
			if (method === 'POST') return this.handleUpsertAuthState(accountId, request);
			if (method === 'DELETE') return this.handleDeleteAuthState(accountId);
		}

		if (path === '/internal/events' && method === 'POST') {
			return this.handleContainerEvent(request);
		}

		// 3. Public HTTP API
		if (path === '/health' && method === 'GET') {
			return this.handleHealth();
		}

		if (path === '/accounts' && method === 'GET') {
			return Response.json({ accounts: this.listAccounts() });
		}

		if (path === '/accounts' && method === 'POST') {
			return this.handleCreateAccount(request);
		}

		const qrMatch = path.match(/^\/accounts\/([^/]+)\/qr$/);
		if (qrMatch && method === 'GET') {
			const accountId = decodeURIComponent(qrMatch[1]);
			const entry = this.qrCache.get(accountId);
			if (!entry) {
				return Response.json(
					{ error: 'No QR code available (already connected or not pairing)' },
					{ status: 404 }
				);
			}
			return Response.json({ accountId, qr: entry.qr, updatedAt: entry.updatedAt });
		}

		const reconnectMatch = path.match(/^\/accounts\/([^/]+)\/reconnect$/);
		if (reconnectMatch && method === 'POST') {
			const accountId = decodeURIComponent(reconnectMatch[1]);
			return this.handleStartAccount(accountId);
		}

		const sendMatch = path.match(/^\/accounts\/([^/]+)\/messages\/send$/);
		if (sendMatch && method === 'POST') {
			const accountId = decodeURIComponent(sendMatch[1]);
			const body = (await request.json()) as SendMessageInput;
			const result = await this.sendMessage(accountId, body);
			return Response.json(result, { status: result.ok ? 200 : 502 });
		}

		const messagesMatch = path.match(/^\/accounts\/([^/]+)\/messages$/);
		if (messagesMatch && method === 'GET') {
			const accountId = decodeURIComponent(messagesMatch[1]);
			return this.handleListMessages(accountId, url);
		}

		const accountMatch = path.match(/^\/accounts\/([^/]+)$/);
		if (accountMatch && method === 'DELETE') {
			const accountId = decodeURIComponent(accountMatch[1]);
			return this.handleDeleteAccount(accountId);
		}

		return Response.json({ error: 'Not Found' }, { status: 404 });
	}

	// --- WebSocket Hibernation Handlers ---

	private handleWebSocketUpgrade(url: URL): Response {
		const accountFilter = url.searchParams.get('accountId')?.trim();
		const pair = new WebSocketPair();
		const [client, server] = Object.values(pair);

		const tags = accountFilter ? [accountFilter] : ['*'];
		this.ctx.acceptWebSocket(server, tags);

		return new Response(null, { status: 101, webSocket: client });
	}

	override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
		const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
		let cmd: ClientCommand;
		try {
			cmd = JSON.parse(raw) as ClientCommand;
		} catch {
			ws.send(JSON.stringify({ error: 'Invalid JSON payload' }));
			return;
		}

		if (cmd.type === 'message.send') {
			const result = await this.sendMessage(cmd.accountId, cmd.data);
			const reply: ServerEvent = {
				type: 'command.result',
				requestId: cmd.requestId,
				accountId: cmd.accountId,
				timestamp: Date.now(),
				data: result,
			};
			ws.send(JSON.stringify(reply));
			return;
		}

		if (cmd.type === 'presence.update') {
			const ok = await this.sendPresence(cmd.accountId, cmd.data);
			const reply: ServerEvent = {
				type: 'command.result',
				requestId: cmd.requestId,
				accountId: cmd.accountId,
				timestamp: Date.now(),
				data: { ok },
			};
			ws.send(JSON.stringify(reply));
		}
	}

	override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
		ws.close(code, reason);
	}

	private broadcastEvent(event: ServerEvent): void {
		const payload = JSON.stringify(event);
		const sockets = new Set<WebSocket>([
			...this.ctx.getWebSockets('*'),
			...this.ctx.getWebSockets(event.accountId),
		]);
		for (const ws of sockets) {
			try {
				ws.send(payload);
			} catch {
				// Ignore broken sockets; runtime will clean them up
			}
		}
	}

	// --- Account & Container Management ---

	private listAccounts(): AccountRecord[] {
		const rows = this.db
			.exec<{
				id: string;
				label: string | null;
				phone_number: string | null;
				status: AccountStatus;
				last_connected_at: number | null;
				created_at: number;
			}>(
				`SELECT id, label, phone_number, status, last_connected_at, created_at
				 FROM wa_accounts ORDER BY created_at ASC`
			)
			.toArray();
		return rows.map((r) => ({
			id: r.id,
			label: r.label,
			phone_number: r.phone_number,
			status: r.status,
			last_connected_at: r.last_connected_at,
			created_at: r.created_at,
		}));
	}

	private async handleHealth(): Promise<Response> {
		const state = await this.getState();
		let containerHealth: unknown = null;
		if (state.status === 'running' || state.status === 'healthy') {
			try {
				const res = await this.containerFetch('http://container/internal/ping');
				if (res.ok) containerHealth = await res.json();
			} catch {
				containerHealth = { reachable: false };
			}
		}
		return Response.json({
			ok: true,
			containerState: state,
			containerHealth,
			accounts: this.listAccounts(),
			connectedWsClients: this.ctx.getWebSockets().length,
		});
	}

	private async handleKeepAlive(): Promise<Response> {
		if (!this.hasActiveAccounts()) {
			return Response.json({ active: false });
		}
		this.renewActivityTimeout();
		try {
			const res = await this.containerFetch('http://container/internal/ping');
			const body = res.ok ? await res.json() : null;
			return Response.json({ active: true, pingOk: res.ok, container: body });
		} catch (err) {
			return Response.json(
				{ active: true, pingOk: false, error: String(err) },
				{ status: 503 }
			);
		}
	}

	private async handleCreateAccount(request: Request): Promise<Response> {
		const body = (await request.json()) as { id?: string; label?: string };
		const id = body.id?.trim().toLowerCase();
		if (!id || !/^[a-z0-9_-]{1,32}$/.test(id)) {
			return Response.json(
				{ error: 'Invalid account id (use 1-32 lowercase alphanumeric, -, _)' },
				{ status: 400 }
			);
		}

		const now = Date.now();
		this.db.exec(
			`INSERT INTO wa_accounts (id, label, status, created_at)
			 VALUES (?, ?, 'connecting', ?)
			 ON CONFLICT(id) DO UPDATE SET
			   label = COALESCE(excluded.label, wa_accounts.label),
			   status = 'connecting'`,
			id,
			body.label ?? null,
			now
		);

		return this.handleStartAccount(id);
	}

	private async handleStartAccount(accountId: string): Promise<Response> {
		this.renewActivityTimeout();
		const res = await this.containerFetch(
			`http://container/internal/accounts/${encodeURIComponent(accountId)}/start`,
			{ method: 'POST' }
		);
		const data = await res.json();
		return Response.json({ accountId, started: res.ok, container: data }, { status: res.status });
	}

	private async handleDeleteAccount(accountId: string): Promise<Response> {
		try {
			await this.containerFetch(
				`http://container/internal/accounts/${encodeURIComponent(accountId)}/logout`,
				{ method: 'POST' }
			);
		} catch {
			// Proceed to clean up state even if container wasn't running
		}
		this.qrCache.delete(accountId);
		this.db.exec(`DELETE FROM wa_auth_state WHERE account_id = ?`, accountId);
		this.db.exec(`DELETE FROM wa_accounts WHERE id = ?`, accountId);
		return Response.json({ accountId, deleted: true });
	}

	// --- Messaging & Outbox ---

	private async sendMessage(
		accountId: string,
		input: SendMessageInput
	): Promise<SendMessageResult> {
		if (!input.to || (!input.text && !input.mediaUrl)) {
			return { ok: false, error: 'Must provide `to` and either `text` or `mediaUrl`' };
		}

		const idempotencyKey = input.idempotencyKey ?? crypto.randomUUID();
		const existing = this.db
			.exec<{ status: string; wa_message_id: string | null }>(
				`SELECT status, wa_message_id FROM wa_outbox WHERE idempotency_key = ?`,
				idempotencyKey
			)
			.toArray()[0];

		if (existing && existing.status === 'sent') {
			return {
				ok: true,
				idempotencyKey,
				waMessageId: existing.wa_message_id ?? undefined,
			};
		}

		this.db.exec(
			`INSERT OR REPLACE INTO wa_outbox (idempotency_key, account_id, payload, status, created_at)
			 VALUES (?, ?, ?, 'queued', ?)`,
			idempotencyKey,
			accountId,
			JSON.stringify(input),
			Date.now()
		);

		try {
			this.renewActivityTimeout();
			const res = await this.containerFetch(
				`http://container/internal/accounts/${encodeURIComponent(accountId)}/send`,
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(input),
				}
			);
			const result = (await res.json()) as SendMessageResult;
			if (res.ok && result.ok) {
				this.db.exec(
					`UPDATE wa_outbox SET status = 'sent', wa_message_id = ? WHERE idempotency_key = ?`,
					result.waMessageId ?? null,
					idempotencyKey
				);
				return { ...result, idempotencyKey };
			}
			this.db.exec(
				`UPDATE wa_outbox SET status = 'failed', error = ? WHERE idempotency_key = ?`,
				result.error ?? `HTTP ${res.status}`,
				idempotencyKey
			);
			return { ok: false, idempotencyKey, error: result.error ?? `HTTP ${res.status}` };
		} catch (err) {
			// Keep status='queued' so it can be retried when container reconnects
			return {
				ok: false,
				queued: true,
				idempotencyKey,
				error: `Container unavailable, queued for retry: ${String(err)}`,
			};
		}
	}

	private async drainOutbox(): Promise<void> {
		const queued = this.db
			.exec<{ idempotency_key: string; account_id: string; payload: string }>(
				`SELECT idempotency_key, account_id, payload FROM wa_outbox
				 WHERE status = 'queued' ORDER BY created_at ASC LIMIT 50`
			)
			.toArray();

		for (const row of queued) {
			try {
				const input = JSON.parse(row.payload) as SendMessageInput;
				await this.sendMessage(row.account_id, {
					...input,
					idempotencyKey: row.idempotency_key,
				});
			} catch {
				// Leave for next retry
			}
		}
	}

	private async sendPresence(accountId: string, input: PresenceInput): Promise<boolean> {
		try {
			const res = await this.containerFetch(
				`http://container/internal/accounts/${encodeURIComponent(accountId)}/presence`,
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(input),
				}
			);
			return res.ok;
		} catch {
			return false;
		}
	}

	private async handleListMessages(accountId: string, url: URL): Promise<Response> {
		const chatJid = url.searchParams.get('chatJid');
		const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 50), 1), 200);
		const before = url.searchParams.get('before') ? Number(url.searchParams.get('before')) : null;

		const conditions = ['account_id = ?'];
		const bindings: unknown[] = [accountId];

		if (chatJid) {
			conditions.push('chat_jid = ?');
			bindings.push(chatJid);
		}
		if (before && Number.isFinite(before)) {
			conditions.push('raw_timestamp < ?');
			bindings.push(before);
		}
		bindings.push(limit);

		const stmt = `SELECT * FROM wa_messages WHERE ${conditions.join(' AND ')} ORDER BY raw_timestamp DESC LIMIT ?`;
		const { results } = await this.env.DB.prepare(stmt)
			.bind(...bindings)
			.all();

		return Response.json({ accountId, messages: results });
	}

	// --- Internal Auth State Bridge (Container <-> DO SQLite) ---

	private handleGetAuthState(accountId: string): Response {
		const rows = this.db
			.exec<{ key_type: string; key_id: string; data: string }>(
				`SELECT key_type, key_id, data FROM wa_auth_state WHERE account_id = ?`,
				accountId
			)
			.toArray();
		const entries: AuthStateEntry[] = rows.map((r) => ({
			keyType: r.key_type,
			keyId: r.key_id,
			data: r.data,
		}));
		return Response.json({ entries });
	}

	private async handleUpsertAuthState(accountId: string, request: Request): Promise<Response> {
		const batch = (await request.json()) as AuthStateUpsertBatch;
		const now = Date.now();

		for (const entry of batch.upserts ?? []) {
			this.db.exec(
				`INSERT INTO wa_auth_state (account_id, key_type, key_id, data, updated_at)
				 VALUES (?, ?, ?, ?, ?)
				 ON CONFLICT(account_id, key_type, key_id) DO UPDATE SET
				   data = excluded.data,
				   updated_at = excluded.updated_at`,
				accountId,
				entry.keyType,
				entry.keyId,
				entry.data,
				now
			);
		}

		for (const del of batch.deletes ?? []) {
			this.db.exec(
				`DELETE FROM wa_auth_state WHERE account_id = ? AND key_type = ? AND key_id = ?`,
				accountId,
				del.keyType,
				del.keyId
			);
		}

		return Response.json({ ok: true });
	}

	private handleDeleteAuthState(accountId: string): Response {
		this.db.exec(`DELETE FROM wa_auth_state WHERE account_id = ?`, accountId);
		return Response.json({ ok: true });
	}

	// --- Container Event Ingestion ---

	private async handleContainerEvent(request: Request): Promise<Response> {
		const event = (await request.json()) as ServerEvent;
		this.renewActivityTimeout();

		if (event.type === 'connection.update') {
			const status: AccountStatus = event.data.status;
			if (event.data.qr) {
				this.qrCache.set(event.accountId, { qr: event.data.qr, updatedAt: Date.now() });
			} else if (status === 'connected' || status === 'logged_out') {
				this.qrCache.delete(event.accountId);
			}

			this.db.exec(
				`UPDATE wa_accounts
				 SET status = ?,
				     phone_number = COALESCE(?, phone_number),
				     last_connected_at = CASE WHEN ? = 'connected' THEN ? ELSE last_connected_at END
				 WHERE id = ?`,
				status,
				event.data.phoneNumber ?? null,
				status,
				Date.now(),
				event.accountId
			);
		}

		if (event.type === 'message.received') {
			const msg = event.data;
			try {
				await this.env.DB.prepare(
					`INSERT OR IGNORE INTO wa_messages
					 (id, account_id, wa_message_id, chat_jid, sender_jid, is_group, direction, text, media_key, media_mime, quoted_id, status, raw_timestamp, created_at)
					 VALUES (?, ?, ?, ?, ?, ?, 'in', ?, ?, ?, ?, 'received', ?, ?)`
				)
					.bind(
						crypto.randomUUID(),
						event.accountId,
						msg.id,
						msg.chatJid,
						msg.senderJid,
						msg.isGroup ? 1 : 0,
						msg.text,
						msg.media?.key ?? null,
						msg.media?.mime ?? null,
						msg.quotedId,
						msg.rawTimestamp,
						Date.now()
					)
					.run();
			} catch (err) {
				console.error(
					JSON.stringify({ event: 'd1_insert_failed', error: String(err) })
				);
			}
		}

		if (event.type === 'message.ack') {
			try {
				await this.env.DB.prepare(
					`UPDATE wa_messages SET status = ? WHERE account_id = ? AND wa_message_id = ?`
				)
					.bind(event.data.status, event.accountId, event.data.waMessageId)
					.run();
			} catch (err) {
				console.error(
					JSON.stringify({ event: 'd1_ack_update_failed', error: String(err) })
				);
			}
		}

		this.broadcastEvent(event);
		return Response.json({ ok: true });
	}
}
