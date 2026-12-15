/**
 * Pure helpers for ignoring overdue StudentVUE assignments (since Synergy has no Turn In action).
 * No `$lib` or Svelte imports so `node --test --experimental-strip-types` can run directly.
 */

export const IGNORED_OVERDUE_PREFIX = 'raven-ignored-overdue:v1:';

export function ignoredStorageKey(userId: string): string {
	return `${IGNORED_OVERDUE_PREFIX}${userId}`;
}

export interface IgnorableDueItemLike {
	bucket: string;
	sources: readonly string[];
	classroom_url?: string | null;
}

/**
 * True for overdue StudentVUE items that do not have a Classroom turn-in URL.
 */
export function isIgnorableOverdueSv(item: IgnorableDueItemLike): boolean {
	if (item.bucket !== 'overdue') return false;
	if (!item.sources.includes('sv')) return false;
	return !item.classroom_url?.trim();
}

function defaultStorage(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

export function readIgnoredIds(userId: string, storage?: Storage | null): Set<string> {
	const store = storage === undefined ? defaultStorage() : storage;
	if (!store || !userId) return new Set();
	try {
		const raw = store.getItem(ignoredStorageKey(userId));
		if (!raw) return new Set();
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return new Set();
		const ids = new Set<string>();
		for (const entry of parsed) {
			if (typeof entry === 'string' && entry.length > 0) {
				ids.add(entry);
			}
		}
		return ids;
	} catch {
		return new Set();
	}
}

export function writeIgnoredIds(
	userId: string,
	ids: Iterable<string>,
	storage?: Storage | null
): void {
	const store = storage === undefined ? defaultStorage() : storage;
	if (!store || !userId) return;
	const list = [...new Set(ids)].filter((id) => typeof id === 'string' && id.length > 0);
	try {
		if (list.length === 0) {
			store.removeItem(ignoredStorageKey(userId));
		} else {
			store.setItem(ignoredStorageKey(userId), JSON.stringify(list));
		}
	} catch {
		// Ignore quota or privacy-mode storage failures.
	}
}

export function clearAllIgnored(storage?: Storage | null): void {
	const store = storage === undefined ? defaultStorage() : storage;
	if (!store) return;
	try {
		const toRemove: string[] = [];
		for (let i = 0; i < store.length; i += 1) {
			const key = store.key(i);
			if (key && key.startsWith(IGNORED_OVERDUE_PREFIX)) {
				toRemove.push(key);
			}
		}
		for (const key of toRemove) {
			store.removeItem(key);
		}
	} catch {
		// Ignore storage access errors.
	}
}
