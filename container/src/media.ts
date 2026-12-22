import { downloadMediaMessage, type WAMessage } from '@whiskeysockets/baileys';
import type { MediaAttachment } from '../../src/shared/types';
import { unwrapMessageContent } from './message-utils';

function extensionFromMime(mime: string): string {
	const map: Record<string, string> = {
		'image/jpeg': 'jpg',
		'image/png': 'png',
		'image/webp': 'webp',
		'video/mp4': 'mp4',
		'audio/ogg; codecs=opus': 'ogg',
		'audio/mpeg': 'mp3',
		'application/pdf': 'pdf',
	};
	return map[mime.toLowerCase()] ?? 'bin';
}

export async function extractAndUploadMedia(
	accountId: string,
	msg: WAMessage,
	gatewayUrl: string,
	internalToken: string
): Promise<MediaAttachment | null> {
	const content = unwrapMessageContent(msg.message);
	if (!content) return null;

	const mediaNode =
		content.imageMessage ??
		content.videoMessage ??
		content.audioMessage ??
		content.documentMessage ??
		content.stickerMessage;

	if (!mediaNode) return null;

	const mime = mediaNode.mimetype ?? 'application/octet-stream';
	const fileName =
		'fileName' in mediaNode && typeof mediaNode.fileName === 'string'
			? mediaNode.fileName
			: undefined;

	const buffer = (await downloadMediaMessage(msg, 'buffer', {})) as Buffer;
	const ext = extensionFromMime(mime);
	const chatSegment = (msg.key.remoteJid ?? 'unknown').replace(/[^a-zA-Z0-9@._-]/g, '_');
	const msgId = msg.key.id ?? `${Date.now()}`;
	const key = `${accountId}/${chatSegment}/${msgId}.${ext}`;

	const uploadUrl = `${gatewayUrl.replace(/\/$/, '')}/internal/media?key=${encodeURIComponent(key)}`;
	const res = await fetch(uploadUrl, {
		method: 'PUT',
		headers: {
			Authorization: `Bearer ${internalToken}`,
			'Content-Type': mime,
		},
		body: new Uint8Array(buffer),
	});

	if (!res.ok) {
		throw new Error(`Media upload failed (${res.status})`);
	}

	const uploaded = (await res.json()) as { key: string; url: string };
	return {
		key: uploaded.key,
		mime,
		url: uploaded.url,
		fileName,
	};
}
