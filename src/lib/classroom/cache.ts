/** What the browser keeps of Classroom, and when it counts as old. */

/** Cached Classroom data is read again once it's this old. */
export const STALE_MS = 5 * 60_000;

export interface CacheEntry {
	/** When it was asked for (ms since the epoch). */
	at: number;
	value: unknown;
}

export interface ClassroomCache {
	userId: string;
	/** ISO time of the last successful Classroom sync. */
	syncedAt: string | null;
	entries: Record<string, CacheEntry>;
}

export const CLASSWORK_KEY_PREFIX = 'classwork:';
export const classworkKey = (courseId: string) => `${CLASSWORK_KEY_PREFIX}${courseId}`;
export const announcementsKey = (courseId: string) => `announcements:${courseId}`;
export const assignmentKey = (courseId: string, workId: string) => `assignment:${courseId}/${workId}`;

/** Deletes one course's classwork entry, or all `classwork:*` entries when `courseId` is omitted. */
export function deleteClassworkEntries(
	entries: Record<string, CacheEntry>,
	courseId?: string
): boolean {
	const trimmed = courseId?.trim();
	if (trimmed) {
		const key = classworkKey(trimmed);
		if (!(key in entries)) return false;
		delete entries[key];
		return true;
	}
	let changed = false;
	for (const key of Object.keys(entries)) {
		if (key.startsWith(CLASSWORK_KEY_PREFIX)) {
			delete entries[key];
			changed = true;
		}
	}
	return changed;
}

export function emptyCache(userId: string): ClassroomCache {
	return { userId, syncedAt: null, entries: {} };
}

/** The stored cache, if it's readable and belongs to this student. */
export function parseCache(raw: string | null, userId: string): ClassroomCache | null {
	if (!raw) return null;
	try {
		const cache = JSON.parse(raw) as ClassroomCache | null;
		if (cache?.userId !== userId || typeof cache.entries !== 'object' || !cache.entries) return null;
		return cache;
	} catch {
		return null;
	}
}

/** Old by age, or asked for before the last Classroom sync. */
export function isStale(at: number, syncedAt: string | null, now = Date.now()): boolean {
	return now - at >= STALE_MS || (syncedAt !== null && at < Date.parse(syncedAt));
}

/** The earliest of these sync times; `null` if one never synced, or there are none. */
export function oldestSync(times: (string | null)[]): string | null {
	let oldest: string | null = null;
	for (const time of times) {
		if (!time || Number.isNaN(Date.parse(time))) return null;
		if (oldest === null || Date.parse(time) < Date.parse(oldest)) oldest = time;
	}
	return oldest;
}
