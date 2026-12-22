import { timingSafeEqual } from './crypto-auth';
import { WhatsAppHub, type GatewayEnv } from './hub';
import { DASHBOARD_HTML } from './ui';
import { APP_VERSION } from '../version';

export { WhatsAppHub };

const HUB_INSTANCE_NAME = 'primary';

function extractBearerToken(request: Request): string | null {
	const authHeader = request.headers.get('Authorization');
	if (authHeader?.startsWith('Bearer ')) {
		return authHeader.slice(7).trim();
	}
	const url = new URL(request.url);
	return url.searchParams.get('token');
}

export default {
	async fetch(request: Request, env: GatewayEnv): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname;

		// 0. Web Dashboard UI shell
		if (request.method === 'GET' && (path === '/' || path === '/ui')) {
			const meta = env.CF_VERSION_METADATA;
			const html = DASHBOARD_HTML.replaceAll('__APP_VERSION__', APP_VERSION)
				.replaceAll('__BUILD_TAG__', meta?.tag || '—')
				.replaceAll('__BUILD_ID__', meta?.id || '—')
				.replaceAll('__BUILD_TIME__', meta?.timestamp || '—');
			return new Response(html, {
				headers: {
					'Content-Type': 'text/html; charset=utf-8',
					'Cache-Control': 'no-store',
					'X-Frame-Options': 'DENY',
					'X-Content-Type-Options': 'nosniff',
				},
			});
		}
		if (request.method === 'GET' && path === '/favicon.ico') {
			return new Response(null, { status: 204 });
		}

		const hub = env.WHATSAPP_HUB.getByName(HUB_INSTANCE_NAME);

		// 1. Internal bridge routes (Container -> Worker/DO/R2)
		if (path.startsWith('/internal/')) {
			const expectedInternal = env.INTERNAL_TOKEN ?? 'dev-internal-token';
			const provided = extractBearerToken(request);
			if (!provided || !timingSafeEqual(provided, expectedInternal)) {
				return Response.json({ error: 'Unauthorized internal request' }, { status: 401 });
			}

			// Direct R2 upload endpoint for container media offloading
			if (path === '/internal/media' && request.method === 'PUT') {
				const key = url.searchParams.get('key');
				if (!key) {
					return Response.json({ error: 'Missing ?key=' }, { status: 400 });
				}
				const contentType =
					request.headers.get('Content-Type') ?? 'application/octet-stream';
				await env.MEDIA_BUCKET.put(key, request.body, {
					httpMetadata: { contentType },
				});
				return Response.json({
					ok: true,
					key,
					url: `${url.origin}/media/${encodeURIComponent(key)}`,
				});
			}

			return hub.fetch(request);
		}

		// 2. Authenticated & tenant-scoped R2 media proxy
		const mediaMatch = path.match(/^\/media\/(.+)$/);
		if (mediaMatch && request.method === 'GET') {
			const key = decodeURIComponent(mediaMatch[1]);
			const accountId = key.split('/')[0] ?? '';
			const token = extractBearerToken(request);
			const authorized = await hub.authorizeMediaAccess(token, accountId);
			if (!authorized) {
				return Response.json({ error: 'Unauthorized' }, { status: 401 });
			}

			const obj = await env.MEDIA_BUCKET.get(key);
			if (!obj) {
				return Response.json({ error: 'Media not found' }, { status: 404 });
			}
			const headers = new Headers();
			obj.writeHttpMetadata(headers);
			headers.set('etag', obj.httpEtag);
			return new Response(obj.body, { headers });
		}

		// 3. Forward all auth, user-management, WhatsApp API & WS requests to WhatsAppHub DO
		return hub.fetch(request);
	},

	async scheduled(_controller: ScheduledController, env: GatewayEnv): Promise<void> {
		const hub = env.WHATSAPP_HUB.getByName(HUB_INSTANCE_NAME);
		const res = await hub.fetch('http://hub/internal/keepalive', { method: 'POST' });
		const body = await res.text();
		console.log(
			JSON.stringify({
				event: 'cron_keepalive',
				status: res.status,
				body,
			})
		);
	},
} satisfies ExportedHandler<GatewayEnv>;
