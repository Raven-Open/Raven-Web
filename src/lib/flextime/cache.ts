/**
 * What the browser keeps of FlexTime (Minga schedule, sign-ups), where, and for how long.
 * Mirrors `studentvue/cache.ts`: `localStorage` when the student chose "Keep me logged in",
 * `sessionStorage` otherwise. Never holds Minga credentials. Pure: no Svelte imports.
 */
import type {
	MingaActivity,
	MingaDefault,
	MingaPeriod,
	MingaPreregistration,
	MingaStatus
} from '../api/minga.ts';

export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const CACHE_VERSION = 1;
export const CACHE_PREFIX = 'raven-flextime-cache:';

export const flexCacheKey = (userId: string) => `${CACHE_PREFIX}v${CACHE_VERSION}:${userId}`;

export interface FlexCache {
	v: typeof CACHE_VERSION;
	userId: string;
	cachedAt: number;
	expiresAt: number;
	status: MingaStatus | null;
	defaultSignup: MingaDefault | null;
	preregs: MingaPreregistration[] | null;
	activities: MingaActivity[] | null;
	periods: MingaPeriod[] | null;
	/** ISO time of the last good schedule pull. */
	syncedAt: string | null;
}

export interface FlexCacheStorages {
	local: Storage | null;
	session: Storage | null;
}

export type FlexCacheData = Pick<
	FlexCache,
	'status' | 'defaultSignup' | 'preregs' | 'activities' | 'periods' | 'syncedAt'
>;

export function browserFlexStorages(): FlexCacheStorages {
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
		// Nothing to remove from storage we can't reach.
	}
}

function parse(raw: string | null, userId: string, now: number): FlexCache | null {
	if (!raw) return null;
	try {
		const c = JSON.parse(raw) as FlexCache | null;
		if (
			!c ||
			typeof c !== 'object' ||
			c.v !== CACHE_VERSION ||
			c.userId !== userId ||
			typeof c.cachedAt !== 'number' ||
			typeof c.expiresAt !== 'number' ||
			!(now < c.expiresAt)
		) {
			return null;
		}
		return c;
	} catch {
		return null;
	}
}

function readFrom(storage: Storage | null, userId: string, now: number): FlexCache | null {
	if (!storage) return null;
	let raw: string | null;
	try {
		raw = storage.getItem(flexCacheKey(userId));
	} catch {
		return null;
	}
	const cache = parse(raw, userId, now);
	if (!cache && raw !== null) remove(storage, flexCacheKey(userId));
	return cache;
}

/** This student's cached FlexTime, from either storage (the newer wins); broken or expired copies are deleted. */
export function readFlexCache(
	userId: string,
	storages: FlexCacheStorages = browserFlexStorages(),
	now = Date.now()
): FlexCache | null {
	if (!userId) return null;
	const a = readFrom(storages.local, userId, now);
	const b = readFrom(storages.session, userId, now);
	if (!a) return b;
	if (!b) return a;
	return b.cachedAt > a.cachedAt ? b : a;
}

/**
 * Stores the data where this session keeps it and removes it from the other place. Returns
 * false (memory only) when storage is unavailable or full.
 */
export function writeFlexCache(
	userId: string,
	persistent: boolean,
	data: FlexCacheData,
	storages: FlexCacheStorages = browserFlexStorages(),
	now = Date.now()
): boolean {
	if (!userId) return false;
	const key = flexCacheKey(userId);
	remove(persistent ? storages.session : storages.local, key);
	const target = persistent ? storages.local : storages.session;
	if (!target) return false;
	const cache: FlexCache = {
		v: CACHE_VERSION,
		userId,
		cachedAt: now,
		expiresAt: now + MAX_AGE_MS,
		status: data.status,
		defaultSignup: data.defaultSignup,
		preregs: data.preregs,
		activities: data.activities,
		periods: data.periods,
		syncedAt: data.syncedAt
	};
	try {
		target.setItem(key, JSON.stringify(cache));
		return true;
	} catch {
		remove(target, key);
		return false;
	}
}

/** Logout, 401, account switch: no FlexTime data stays in this browser. */
export function clearAllFlexCaches(storages: FlexCacheStorages = browserFlexStorages()): void {
	for (const storage of [storages.local, storages.session]) {
		if (!storage) continue;
		try {
			const keys: string[] = [];
			for (let i = 0; i < storage.length; i += 1) {
				const key = storage.key(i);
				if (key?.startsWith(CACHE_PREFIX)) keys.push(key);
			}
			for (const key of keys) remove(storage, key);
		} catch {
			// Storage we can't enumerate has nothing we can clear.
		}
	}
}
