import { ApiError } from '$lib/api/client';
import {
	getCourses,
	setCourseHidden,
	syncStudentVue,
	type CourseListItem,
	type CoursesResponse
} from '$lib/api/studentvue';
import { onCourseMatchChange } from '$lib/api/matching';
import { classifySyncError, type SyncErrorKind, type SyncStatus } from '$lib/sync/status';

/** The server allows one on-demand sync a minute per student. */
export const SYNC_COOLDOWN_MS = 60_000;
/** Re-sync automatically when cached data is older than 5 minutes. */
export const AUTO_SYNC_STALE_MS = 5 * 60_000;

/** Course list and sync state shared by the shell, classes, and attendance pages. */
class StudentVueStore {
	courses = $state<CourseListItem[]>([]);
	/** The last good sync. A failed sync never changes it, so old data keeps its real age. */
	lastSyncedAt = $state<string | null>(null);
	workerNeedsRelogin = $state(false);
	courseSuggestionsCount = $state(0);
	loaded = $state(false);
	loading = $state(false);
	syncing = $state(false);
	cooling = $state(false);
	syncVersion = $state(0);
	/** `idle` until the first try, then `syncing`, `ok` or `error`. */
	syncStatus = $state<SyncStatus>('idle');
	/** What the last failure was. `null` after a good sync or load. */
	lastErrorKind = $state<SyncErrorKind | null>(null);
	lastErrorMessage = $state<string | null>(null);
	/** Seconds to wait after a 429. */
	retryAfterSec = $state<number | null>(null);
	/** `Date.now()` of the last failure. */
	lastErrorAt = $state<number | null>(null);
	private triedAt = 0;
	private coolTimer: ReturnType<typeof setTimeout> | null = null;
	private inflightSync: Promise<number> | null = null;

	/** Keeps the courses and `lastSyncedAt`: a failure only adds a reason to show beside them. */
	private recordError(err: unknown): void {
		const online = typeof navigator === 'undefined' ? true : navigator.onLine;
		this.lastErrorKind = classifySyncError(err, online);
		this.lastErrorMessage = err instanceof Error ? err.message : null;
		this.retryAfterSec =
			this.lastErrorKind === 'rate_limited' && err instanceof ApiError ? (err.retryAfterSec ?? null) : null;
		this.lastErrorAt = Date.now();
		this.syncStatus = 'error';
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

	private apply(res: CoursesResponse): void {
		this.courses = res.courses;
		this.lastSyncedAt = res.last_synced_at;
		this.workerNeedsRelogin = res.worker_needs_relogin;
		this.courseSuggestionsCount = res.course_suggestions_count ?? 0;
		this.loaded = true;
		// The connection is back; other failures clear only with a good sync.
		if (this.lastErrorKind === 'offline') {
			this.clearError();
			this.syncStatus = this.lastSyncedAt ? 'ok' : 'idle';
		}
	}

	async refresh(): Promise<void> {
		this.loading = true;
		try {
			this.apply(await getCourses());
		} catch (err) {
			// The list already loaded stays. Only network trouble is worth showing beside it.
			if (classifySyncError(err, typeof navigator === 'undefined' || navigator.onLine) === 'offline') this.recordError(err);
			throw err;
		} finally {
			this.loading = false;
		}
	}

	/** Pulls fresh data from StudentVUE, then reloads the course list. */
	async sync(): Promise<number> {
		if (this.inflightSync) return this.inflightSync;
		this.syncing = true;
		this.syncStatus = 'syncing';
		this.triedAt = Date.now();
		this.inflightSync = (async () => {
			try {
				let res: Awaited<ReturnType<typeof syncStudentVue>>;
				try {
					res = await syncStudentVue();
				} catch (err) {
					if (err instanceof ApiError && err.status === 429) this.startCooldown();
					this.recordError(err);
					throw err;
				}
				if (res.synced_at) this.lastSyncedAt = res.synced_at;
				this.startCooldown();
				this.clearError();
				this.syncStatus = 'ok';
				// The sync itself worked. A failed list reload is not a sync failure: refresh()
				// records network trouble on its own, and the error still reaches the caller.
				await this.refresh();
				this.syncVersion += 1;
				return res.courses_count;
			} finally {
				this.syncing = false;
				this.inflightSync = null;
			}
		})();
		return this.inflightSync;
	}

	/** Triggers a manual StudentVUE sync (honoring the 1-minute cooldown). */
	async manualSync(): Promise<void> {
		if (this.syncing || this.cooling || this.workerNeedsRelogin) return;
		try {
			await this.sync();
		} catch {
			// Cooldown / transient portal errors keep cached data visible.
		}
	}

	/** Automatically triggers a background sync if never synced or stale (> 5 min). */
	async autoSyncIfStale(): Promise<void> {
		// A rejected password is never retried by itself: repeated wrong logins could lock the account.
		if (this.syncing || this.cooling || this.workerNeedsRelogin || this.lastErrorKind === 'wrong_password') return;
		// A failed try also waits: retrying a down portal every minute would use up the hourly limit.
		if (Date.now() - this.triedAt < AUTO_SYNC_STALE_MS) return;
		const parsed = this.lastSyncedAt ? Date.parse(this.lastSyncedAt) : Number.NaN;
		const isStale = !this.lastSyncedAt || Number.isNaN(parsed) || Date.now() - parsed >= AUTO_SYNC_STALE_MS;
		if (!isStale) return;
		try {
			await this.sync();
		} catch {
			// Auto-sync stays quiet on transient failures or 429; cached data stays visible.
		}
	}

	/** Hides or restores a class. Throws if the server didn't save it. */
	async setHidden(courseId: string, hidden: boolean): Promise<void> {
		await setCourseHidden(courseId, hidden);
		this.courses = this.courses.map((c) => (c.id === courseId ? { ...c, hidden } : c));
		// The suggested-pairing count leaves hidden classes out.
		void this.refresh().catch(() => {});
	}

	reset(): void {
		this.courses = [];
		this.lastSyncedAt = null;
		this.workerNeedsRelogin = false;
		this.courseSuggestionsCount = 0;
		this.loaded = false;
		this.cooling = false;
		this.syncVersion = 0;
		this.syncing = false;
		this.syncStatus = 'idle';
		this.clearError();
		this.triedAt = 0;
		this.inflightSync = null;
		if (this.coolTimer !== null) clearTimeout(this.coolTimer);
		this.coolTimer = null;
	}
}

export const studentVueStore = new StudentVueStore();

// Pairing or unpairing classes changes `linked_course_ids`, so the cached list is out of date.
onCourseMatchChange(() => {
	if (studentVueStore.loaded) void studentVueStore.refresh().catch(() => {});
});
