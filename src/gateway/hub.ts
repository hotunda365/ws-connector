import { Container } from '@cloudflare/containers';
import {
	generateRandomToken,
	hashPassword,
	signHmacHex,
	signSessionToken,
	timingSafeEqual,
	verifyPassword,
	verifySessionToken,
} from './crypto-auth';
import { renderSVG } from 'uqr';
import { initDoSchema } from './do-schema';
import { APP_VERSION } from '../version';
import type {
	AccountRecord,
	AccountStatus,
	AuthPrincipal,
	AuthStateEntry,
	AuthStateUpsertBatch,
	ClientCommand,
	ContactSyncEntry,
	PanelUserSummary,
	PresenceInput,
	SendMessageInput,
	SendMessageResult,
	ServerEvent,
} from '../shared/types';

export interface GatewayEnv extends Env {
	API_TOKEN?: string;
	INTERNAL_TOKEN?: string;
	ADMIN_PASSWORD?: string;
	CF_VERSION_METADATA?: { id: string; tag: string; timestamp: string };
}

interface QrCacheEntry {
	qr: string;
	updatedAt: number;
}

interface WsAttachment {
	username: string;
	role: 'admin' | 'user';
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function extractBearerToken(request: Request): string | null {
	const authHeader = request.headers.get('Authorization');
	if (authHeader?.startsWith('Bearer ')) {
		return authHeader.slice(7).trim();
	}
	const url = new URL(request.url);
	return url.searchParams.get('token');
}

export class WhatsAppHub extends Container<GatewayEnv> {
	defaultPort = 8080;
	sleepAfter = '10m';
	enableInternet = true;

	private qrCache = new Map<string, QrCacheEntry>();
	private qrStartAttempts = new Map<string, number>();
	private d1SchemaReady = false;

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

	private async ensureD1Schema(): Promise<void> {
		if (this.d1SchemaReady) return;
		try {
			const info = await this.env.DB.prepare(`PRAGMA table_info(wa_messages)`).all<{ name: string }>();
			if (!info.results.some((c) => c.name === 'chat_name')) {
				await this.env.DB.prepare(`ALTER TABLE wa_messages ADD COLUMN chat_name TEXT`).run();
			}
			if (!info.results.some((c) => c.name === 'sent_by')) {
				await this.env.DB.prepare(`ALTER TABLE wa_messages ADD COLUMN sent_by TEXT`).run();
			}
			await this.env.DB.batch([
				this.env.DB.prepare(`
					CREATE TABLE IF NOT EXISTS wa_contacts (
						account_id TEXT NOT NULL,
						jid TEXT NOT NULL,
						lid TEXT,
						name TEXT,
						avatar_url TEXT,
						updated_at INTEGER NOT NULL,
						PRIMARY KEY (account_id, jid)
					)
				`),
				this.env.DB.prepare(`
					CREATE INDEX IF NOT EXISTS idx_wa_contacts_lid
					ON wa_contacts(account_id, lid)
				`),
			]);
			const contactCols = await this.env.DB.prepare(`PRAGMA table_info(wa_contacts)`).all<{ name: string }>();
			if (!contactCols.results.some((c) => c.name === 'avatar_url')) {
				await this.env.DB.prepare(`ALTER TABLE wa_contacts ADD COLUMN avatar_url TEXT`).run();
			}
			this.d1SchemaReady = true;
		} catch (err) {
			console.error(JSON.stringify({ event: 'd1_schema_upgrade_failed', error: String(err) }));
		}
	}

	private get db(): SqlStorage {
		return this.ctx.storage.sql;
	}

	private get signingSecret(): string {
		return this.env.INTERNAL_TOKEN ?? 'dev-internal-token';
	}

	private hasActiveAccounts(): boolean {
		const row = this.db
			.exec<{ cnt: number }>(
				`SELECT COUNT(*) AS cnt FROM wa_accounts WHERE status != 'logged_out'`
			)
			.one();
		return (row?.cnt ?? 0) > 0;
	}

	// RPC method for Worker media proxy authorization
	async authorizeMediaAccess(token: string | null, accountId: string): Promise<boolean> {
		const principal = await this.resolvePrincipalFromToken(token);
		if (!principal) return false;
		return this.canAccessAccount(principal, accountId);
	}

	private async resolvePrincipalFromToken(token: string | null): Promise<AuthPrincipal | null> {
		if (!token) return null;

		// 1. Master Admin API_TOKEN
		if (this.env.API_TOKEN && timingSafeEqual(token, this.env.API_TOKEN)) {
			return { username: 'admin', role: 'admin', displayName: 'Administrator' };
		}

		// 2. Signed Web Console Session Token (sess_...)
		if (token.startsWith('sess_')) {
			const payload = await verifySessionToken(token, this.signingSecret);
			if (!payload) return null;
			if (payload.role === 'admin' && payload.sub === 'admin') {
				return { username: 'admin', role: 'admin', displayName: 'Administrator' };
			}
			const row = this.db
				.exec<{
					username: string;
					display_name: string | null;
					max_wa_accounts: number;
					active: number;
				}>(
					`SELECT username, display_name, max_wa_accounts, active
					 FROM panel_users WHERE username = ?`,
					payload.sub
				)
				.toArray()[0];
			if (!row || row.active !== 1) return null;
			return {
				username: row.username,
				role: 'user',
				displayName: row.display_name,
				maxWaAccounts: row.max_wa_accounts,
			};
		}

		// 3. Per-User Scoped API Key (wsa_...)
		const userRow = this.db
			.exec<{
				username: string;
				display_name: string | null;
				max_wa_accounts: number;
				active: number;
			}>(
				`SELECT username, display_name, max_wa_accounts, active
				 FROM panel_users WHERE api_key = ?`,
				token
			)
			.toArray()[0];
		if (!userRow || userRow.active !== 1) return null;

		return {
			username: userRow.username,
			role: 'user',
			displayName: userRow.display_name,
			maxWaAccounts: userRow.max_wa_accounts,
		};
	}

	private getAccountOwner(accountId: string): string | null {
		const row = this.db
			.exec<{ owner_id: string }>(`SELECT owner_id FROM wa_accounts WHERE id = ?`, accountId)
			.toArray()[0];
		return row?.owner_id ?? null;
	}

	private getAccountStatus(accountId: string): string | null {
		const row = this.db
			.exec<{ status: string }>(`SELECT status FROM wa_accounts WHERE id = ?`, accountId)
			.toArray()[0];
		return row?.status ?? null;
	}

	private async fetchContainerQr(accountId: string): Promise<QrCacheEntry | null> {
		try {
			const res = await this.containerFetch(
				`http://container/internal/accounts/${encodeURIComponent(accountId)}/qr`
			);
			if (!res.ok) return null;
			const data = (await res.json()) as {
				qr?: string | null;
				updatedAt?: number | null;
			};
			if (!data.qr) return null;
			return { qr: data.qr, updatedAt: data.updatedAt ?? Date.now() };
		} catch {
			return null;
		}
	}

	private buildQrResponse(accountId: string, entry: QrCacheEntry): Response {
		try {
			return Response.json({
				accountId,
				qr: entry.qr,
				svg: renderSVG(entry.qr, { border: 1 }),
				updatedAt: entry.updatedAt,
			});
		} catch (err) {
			console.error(
				JSON.stringify({ event: 'qr_render_failed', accountId, error: String(err) })
			);
			return Response.json({ error: 'QR Code 生成失敗' }, { status: 500 });
		}
	}

	private canAccessAccount(principal: AuthPrincipal, accountId: string): boolean {
		if (principal.role === 'admin') return true;
		const owner = this.getAccountOwner(accountId);
		return owner === principal.username;
	}

	override async onStart(): Promise<void> {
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

		// 1. Internal bridge endpoints (already authenticated by Worker via INTERNAL_TOKEN)
		if (path.startsWith('/internal/')) {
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

			const contactsMatch = path.match(/^\/internal\/contacts\/([^/]+)$/);
			if (contactsMatch && method === 'POST') {
				const accountId = decodeURIComponent(contactsMatch[1]);
				return this.handleSyncContacts(accountId, request);
			}

			return Response.json({ error: 'Not Found' }, { status: 404 });
		}

		// 2. Public Console Login endpoint
		if (path === '/auth/login' && method === 'POST') {
			return this.handleLogin(request);
		}

		// 3. Authenticate all remaining HTTP & WebSocket endpoints
		const token = extractBearerToken(request);
		const principal = await this.resolvePrincipalFromToken(token);
		if (!principal) {
			return Response.json({ error: 'Unauthorized' }, { status: 401 });
		}

		// 4. WebSocket upgrade (scoped to principal)
		if (path === '/ws' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
			return this.handleWebSocketUpgrade(url, principal);
		}

		// 5. Current user profile & self-service endpoints
		if (path === '/auth/me' && method === 'GET') {
			return this.handleGetMe(principal);
		}
		if (path === '/auth/password' && method === 'POST') {
			return this.handleChangeOwnPassword(principal, request);
		}
		if (path === '/auth/rotate-key' && method === 'POST') {
			return this.handleRotateOwnKey(principal);
		}

		// 6. Admin-only User Account Management endpoints
		if (path === '/users' || path.startsWith('/users/')) {
			if (principal.role !== 'admin') {
				return Response.json({ error: 'Forbidden: Admin only' }, { status: 403 });
			}
			if (path === '/users' && method === 'GET') {
				return Response.json({ users: this.listPanelUsers() });
			}
			if (path === '/users' && method === 'POST') {
				return this.handleCreatePanelUser(request);
			}
			const rotateMatch = path.match(/^\/users\/([^/]+)\/rotate-key$/);
			if (rotateMatch && method === 'POST') {
				return this.handleRotateUserKey(decodeURIComponent(rotateMatch[1]));
			}
			const userMatch = path.match(/^\/users\/([^/]+)$/);
			if (userMatch) {
				const targetUser = decodeURIComponent(userMatch[1]);
				if (method === 'PATCH') return this.handleUpdatePanelUser(targetUser, request);
				if (method === 'DELETE') return this.handleDeletePanelUser(targetUser);
			}
		}

		// 7. Health & WhatsApp Account endpoints (tenant-scoped)
		if (path === '/health' && method === 'GET') {
			return this.handleHealth(principal, url);
		}

		if (path === '/accounts' && method === 'GET') {
			const ownerFilter =
				principal.role === 'admin'
					? url.searchParams.get('owner')?.trim() || undefined
					: principal.username;
			const accounts = await this.enrichAccountsWithStats(this.listAccounts(ownerFilter));
			return Response.json({ accounts });
		}

		if (path === '/accounts' && method === 'POST') {
			return this.handleCreateAccount(principal, request);
		}

		const qrMatch = path.match(/^\/accounts\/([^/]+)\/qr$/);
		if (qrMatch && method === 'GET') {
			const accountId = decodeURIComponent(qrMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			this.renewActivityTimeout();

			const cached = this.qrCache.get(accountId);
			if (cached) {
				return this.buildQrResponse(accountId, cached);
			}

			// The in-memory cache is lost whenever the Durable Object restarts. Ask
			// the container for its latest QR before giving up.
			let entry = await this.fetchContainerQr(accountId);

			// If the container has no active QR either, the pairing session may have
			// been stopped. Restart it (throttled) and briefly poll for a fresh QR.
			const status = this.getAccountStatus(accountId);
			if (
				!entry &&
				status &&
				status !== 'connected' &&
				status !== 'logged_out'
			) {
				const lastAttempt = this.qrStartAttempts.get(accountId) ?? 0;
				if (Date.now() - lastAttempt > 5000) {
					this.qrStartAttempts.set(accountId, Date.now());
					try {
						await this.containerFetch(
							`http://container/internal/accounts/${encodeURIComponent(accountId)}/start`,
							{ method: 'POST' }
						);
					} catch {
						// container unavailable; return pending below
					}
					for (let i = 0; i < 4 && !entry; i++) {
						await new Promise((r) => setTimeout(r, 600));
						entry = await this.fetchContainerQr(accountId);
					}
				}
			}

			if (entry) {
				this.qrCache.set(accountId, entry);
				return this.buildQrResponse(accountId, entry);
			}

			return Response.json(
				{
					error:
						status === 'connected'
							? '此裝置已連線，無需掃描 QR Code'
							: 'QR Code 尚未就緒，請稍候或按「重新連線」',
					status: status ?? undefined,
				},
				{ status: 404 }
			);
		}

		const pairCodeMatch = path.match(/^\/accounts\/([^/]+)\/pair-code$/);
		if (pairCodeMatch && method === 'POST') {
			const accountId = decodeURIComponent(pairCodeMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			const body = (await request.json()) as { phoneNumber?: string };
			this.renewActivityTimeout();
			const res = await this.containerFetch(
				`http://container/internal/accounts/${encodeURIComponent(accountId)}/pair-code`,
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(body),
				}
			);
			return new Response(await res.text(), {
				status: res.status,
				headers: { 'Content-Type': 'application/json' },
			});
		}

		const groupsMatch = path.match(/^\/accounts\/([^/]+)\/groups$/);
		if (groupsMatch && method === 'GET') {
			const accountId = decodeURIComponent(groupsMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			this.renewActivityTimeout();
			const res = await this.containerFetch(
				`http://container/internal/accounts/${encodeURIComponent(accountId)}/groups`
			);
			return new Response(await res.text(), {
				status: res.status,
				headers: { 'Content-Type': 'application/json' },
			});
		}

		const contactsListMatch = path.match(/^\/accounts\/([^/]+)\/contacts$/);
		if (contactsListMatch && method === 'GET') {
			const accountId = decodeURIComponent(contactsListMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			return this.handleListContacts(accountId, url);
		}

		const contactsSyncMatch = path.match(/^\/accounts\/([^/]+)\/contacts\/sync$/);
		if (contactsSyncMatch && method === 'POST') {
			const accountId = decodeURIComponent(contactsSyncMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			this.renewActivityTimeout();
			const res = await this.containerFetch(
				`http://container/internal/accounts/${encodeURIComponent(accountId)}/sync-contacts`,
				{ method: 'POST' }
			);
			return new Response(await res.text(), {
				status: res.status,
				headers: { 'Content-Type': 'application/json' },
			});
		}

		const webhookMatch = path.match(/^\/accounts\/([^/]+)\/webhook$/);
		if (webhookMatch && method === 'PUT') {
			const accountId = decodeURIComponent(webhookMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			return this.handleUpdateWebhook(accountId, request);
		}

		const webhookTestMatch = path.match(/^\/accounts\/([^/]+)\/webhook\/test$/);
		if (webhookTestMatch && method === 'POST') {
			const accountId = decodeURIComponent(webhookTestMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			return this.handleTestWebhook(accountId);
		}

		const reconnectMatch = path.match(/^\/accounts\/([^/]+)\/reconnect$/);
		if (reconnectMatch && method === 'POST') {
			const accountId = decodeURIComponent(reconnectMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			return this.handleStartAccount(accountId);
		}

		const sendMatch = path.match(/^\/accounts\/([^/]+)\/messages\/send$/);
		if (sendMatch && method === 'POST') {
			const accountId = decodeURIComponent(sendMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			const body = (await request.json()) as SendMessageInput;
			const sentBy = token?.startsWith('sess_')
				? `console:${principal.username}`
				: `api:${principal.username}`;
			const result = await this.sendMessage(accountId, body, sentBy);
			return Response.json(result, { status: result.ok ? 200 : 502 });
		}

		const chatsMatch = path.match(/^\/accounts\/([^/]+)\/chats$/);
		if (chatsMatch && method === 'GET') {
			const accountId = decodeURIComponent(chatsMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			return this.handleListChats(accountId);
		}

		const messagesMatch = path.match(/^\/accounts\/([^/]+)\/messages$/);
		if (messagesMatch && method === 'GET') {
			const accountId = decodeURIComponent(messagesMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			return this.handleListMessages(accountId, url);
		}

		const accountMatch = path.match(/^\/accounts\/([^/]+)$/);
		if (accountMatch && method === 'DELETE') {
			const accountId = decodeURIComponent(accountMatch[1]);
			if (!this.canAccessAccount(principal, accountId)) {
				return Response.json({ error: 'Forbidden' }, { status: 403 });
			}
			return this.handleDeleteAccount(accountId);
		}

		return Response.json({ error: 'Not Found' }, { status: 404 });
	}

	// --- Authentication & Multi-User Management ---

	private async handleLogin(request: Request): Promise<Response> {
		const body = (await request.json().catch(() => ({}))) as {
			username?: string;
			password?: string;
		};
		const username = (body.username?.trim().toLowerCase() || 'admin');
		const password = body.password ?? '';

		if (!password) {
			return Response.json({ error: '請輸入密碼' }, { status: 400 });
		}

		if (username === 'admin') {
			const adminPw = this.env.ADMIN_PASSWORD;
			const apiToken = this.env.API_TOKEN;
			const matchesAdminPw = adminPw ? timingSafeEqual(password, adminPw) : false;
			const matchesApiToken = apiToken ? timingSafeEqual(password, apiToken) : false;

			if (!matchesAdminPw && !matchesApiToken) {
				return Response.json({ error: '管理員帳號或密碼錯誤' }, { status: 401 });
			}

			const sessionToken = await signSessionToken(
				{ sub: 'admin', role: 'admin', exp: Date.now() + SESSION_TTL_MS },
				this.signingSecret
			);

			return Response.json({
				ok: true,
				token: sessionToken,
				user: {
					username: 'admin',
					displayName: 'Administrator',
					role: 'admin',
					apiKey: this.env.API_TOKEN ?? null,
				},
			});
		}

		const row = this.db
			.exec<{
				username: string;
				display_name: string | null;
				password_hash: string;
				password_salt: string;
				api_key: string;
				max_wa_accounts: number;
				active: number;
			}>(
				`SELECT username, display_name, password_hash, password_salt, api_key, max_wa_accounts, active
				 FROM panel_users WHERE username = ?`,
				username
			)
			.toArray()[0];

		if (!row || !(await verifyPassword(password, row.password_hash, row.password_salt))) {
			return Response.json({ error: '帳戶名稱或密碼錯誤' }, { status: 401 });
		}

		if (row.active !== 1) {
			return Response.json({ error: '此帳戶已被停用，請聯絡管理員' }, { status: 403 });
		}

		const sessionToken = await signSessionToken(
			{ sub: row.username, role: 'user', exp: Date.now() + SESSION_TTL_MS },
			this.signingSecret
		);

		return Response.json({
			ok: true,
			token: sessionToken,
			user: {
				username: row.username,
				displayName: row.display_name,
				role: 'user',
				apiKey: row.api_key,
				maxWaAccounts: row.max_wa_accounts,
			},
		});
	}

	private handleGetMe(principal: AuthPrincipal): Response {
		if (principal.role === 'admin') {
			return Response.json({
				user: {
					username: 'admin',
					displayName: 'Administrator',
					role: 'admin',
					apiKey: this.env.API_TOKEN ?? null,
				},
			});
		}

		const row = this.db
			.exec<{
				username: string;
				display_name: string | null;
				api_key: string;
				max_wa_accounts: number;
			}>(
				`SELECT username, display_name, api_key, max_wa_accounts
				 FROM panel_users WHERE username = ?`,
				principal.username
			)
			.toArray()[0];

		return Response.json({
			user: {
				username: principal.username,
				displayName: row?.display_name ?? principal.displayName,
				role: 'user',
				apiKey: row?.api_key ?? null,
				maxWaAccounts: row?.max_wa_accounts ?? 5,
			},
		});
	}

	private async handleChangeOwnPassword(
		principal: AuthPrincipal,
		request: Request
	): Promise<Response> {
		if (principal.role === 'admin') {
			return Response.json(
				{ error: 'Admin 密碼由 Cloudflare Secret (ADMIN_PASSWORD) 管理' },
				{ status: 400 }
			);
		}
		const body = (await request.json()) as {
			currentPassword?: string;
			newPassword?: string;
		};
		if (!body.currentPassword || !body.newPassword || body.newPassword.length < 6) {
			return Response.json({ error: '新密碼長度至少需 6 個字元' }, { status: 400 });
		}

		const row = this.db
			.exec<{ password_hash: string; password_salt: string }>(
				`SELECT password_hash, password_salt FROM panel_users WHERE username = ?`,
				principal.username
			)
			.toArray()[0];

		if (
			!row ||
			!(await verifyPassword(body.currentPassword, row.password_hash, row.password_salt))
		) {
			return Response.json({ error: '現有密碼不正確' }, { status: 401 });
		}

		const { hashHex, saltHex } = await hashPassword(body.newPassword);
		this.db.exec(
			`UPDATE panel_users SET password_hash = ?, password_salt = ? WHERE username = ?`,
			hashHex,
			saltHex,
			principal.username
		);
		return Response.json({ ok: true });
	}

	private handleRotateOwnKey(principal: AuthPrincipal): Response {
		if (principal.role === 'admin') {
			return Response.json(
				{ error: 'Admin Master API_TOKEN 由 Cloudflare Secret 管理' },
				{ status: 400 }
			);
		}
		return this.handleRotateUserKey(principal.username);
	}

	private listPanelUsers(): PanelUserSummary[] {
		const rows = this.db
			.exec<{
				username: string;
				display_name: string | null;
				api_key: string;
				max_wa_accounts: number;
				active: number;
				wa_account_count: number;
				created_at: number;
			}>(
				`SELECT u.username,
				        u.display_name,
				        u.api_key,
				        u.max_wa_accounts,
				        u.active,
				        u.created_at,
				        (SELECT COUNT(*) FROM wa_accounts a WHERE a.owner_id = u.username) AS wa_account_count
				 FROM panel_users u
				 ORDER BY u.created_at ASC`
			)
			.toArray();

		return rows.map((r) => ({
			username: r.username,
			display_name: r.display_name,
			api_key: r.api_key,
			max_wa_accounts: r.max_wa_accounts,
			active: r.active === 1,
			wa_account_count: r.wa_account_count,
			created_at: r.created_at,
		}));
	}

	private async handleCreatePanelUser(request: Request): Promise<Response> {
		const body = (await request.json()) as {
			username?: string;
			displayName?: string;
			password?: string;
			maxWaAccounts?: number;
		};
		const username = body.username?.trim().toLowerCase();
		if (!username || username === 'admin' || !/^[a-z0-9_-]{2,32}$/.test(username)) {
			return Response.json(
				{ error: '帳戶名稱須為 2–32 位小寫英文、數字、- 或 _（且不可為 admin）' },
				{ status: 400 }
			);
		}
		if (!body.password || body.password.length < 6) {
			return Response.json({ error: '密碼長度至少需 6 個字元' }, { status: 400 });
		}

		const exists = this.db
			.exec<{ username: string }>(
				`SELECT username FROM panel_users WHERE username = ?`,
				username
			)
			.toArray()[0];
		if (exists) {
			return Response.json({ error: `帳戶 "${username}" 已存在` }, { status: 409 });
		}

		const maxWa = Math.max(1, Math.min(Number(body.maxWaAccounts ?? 5), 50));
		const { hashHex, saltHex } = await hashPassword(body.password);
		const apiKey = generateRandomToken('wsa_', 24);
		const now = Date.now();

		this.db.exec(
			`INSERT INTO panel_users
			 (username, display_name, password_hash, password_salt, api_key, max_wa_accounts, active, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
			username,
			body.displayName?.trim() || null,
			hashHex,
			saltHex,
			apiKey,
			maxWa,
			now
		);

		return Response.json({
			ok: true,
			user: {
				username,
				display_name: body.displayName?.trim() || null,
				api_key: apiKey,
				max_wa_accounts: maxWa,
				active: true,
				wa_account_count: 0,
				created_at: now,
			},
		});
	}

	private async handleUpdatePanelUser(username: string, request: Request): Promise<Response> {
		if (username === 'admin') {
			return Response.json({ error: '不可修改內建 admin 帳戶' }, { status: 400 });
		}
		const existing = this.db
			.exec<{ username: string }>(
				`SELECT username FROM panel_users WHERE username = ?`,
				username
			)
			.toArray()[0];
		if (!existing) {
			return Response.json({ error: '找不到此帳戶' }, { status: 404 });
		}

		const body = (await request.json()) as {
			displayName?: string;
			password?: string;
			maxWaAccounts?: number;
			active?: boolean;
		};

		if (body.password !== undefined) {
			if (body.password.length < 6) {
				return Response.json({ error: '密碼長度至少需 6 個字元' }, { status: 400 });
			}
			const { hashHex, saltHex } = await hashPassword(body.password);
			this.db.exec(
				`UPDATE panel_users SET password_hash = ?, password_salt = ? WHERE username = ?`,
				hashHex,
				saltHex,
				username
			);
		}

		if (body.displayName !== undefined) {
			this.db.exec(
				`UPDATE panel_users SET display_name = ? WHERE username = ?`,
				body.displayName.trim() || null,
				username
			);
		}

		if (body.maxWaAccounts !== undefined) {
			const maxWa = Math.max(1, Math.min(Number(body.maxWaAccounts), 50));
			this.db.exec(
				`UPDATE panel_users SET max_wa_accounts = ? WHERE username = ?`,
				maxWa,
				username
			);
		}

		if (body.active !== undefined) {
			this.db.exec(
				`UPDATE panel_users SET active = ? WHERE username = ?`,
				body.active ? 1 : 0,
				username
			);
		}

		return Response.json({ ok: true, username });
	}

	private handleRotateUserKey(username: string): Response {
		const newKey = generateRandomToken('wsa_', 24);
		this.db.exec(`UPDATE panel_users SET api_key = ? WHERE username = ?`, newKey, username);
		return Response.json({ ok: true, username, apiKey: newKey });
	}

	private async handleDeletePanelUser(username: string): Promise<Response> {
		if (username === 'admin') {
			return Response.json({ error: '不可刪除 admin' }, { status: 400 });
		}
		// Cleanly log out and delete all WhatsApp bindings owned by this user
		const owned = this.db
			.exec<{ id: string }>(`SELECT id FROM wa_accounts WHERE owner_id = ?`, username)
			.toArray();
		for (const acc of owned) {
			await this.handleDeleteAccount(acc.id);
		}
		this.db.exec(`DELETE FROM panel_users WHERE username = ?`, username);
		return Response.json({ ok: true, username, deletedWaAccounts: owned.length });
	}

	// --- WebSocket Hibernation Handlers (Scoped per Principal) ---

	private handleWebSocketUpgrade(url: URL, principal: AuthPrincipal): Response {
		const accountFilter = url.searchParams.get('accountId')?.trim();
		if (accountFilter && !this.canAccessAccount(principal, accountFilter)) {
			return Response.json({ error: 'Forbidden' }, { status: 403 });
		}

		const pair = new WebSocketPair();
		const [client, server] = Object.values(pair);

		const tags = accountFilter
			? [`acct:${accountFilter}`]
			: principal.role === 'admin'
				? ['role:admin']
				: [`owner:${principal.username}`];

		this.ctx.acceptWebSocket(server, tags);
		const attachment: WsAttachment = {
			username: principal.username,
			role: principal.role,
		};
		server.serializeAttachment(attachment);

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

		const att = ws.deserializeAttachment() as WsAttachment | null;
		const principal: AuthPrincipal = {
			username: att?.username ?? '',
			role: att?.role ?? 'user',
			displayName: null,
		};

		if (!this.canAccessAccount(principal, cmd.accountId)) {
			ws.send(
				JSON.stringify({
					type: 'command.result',
					requestId: cmd.requestId,
					accountId: cmd.accountId,
					timestamp: Date.now(),
					data: { ok: false, error: 'Forbidden account access' },
				})
			);
			return;
		}

		if (cmd.type === 'message.send') {
			const result = await this.sendMessage(cmd.accountId, cmd.data, `ws:${principal.username}`);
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
		const owner = this.getAccountOwner(event.accountId);
		const sockets = new Set<WebSocket>([
			...this.ctx.getWebSockets('role:admin'),
			...this.ctx.getWebSockets(`acct:${event.accountId}`),
			...(owner ? this.ctx.getWebSockets(`owner:${owner}`) : []),
		]);
		for (const ws of sockets) {
			try {
				ws.send(payload);
			} catch {
				// Runtime cleans up broken sockets
			}
		}
	}

	// --- WhatsApp Account & Container Management ---

	private listAccounts(ownerId?: string): AccountRecord[] {
		const query = ownerId
			? `SELECT id, owner_id, label, wa_name, phone_number, avatar_url, status, webhook_url, webhook_secret, last_connected_at, created_at
			   FROM wa_accounts WHERE owner_id = ? ORDER BY created_at ASC`
			: `SELECT id, owner_id, label, wa_name, phone_number, avatar_url, status, webhook_url, webhook_secret, last_connected_at, created_at
			   FROM wa_accounts ORDER BY created_at ASC`;

		const rows = (
			ownerId
				? this.db.exec<{
						id: string;
						owner_id: string;
						label: string | null;
						wa_name: string | null;
						phone_number: string | null;
						avatar_url: string | null;
						status: AccountStatus;
						webhook_url: string | null;
						webhook_secret: string | null;
						last_connected_at: number | null;
						created_at: number;
				  }>(query, ownerId)
				: this.db.exec<{
						id: string;
						owner_id: string;
						label: string | null;
						wa_name: string | null;
						phone_number: string | null;
						avatar_url: string | null;
						status: AccountStatus;
						webhook_url: string | null;
						webhook_secret: string | null;
						last_connected_at: number | null;
						created_at: number;
				  }>(query)
		).toArray();

		return rows.map((r) => ({
			id: r.id,
			owner_id: r.owner_id,
			label: r.label,
			wa_name: r.wa_name,
			phone_number: r.phone_number,
			avatar_url: r.avatar_url,
			status: r.status,
			webhook_url: r.webhook_url,
			has_webhook_secret: Boolean(r.webhook_secret),
			last_connected_at: r.last_connected_at,
			created_at: r.created_at,
		}));
	}

	private async enrichAccountsWithStats(accounts: AccountRecord[]): Promise<AccountRecord[]> {
		if (accounts.length === 0) return accounts;
		await this.ensureD1Schema();
		try {
			const [msgStats, contactStats] = await this.env.DB.batch([
				this.env.DB.prepare(
					`SELECT account_id, COUNT(*) AS messages_count, COUNT(DISTINCT chat_jid) AS chats_count
					 FROM wa_messages GROUP BY account_id`
				),
				this.env.DB.prepare(
					`SELECT account_id, COUNT(*) AS contacts_count
					 FROM wa_contacts GROUP BY account_id`
				),
			]);

			const msgMap = new Map<string, { messages: number; chats: number }>();
			for (const r of (msgStats.results ?? []) as Array<{
				account_id: string;
				messages_count: number;
				chats_count: number;
			}>) {
				msgMap.set(r.account_id, {
					messages: Number(r.messages_count ?? 0),
					chats: Number(r.chats_count ?? 0),
				});
			}

			const contactMap = new Map<string, number>();
			for (const r of (contactStats.results ?? []) as Array<{
				account_id: string;
				contacts_count: number;
			}>) {
				contactMap.set(r.account_id, Number(r.contacts_count ?? 0));
			}

			return accounts.map((a) => ({
				...a,
				messages_count: msgMap.get(a.id)?.messages ?? 0,
				chats_count: msgMap.get(a.id)?.chats ?? 0,
				contacts_count: contactMap.get(a.id) ?? 0,
			}));
		} catch {
			return accounts;
		}
	}

	private async handleHealth(principal: AuthPrincipal, url: URL): Promise<Response> {
		const state = await this.getState();
		let containerHealth: { ok?: boolean; accounts?: Record<string, AccountStatus>; reachable?: boolean } | null = null;
		if (state.status === 'running' || state.status === 'healthy') {
			try {
				const res = await this.containerFetch('http://container/internal/ping');
				if (res.ok) {
					containerHealth = (await res.json()) as {
						ok?: boolean;
						accounts?: Record<string, AccountStatus>;
					};
				}
			} catch {
				containerHealth = { reachable: false };
			}
		}
		const ownerFilter =
			principal.role === 'admin'
				? url.searchParams.get('owner')?.trim() || undefined
				: principal.username;

		let accounts = await this.enrichAccountsWithStats(this.listAccounts(ownerFilter));

		// Reconcile stale DO SQLite status against live Container session status
		if (containerHealth?.ok && containerHealth.accounts) {
			const liveMap = containerHealth.accounts;
			accounts = accounts.map((acc) => {
				const liveStatus: AccountStatus =
					liveMap[acc.id] ?? (acc.status === 'logged_out' ? 'logged_out' : 'disconnected');
				if (liveStatus !== acc.status) {
					this.db.exec(`UPDATE wa_accounts SET status = ? WHERE id = ?`, liveStatus, acc.id);
					return { ...acc, status: liveStatus };
				}
				return acc;
			});
		}

		return Response.json({
			ok: true,
			user: {
				username: principal.username,
				role: principal.role,
				displayName: principal.displayName,
				maxWaAccounts: principal.maxWaAccounts,
			},
			containerState: state,
			containerHealth,
			version: this.env.CF_VERSION_METADATA ?? null,
			appVersion: APP_VERSION,
			accounts,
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
			const body = res.ok
				? ((await res.json()) as { ok?: boolean; accounts?: Record<string, AccountStatus> })
				: null;

			// Self-heal any non-logged_out accounts missing or stuck disconnected in the container
			if (body?.ok && body.accounts) {
				const activeRows = this.db
					.exec<{ id: string }>(
						`SELECT id FROM wa_accounts WHERE status != 'logged_out'`
					)
					.toArray();
				for (const row of activeRows) {
					const live = body.accounts[row.id];
					if (!live || live === 'disconnected') {
						await this.containerFetch(
							`http://container/internal/accounts/${encodeURIComponent(row.id)}/start`,
							{ method: 'POST' }
						).catch(() => undefined);
					}
				}
			}

			return Response.json({ active: true, pingOk: res.ok, container: body });
		} catch (err) {
			return Response.json(
				{ active: true, pingOk: false, error: String(err) },
				{ status: 503 }
			);
		}
	}

	private async handleCreateAccount(
		principal: AuthPrincipal,
		request: Request
	): Promise<Response> {
		const body = (await request.json()) as {
			id?: string;
			label?: string;
			ownerId?: string;
		};
		const id = body.id?.trim().toLowerCase();
		if (!id || !/^[a-z0-9_-]{1,32}$/.test(id)) {
			return Response.json(
				{ error: 'WhatsApp 代號須為 1–32 位小寫英文、數字、- 或 _' },
				{ status: 400 }
			);
		}

		const targetOwner =
			principal.role === 'admin'
				? (body.ownerId?.trim().toLowerCase() || 'admin')
				: principal.username;

		const existingOwner = this.getAccountOwner(id);
		if (existingOwner && existingOwner !== targetOwner && principal.role !== 'admin') {
			return Response.json(
				{ error: `代號 "${id}" 已被其他帳戶使用，請換另一個代號（例如 ${principal.username}_${id}）` },
				{ status: 409 }
			);
		}

		// Enforce quota for non-admin users when creating a new device
		if (principal.role !== 'admin' && !existingOwner) {
			const countRow = this.db
				.exec<{ cnt: number }>(
					`SELECT COUNT(*) AS cnt FROM wa_accounts WHERE owner_id = ?`,
					principal.username
				)
				.one();
			const maxAllowed = principal.maxWaAccounts ?? 5;
			if ((countRow?.cnt ?? 0) >= maxAllowed) {
				return Response.json(
					{ error: `已達此帳戶可綁定上限（最多 ${maxAllowed} 個 WhatsApp 號碼）` },
					{ status: 403 }
				);
			}
		}

		const now = Date.now();
		this.db.exec(
			`INSERT INTO wa_accounts (id, owner_id, label, status, created_at)
			 VALUES (?, ?, ?, 'connecting', ?)
			 ON CONFLICT(id) DO UPDATE SET
			   owner_id = excluded.owner_id,
			   label = COALESCE(excluded.label, wa_accounts.label),
			   status = 'connecting'`,
			id,
			targetOwner,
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
		this.qrStartAttempts.delete(accountId);
		this.db.exec(`DELETE FROM wa_auth_state WHERE account_id = ?`, accountId);
		this.db.exec(`DELETE FROM wa_accounts WHERE id = ?`, accountId);
		return Response.json({ accountId, deleted: true });
	}

	// --- Messaging & Outbox ---

	private async sendMessage(
		accountId: string,
		input: SendMessageInput,
		sentBy = 'system'
	): Promise<SendMessageResult> {
		if (!input.to || (!input.text && !input.mediaUrl && !(input.reactEmoji && input.reactMessageId))) {
			return {
				ok: false,
				error: 'Must provide `to` and `text`, `mediaUrl`, or `reactEmoji` + `reactMessageId`',
			};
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
				const normalizedChatJid = input.to.includes('@')
					? input.to
					: `${input.to.replace(/[^0-9]/g, '')}@s.whatsapp.net`;
				const now = Date.now();
				this.ctx.waitUntil(
					this.ensureD1Schema()
						.then(() =>
							this.env.DB.prepare(
								`INSERT OR IGNORE INTO wa_messages
								 (id, account_id, wa_message_id, chat_jid, sender_jid, is_group, direction, sent_by, text, media_key, media_mime, quoted_id, status, raw_timestamp, created_at)
								 VALUES (?, ?, ?, ?, 'me', ?, 'out', ?, ?, ?, ?, ?, 'sent', ?, ?)`
							)
								.bind(
									crypto.randomUUID(),
									accountId,
									result.waMessageId ?? idempotencyKey,
									normalizedChatJid,
									normalizedChatJid.endsWith('@g.us') ? 1 : 0,
									sentBy,
									input.text ?? (input.reactEmoji ? `[Reaction ${input.reactEmoji}]` : null),
									input.mediaUrl ?? null,
									input.mediaMime ?? null,
									input.replyToId ?? null,
									now,
									now
								)
								.run()
						)
						.catch(() => undefined)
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

	private async handleSyncContacts(accountId: string, request: Request): Promise<Response> {
		await this.ensureD1Schema();
		const body = (await request.json().catch(() => ({}))) as { contacts?: ContactSyncEntry[] };
		const contacts = body.contacts ?? [];
		if (contacts.length === 0) return Response.json({ ok: true, count: 0 });

		const now = Date.now();
		const stmts: D1PreparedStatement[] = [];
		for (const c of contacts.slice(0, 200)) {
			if (!c.jid) continue;
			stmts.push(
				this.env.DB.prepare(
					`INSERT INTO wa_contacts (account_id, jid, lid, name, avatar_url, updated_at)
					 VALUES (?, ?, ?, ?, ?, ?)
					 ON CONFLICT(account_id, jid) DO UPDATE SET
					   lid = COALESCE(excluded.lid, wa_contacts.lid),
					   name = COALESCE(NULLIF(excluded.name, ''), wa_contacts.name),
					   avatar_url = COALESCE(NULLIF(excluded.avatar_url, ''), wa_contacts.avatar_url),
					   updated_at = excluded.updated_at`
				).bind(accountId, c.jid, c.lid ?? null, c.name ?? null, c.avatarUrl ?? null, now)
			);
			// Merge historical @lid messages into the canonical phone JID if we learned the mapping
			if (c.lid && c.jid.endsWith('@s.whatsapp.net')) {
				stmts.push(
					this.env.DB.prepare(
						`UPDATE OR IGNORE wa_messages SET chat_jid = ?, chat_name = COALESCE(chat_name, ?)
						 WHERE account_id = ? AND chat_jid = ?`
					).bind(c.jid, c.name ?? null, accountId, c.lid)
				);
			}
		}

		if (stmts.length > 0) {
			await this.env.DB.batch(stmts);
		}
		return Response.json({ ok: true, count: contacts.length });
	}

	private async handleListContacts(accountId: string, url: URL): Promise<Response> {
		await this.ensureD1Schema();
		const q = url.searchParams.get('q')?.trim();
		const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 200), 1), 500);
		if (q) {
			const like = `%${q}%`;
			const { results } = await this.env.DB.prepare(
				`SELECT jid, lid, name, avatar_url, updated_at
				 FROM wa_contacts
				 WHERE account_id = ? AND (name LIKE ? OR jid LIKE ? OR lid LIKE ?)
				 ORDER BY COALESCE(NULLIF(name, ''), jid) ASC
				 LIMIT ?`
			)
				.bind(accountId, like, like, like, limit)
				.all();
			return Response.json({ accountId, contacts: results });
		}
		const { results } = await this.env.DB.prepare(
			`SELECT jid, lid, name, avatar_url, updated_at
			 FROM wa_contacts
			 WHERE account_id = ?
			 ORDER BY COALESCE(NULLIF(name, ''), jid) ASC
			 LIMIT ?`
		)
			.bind(accountId, limit)
			.all();
		return Response.json({ accountId, contacts: results });
	}

	private async handleListChats(accountId: string): Promise<Response> {
		await this.ensureD1Schema();
		const stmt = `
			SELECT m1.chat_jid,
			       COALESCE(NULLIF(c.name, ''), MAX(m1.chat_name)) AS chat_name,
			       c.avatar_url AS avatar_url,
			       MAX(m1.is_group) AS is_group,
			       MAX(m1.raw_timestamp) AS last_timestamp,
			       COUNT(*) AS message_count,
			       (SELECT m2.text FROM wa_messages m2
			        WHERE m2.account_id = m1.account_id AND m2.chat_jid = m1.chat_jid
			        ORDER BY m2.raw_timestamp DESC LIMIT 1) AS last_text
			FROM wa_messages m1
			LEFT JOIN wa_contacts c
			  ON c.account_id = m1.account_id AND (c.jid = m1.chat_jid OR c.lid = m1.chat_jid)
			WHERE m1.account_id = ?
			GROUP BY m1.chat_jid
			ORDER BY last_timestamp DESC
			LIMIT 100
		`;
		const { results } = await this.env.DB.prepare(stmt).bind(accountId).all();
		return Response.json({ accountId, chats: results });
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
				this.qrStartAttempts.delete(event.accountId);
			} else if (status === 'connected' || status === 'logged_out') {
				this.qrCache.delete(event.accountId);
				this.qrStartAttempts.delete(event.accountId);
			}

			this.db.exec(
				`UPDATE wa_accounts
				 SET status = ?,
				     phone_number = COALESCE(?, phone_number),
				     wa_name = COALESCE(?, wa_name),
				     avatar_url = COALESCE(?, avatar_url),
				     last_connected_at = CASE WHEN ? = 'connected' THEN ? ELSE last_connected_at END
				 WHERE id = ?`,
				status,
				event.data.phoneNumber ?? null,
				event.data.waName ?? null,
				event.data.avatarUrl ?? null,
				status,
				Date.now(),
				event.accountId
			);
		}

		if (event.type === 'message.received') {
			await this.ensureD1Schema();
			const msg = event.data;
			try {
				// Resolve @lid -> canonical @s.whatsapp.net JID from D1 wa_contacts if known
				let resolvedChatJid = msg.chatJid;
				let resolvedName = msg.chatName ?? null;
				if (resolvedChatJid.endsWith('@lid')) {
					const mapped = await this.env.DB.prepare(
						`SELECT jid, name FROM wa_contacts WHERE account_id = ? AND lid = ? LIMIT 1`
					)
						.bind(event.accountId, resolvedChatJid)
						.first<{ jid: string; name: string | null }>();
					if (mapped?.jid) {
						resolvedChatJid = mapped.jid;
						if (!resolvedName && mapped.name) resolvedName = mapped.name;
					}
				}

				const direction = msg.fromMe ? 'out' : 'in';
				const msgStatus = msg.fromMe ? 'sent' : 'received';
				const senderJid = msg.fromMe ? 'me' : msg.senderJid;
				const sentBy = msg.fromMe ? 'mobile' : 'client';

				await this.env.DB.prepare(
					`INSERT OR IGNORE INTO wa_messages
					 (id, account_id, wa_message_id, chat_jid, sender_jid, chat_name, is_group, direction, sent_by, text, media_key, media_mime, quoted_id, status, raw_timestamp, created_at)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
				)
					.bind(
						crypto.randomUUID(),
						event.accountId,
						msg.id,
						resolvedChatJid,
						senderJid,
						resolvedName,
						msg.isGroup ? 1 : 0,
						direction,
						sentBy,
						msg.text,
						msg.media?.key ?? null,
						msg.media?.mime ?? null,
						msg.quotedId,
						msgStatus,
						msg.rawTimestamp,
						Date.now()
					)
					.run();

				if (resolvedName) {
					await this.env.DB.prepare(
						`INSERT INTO wa_contacts (account_id, jid, lid, name, updated_at)
						 VALUES (?, ?, NULL, ?, ?)
						 ON CONFLICT(account_id, jid) DO UPDATE SET
						   name = COALESCE(NULLIF(wa_contacts.name, ''), excluded.name),
						   updated_at = excluded.updated_at`
					)
						.bind(event.accountId, resolvedChatJid, resolvedName, Date.now())
						.run();
				}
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
		if (!(event.type === 'message.received' && event.data.fromMe)) {
			this.enqueueWebhookIfConfigured(event);
		}
		return Response.json({ ok: true });
	}

	// --- Per-Account Outbound Webhook (GOWA-style HMAC signed delivery + retry) ---

	private async handleUpdateWebhook(accountId: string, request: Request): Promise<Response> {
		const body = (await request.json()) as {
			webhookUrl?: string | null;
			webhookSecret?: string | null;
		};
		const urlVal = body.webhookUrl?.trim() || null;
		if (urlVal && !/^https?:\/\//i.test(urlVal)) {
			return Response.json({ error: 'Webhook URL 必須以 http:// 或 https:// 開頭' }, { status: 400 });
		}

		if (body.webhookSecret !== undefined) {
			this.db.exec(
				`UPDATE wa_accounts SET webhook_url = ?, webhook_secret = ? WHERE id = ?`,
				urlVal,
				body.webhookSecret?.trim() || null,
				accountId
			);
		} else {
			this.db.exec(
				`UPDATE wa_accounts SET webhook_url = ? WHERE id = ?`,
				urlVal,
				accountId
			);
		}
		return Response.json({ ok: true, accountId, webhookUrl: urlVal });
	}

	private async handleTestWebhook(accountId: string): Promise<Response> {
		const row = this.db
			.exec<{ webhook_url: string | null; webhook_secret: string | null }>(
				`SELECT webhook_url, webhook_secret FROM wa_accounts WHERE id = ?`,
				accountId
			)
			.toArray()[0];

		if (!row?.webhook_url) {
			return Response.json({ error: '此號碼尚未設定 Webhook URL' }, { status: 400 });
		}

		const testPayload = {
			type: 'webhook.test',
			accountId,
			timestamp: Date.now(),
			data: { message: 'Test ping from WS-Connector internal console' },
		};

		try {
			const status = await this.deliverWebhookOnce(
				row.webhook_url,
				row.webhook_secret,
				testPayload
			);
			return Response.json({ ok: status >= 200 && status < 300, status });
		} catch (err) {
			return Response.json({ ok: false, error: String(err) }, { status: 502 });
		}
	}

	private enqueueWebhookIfConfigured(event: ServerEvent): void {
		const row = this.db
			.exec<{ webhook_url: string | null; webhook_secret: string | null }>(
				`SELECT webhook_url, webhook_secret FROM wa_accounts WHERE id = ?`,
				event.accountId
			)
			.toArray()[0];

		if (!row?.webhook_url) return;
		this.ctx.waitUntil(
			this.dispatchWebhookWithRetry(row.webhook_url, row.webhook_secret, event)
		);
	}

	private async deliverWebhookOnce(
		webhookUrl: string,
		webhookSecret: string | null,
		payloadObj: unknown
	): Promise<number> {
		const rawBody = JSON.stringify(payloadObj);
		const headers: Record<string, string> = {
			'Content-Type': 'application/json',
			'User-Agent': 'WS-Connector-Webhook/1.0',
		};
		if (webhookSecret) {
			headers['X-WS-Signature'] = await signHmacHex(rawBody, webhookSecret);
		}
		const res = await fetch(webhookUrl, {
			method: 'POST',
			headers,
			body: rawBody,
		});
		return res.status;
	}

	private async dispatchWebhookWithRetry(
		webhookUrl: string,
		webhookSecret: string | null,
		event: ServerEvent
	): Promise<void> {
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				const status = await this.deliverWebhookOnce(webhookUrl, webhookSecret, event);
				if (status >= 200 && status < 300) return;
				if (status >= 400 && status < 500 && status !== 429) return;
			} catch (err) {
				console.error(
					JSON.stringify({
						event: 'webhook_delivery_error',
						accountId: event.accountId,
						attempt: attempt + 1,
						error: String(err),
					})
				);
			}
			await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
		}
	}
}
