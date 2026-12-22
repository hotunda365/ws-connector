export type AccountStatus =
	| 'disconnected'
	| 'qr_required'
	| 'connecting'
	| 'connected'
	| 'logged_out';

export type UserRole = 'admin' | 'user';

export interface AuthPrincipal {
	username: string;
	role: UserRole;
	displayName: string | null;
	maxWaAccounts?: number;
}

export interface PanelUserSummary {
	username: string;
	display_name: string | null;
	api_key: string;
	max_wa_accounts: number;
	active: boolean;
	wa_account_count: number;
	created_at: number;
}

export interface AccountRecord {
	id: string;
	owner_id: string;
	label: string | null;
	wa_name: string | null;
	phone_number: string | null;
	avatar_url: string | null;
	status: AccountStatus;
	webhook_url: string | null;
	has_webhook_secret: boolean;
	last_connected_at: number | null;
	created_at: number;
	messages_count?: number;
	chats_count?: number;
	contacts_count?: number;
}

export interface GroupSummary {
	jid: string;
	subject: string;
	size: number;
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
	chatName?: string | null;
	isGroup: boolean;
	fromMe: boolean;
	text: string | null;
	media: MediaAttachment | null;
	quotedId: string | null;
	rawTimestamp: number;
}

export interface ContactSyncEntry {
	jid: string;
	lid?: string | null;
	name?: string | null;
	avatarUrl?: string | null;
}

export interface SendMessageInput {
	to: string;
	text?: string;
	mediaUrl?: string;
	mediaMime?: string;
	replyToId?: string;
	reactEmoji?: string;
	reactMessageId?: string;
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
				waName?: string | null;
				avatarUrl?: string | null;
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
