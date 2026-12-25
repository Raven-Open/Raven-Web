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
import {
	browserStorages,
	cacheKey,
	clearAllStudentVueCaches,
	emptyCache,
	isStale,
	newer,
	openCache,
	saveCache,
	withCourses,
	withDetail,
	type ClassDetail,
	type StudentVueCache
} from '$lib/studentvue/cache';

export { clearAllStudentVueCaches };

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
	/** Courses are on screen, from this device's cache or from the server. */
	hasCachedData = $state(false);
	private triedAt = 0;
	/** The student the cache belongs to; nothing is cached until `open` names one. */
	private userId: string | null = null;
	/** "Keep me logged in": grades may sit in `localStorage`. */
	private persistent = false;
	private cache: StudentVueCache | null = null;
	/** Goes up on reset or account switch, so a reply already on its way isn't kept. */
	private epoch = 0;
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

	/**
	 * Called once the student is known, and again when "Keep me logged in" is confirmed or
	 * changes. Cached grades show at once; another account's cache is wiped; the same student's
	 * data moves between `localStorage` and `sessionStorage` without being lost.
	 */
	open(userId: string, persistent: boolean): void {
		if (this.userId !== null && userId !== this.userId) this.forget();
		this.userId = userId;
		this.persistent = persistent;
		const stored = openCache(browserStorages(), userId, persistent);
		const cache = newer(this.live(), stored);
		this.cache = cache;
		// Data already fetched this session is newer than any cache: store it where it now belongs.
		if (this.loaded) return this.persist();
		if (!cache) return;
		if (cache !== stored) saveCache(browserStorages(), persistent, cache);
		// A cache load never touches the sync error fields.
		this.courses = cache.courses;
		this.lastSyncedAt = cache.lastSyncedAt;
		this.workerNeedsRelogin = cache.workerNeedsRelogin;
		this.courseSuggestionsCount = cache.courseSuggestionsCount;
		this.hasCachedData = true;
	}

	/** The in-memory cache, if it's this student's and unexpired. */
	private live(now = Date.now()): StudentVueCache | null {
		const cache = this.cache;
		return cache && cache.userId === this.userId && now < cache.expiresAt ? cache : null;
	}

	/** Writes the shown course list to this session's cache. Never throws; a full disk means memory only. */
	private persist(): void {
		if (!this.userId) return;
		const now = Date.now();
		this.cache = withCourses(
			this.live(now) ?? emptyCache(this.userId, now),
			{
				courses: $state.snapshot(this.courses),
				lastSyncedAt: this.lastSyncedAt,
				workerNeedsRelogin: this.workerNeedsRelogin,
				courseSuggestionsCount: this.courseSuggestionsCount
			},
			now
		);
		saveCache(browserStorages(), this.persistent, this.cache);
	}

	/** The class page as last loaded on this device, or `null`. */
	getCachedDetail(courseId: string): ClassDetail | null {
		return this.live()?.details[courseId]?.value ?? null;
	}

	/** A token for the current account; pass it back to `cacheDetail` so a reply from before a switch is dropped. */
	cacheEpoch(): number {
		return this.epoch;
	}

	/**
	 * Keeps a freshly loaded class page, in memory and in this session's storage. `epoch` is
	 * `cacheEpoch()` read before the request started: if the account was reset or switched since, the
	 * reply belongs to the old account and is dropped.
	 */
	cacheDetail(courseId: string, detail: ClassDetail, epoch: number): void {
		if (!this.userId || epoch !== this.epoch) return;
		const now = Date.now();
		this.cache = withDetail(this.live(now) ?? emptyCache(this.userId, now), courseId, detail, now);
		saveCache(browserStorages(), this.persistent, this.cache);
	}

	/** True when the class page isn't cached, is over 5 minutes old, or predates the last sync. */
	isDetailStale(courseId: string): boolean {
		const entry = this.live()?.details[courseId];
		return !entry || isStale(entry.at, this.lastSyncedAt);
	}

	/** Drops cached class detail pages (e.g. after changing the active grading period). */
	clearDetails(): void {
		const live = this.live();
		if (!live) return;
		this.cache = { ...live, details: {}, cachedAt: Date.now() };
		saveCache(browserStorages(), this.persistent, this.cache);
	}

	/** Another tab logged out or switched accounts: stop writing grades from this one. */
	cacheRemovedElsewhere(key: string | null): void {
		if (!this.userId || (key !== null && key !== cacheKey(this.userId))) return;
		if (!this.persistent) return;
		this.cache = null;
		this.userId = null;
	}

	private apply(res: CoursesResponse): void {
		this.courses = res.courses;
		this.lastSyncedAt = res.last_synced_at;
		this.workerNeedsRelogin = res.worker_needs_relogin;
		this.courseSuggestionsCount = res.course_suggestions_count ?? 0;
		this.loaded = true;
		this.hasCachedData = true;
		this.persist();
		// The connection is back; other failures clear only with a good sync.
		if (this.lastErrorKind === 'offline') {
			this.clearError();
			this.syncStatus = this.lastSyncedAt ? 'ok' : 'idle';
		}
	}

	async refresh(): Promise<void> {
		this.loading = true;
		const epoch = this.epoch;
		try {
			const res = await getCourses();
			if (epoch === this.epoch) this.apply(res);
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
		const epoch = this.epoch;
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
				if (epoch !== this.epoch) return res.courses_count;
				if (res.synced_at) {
					this.lastSyncedAt = res.synced_at;
					// Kept even if the list reload below fails, so the age stays right after a restart.
					this.persist();
				}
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

	/** Triggers a manual StudentVUE sync, always fetching fresh data from StudentVUE. */
	async manualSync(): Promise<void> {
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
		this.persist();
		// The suggested-pairing count leaves hidden classes out.
		void this.refresh().catch(() => {});
	}

	/** Logged out, 401 or switching accounts: nothing of the old account stays, in memory or storage. */
	reset(): void {
		clearAllStudentVueCaches();
		this.forget();
	}

	/** Drops the old account from memory. `open` then sweeps its storage, keeping the new student's. */
	private forget(): void {
		this.epoch += 1;
		this.cache = null;
		this.userId = null;
		this.persistent = false;
		this.hasCachedData = false;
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

if (typeof window !== 'undefined') {
	window.addEventListener('storage', (event) => {
		if (event.storageArea !== null && event.newValue === null) studentVueStore.cacheRemovedElsewhere(event.key);
	});
}
