/**
 * Per-user device cache for the StudentVUE ID profile card (`/me`).
 *
 * Mirrors `studentvue/cache.ts`: `localStorage` only when the student chose
 * "Keep me logged in"; `sessionStorage` otherwise. Every blob carries its
 * owner and a 7-day expiry.
 */
import type { StudentProfileResponse } from '../api/profile';
import { browserStorages, type CacheStorages } from './cache';

export const PROFILE_CACHE_PREFIX = 'raven-sv-profile:';
export const PROFILE_CACHE_VERSION = 1;
export const PROFILE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const profileCacheKey = (userId: string) =>
	`${PROFILE_CACHE_PREFIX}v${PROFILE_CACHE_VERSION}:${userId}`;

export interface CachedStudentProfile {
	v: typeof PROFILE_CACHE_VERSION;
	userId: string;
	cachedAt: number;
	expiresAt: number;
	profile: StudentProfileResponse;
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
			if (key?.startsWith(PROFILE_CACHE_PREFIX)) keys.push(key);
		}
		return keys;
	} catch {
		return [];
	}
}

function parseEntry(
	raw: string | null,
	userId: string,
	now: number
): CachedStudentProfile | null {
	if (!raw) return null;
	try {
		const entry = JSON.parse(raw) as CachedStudentProfile | null;
		if (
			!entry ||
			typeof entry !== 'object' ||
			entry.v !== PROFILE_CACHE_VERSION ||
			entry.userId !== userId ||
			typeof entry.cachedAt !== 'number' ||
			typeof entry.expiresAt !== 'number' ||
			!(now < entry.expiresAt) ||
			!entry.profile ||
			typeof entry.profile !== 'object'
		) {
			return null;
		}
		return entry;
	} catch {
		return null;
	}
}

function sweepOtherUsers(storages: CacheStorages, userId: string): void {
	const own = profileCacheKey(userId);
	for (const storage of [storages.local, storages.session]) {
		for (const key of keysOf(storage)) {
			if (key !== own) remove(storage, key);
		}
	}
}

/** Reads this student's cached profile; returns `null` when missing, expired, or invalid. */
export function readProfileCache(
	userId: string,
	persistent: boolean,
	storages: CacheStorages = browserStorages(),
	now = Date.now()
): CachedStudentProfile | null {
	if (!userId) return null;
	sweepOtherUsers(storages, userId);

	const preferred = persistent ? storages.local : storages.session;
	const other = persistent ? storages.session : storages.local;
	const key = profileCacheKey(userId);

	const rawPreferred = (() => {
		try {
			return preferred?.getItem(key) ?? null;
		} catch {
			return null;
		}
	})();
	const preferredEntry = parseEntry(rawPreferred, userId, now);
	if (rawPreferred !== null && !preferredEntry) remove(preferred, key);

	const rawOther = (() => {
		try {
			return other?.getItem(key) ?? null;
		} catch {
			return null;
		}
	})();
	const otherEntry = parseEntry(rawOther, userId, now);
	if (rawOther !== null && !otherEntry) remove(other, key);

	if (preferredEntry) {
		if (otherEntry) remove(other, key);
		return preferredEntry;
	}
	if (otherEntry) {
		// Move into the storage that matches this session's persistence choice.
		writeProfileCache(userId, persistent, otherEntry.profile, storages, otherEntry.cachedAt);
		return otherEntry;
	}
	return null;
}

/** Stores this student's profile in `localStorage` (persistent) or `sessionStorage` otherwise. */
export function writeProfileCache(
	userId: string,
	persistent: boolean,
	profile: StudentProfileResponse,
	storages: CacheStorages = browserStorages(),
	now = Date.now()
): boolean {
	if (!userId) return false;
	const key = profileCacheKey(userId);
	const target = persistent ? storages.local : storages.session;
	const other = persistent ? storages.session : storages.local;
	remove(other, key);
	if (!target) return false;

	const entry: CachedStudentProfile = {
		v: PROFILE_CACHE_VERSION,
		userId,
		cachedAt: now,
		expiresAt: now + PROFILE_MAX_AGE_MS,
		profile
	};
	try {
		target.setItem(key, JSON.stringify(entry));
		return true;
	} catch {
		remove(target, key);
		return false;
	}
}

/** Removes every `raven-sv-profile:*` key from both storages (logout, 401, account switch). */
export function clearAllProfileCaches(storages: CacheStorages = browserStorages()): void {
	for (const storage of [storages.local, storages.session]) {
		for (const key of keysOf(storage)) remove(storage, key);
	}
}
