import type { UserRole } from '../shared/types';

export interface SessionPayload {
	sub: string;
	role: UserRole;
	exp: number;
}

export function timingSafeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	}
	return diff === 0;
}

function bytesToHex(bytes: Uint8Array): string {
	return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
	const arr = new Uint8Array(hex.length / 2);
	for (let i = 0; i < arr.length; i++) {
		arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	}
	return arr;
}

function base64UrlEncode(bytes: Uint8Array): string {
	let bin = '';
	for (const b of bytes) bin += String.fromCharCode(b);
	return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str: string): Uint8Array {
	const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
	const bin = atob(padded);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

export function generateRandomToken(prefix = 'wsa_', byteLength = 24): string {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	return `${prefix}${bytesToHex(bytes)}`;
}

export async function hashPassword(
	password: string,
	existingSaltHex?: string
): Promise<{ hashHex: string; saltHex: string }> {
	const salt = existingSaltHex
		? hexToBytes(existingSaltHex)
		: crypto.getRandomValues(new Uint8Array(16));

	const keyMaterial = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(password),
		'PBKDF2',
		false,
		['deriveBits']
	);

	const bits = await crypto.subtle.deriveBits(
		{
			name: 'PBKDF2',
			salt: salt as BufferSource,
			iterations: 100_000,
			hash: 'SHA-256',
		},
		keyMaterial,
		256
	);

	return {
		hashHex: bytesToHex(new Uint8Array(bits)),
		saltHex: bytesToHex(salt),
	};
}

export async function verifyPassword(
	password: string,
	expectedHashHex: string,
	saltHex: string
): Promise<boolean> {
	const { hashHex } = await hashPassword(password, saltHex);
	return timingSafeEqual(hashHex, expectedHashHex);
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify']
	);
}

export async function signHmacHex(payload: string, secret: string): Promise<string> {
	const key = await importHmacKey(secret);
	const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
	return `sha256=${bytesToHex(new Uint8Array(sig))}`;
}

export async function signSessionToken(
	payload: SessionPayload,
	secret: string
): Promise<string> {
	const bodyBytes = new TextEncoder().encode(JSON.stringify(payload));
	const bodyB64 = base64UrlEncode(bodyBytes);
	const key = await importHmacKey(secret);
	const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(bodyB64));
	return `sess_${bodyB64}.${base64UrlEncode(new Uint8Array(sig))}`;
}

export async function verifySessionToken(
	token: string,
	secret: string
): Promise<SessionPayload | null> {
	if (!token.startsWith('sess_')) return null;
	const rest = token.slice(5);
	const dot = rest.indexOf('.');
	if (dot <= 0) return null;

	const bodyB64 = rest.slice(0, dot);
	const sigB64 = rest.slice(dot + 1);

	try {
		const key = await importHmacKey(secret);
		const sigBytes = base64UrlDecode(sigB64);
		const valid = await crypto.subtle.verify(
			'HMAC',
			key,
			sigBytes as BufferSource,
			new TextEncoder().encode(bodyB64)
		);
		if (!valid) return null;

		const payload = JSON.parse(
			new TextDecoder().decode(base64UrlDecode(bodyB64))
		) as SessionPayload;

		if (!payload.sub || !payload.exp || Date.now() > payload.exp) {
			return null;
		}
		return payload;
	} catch {
		return null;
	}
}
