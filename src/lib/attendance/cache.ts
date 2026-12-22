/**
 * Per-user device cache for StudentVUE attendance (`/attendance`).
 *
 * Mirrors `studentvue/cache.ts` and `flextime/cache.ts`: `localStorage` only when
 * the student chose "Keep me logged in"; `sessionStorage` otherwise. Every blob
 * carries its owner and a 7-day expiry, and opening for one user sweeps all others.
 * Pure (no Svelte or runtime imports) so `node --test` runs it directly.
 */
import type { AttendanceResponse } from '../api/studentvue';

export const ATTENDANCE_CACHE_PREFIX = 'raven-attendance:';
export const ATTENDANCE_CACHE_VERSION = 1;
export const ATTENDANCE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const attendanceCacheKey = (userId: string) =>
	`${ATTENDANCE_CACHE_PREFIX}v${ATTENDANCE_CACHE_VERSION}:${userId}`;

export interface AttendanceCacheStorages {
	local: Storage | null;
	session: Storage | null;
}

export interface AttendanceCache {
	v: typeof ATTENDANCE_CACHE_VERSION;
	userId: string;
	cachedAt: number;
	expiresAt: number;
	activeTerm: string | null;
	/** Responses keyed by term string (`''` when StudentVUE returned no active term). */
	byTerm: Record<string, AttendanceResponse>;
}

export function browserAttendanceStorages(): AttendanceCacheStorages {
	const get = (name: 'localStorage' | 'sessionStorage'): Storage | null => {
		try {
			return ((globalThis as Record<string, unknown>)[name] as Storage | undefined) ?? null;
		} catch {
			return null;
		}
	};
	return { local: get('localStorage'), session: get('sessionStorage') };
}

function remove(storage: Storage | null, key: string): void {
	try {
		storage?.removeItem(key);
	} catch {
		// Ignore unreachable storage.
	}
}

function keysOf(storage: Storage | null): string[] {
	if (!storage) return [];
	try {
		const keys: string[] = [];
		for (let i = 0; i < storage.length; i += 1) {
			const key = storage.key(i);
			if (key?.startsWith(ATTENDANCE_CACHE_PREFIX)) keys.push(key);
		}
		return keys;
	} catch {
		return [];
	}
}

function isAttendanceResponse(value: unknown): value is AttendanceResponse {
	if (!value || typeof value !== 'object') return false;
	const v = value as Record<string, unknown>;
	return (
		Array.isArray(v.terms) &&
		Array.isArray(v.by_class) &&
		Array.isArray(v.records) &&
		typeof v.summary === 'object' &&
		v.summary !== null
	);
}

function parseEntry(
	raw: string | null,
	userId: string,
	now: number
): AttendanceCache | null {
	if (!raw) return null;
	try {
		const entry = JSON.parse(raw) as AttendanceCache | null;
		if (
			!entry ||
			typeof entry !== 'object' ||
			entry.v !== ATTENDANCE_CACHE_VERSION ||
			entry.userId !== userId ||
			typeof entry.cachedAt !== 'number' ||
			typeof entry.expiresAt !== 'number' ||
			!(now < entry.expiresAt) ||
			!entry.byTerm ||
			typeof entry.byTerm !== 'object' ||
			Array.isArray(entry.byTerm)
		) {
			return null;
		}
		const cleanByTerm: Record<string, AttendanceResponse> = {};
		for (const [k, v] of Object.entries(entry.byTerm)) {
			if (isAttendanceResponse(v)) cleanByTerm[k] = v;
		}
		if (Object.keys(cleanByTerm).length === 0) return null;
		return {
			v: ATTENDANCE_CACHE_VERSION,
			userId,
			cachedAt: entry.cachedAt,
			expiresAt: entry.expiresAt,
			activeTerm: typeof entry.activeTerm === 'string' ? entry.activeTerm : null,
			byTerm: cleanByTerm
		};
	} catch {
		return null;
	}
}

function sweepOtherUsers(storages: AttendanceCacheStorages, userId: string): void {
	const own = attendanceCacheKey(userId);
	for (const storage of [storages.local, storages.session]) {
		for (const key of keysOf(storage)) {
			if (key !== own) remove(storage, key);
		}
	}
}

function readRaw(storage: Storage | null, key: string): string | null {
	try {
		return storage?.getItem(key) ?? null;
	} catch {
		return null;
	}
}

function saveEntry(
	storages: AttendanceCacheStorages,
	persistent: boolean,
	entry: AttendanceCache
): boolean {
	const key = attendanceCacheKey(entry.userId);
	const target = persistent ? storages.local : storages.session;
	const other = persistent ? storages.session : storages.local;
	remove(other, key);
	if (!target) return false;
	try {
		target.setItem(key, JSON.stringify(entry));
		return true;
	} catch {
		remove(target, key);
		return false;
	}
}

/**
 * Reads this student's cached attendance, sweeping every other user's entries.
 * Moves a valid entry into the storage matching `persistent` so non-persistent
 * sessions never leave attendance data in `localStorage`.
 */
export function readAttendanceCache(
	userId: string,
	persistent: boolean,
	storages: AttendanceCacheStorages = browserAttendanceStorages(),
	now = Date.now()
): AttendanceCache | null {
	if (!userId) return null;
	sweepOtherUsers(storages, userId);

	const preferred = persistent ? storages.local : storages.session;
	const other = persistent ? storages.session : storages.local;
	const key = attendanceCacheKey(userId);

	const rawPreferred = readRaw(preferred, key);
	const preferredEntry = parseEntry(rawPreferred, userId, now);
	if (rawPreferred !== null && !preferredEntry) remove(preferred, key);

	const rawOther = readRaw(other, key);
	const otherEntry = parseEntry(rawOther, userId, now);
	if (rawOther !== null && !otherEntry) remove(other, key);

	if (preferredEntry && otherEntry) {
		const winner = otherEntry.cachedAt > preferredEntry.cachedAt ? otherEntry : preferredEntry;
		if (winner === otherEntry) saveEntry(storages, persistent, otherEntry);
		else remove(other, key);
		return winner;
	}
	if (preferredEntry) return preferredEntry;
	if (otherEntry) {
		saveEntry(storages, persistent, otherEntry);
		return otherEntry;
	}
	return null;
}

/** Returns the cached response for `term` (or the active term when `term` is `null`). */
export function getCachedAttendanceForTerm(
	cache: AttendanceCache | null,
	term: string | null
): AttendanceResponse | null {
	if (!cache) return null;
	if (term !== null) return cache.byTerm[term] ?? null;
	if (cache.activeTerm !== null && cache.byTerm[cache.activeTerm]) {
		return cache.byTerm[cache.activeTerm];
	}
	if (cache.byTerm['']) return cache.byTerm[''];
	const firstKey = Object.keys(cache.byTerm)[0];
	return firstKey !== undefined ? cache.byTerm[firstKey] : null;
}

/**
 * Stores one term's attendance response in `localStorage` (persistent) or `sessionStorage`
 * otherwise, keeping previously cached terms for this user and removing the other storage copy.
 */
export function writeAttendanceCache(
	userId: string,
	persistent: boolean,
	response: AttendanceResponse,
	options?: {
		isDefaultTerm?: boolean;
		storages?: AttendanceCacheStorages;
		now?: number;
	}
): boolean {
	if (!userId) return false;
	const storages = options?.storages ?? browserAttendanceStorages();
	const now = options?.now ?? Date.now();
	const existing = readAttendanceCache(userId, persistent, storages, now);
	const termKey = response.active_term ?? '';
	const byTerm: Record<string, AttendanceResponse> = {
		...(existing?.byTerm ?? {}),
		[termKey]: response
	};
	const entry: AttendanceCache = {
		v: ATTENDANCE_CACHE_VERSION,
		userId,
		cachedAt: now,
		expiresAt: now + ATTENDANCE_MAX_AGE_MS,
		activeTerm:
			options?.isDefaultTerm || existing === null
				? response.active_term
				: existing.activeTerm,
		byTerm
	};
	return saveEntry(storages, persistent, entry);
}

/** Removes every `raven-attendance:*` key from both storages (logout, 401, account switch). */
export function clearAllAttendanceCaches(
	storages: AttendanceCacheStorages = browserAttendanceStorages()
): void {
	for (const storage of [storages.local, storages.session]) {
		for (const key of keysOf(storage)) remove(storage, key);
	}
}
