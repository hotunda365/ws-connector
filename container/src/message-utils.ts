import type { WAMessage } from '@whiskeysockets/baileys';

/** Unwrap WhatsApp container wrappers (deviceSentMessage, ephemeralMessage, viewOnceMessage). */
export function unwrapMessageContent(m: WAMessage['message']): WAMessage['message'] {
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
