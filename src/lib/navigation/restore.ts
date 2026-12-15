/**
 * Ephemeral navigation and place restoration in `sessionStorage`.
 * Keeps scroll position, active class tab, last opened assignment, and unsaved
 * drafts across Back and app resume. Scroll is saved only when leaving a page
 * or hiding the tab, and restored once, only on Back.
 *
 * No PII is stored here; only opaque route/entity keys, numbers, tab names,
 * and transient form drafts scoped to the browser tab session.
 */

export type ClassTab = 'grades' | 'classwork' | 'announcements';

const SCROLL_KEY = 'raven-nav-scroll';
const CLASS_TAB_KEY = 'raven-nav-class-tabs';
const OPEN_ASSIGNMENT_KEY = 'raven-nav-open-assignments';
const DRAFT_PREFIX = 'raven-nav-draft:';
const DRAFT_INDEX_KEY = 'raven-nav-draft-keys';

const MAX_SCROLL_ENTRIES = 60;
const MAX_CLASS_ENTRIES = 50;
const MAX_DRAFT_ENTRIES = 30;

function defaultStorage(): Storage | null {
	try {
		return typeof sessionStorage === 'undefined' ? null : sessionStorage;
	} catch {
		return null;
	}
}

function isTab(value: unknown): value is ClassTab {
	return value === 'grades' || value === 'classwork' || value === 'announcements';
}

function readMap(storageKey: string, storage: Storage | null): Record<string, unknown> {
	if (!storage) return {};
	try {
		const raw = storage.getItem(storageKey);
		if (!raw) return {};
		const parsed: unknown = JSON.parse(raw);
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

function writePrunedMap(
	storageKey: string,
	map: Record<string, unknown>,
	key: string,
	value: unknown,
	maxEntries: number,
	storage: Storage | null
): void {
	if (!storage) return;
	// Move updated key to the end so oldest entries are pruned first.
	const next: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(map)) {
		if (k !== key) next[k] = v;
	}
	next[key] = value;

	const keys = Object.keys(next);
	if (keys.length > maxEntries) {
		for (let i = 0; i < keys.length - maxEntries; i++) {
			delete next[keys[i]];
		}
	}

	try {
		storage.setItem(storageKey, JSON.stringify(next));
	} catch {
		// Quota exceeded or storage disabled; place just isn't saved.
	}
}

function readKeyList(storage: Storage | null): string[] {
	if (!storage) return [];
	try {
		const raw = storage.getItem(DRAFT_INDEX_KEY);
		if (!raw) return [];
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : [];
	} catch {
		return [];
	}
}

function writeKeyList(keys: string[], storage: Storage | null): void {
	if (!storage) return;
	try {
		storage.setItem(DRAFT_INDEX_KEY, JSON.stringify(keys));
	} catch {
		// Ignore quota/storage errors.
	}
}

/** Saves the vertical scroll offset for a route key. */
export function saveScroll(key: string, y: number, storage: Storage | null = defaultStorage()): void {
	if (!key || !Number.isFinite(y)) return;
	const clamped = Math.max(0, Math.round(y));
	const map = readMap(SCROLL_KEY, storage);
	writePrunedMap(SCROLL_KEY, map, key, clamped, MAX_SCROLL_ENTRIES, storage);
}

/** Reads the saved vertical scroll offset for a route key, or `null` if none. */
export function readScroll(key: string, storage: Storage | null = defaultStorage()): number | null {
	if (!key) return null;
	const value = readMap(SCROLL_KEY, storage)[key];
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/** Saves the last active tab for a class id. */
export function saveClassTab(
	classId: string,
	tab: ClassTab,
	storage: Storage | null = defaultStorage()
): void {
	if (!classId || !isTab(tab)) return;
	const map = readMap(CLASS_TAB_KEY, storage);
	writePrunedMap(CLASS_TAB_KEY, map, classId, tab, MAX_CLASS_ENTRIES, storage);
}

/** Reads the saved active tab for a class id, or `null` if none. */
export function readClassTab(classId: string, storage: Storage | null = defaultStorage()): ClassTab | null {
	if (!classId) return null;
	const value = readMap(CLASS_TAB_KEY, storage)[classId];
	return isTab(value) ? value : null;
}

/** Saves the last opened assignment id for a class id. */
export function saveOpenAssignment(
	classId: string,
	workId: string,
	storage: Storage | null = defaultStorage()
): void {
	if (!classId || !workId) return;
	const map = readMap(OPEN_ASSIGNMENT_KEY, storage);
	writePrunedMap(OPEN_ASSIGNMENT_KEY, map, classId, workId, MAX_CLASS_ENTRIES, storage);
}

/** Reads the last opened assignment id for a class id, or `null` if none. */
export function readOpenAssignment(
	classId: string,
	storage: Storage | null = defaultStorage()
): string | null {
	if (!classId) return null;
	const value = readMap(OPEN_ASSIGNMENT_KEY, storage)[classId];
	return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Saves an unsaved form or editor draft under `key`. */
export function saveDraft<T = string>(
	key: string,
	value: T,
	storage: Storage | null = defaultStorage()
): void {
	if (!key || !storage) return;
	try {
		storage.setItem(DRAFT_PREFIX + key, JSON.stringify(value));
	} catch {
		return;
	}
	const keys = readKeyList(storage).filter((k) => k !== key);
	keys.push(key);
	while (keys.length > MAX_DRAFT_ENTRIES) {
		const evicted = keys.shift();
		if (evicted) {
			try {
				storage.removeItem(DRAFT_PREFIX + evicted);
			} catch {
				// Ignore.
			}
		}
	}
	writeKeyList(keys, storage);
}

/** Reads an unsaved draft under `key`, or `null` if missing or unreadable. */
export function readDraft<T = string>(key: string, storage: Storage | null = defaultStorage()): T | null {
	if (!key || !storage) return null;
	try {
		const raw = storage.getItem(DRAFT_PREFIX + key);
		if (raw === null) return null;
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

/** Clears an unsaved draft under `key`. */
export function clearDraft(key: string, storage: Storage | null = defaultStorage()): void {
	if (!key || !storage) return;
	try {
		storage.removeItem(DRAFT_PREFIX + key);
	} catch {
		// Ignore.
	}
	const keys = readKeyList(storage).filter((k) => k !== key);
	writeKeyList(keys, storage);
}

const NAV_PREFIX = 'raven-nav-';

/** Removes every place-restoration key (scroll, tabs, open assignment, drafts) and any pending Back restore. */
export function clearAllRestoreState(storage: Storage | null = defaultStorage()): void {
	pendingBackKey = null;
	if (!storage) return;
	try {
		const keys: string[] = [];
		for (let i = 0; i < storage.length; i++) {
			const k = storage.key(i);
			if (k && k.startsWith(NAV_PREFIX)) keys.push(k);
		}
		for (const k of keys) storage.removeItem(k);
	} catch {
		// Storage disabled; nothing to clear.
	}
}

let pendingBackKey: string | null = null;

/** Marks `key` (pathname + search) as the target of a Back navigation, so its page restores scroll once. */
export function markBackRestore(key: string): void {
	pendingBackKey = key || null;
}

/** Drops any pending Back restore (forward navigation, link clicks). */
export function clearBackRestore(): void {
	pendingBackKey = null;
}

/**
 * Returns the saved scroll offset for `key` once, and only if the current
 * navigation was Back to `key`. Later calls (data refreshes, re-renders) return
 * `null`. Call it when the page's content is first on screen.
 */
export function takeBackRestore(key: string, storage: Storage | null = defaultStorage()): number | null {
	if (!key || pendingBackKey !== key) return null;
	pendingBackKey = null;
	return readScroll(key, storage);
}

/** Scrolls to the saved offset if this is the first render after Back to `key`. */
export function restoreScrollOnBack(key: string): void {
	if (typeof window === 'undefined') return;
	const y = takeBackRestore(key);
	if (y === null) return;
	requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }));
}
