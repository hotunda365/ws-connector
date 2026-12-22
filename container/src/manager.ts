import makeWASocket, {
	DisconnectReason,
	fetchLatestBaileysVersion,
	type AnyMessageContent,
	type WAMessage,
	type WASocket,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import { useBridgeAuthState, type BridgeAuthStateResult } from './auth-bridge';
import { extractAndUploadMedia } from './media';
import { AccountSendQueue } from './send-queue';
import type {
	AccountStatus,
	ContactSyncEntry,
	GroupSummary,
	PresenceInput,
	SendMessageInput,
	SendMessageResult,
	ServerEvent,
} from '../../src/shared/types';

interface AccountSession {
	accountId: string;
	socket: WASocket | null;
	auth: BridgeAuthStateResult | null;
	queue: AccountSendQueue;
	lidToJid: Map<string, string>;
	jidToName: Map<string, string>;
	status: AccountStatus;
	qr: string | null;
	qrUpdatedAt: number | null;
	reconnectAttempts: number;
	reconnectTimer: ReturnType<typeof setTimeout> | null;
	stopped: boolean;
}

export interface AccountQrState {
	qr: string | null;
	updatedAt: number | null;
	status: AccountStatus | null;
}

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });

/** Unwrap WhatsApp container wrappers (deviceSentMessage, ephemeralMessage, viewOnceMessage). */
function unwrapMessageContent(m: WAMessage['message']): WAMessage['message'] {
	let cur = m;
	for (let i = 0; i < 4 && cur; i++) {
		if (cur.deviceSentMessage?.message) {
			cur = cur.deviceSentMessage.message;
		} else if (cur.ephemeralMessage?.message) {
			cur = cur.ephemeralMessage.message;
		} else if (cur.viewOnceMessage?.message) {
			cur = cur.viewOnceMessage.message;
		} else if (cur.viewOnceMessageV2?.message) {
			cur = cur.viewOnceMessageV2.message;
		} else {
			break;
		}
	}
	return cur;
}

function extractText(msg: WAMessage): string | null {
	const m = unwrapMessageContent(msg.message);
	if (!m) return null;
	return (
		m.conversation ??
		m.extendedTextMessage?.text ??
		m.imageMessage?.caption ??
		m.videoMessage?.caption ??
		m.documentMessage?.caption ??
		null
	);
}

function extractQuotedId(msg: WAMessage): string | null {
	const m = unwrapMessageContent(msg.message);
	if (!m) return null;
	return (
		m.extendedTextMessage?.contextInfo?.stanzaId ??
		m.imageMessage?.contextInfo?.stanzaId ??
		m.videoMessage?.contextInfo?.stanzaId ??
		null
	);
}

function normalizeJid(to: string): string {
	if (to.includes('@')) return to;
	const digits = to.replace(/[^0-9]/g, '');
	return `${digits}@s.whatsapp.net`;
}

/** Turn a raw Baileys/WhatsApp error into something the dashboard can show a human. */
function describeSendError(err: unknown): string {
	const e = err as {
		message?: string;
		output?: { statusCode?: number; payload?: { statusCode?: number; error?: string; message?: string } };
		data?: unknown;
	};
	const msg = e?.message ?? String(err);
	const code = e?.output?.statusCode ?? e?.output?.payload?.statusCode ?? e?.data;
	const detail = code ? `${msg} (${String(code)})` : msg;
	const lower = msg.toLowerCase();
	if (lower.includes('bad-request')) {
		return `WhatsApp 拒絕咗呢個請求 [${detail}]：通常係收件號碼未開 WhatsApp、或者帳號被限制發送／尚未完成同步。請確認號碼連國碼（例：85291234567）`;
	}
	if (lower.includes('not-acceptable') || lower.includes('not-accepted')) {
		return `WhatsApp 唔接受呢個收件人 [${detail}]：號碼可能未註冊 WhatsApp`;
	}
	if (lower.includes('not-authorized') || lower.includes('forbidden')) {
		return `WhatsApp 授權失敗 [${detail}]：可能需要重新配對裝置`;
	}
	return detail;
}

export class WhatsAppManager {
	private sessions = new Map<string, AccountSession>();

	constructor(
		private readonly gatewayUrl: string,
		private readonly internalToken: string
	) {}

	getStatusSummary(): Record<string, AccountStatus> {
		const out: Record<string, AccountStatus> = {};
		for (const [id, session] of this.sessions.entries()) {
			out[id] = session.status;
		}
		return out;
	}

	getQr(accountId: string): AccountQrState {
		const session = this.sessions.get(accountId);
		if (!session) {
			return { qr: null, updatedAt: null, status: null };
		}
		return {
			qr: session.qr,
			updatedAt: session.qrUpdatedAt,
			status: session.status,
		};
	}

	private async emitEvent(event: ServerEvent): Promise<void> {
		try {
			await fetch(`${this.gatewayUrl.replace(/\/$/, '')}/internal/events`, {
				method: 'POST',
				headers: {
					Authorization: `Bearer ${this.internalToken}`,
					'Content-Type': 'application/json',
				},
				body: JSON.stringify(event),
			});
		} catch (err) {
			logger.error({ err, eventType: event.type }, 'Failed to emit event to gateway');
		}
	}

	private async emitContacts(accountId: string, contacts: ContactSyncEntry[]): Promise<void> {
		if (contacts.length === 0) return;
		try {
			await fetch(
				`${this.gatewayUrl.replace(/\/$/, '')}/internal/contacts/${encodeURIComponent(accountId)}`,
				{
					method: 'POST',
					headers: {
						Authorization: `Bearer ${this.internalToken}`,
						'Content-Type': 'application/json',
					},
					body: JSON.stringify({ contacts }),
				}
			);
		} catch (err) {
			logger.error({ err, accountId }, 'Failed to sync contacts to gateway');
		}
	}

	private cacheContacts(
		session: AccountSession,
		rawContacts: Array<{ id?: string; lid?: string; name?: string; notify?: string; verifiedName?: string }>
	): ContactSyncEntry[] {
		const out: ContactSyncEntry[] = [];
		for (const c of rawContacts) {
			const jid = c.id?.trim();
			if (!jid) continue;
			const lid = c.lid?.trim() || null;
			const displayName = c.name?.trim() || c.verifiedName?.trim() || c.notify?.trim() || null;

			if (lid && jid.endsWith('@s.whatsapp.net')) {
				session.lidToJid.set(lid, jid);
			}
			if (displayName) {
				session.jidToName.set(jid, displayName);
				if (lid) session.jidToName.set(lid, displayName);
			}
			if (lid || displayName) {
				out.push({ jid, lid, name: displayName });
			}
		}
		return out;
	}

	async startAccount(accountId: string): Promise<void> {
		let session = this.sessions.get(accountId);
		if (session) {
			session.stopped = false;
			if (session.reconnectTimer) {
				clearTimeout(session.reconnectTimer);
				session.reconnectTimer = null;
			}
			if (
				session.socket &&
				(session.status === 'connected' ||
					session.status === 'connecting' ||
					(session.status === 'qr_required' && session.qr))
			) {
				return;
			}
			// Clean up any stale socket before reconnecting so we never end up with
			// two Baileys sockets emitting events for the same account.
			if (session.socket) {
				try {
					session.socket.end(undefined);
				} catch {
					// ignore
				}
				session.socket = null;
			}
		} else {
			session = {
				accountId,
				socket: null,
				auth: null,
				queue: new AccountSendQueue(),
				lidToJid: new Map(),
				jidToName: new Map(),
				status: 'connecting',
				qr: null,
				qrUpdatedAt: null,
				reconnectAttempts: 0,
				reconnectTimer: null,
				stopped: false,
			};
			this.sessions.set(accountId, session);
		}

		await this.connectSession(session);
	}

	private async connectSession(session: AccountSession): Promise<void> {
		const { accountId } = session;
		session.status = 'connecting';
		session.qr = null;
		session.qrUpdatedAt = null;

		if (session.socket) {
			try {
				session.socket.end(undefined);
			} catch {
				// ignore
			}
			session.socket = null;
		}

		const auth = await useBridgeAuthState(accountId, this.gatewayUrl, this.internalToken);
		session.auth = auth;

		const versionInfo = await fetchLatestBaileysVersion().catch((err) => {
			logger.warn({ err, accountId }, 'Failed to fetch latest Baileys version, using bundled default');
			return null;
		});
		const sock = makeWASocket({
			...(versionInfo ? { version: versionInfo.version } : {}),
			auth: auth.state,
			logger: pino({ level: 'silent' }),
			printQRInTerminal: false,
			browser: ['WS-Connector', 'Chrome', '1.0.0'],
			markOnlineOnConnect: false,
		});
		session.socket = sock;

		sock.ev.on('creds.update', async () => {
			if (session.socket !== sock) return;
			try {
				await auth.saveCreds();
			} catch (err) {
				logger.error({ err, accountId }, 'Failed to persist creds');
			}
		});

		sock.ev.on('connection.update', async (update) => {
			if (session.socket !== sock) return;
			const { connection, lastDisconnect, qr } = update;

			if (qr) {
				session.status = 'qr_required';
				session.qr = qr;
				session.qrUpdatedAt = Date.now();
				await this.emitEvent({
					type: 'connection.update',
					accountId,
					timestamp: Date.now(),
					data: { status: 'qr_required', qr },
				});
			}

			if (connection === 'open') {
				session.status = 'connected';
				session.qr = null;
				session.qrUpdatedAt = null;
				session.reconnectAttempts = 0;
				const phoneNumber = sock.user?.id?.split(':')[0];
				const waName = sock.user?.name?.trim() || null;
				const ownJid = phoneNumber ? `${phoneNumber}@s.whatsapp.net` : sock.user?.id;
				const avatarUrl = ownJid
					? await sock.profilePictureUrl(ownJid, 'image').catch(() => null)
					: null;
				logger.info({ accountId, phoneNumber, waName, hasAvatar: Boolean(avatarUrl) }, 'WhatsApp connected');
				await this.emitEvent({
					type: 'connection.update',
					accountId,
					timestamp: Date.now(),
					data: { status: 'connected', phoneNumber, waName, avatarUrl },
				});
				void this.syncContactsAndGroups(accountId, session, sock).catch((err) => {
					logger.warn({ err, accountId }, 'Initial contacts/groups sync failed');
				});
			}

			if (connection === 'close') {
				session.qr = null;
				session.qrUpdatedAt = null;
				const statusCode = (
					lastDisconnect?.error as { output?: { statusCode?: number } } | undefined
				)?.output?.statusCode;
				const isLoggedOut = statusCode === DisconnectReason.loggedOut;

				if (session.stopped || isLoggedOut) {
					session.status = isLoggedOut ? 'logged_out' : 'disconnected';
					logger.warn({ accountId, statusCode }, 'WhatsApp session closed permanently');
					await this.emitEvent({
						type: 'connection.update',
						accountId,
						timestamp: Date.now(),
						data: {
							status: session.status,
							reason: isLoggedOut ? 'logged_out' : `closed_${statusCode ?? 'unknown'}`,
						},
					});
					return;
				}

				session.status = 'disconnected';
				await this.emitEvent({
					type: 'connection.update',
					accountId,
					timestamp: Date.now(),
					data: { status: 'disconnected', reason: `code_${statusCode ?? 'unknown'}` },
				});

				// Exponential backoff: 1s, 2s, 4s, ... max 30s
				const delayMs = Math.min(1000 * 2 ** session.reconnectAttempts, 30_000);
				session.reconnectAttempts += 1;
				logger.info({ accountId, delayMs, statusCode }, 'Scheduling WhatsApp reconnect');
				session.reconnectTimer = setTimeout(() => {
					if (!session.stopped) {
						void this.connectSession(session);
					}
				}, delayMs);
			}
		});

		sock.ev.on('messaging-history.set', async ({ contacts, chats }) => {
			if (session.socket !== sock) return;
			const synced = this.cacheContacts(session, contacts ?? []);
			for (const chat of chats ?? []) {
				if (chat.id && chat.name) {
					session.jidToName.set(chat.id, chat.name);
					synced.push({ jid: chat.id, name: chat.name });
				}
			}
			if (synced.length > 0) {
				await this.emitContacts(accountId, synced.slice(0, 500));
			}
		});

		sock.ev.on('contacts.upsert', async (contacts) => {
			if (session.socket !== sock) return;
			const synced = this.cacheContacts(session, contacts);
			if (synced.length > 0) await this.emitContacts(accountId, synced);
		});

		sock.ev.on('contacts.update', async (contacts) => {
			if (session.socket !== sock) return;
			const synced = this.cacheContacts(session, contacts);
			if (synced.length > 0) await this.emitContacts(accountId, synced);
		});

		sock.ev.on('groups.upsert', async (groups) => {
			if (session.socket !== sock) return;
			const synced: ContactSyncEntry[] = [];
			for (const g of groups) {
				if (g.id && g.subject) {
					session.jidToName.set(g.id, g.subject);
					synced.push({ jid: g.id, name: g.subject });
				}
			}
			if (synced.length > 0) await this.emitContacts(accountId, synced);
		});

		sock.ev.on('groups.update', async (groups) => {
			if (session.socket !== sock) return;
			const synced: ContactSyncEntry[] = [];
			for (const g of groups) {
				if (g.id && g.subject) {
					session.jidToName.set(g.id, g.subject);
					synced.push({ jid: g.id, name: g.subject });
				}
			}
			if (synced.length > 0) await this.emitContacts(accountId, synced);
		});

		sock.ev.on('messages.upsert', async ({ messages, type }) => {
			if (session.socket !== sock) return;
			if (type !== 'notify' && type !== 'append') return;
			for (const msg of messages) {
				if (!msg.message) continue;
				const fromMe = !!msg.key.fromMe;
				const rawChatJid = msg.key.remoteJid ?? '';
				if (!rawChatJid || rawChatJid === 'status@broadcast') continue;

				const ts =
					typeof msg.messageTimestamp === 'number'
						? msg.messageTimestamp * 1000
						: Number(msg.messageTimestamp ?? Math.floor(Date.now() / 1000)) * 1000;

				if (type === 'append' && Date.now() - ts > 15 * 60 * 1000) continue;

				// Learn LID <-> Phone JID mapping (supports Baileys v6 senderLid & v7 remoteJidAlt)
				const keyExtra = msg.key as {
					senderLid?: string;
					participantLid?: string;
					remoteJidAlt?: string;
				};
				if (keyExtra.senderLid && rawChatJid.endsWith('@s.whatsapp.net')) {
					session.lidToJid.set(keyExtra.senderLid, rawChatJid);
				}
				if (keyExtra.remoteJidAlt && rawChatJid.endsWith('@lid') && keyExtra.remoteJidAlt.endsWith('@s.whatsapp.net')) {
					session.lidToJid.set(rawChatJid, keyExtra.remoteJidAlt);
				}

				const chatJid = rawChatJid.endsWith('@lid')
					? (session.lidToJid.get(rawChatJid) ?? rawChatJid)
					: rawChatJid;

				const rawSenderJid = msg.key.participant ?? chatJid;
				const senderJid = rawSenderJid.endsWith('@lid')
					? (session.lidToJid.get(rawSenderJid) ?? rawSenderJid)
					: rawSenderJid;

				const isGroup = chatJid.endsWith('@g.us');
				let chatName = session.jidToName.get(chatJid) ?? session.jidToName.get(rawChatJid) ?? null;

				if (!chatName && isGroup) {
					try {
						const meta = await sock.groupMetadata(chatJid);
						if (meta?.subject) {
							chatName = meta.subject;
							session.jidToName.set(chatJid, meta.subject);
						}
					} catch {
						// Ignore metadata fetch errors
					}
				} else if (!isGroup && msg.pushName && !fromMe) {
					if (!chatName) chatName = msg.pushName;
					if (!session.jidToName.has(chatJid)) {
						session.jidToName.set(chatJid, msg.pushName);
					}
				}

				let media = null;
				try {
					media = await extractAndUploadMedia(
						accountId,
						msg,
						this.gatewayUrl,
						this.internalToken
					);
				} catch (err) {
					logger.error({ err, accountId, msgId: msg.key.id }, 'Media offload failed');
				}

				await this.emitEvent({
					type: 'message.received',
					accountId,
					timestamp: Date.now(),
					data: {
						id: msg.key.id ?? `${Date.now()}`,
						chatJid,
						senderJid,
						chatName,
						isGroup,
						fromMe,
						text: extractText(msg),
						media,
						quotedId: extractQuotedId(msg),
						rawTimestamp: ts,
					},
				});
			}
		});

		sock.ev.on('messages.update', async (updates) => {
			if (session.socket !== sock) return;
			for (const u of updates) {
				const statusNum = u.update.status;
				if (!u.key.id || !u.key.remoteJid || statusNum == null) continue;
				const mapped =
					statusNum >= 4 ? 'read' : statusNum === 3 ? 'delivered' : statusNum === 2 ? 'sent' : null;
				if (!mapped) continue;

				await this.emitEvent({
					type: 'message.ack',
					accountId,
					timestamp: Date.now(),
					data: {
						waMessageId: u.key.id,
						chatJid: u.key.remoteJid,
						status: mapped,
					},
				});
			}
		});
	}

	async sendMessage(accountId: string, input: SendMessageInput): Promise<SendMessageResult> {
		const session = this.sessions.get(accountId);
		if (!session || !session.socket || session.status !== 'connected') {
			return { ok: false, error: `Account "${accountId}" is not connected` };
		}

		const sock = session.socket;
		const jid = normalizeJid(input.to);

		return session.queue.enqueue(async () => {
			let content: AnyMessageContent;
			if (input.reactEmoji && input.reactMessageId) {
				content = {
					react: {
						text: input.reactEmoji,
						key: {
							remoteJid: jid,
							id: input.reactMessageId,
						},
					},
				};
			} else if (input.mediaUrl) {
				const mime = (input.mediaMime ?? '').toLowerCase();
				if (mime.startsWith('image/')) {
					content = { image: { url: input.mediaUrl }, caption: input.text };
				} else if (mime.startsWith('video/')) {
					content = { video: { url: input.mediaUrl }, caption: input.text };
				} else if (mime.startsWith('audio/')) {
					content = { audio: { url: input.mediaUrl }, mimetype: mime };
				} else {
					content = {
						document: { url: input.mediaUrl },
						mimetype: mime || 'application/octet-stream',
						fileName: 'attachment',
						caption: input.text,
					};
				}
			} else {
				content = { text: input.text ?? '' };
			}

			try {
				const sent = await sock.sendMessage(jid, content);
				return {
					ok: true,
					waMessageId: sent?.key.id ?? undefined,
				};
			} catch (err) {
				const e = err as { message?: string; data?: unknown; output?: { statusCode?: number } };
				logger.error(
					{
						accountId,
						jid,
						message: e?.message,
						data: e?.data,
						statusCode: e?.output?.statusCode,
						stack: (err as Error)?.stack,
					},
					'sendMessage failed'
				);
				return { ok: false, error: describeSendError(err) };
			}
		});
	}

	async requestPairingCode(
		accountId: string,
		phoneNumber: string
	): Promise<{ ok: boolean; code?: string; error?: string }> {
		const digits = phoneNumber.replace(/[^0-9]/g, '');
		if (digits.length < 8) {
			return { ok: false, error: '請輸入連國碼嘅完整電話號碼（例如 85291234567）' };
		}
		await this.startAccount(accountId);
		const session = this.sessions.get(accountId);
		if (!session?.socket) {
			return { ok: false, error: 'Socket 尚未就緒，請稍後再試' };
		}
		if (session.status === 'connected') {
			return { ok: false, error: '此帳號已經連線，無需再配對' };
		}
		// Give socket a brief moment to complete WebSocket handshake before requesting pairing code
		await new Promise((r) => setTimeout(r, 1500));
		const rawCode = await session.socket.requestPairingCode(digits);
		const formatted =
			rawCode.length === 8 ? `${rawCode.slice(0, 4)}-${rawCode.slice(4)}` : rawCode;
		return { ok: true, code: formatted };
	}

	private async syncContactsAndGroups(
		accountId: string,
		session: AccountSession,
		sock: WASocket
	): Promise<number> {
		const entries = new Map<string, ContactSyncEntry>();

		// 1. Sync all participating groups
		try {
			const groups = await sock.groupFetchAllParticipating();
			for (const g of Object.values(groups)) {
				if (g.id) {
					if (g.subject) session.jidToName.set(g.id, g.subject);
					entries.set(g.id, { jid: g.id, name: g.subject ?? null });
				}
			}
		} catch (err) {
			logger.warn({ err, accountId }, 'Failed to fetch groups during sync');
		}

		// 2. Include cached contacts
		for (const [jid, name] of session.jidToName.entries()) {
			if (!entries.has(jid)) {
				entries.set(jid, { jid, name });
			}
		}
		for (const [lid, jid] of session.lidToJid.entries()) {
			const existing = entries.get(jid) ?? { jid, name: session.jidToName.get(jid) ?? null };
			existing.lid = lid;
			entries.set(jid, existing);
		}

		// 3. Fetch profile pictures for up to 25 contacts/groups with gentle pacing
		let avatarFetched = 0;
		for (const entry of entries.values()) {
			if (avatarFetched >= 25) break;
			if (!entry.jid || entry.jid.endsWith('@lid')) continue;
			try {
				const pic = await sock.profilePictureUrl(entry.jid, 'image');
				if (pic) entry.avatarUrl = pic;
			} catch {
				// Privacy setting or no avatar
			}
			avatarFetched += 1;
			await new Promise((r) => setTimeout(r, 120));
		}

		const list = Array.from(entries.values());
		if (list.length > 0) {
			await this.emitContacts(accountId, list);
		}
		return list.length;
	}

	async syncContacts(
		accountId: string
	): Promise<{ ok: boolean; synced?: number; avatarUrl?: string | null; error?: string }> {
		const session = this.sessions.get(accountId);
		if (!session?.socket || session.status !== 'connected') {
			return { ok: false, error: `Account "${accountId}" 尚未連線` };
		}
		const sock = session.socket;
		const phoneNumber = sock.user?.id?.split(':')[0];
		const ownJid = phoneNumber ? `${phoneNumber}@s.whatsapp.net` : sock.user?.id;
		const avatarUrl = ownJid
			? await sock.profilePictureUrl(ownJid, 'image').catch(() => null)
			: null;

		if (avatarUrl) {
			await this.emitEvent({
				type: 'connection.update',
				accountId,
				timestamp: Date.now(),
				data: { status: 'connected', phoneNumber, avatarUrl },
			});
		}

		const synced = await this.syncContactsAndGroups(accountId, session, sock);
		return { ok: true, synced, avatarUrl };
	}

	async listGroups(
		accountId: string
	): Promise<{ ok: boolean; groups?: GroupSummary[]; error?: string }> {
		const session = this.sessions.get(accountId);
		if (!session?.socket || session.status !== 'connected') {
			return { ok: false, error: `Account "${accountId}" 尚未連線` };
		}
		const map = await session.socket.groupFetchAllParticipating();
		const groups: GroupSummary[] = Object.values(map)
			.map((g) => ({
				jid: g.id,
				subject: g.subject || g.id,
				size: g.participants?.length ?? 0,
			}))
			.sort((a, b) => a.subject.localeCompare(b.subject));
		return { ok: true, groups };
	}

	async sendPresence(accountId: string, input: PresenceInput): Promise<boolean> {
		const session = this.sessions.get(accountId);
		if (!session?.socket || session.status !== 'connected') return false;
		await session.socket.sendPresenceUpdate(input.presence, normalizeJid(input.chatJid));
		return true;
	}

	async logoutAccount(accountId: string): Promise<void> {
		const session = this.sessions.get(accountId);
		if (!session) return;
		session.stopped = true;
		session.qr = null;
		session.qrUpdatedAt = null;
		if (session.reconnectTimer) {
			clearTimeout(session.reconnectTimer);
			session.reconnectTimer = null;
		}
		try {
			await session.socket?.logout();
		} catch {
			session.socket?.end(undefined);
		}
		await session.auth?.clearState();
		this.sessions.delete(accountId);
	}

	async shutdownAll(): Promise<void> {
		logger.info({ count: this.sessions.size }, 'Gracefully shutting down all WhatsApp sessions');
		const tasks: Promise<void>[] = [];
		for (const session of this.sessions.values()) {
			session.stopped = true;
			if (session.reconnectTimer) {
				clearTimeout(session.reconnectTimer);
				session.reconnectTimer = null;
			}
			tasks.push(
				(async () => {
					try {
						if (session.auth) {
							await session.auth.saveCreds();
							await session.auth.flush();
						}
					} catch (err) {
						logger.warn({ err, accountId: session.accountId }, 'Flush creds on shutdown failed');
					}
					try {
						session.socket?.end(undefined);
					} catch {
						// ignore
					}
				})()
			);
		}
		await Promise.allSettled(tasks);
	}
}
