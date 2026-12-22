import { ApiError } from '$lib/api/client';
import { userError } from '$lib/auth/guard';
import { onClassroomRefresh, onPartialChange, refreshClassroomCourses, type ClassroomStatus } from '$lib/api/classroom';
import {
	assignmentKey,
	classworkKey,
	deleteClassworkEntries,
	emptyCache,
	isStale,
	parseCache,
	type ClassroomCache
} from '$lib/classroom/cache';
import { classifySyncError, type SyncErrorKind, type SyncStatus } from '$lib/sync/status';
import { AUTO_SYNC_STALE_MS, studentVueStore, SYNC_COOLDOWN_MS } from './studentvue.svelte';

const STORAGE_KEY = 'raven-classroom-cache';

function removeStored(): void {
	try {
		localStorage.removeItem(STORAGE_KEY);
	} catch {
		// No storage, so nothing was kept.
	}
}

function save(cache: ClassroomCache): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
	} catch {
		// Full: start over, rather than keep an entry that should have changed.
		removeStored();
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...cache, entries: {} }));
		} catch {
			// Nothing gets cached.
		}
	}
}

/** Classroom sync state, and the Classroom data cached in this browser. */
class ClassroomStore {
	/** Connected and not waiting for a redeploy, so it can be synced. */
	connected = $state(false);
	/** The server said Classroom isn't connected at all (false while unknown or only out of date). */
	notConnected = $state(false);
	/** The script has to be redeployed before Classroom can sync again. */
	needsSetup = $state(false);
	/** The last good sync. A failed sync never changes it, so cached classwork keeps its real age. */
	lastSyncedAt = $state<string | null>(null);
	syncing = $state(false);
	cooling = $state(false);
	/** Goes up after each sync, so open pages read their data again. */
	syncVersion = $state(0);
	/** `idle` until the first try, then `syncing`, `ok` or `error`. */
	syncStatus = $state<SyncStatus>('idle');
	/** What the last failure was. `null` after a good sync. */
	lastErrorKind = $state<SyncErrorKind | null>(null);
	lastErrorMessage = $state<string | null>(null);
	/** Seconds to wait after a 429. */
	retryAfterSec = $state<number | null>(null);
	/** `Date.now()` of the last failure. */
	lastErrorAt = $state<number | null>(null);
	private userId: string | null = null;
	/** Goes up when cached data is thrown out, so a reply already on its way isn't kept. */
	private epoch = 0;
	private triedAt = 0;
	private coolTimer: ReturnType<typeof setTimeout> | null = null;
	private inflightSync: Promise<void> | null = null;

	/** Called once the student is known. Another account's cache is replaced. */
	open(userId: string): void {
		if (userId !== this.userId) {
			this.epoch += 1;
			this.connected = false;
			this.notConnected = false;
			this.needsSetup = false;
			this.triedAt = 0;
		}
		this.userId = userId;
		const cache = this.read() ?? emptyCache(userId);
		this.lastSyncedAt = cache.syncedAt;
		save(cache);
	}

	/** `null` also when another tab has since logged out or switched accounts. */
	private read(): ClassroomCache | null {
		if (!this.userId) return null;
		try {
			return parseCache(localStorage.getItem(STORAGE_KEY), this.userId);
		} catch {
			return null;
		}
	}

	private update(change: (cache: ClassroomCache) => void): void {
		const cache = this.read();
		if (!cache) return;
		change(cache);
		save(cache);
	}

	cached<T>(key: string): { value: T; stale: boolean } | null {
		const entry = this.read()?.entries[key];
		return entry ? { value: entry.value as T, stale: isStale(entry.at, this.lastSyncedAt) } : null;
	}

	/** Runs a Classroom read and keeps the reply. */
	async fetch<T>(key: string, request: () => Promise<T>): Promise<T> {
		const epoch = this.epoch;
		const at = Date.now();
		const value = await request();
		if (epoch === this.epoch) this.update((cache) => (cache.entries[key] = { at, value }));
		return value;
	}

	/** The student edited an assignment: both places that show the edit are read again. */
	dropAssignment(courseId: string, workId: string): void {
		this.epoch += 1;
		this.update((cache) => {
			delete cache.entries[assignmentKey(courseId, workId)];
			delete cache.entries[classworkKey(courseId)];
		});
	}

	/**
	 * Drops cached classwork for one course (or all `classwork:*` entries when `courseId` is
	 * omitted) so Classwork never shows stale ignore badges (M4).
	 */
	invalidateClasswork(courseId?: string): void {
		this.epoch += 1;
		this.update((cache) => {
			deleteClassworkEntries(cache.entries, courseId);
		});
	}

	setStatus(status: ClassroomStatus): void {
		this.connected = status.connected && !status.needs_setup;
		this.notConnected = !status.connected;
		this.needsSetup = status.connected && status.needs_setup === true;
	}

	/** Keeps `lastSyncedAt` and the cache: a failure only adds a reason to show beside them. */
	private recordError(err: unknown): void {
		const online = typeof navigator === 'undefined' ? true : navigator.onLine;
		this.lastErrorKind = classifySyncError(err, online);
		this.lastErrorMessage = userError(err, '') || null;
		this.retryAfterSec =
			this.lastErrorKind === 'rate_limited' && err instanceof ApiError ? (err.retryAfterSec ?? null) : null;
		this.lastErrorAt = Date.now();
		this.syncStatus = 'error';
		if (this.lastErrorKind === 'classroom_redeploy') this.needsSetup = true;
	}

	private clearError(): void {
		this.lastErrorKind = null;
		this.lastErrorMessage = null;
		this.retryAfterSec = null;
		this.lastErrorAt = null;
	}

	private startCooldown(): void {
		this.cooling = true;
		if (this.coolTimer !== null) clearTimeout(this.coolTimer);
		this.coolTimer = setTimeout(() => {
			this.cooling = false;
			this.coolTimer = null;
		}, SYNC_COOLDOWN_MS);
	}

	/** Any successful course refresh counts, whichever page asked for it. */
	synced(): void {
		const now = new Date().toISOString();
		this.lastSyncedAt = now;
		this.update((cache) => (cache.syncedAt = now));
		this.startCooldown();
		this.clearError();
		this.syncStatus = 'ok';
		this.syncVersion += 1;
	}

	/** Syncs Classroom, then reloads the course list. Quiet on failure: cached data stays. */
	private async sync(): Promise<void> {
		if (this.inflightSync) return this.inflightSync;
		this.syncing = true;
		this.syncStatus = 'syncing';
		this.triedAt = Date.now();
		this.inflightSync = (async () => {
			try {
				try {
					await refreshClassroomCourses();
				} catch (err) {
					if (err instanceof ApiError && err.status === 429) this.startCooldown();
					this.recordError(err);
					return;
				}
				// The Classroom refresh worked. A failed course-list reload is StudentVUE's story, not Classroom's.
				try {
					await studentVueStore.refresh();
				} catch {
					// studentVueStore.refresh records network trouble itself; the cached list stays.
				}
			} finally {
				this.syncing = false;
				this.inflightSync = null;
			}
		})();
		return this.inflightSync;
	}

	/** Triggers a manual Classroom sync, always fetching fresh data from Classroom. */
	async manualSync(): Promise<void> {
		if (!this.connected) return;
		await this.sync();
	}

	/**
	 * Syncs if never synced or stale (> 5 min). A failed try also waits that long: the
	 * server only allows 20 refreshes an hour.
	 */
	async autoSyncIfStale(): Promise<void> {
		if (!this.connected || this.syncing || this.cooling) return;
		const synced = this.lastSyncedAt ? Date.parse(this.lastSyncedAt) : 0;
		if (Date.now() - Math.max(synced, this.triedAt) < AUTO_SYNC_STALE_MS) return;
		await this.sync();
	}

	/** Classroom was disconnected: nothing from it is kept. */
	disconnected(): void {
		this.epoch += 1;
		this.connected = false;
		this.notConnected = true;
		this.needsSetup = false;
		this.lastSyncedAt = null;
		this.syncStatus = 'idle';
		this.clearError();
		this.triedAt = 0;
		// Onboarding never opens the store, so remove first rather than only overwrite.
		removeStored();
		if (this.userId) save(emptyCache(this.userId));
	}

	/** Logged out or switching accounts. */
	reset(): void {
		this.epoch += 1;
		removeStored();
		this.userId = null;
		this.connected = false;
		this.notConnected = false;
		this.needsSetup = false;
		this.lastSyncedAt = null;
		this.syncing = false;
		this.syncStatus = 'idle';
		this.clearError();
		this.cooling = false;
		this.syncVersion = 0;
		this.triedAt = 0;
		this.inflightSync = null;
		if (this.coolTimer !== null) clearTimeout(this.coolTimer);
		this.coolTimer = null;
	}
}

export const classroomStore = new ClassroomStore();

onClassroomRefresh(() => classroomStore.synced());
onPartialChange((courseId, workId) => classroomStore.dropAssignment(courseId, workId));
