import { ApiError } from '$lib/api/client';
import {
	getCourses,
	syncStudentVue,
	type CourseListItem,
	type CoursesResponse
} from '$lib/api/studentvue';

/** The server allows one on-demand sync a minute per student. */
const SYNC_COOLDOWN_MS = 60_000;

/** Course list and sync state shared by the shell (relogin banner) and the classes page. */
class StudentVueStore {
	courses = $state<CourseListItem[]>([]);
	lastSyncedAt = $state<string | null>(null);
	workerNeedsRelogin = $state(false);
	loaded = $state(false);
	loading = $state(false);
	syncing = $state(false);
	/** True for a minute after a sync (or a 429), so "Sync now" isn't offered in vain. */
	cooling = $state(false);
	private coolTimer: ReturnType<typeof setTimeout> | null = null;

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
		this.syncing = true;
		try {
			const res = await syncStudentVue();
			this.startCooldown();
			await this.refresh();
			return res.courses_count;
		} catch (err) {
			if (err instanceof ApiError && err.status === 429) this.startCooldown();
			throw err;
		} finally {
			this.syncing = false;
		}
	}

	reset(): void {
		this.courses = [];
		this.lastSyncedAt = null;
		this.workerNeedsRelogin = false;
		this.loaded = false;
		this.cooling = false;
		if (this.coolTimer !== null) clearTimeout(this.coolTimer);
		this.coolTimer = null;
	}
}

export const studentVueStore = new StudentVueStore();
