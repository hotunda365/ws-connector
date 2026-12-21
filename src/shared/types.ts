export type AccountStatus =
	| 'disconnected'
	| 'qr_required'
	| 'connecting'
	| 'connected'
	| 'logged_out';

export interface AccountRecord {
	id: string;
	label: string | null;
	phone_number: string | null;
	status: AccountStatus;
	last_connected_at: number | null;
	created_at: number;
}

export interface MediaAttachment {
	key: string;
	mime: string;
	url: string;
	fileName?: string;
}

export interface ReceivedMessagePayload {
	id: string;
	chatJid: string;
	senderJid: string;
	isGroup: boolean;
	text: string | null;
	media: MediaAttachment | null;
	quotedId: string | null;
	rawTimestamp: number;
}

export interface SendMessageInput {
	to: string;
	text?: string;
	mediaUrl?: string;
	mediaMime?: string;
	replyToId?: string;
	idempotencyKey?: string;
}

export interface SendMessageResult {
	ok: boolean;
	waMessageId?: string;
	idempotencyKey?: string;
	queued?: boolean;
	error?: string;
}

export interface PresenceInput {
	chatJid: string;
	presence: 'composing' | 'paused' | 'recording' | 'available' | 'unavailable';
}

// WebSocket events (Server -> Client)
export type ServerEvent =
	| {
			type: 'connection.update';
			accountId: string;
			timestamp: number;
			data: {
				status: AccountStatus;
				qr?: string;
				phoneNumber?: string;
				reason?: string;
			};
	  }
	| {
			type: 'message.received';
			accountId: string;
			timestamp: number;
			data: ReceivedMessagePayload;
	  }
	| {
			type: 'message.ack';
			accountId: string;
			timestamp: number;
			data: {
				waMessageId: string;
				chatJid: string;
				status: 'sent' | 'delivered' | 'read';
			};
	  }
	| {
			type: 'command.result';
			requestId?: string;
			accountId: string;
			timestamp: number;
			data: SendMessageResult;
	  };

// WebSocket commands (Client -> Server)
export type ClientCommand =
	| {
			type: 'message.send';
			requestId?: string;
			accountId: string;
			data: SendMessageInput;
	  }
	| {
			type: 'presence.update';
			requestId?: string;
			accountId: string;
			data: PresenceInput;
	  };

// Internal auth-state sync payloads (Container <-> DO SQLite)
export interface AuthStateEntry {
	keyType: string;
	keyId: string;
	data: string; // JSON stringified with Baileys BufferJSON.replacer
}

export interface AuthStateUpsertBatch {
	upserts: AuthStateEntry[];
	deletes: Array<{ keyType: string; keyId: string }>;
}
