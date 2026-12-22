/**
 * Remembers which Due sections the student collapsed. Pure: no `$lib` or Svelte imports, so
 * `node --test --experimental-strip-types` can run it directly. Only UI flags are stored.
 */

export const COLLAPSED_PREFIX = 'raven-due-collapsed:v1:';

export function collapsedStorageKey(userId: string): string {
	return `${COLLAPSED_PREFIX}${userId}`;
}

function defaultStorage(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

/** The saved `{ section: collapsed }` flags; anything unreadable gives an empty map. */
export function readCollapsedSections(userId: string, storage?: Storage | null): Record<string, boolean> {
	const store = storage === undefined ? defaultStorage() : storage;
	if (!store || !userId) return {};
	try {
		const raw = store.getItem(collapsedStorageKey(userId));
		if (!raw) return {};
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
		const out: Record<string, boolean> = {};
		for (const [key, value] of Object.entries(parsed)) {
			if (typeof value === 'boolean') out[key] = value;
		}
		return out;
	} catch {
		return {};
	}
}

export function writeCollapsedSections(
	userId: string,
	map: Record<string, boolean>,
	storage?: Storage | null
): void {
	const store = storage === undefined ? defaultStorage() : storage;
	if (!store || !userId) return;
	try {
		store.setItem(collapsedStorageKey(userId), JSON.stringify(map));
	} catch {
		// Quota or privacy-mode failures just mean the choice isn't remembered.
	}
}

/** Removes every student's saved flags (logout / account switch). */
export function clearAllCollapsedSections(storage?: Storage | null): void {
	const store = storage === undefined ? defaultStorage() : storage;
	if (!store) return;
	try {
		const keys: string[] = [];
		for (let i = 0; i < store.length; i += 1) {
			const key = store.key(i);
			if (key?.startsWith(COLLAPSED_PREFIX)) keys.push(key);
		}
		for (const key of keys) store.removeItem(key);
	} catch {
		// Nothing to clear in storage we can't reach.
	}
}

/** The sections the student must see when Due opens from a link to one class. */
const DEEP_LINK_OPEN_SECTIONS = ['missing', 'overdue'] as const;

/**
 * Overrides for one visit that comes from a `?course=` link: Missing and Overdue open even if the
 * student collapsed them before. Every other section, and the saved flags themselves, are left
 * alone, so the same flags apply again on the next ordinary visit.
 */
export function deepLinkCollapseOverrides(saved: Record<string, boolean>): Record<string, boolean> {
	const out: Record<string, boolean> = {};
	for (const key of DEEP_LINK_OPEN_SECTIONS) {
		if (saved[key]) out[key] = false;
	}
	return out;
}
