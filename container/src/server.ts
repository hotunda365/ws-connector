import http from 'node:http';
import { WhatsAppManager } from './manager';
import type { PresenceInput, SendMessageInput } from '../../src/shared/types';

const PORT = Number(process.env.PORT ?? 8080);
const GATEWAY_URL = process.env.GATEWAY_URL ?? 'http://localhost:8787';
const INTERNAL_TOKEN = process.env.INTERNAL_TOKEN ?? 'dev-internal-token';

const manager = new WhatsAppManager(GATEWAY_URL, INTERNAL_TOKEN);

function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		req.on('data', (chunk: Buffer) => chunks.push(chunk));
		req.on('end', () => {
			try {
				const raw = Buffer.concat(chunks).toString('utf8');
				resolve((raw ? JSON.parse(raw) : {}) as T);
			} catch (err) {
				reject(err);
			}
		});
		req.on('error', reject);
	});
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
	const data = JSON.stringify(body);
	res.writeHead(status, {
		'Content-Type': 'application/json',
		'Content-Length': Buffer.byteLength(data),
	});
	res.end(data);
}

const server = http.createServer(async (req, res) => {
	const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
	const path = url.pathname;
	const method = req.method ?? 'GET';

	try {
		if (path === '/internal/ping' && method === 'GET') {
			return sendJson(res, 200, {
				ok: true,
				uptimeSec: Math.floor(process.uptime()),
				accounts: manager.getStatusSummary(),
			});
		}

		const startMatch = path.match(/^\/internal\/accounts\/([^/]+)\/start$/);
		if (startMatch && method === 'POST') {
			const accountId = decodeURIComponent(startMatch[1]);
			await manager.startAccount(accountId);
			return sendJson(res, 200, { ok: true, accountId });
		}

		const qrMatch = path.match(/^\/internal\/accounts\/([^/]+)\/qr$/);
		if (qrMatch && method === 'GET') {
			const accountId = decodeURIComponent(qrMatch[1]);
			return sendJson(res, 200, manager.getQr(accountId));
		}

		const logoutMatch = path.match(/^\/internal\/accounts\/([^/]+)\/logout$/);
		if (logoutMatch && method === 'POST') {
			const accountId = decodeURIComponent(logoutMatch[1]);
			await manager.logoutAccount(accountId);
			return sendJson(res, 200, { ok: true, accountId });
		}

		const sendMatch = path.match(/^\/internal\/accounts\/([^/]+)\/send$/);
		if (sendMatch && method === 'POST') {
			const accountId = decodeURIComponent(sendMatch[1]);
			const body = await readJsonBody<SendMessageInput>(req);
			const result = await manager.sendMessage(accountId, body);
			return sendJson(res, result.ok ? 200 : 503, result);
		}

		const presenceMatch = path.match(/^\/internal\/accounts\/([^/]+)\/presence$/);
		if (presenceMatch && method === 'POST') {
			const accountId = decodeURIComponent(presenceMatch[1]);
			const body = await readJsonBody<PresenceInput>(req);
			const ok = await manager.sendPresence(accountId, body);
			return sendJson(res, ok ? 200 : 503, { ok });
		}

		const pairCodeMatch = path.match(/^\/internal\/accounts\/([^/]+)\/pair-code$/);
		if (pairCodeMatch && method === 'POST') {
			const accountId = decodeURIComponent(pairCodeMatch[1]);
			const body = await readJsonBody<{ phoneNumber?: string }>(req);
			const result = await manager.requestPairingCode(accountId, body.phoneNumber ?? '');
			return sendJson(res, result.ok ? 200 : 400, result);
		}

		const groupsMatch = path.match(/^\/internal\/accounts\/([^/]+)\/groups$/);
		if (groupsMatch && method === 'GET') {
			const accountId = decodeURIComponent(groupsMatch[1]);
			const result = await manager.listGroups(accountId);
			return sendJson(res, result.ok ? 200 : 503, result);
		}

		const syncContactsMatch = path.match(/^\/internal\/accounts\/([^/]+)\/sync-contacts$/);
		if (syncContactsMatch && method === 'POST') {
			const accountId = decodeURIComponent(syncContactsMatch[1]);
			const result = await manager.syncContacts(accountId);
			return sendJson(res, result.ok ? 200 : 503, result);
		}

		return sendJson(res, 404, { error: 'Not Found' });
	} catch (err) {
		return sendJson(res, 500, {
			ok: false,
			error: err instanceof Error ? err.message : String(err),
		});
	}
});

server.listen(PORT, '0.0.0.0', () => {
	console.log(JSON.stringify({ event: 'container_server_started', port: PORT }));
});

let shuttingDown = false;
async function handleShutdown(signal: string): Promise<void> {
	if (shuttingDown) return;
	shuttingDown = true;
	console.log(JSON.stringify({ event: 'container_shutdown_start', signal }));
	await manager.shutdownAll();
	server.close(() => {
		process.exit(0);
	});
	setTimeout(() => process.exit(0), 4000).unref();
}

process.on('SIGTERM', () => void handleShutdown('SIGTERM'));
process.on('SIGINT', () => void handleShutdown('SIGINT'));
