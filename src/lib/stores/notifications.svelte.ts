import {
	deleteNotification,
	getNotifications,
	markAllNotificationsRead,
	type GradeChangeItem
} from '$lib/api/notifications';
import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';

const TTL_MS = 60_000;
const READ_EXPIRE_MS = 48 * 60 * 60 * 1000;

/** Drops notifications that were viewed (read) more than 48 h ago. */
function dropExpiredRead(items: GradeChangeItem[]): GradeChangeItem[] {
	const cutoff = Date.now() - READ_EXPIRE_MS;
	return items.filter((item) => {
		if (!item.read_at) return true;
		const t = Date.parse(item.read_at);
		return Number.isNaN(t) || t > cutoff;
	});
}

class NotificationsStore {
	items = $state<GradeChangeItem[]>([]);
	unreadCount = $state(0);
	loading = $state(false);
	error = $state<string | null>(null);
	fetchedAt = $state<number | null>(null);

	private inflight: Promise<GradeChangeItem[]> | null = null;
	private epoch = 0;

	/**
	 * Loads `/api/v1/notifications` with single-flight deduplication and a 60 s TTL unless `force`
	 * is true. Replies arriving after `reset()` are dropped so logout/401/account switches never leak.
	 */
	load(force = false): Promise<GradeChangeItem[]> {
		if (!force && this.fetchedAt !== null && Date.now() - this.fetchedAt < TTL_MS) {
			return Promise.resolve(this.items);
		}
		if (this.inflight) return this.inflight;
		const callEpoch = this.epoch;
		this.loading = true;
		this.error = null;
		const promise = getNotifications()
			.then((res) => {
				if (this.epoch !== callEpoch) return [];
				this.items = dropExpiredRead(res.items);
				this.unreadCount = res.unread_count;
				this.error = null;
				this.fetchedAt = Date.now();
				return this.items;
			})
			.catch(async (err) => {
				if (this.epoch !== callEpoch) return [];
				if (await redirectIfUnauthorized(err)) return [];
				this.error = errorMessage(err, "Couldn't load notifications.");
				return this.items;
			})
			.finally(() => {
				if (this.epoch === callEpoch) {
					this.loading = false;
					this.inflight = null;
				}
			});
		this.inflight = promise;
		return promise;
	}

	/** Optimistically marks all grade-change notifications read, rolling back on failure. */
	async markAllRead(): Promise<void> {
		if (this.unreadCount === 0) return;
		const callEpoch = this.epoch;
		const prevItems = this.items;
		const prevUnread = this.unreadCount;
		const nowIso = new Date().toISOString();

		this.items = this.items.map((item) =>
			item.unread ? { ...item, unread: false, read_at: item.read_at ?? nowIso } : item
		);
		this.unreadCount = 0;
		this.error = null;

		try {
			await markAllNotificationsRead();
		} catch (err) {
			if (this.epoch !== callEpoch) return;
			if (await redirectIfUnauthorized(err)) return;
			this.items = prevItems;
			this.unreadCount = prevUnread;
			this.error = errorMessage(err, "Couldn't mark notifications read.");
		}
	}

	/** Optimistically removes one notification (server DELETE), rolling back only that item on failure. */
	async dismiss(id: string): Promise<void> {
		const targetIndex = this.items.findIndex((i) => i.id === id);
		if (targetIndex === -1) return;
		const target = this.items[targetIndex];
		const callEpoch = this.epoch;
		this.items = this.items.filter((i) => i.id !== id);
		if (target.unread) this.unreadCount = Math.max(0, this.unreadCount - 1);
		try {
			await deleteNotification(id);
		} catch (err) {
			if (this.epoch !== callEpoch) return;
			if (await redirectIfUnauthorized(err)) return;
			if (!this.items.some((i) => i.id === target.id)) {
				const next = [...this.items];
				const targetTime = target.created_at ? Date.parse(target.created_at) : NaN;
				if (!Number.isNaN(targetTime)) {
					const insertAt = next.findIndex((item) => {
						const t = item.created_at ? Date.parse(item.created_at) : NaN;
						return Number.isNaN(t) || t < targetTime;
					});
					next.splice(insertAt === -1 ? next.length : insertAt, 0, target);
				} else {
					next.splice(Math.min(targetIndex, next.length), 0, target);
				}
				this.items = next;
				if (target.unread) this.unreadCount += 1;
			}
			this.error = errorMessage(err, "Couldn't dismiss notification.");
		}
	}

	/** Clears all cached notifications and invalidates any in-flight request. */
	reset(): void {
		this.epoch += 1;
		this.items = [];
		this.unreadCount = 0;
		this.loading = false;
		this.error = null;
		this.fetchedAt = null;
		this.inflight = null;
	}
}

export const notificationsStore = new NotificationsStore();
