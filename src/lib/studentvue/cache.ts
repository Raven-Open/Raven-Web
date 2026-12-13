/**
 * What the browser keeps of StudentVUE grades, where, and for how long.
 *
 * Grades sit in `localStorage` only when the student chose "Keep me logged in". Otherwise they
 * stay in `sessionStorage` (gone when the tab closes) or in memory. Every blob carries its
 * owner and an expiry, and only the current student's blob survives `openCache`.
 */
import type { CourseGradesResponse, CourseListItem } from '../api/studentvue';

/** One class page's grades, as the class page loads them. */
export type ClassDetail = CourseGradesResponse;

/** Cached grades are read again once they're this old (matches `classroom/cache.ts`). */
export const STALE_MS = 5 * 60_000;
/** A blob not written for this long is thrown out, even if the student never logs out. */
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const CACHE_VERSION = 1;
/** Every key this module writes starts with this, so a sweep can find all of them. */
export const CACHE_PREFIX = 'raven-sv-cache:';

export const cacheKey = (userId: string) => `${CACHE_PREFIX}v${CACHE_VERSION}:${userId}`;

export interface CachedDetail {
	/** When it was asked for (ms since the epoch). */
	at: number;
	value: ClassDetail;
}

export interface StudentVueCache {
	v: typeof CACHE_VERSION;
	userId: string;
	/** Last write (ms since the epoch). */
	cachedAt: number;
	/** Read as no cache from this moment on (ms since the epoch). */
	expiresAt: number;
	courses: CourseListItem[];
	/** ISO time of the last good StudentVUE sync. */
	lastSyncedAt: string | null;
	workerNeedsRelogin: boolean;
	courseSuggestionsCount: number;
	/** Class pages by Raven course id. */
	details: Record<string, CachedDetail>;
}

export interface CacheStorages {
	local: Storage | null;
	session: Storage | null;
}

export function emptyCache(userId: string, now = Date.now()): StudentVueCache {
	return {
		v: CACHE_VERSION,
		userId,
		cachedAt: now,
		expiresAt: now + MAX_AGE_MS,
		courses: [],
		lastSyncedAt: null,
		workerNeedsRelogin: false,
		courseSuggestionsCount: 0,
		details: {}
	};
}

/** The stored blob, if it's readable, current, unexpired and belongs to this student. */
export function parseCache(raw: string | null, userId: string, now = Date.now()): StudentVueCache | null {
	if (!raw) return null;
	try {
		const cache = JSON.parse(raw) as StudentVueCache | null;
		if (
			!cache ||
			typeof cache !== 'object' ||
			cache.v !== CACHE_VERSION ||
			cache.userId !== userId ||
			typeof cache.cachedAt !== 'number' ||
			typeof cache.expiresAt !== 'number' ||
			!(now < cache.expiresAt) ||
			!Array.isArray(cache.courses) ||
			typeof cache.details !== 'object' ||
			!cache.details
		) {
			return null;
		}
		return cache;
	} catch {
		return null;
	}
}

/** Old by age, or asked for before the last StudentVUE sync. */
export function isStale(at: number, syncedAt: string | null, now = Date.now()): boolean {
	return now - at >= STALE_MS || (syncedAt !== null && at < Date.parse(syncedAt));
}

function remove(storage: Storage | null, key: string): void {
	try {
		storage?.removeItem(key);
	} catch {
		// Nothing to remove from storage we can't reach.
	}
}

function keysOf(storage: Storage | null): string[] {
	if (!storage) return [];
	try {
		const keys: string[] = [];
		for (let i = 0; i < storage.length; i += 1) {
			const key = storage.key(i);
			if (key?.startsWith(CACHE_PREFIX)) keys.push(key);
		}
		return keys;
	} catch {
		return [];
	}
}

/** Reads this student's blob; a broken, expired or foreign one is deleted on the way. */
export function readCache(storage: Storage | null, userId: string, now = Date.now()): StudentVueCache | null {
	if (!storage) return null;
	let raw: string | null;
	try {
		raw = storage.getItem(cacheKey(userId));
	} catch {
		return null;
	}
	const cache = parseCache(raw, userId, now);
	if (!cache && raw !== null) remove(storage, cacheKey(userId));
	return cache;
}

/**
 * Stores the blob. When storage is full the class pages go first, then the whole blob, so an
 * old copy never outlives a newer one. `false` means it lives only in memory.
 */
export function writeCache(storage: Storage | null, cache: StudentVueCache): boolean {
	if (!storage) return false;
	const key = cacheKey(cache.userId);
	try {
		storage.setItem(key, JSON.stringify(cache));
		return true;
	} catch {
		remove(storage, key);
		try {
			storage.setItem(key, JSON.stringify({ ...cache, details: {} }));
			return true;
		} catch {
			remove(storage, key);
			return false;
		}
	}
}

/** Deletes every other student's blob, and this student's if it's broken or expired. */
export function sweepCaches(storages: CacheStorages, userId: string, now = Date.now()): void {
	const own = cacheKey(userId);
	for (const storage of [storages.local, storages.session]) {
		for (const key of keysOf(storage)) {
			if (key !== own) remove(storage, key);
		}
		readCache(storage, userId, now);
	}
}

/** Logout, 401, account switch: no student's grades stay in this browser. */
export function clearAllCaches(storages: CacheStorages): void {
	for (const storage of [storages.local, storages.session]) {
		for (const key of keysOf(storage)) remove(storage, key);
	}
}

/** The newer of two blobs for the same student. */
export function newer(a: StudentVueCache | null, b: StudentVueCache | null): StudentVueCache | null {
	if (!a) return b;
	if (!b) return a;
	return b.cachedAt > a.cachedAt ? b : a;
}

/**
 * Writes the blob where this session keeps grades and removes it from the other place, so a
 * session without "Keep me logged in" never leaves grades in `localStorage`.
 */
export function saveCache(storages: CacheStorages, persistent: boolean, cache: StudentVueCache): boolean {
	const key = cacheKey(cache.userId);
	remove(persistent ? storages.session : storages.local, key);
	return writeCache(persistent ? storages.local : storages.session, cache);
}

/**
 * Called once the student (and whether they chose "Keep me logged in") is known. Clears every
 * other student's blob, moves this student's blob to where it belongs, and returns it.
 */
export function openCache(
	storages: CacheStorages,
	userId: string,
	persistent: boolean,
	now = Date.now()
): StudentVueCache | null {
	sweepCaches(storages, userId, now);
	const cache = newer(readCache(storages.local, userId, now), readCache(storages.session, userId, now));
	if (cache) saveCache(storages, persistent, cache);
	else remove(persistent ? storages.session : storages.local, cacheKey(userId));
	return cache;
}

/** The blob after a new course list: the write time and expiry move, and gone classes drop out. */
export function withCourses(
	cache: StudentVueCache,
	update: Pick<StudentVueCache, 'courses' | 'lastSyncedAt' | 'workerNeedsRelogin' | 'courseSuggestionsCount'>,
	now = Date.now()
): StudentVueCache {
	const ids = new Set(update.courses.map((c) => c.id));
	const details: Record<string, CachedDetail> = {};
	for (const [id, entry] of Object.entries(cache.details)) {
		if (ids.has(id)) details[id] = entry;
	}
	return { ...cache, ...update, details, cachedAt: now, expiresAt: now + MAX_AGE_MS };
}

/** The blob with one class page added or replaced. */
export function withDetail(
	cache: StudentVueCache,
	courseId: string,
	detail: ClassDetail,
	now = Date.now()
): StudentVueCache {
	return {
		...cache,
		details: { ...cache.details, [courseId]: { at: now, value: detail } },
		cachedAt: now,
		expiresAt: now + MAX_AGE_MS
	};
}

/** This browser's storages; either is `null` where it's blocked (private modes, policies). */
export function browserStorages(): CacheStorages {
	const get = (name: 'localStorage' | 'sessionStorage'): Storage | null => {
		try {
			return ((globalThis as Record<string, unknown>)[name] as Storage | undefined) ?? null;
		} catch {
			return null;
		}
	};
	return { local: get('localStorage'), session: get('sessionStorage') };
}

/** Removes every `raven-sv-cache:*` key from both storages. */
export function clearAllStudentVueCaches(storages: CacheStorages = browserStorages()): void {
	clearAllCaches(storages);
}
