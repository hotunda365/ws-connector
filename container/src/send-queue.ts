/**
 * Per-account FIFO send queue with randomized jitter delay
 * to avoid burst sending that can trigger WhatsApp anti-spam checks.
 */
export class AccountSendQueue {
	private tail: Promise<unknown> = Promise.resolve();
	private lastSentAt = 0;

	constructor(
		private readonly minDelayMs = 800,
		private readonly maxDelayMs = 1500
	) {}

	enqueue<T>(task: () => Promise<T>): Promise<T> {
		const run = this.tail.then(async () => {
			const now = Date.now();
			const targetDelay =
				this.minDelayMs + Math.floor(Math.random() * (this.maxDelayMs - this.minDelayMs + 1));
			const elapsed = now - this.lastSentAt;
			if (this.lastSentAt > 0 && elapsed < targetDelay) {
				await new Promise((resolve) => setTimeout(resolve, targetDelay - elapsed));
			}
			try {
				return await task();
			} finally {
				this.lastSentAt = Date.now();
			}
		});

		// Prevent one failed task from poisoning subsequent queued sends
		this.tail = run.catch(() => undefined);
		return run;
	}
}
