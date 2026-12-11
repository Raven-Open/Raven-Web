import { ApiError } from '$lib/api/client';
import {
	getCourses,
	setCourseHidden,
	syncStudentVue,
	type CourseListItem,
	type CoursesResponse
} from '$lib/api/studentvue';
import { onCourseMatchChange } from '$lib/api/matching';

/** The server allows one on-demand sync a minute per student. */
export const SYNC_COOLDOWN_MS = 60_000;
/** Re-sync automatically when cached data is older than 5 minutes. */
export const AUTO_SYNC_STALE_MS = 5 * 60_000;

/** Course list and sync state shared by the shell, classes, and attendance pages. */
class StudentVueStore {
	courses = $state<CourseListItem[]>([]);
	lastSyncedAt = $state<string | null>(null);
	workerNeedsRelogin = $state(false);
	courseSuggestionsCount = $state(0);
	loaded = $state(false);
	loading = $state(false);
	syncing = $state(false);
	cooling = $state(false);
	syncVersion = $state(0);
	private coolTimer: ReturnType<typeof setTimeout> | null = null;
	private inflightSync: Promise<number> | null = null;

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
	}

	async refresh(): Promise<void> {
		this.loading = true;
		try {
			this.apply(await getCourses());
		} finally {
			this.loading = false;
		}
	}

	/** Pulls fresh data from StudentVUE, then reloads the course list. */
	async sync(): Promise<number> {
		if (this.inflightSync) return this.inflightSync;
		this.syncing = true;
		this.inflightSync = (async () => {
			try {
				const res = await syncStudentVue();
				if (res.synced_at) this.lastSyncedAt = res.synced_at;
				this.startCooldown();
				await this.refresh();
				this.syncVersion += 1;
				return res.courses_count;
			} catch (err) {
				if (err instanceof ApiError && err.status === 429) this.startCooldown();
				throw err;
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
		if (this.syncing || this.cooling || this.workerNeedsRelogin) return;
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
