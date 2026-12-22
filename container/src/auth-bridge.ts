import {
	BufferJSON,
	initAuthCreds,
	proto,
	type AuthenticationCreds,
	type AuthenticationState,
	type SignalDataTypeMap,
} from '@whiskeysockets/baileys';
import type { AuthStateEntry, AuthStateUpsertBatch } from '../../src/shared/types';

export interface BridgeAuthStateResult {
	state: AuthenticationState;
	saveCreds: () => Promise<void>;
	clearState: () => Promise<void>;
	flush: () => Promise<void>;
}

/**
 * Custom Baileys AuthenticationState backed by Durable Object SQLite via the Worker's
 * internal bridge API, with an in-memory write-through cache for fast Signal key lookups.
 */
export async function useBridgeAuthState(
	accountId: string,
	gatewayUrl: string,
	internalToken: string
): Promise<BridgeAuthStateResult> {
	const baseUrl = `${gatewayUrl.replace(/\/$/, '')}/internal/auth/${encodeURIComponent(accountId)}`;
	const headers = {
		Authorization: `Bearer ${internalToken}`,
		'Content-Type': 'application/json',
	};

	const cache = new Map<string, unknown>();
	const cacheKey = (type: string, id: string) => `${type}:${id}`;

	// Load existing credentials & keys from DO SQLite
	let creds: AuthenticationCreds = initAuthCreds();
	const res = await fetch(baseUrl, { method: 'GET', headers });
	if (res.ok) {
		const body = (await res.json()) as { entries: AuthStateEntry[] };
		for (const entry of body.entries ?? []) {
			const parsed = JSON.parse(entry.data, BufferJSON.reviver);
			if (entry.keyType === 'creds' && entry.keyId === 'default') {
				creds = parsed as AuthenticationCreds;
			} else {
				cache.set(cacheKey(entry.keyType, entry.keyId), parsed);
			}
		}
	}

	let writeQueue: Promise<void> = Promise.resolve();

	async function postBatchWithRetry(batch: AuthStateUpsertBatch): Promise<void> {
		let lastErr: unknown;
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				const resp = await fetch(baseUrl, {
					method: 'POST',
					headers,
					body: JSON.stringify(batch),
				});
				if (resp.ok) return;
				const text = await resp.text();
				lastErr = new Error(`Failed to sync auth state (${resp.status}): ${text}`);
				if (resp.status >= 400 && resp.status < 500 && resp.status !== 429) {
					throw lastErr;
				}
			} catch (err) {
				lastErr = err;
			}
			await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
		}
		throw lastErr;
	}

	function syncBatch(batch: AuthStateUpsertBatch): Promise<void> {
		if (batch.upserts.length === 0 && batch.deletes.length === 0) return Promise.resolve();
		const run = writeQueue.then(() => postBatchWithRetry(batch));
		writeQueue = run.catch(() => undefined);
		return run;
	}

	return {
		state: {
			creds,
			keys: {
				get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
					const data: { [id: string]: SignalDataTypeMap[T] } = {};
					for (const id of ids) {
						let value = cache.get(cacheKey(type, id));
						if (type === 'app-state-sync-key' && value) {
							value = proto.Message.AppStateSyncKeyData.fromObject(
								value as Record<string, unknown>
							);
						}
						if (value !== undefined) {
							data[id] = value as SignalDataTypeMap[T];
						}
					}
					return data;
				},
				set: async (data) => {
					const batch: AuthStateUpsertBatch = { upserts: [], deletes: [] };
					for (const category of Object.keys(data) as Array<keyof SignalDataTypeMap>) {
						const entries = data[category];
						if (!entries) continue;
						for (const id of Object.keys(entries)) {
							const value = entries[id];
							if (value) {
								cache.set(cacheKey(category, id), value);
								batch.upserts.push({
									keyType: category,
									keyId: id,
									data: JSON.stringify(value, BufferJSON.replacer),
								});
							} else {
								cache.delete(cacheKey(category, id));
								batch.deletes.push({ keyType: category, keyId: id });
							}
						}
					}
					await syncBatch(batch);
				},
			},
		},
		saveCreds: async () => {
			await syncBatch({
				upserts: [
					{
						keyType: 'creds',
						keyId: 'default',
						data: JSON.stringify(creds, BufferJSON.replacer),
					},
				],
				deletes: [],
			});
		},
		clearState: async () => {
			cache.clear();
			await writeQueue;
			await fetch(baseUrl, { method: 'DELETE', headers });
		},
		flush: async () => {
			await writeQueue;
		},
	};
}
