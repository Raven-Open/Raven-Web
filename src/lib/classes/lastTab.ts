/** Remembers the one class tab last used on this device (not per class). */

export type ClassTab = 'grades' | 'classwork' | 'announcements';

const KEY = 'raven-class-tab:v1';
/** Older builds stored a per-class map; its `*` entry held the most recent tab. */
const LEGACY_KEY = 'raven-class-tabs';
const LEGACY_ANY = '*';

function isTab(value: unknown): value is ClassTab {
	return value === 'grades' || value === 'classwork' || value === 'announcements';
}

function defaultStorage(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

function readLegacy(storage: Storage): ClassTab | null {
	try {
		const parsed: unknown = JSON.parse(storage.getItem(LEGACY_KEY) ?? '{}');
		const value =
			parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>)[LEGACY_ANY] : null;
		return isTab(value) ? value : null;
	} catch {
		return null;
	}
}

/** The device-wide last tab; the course id is accepted for backward compatibility and ignored. */
export function lastTab(_courseId?: string, storage: Storage | null = defaultStorage()): ClassTab | null {
	if (!storage) return null;
	try {
		const value = storage.getItem(KEY);
		if (isTab(value)) return value;
	} catch {
		return null;
	}
	return readLegacy(storage);
}

/** Accepts `(tab)` or the older `(courseId, tab)`; either way one global tab is stored. */
export function rememberTab(
	courseIdOrTab: string,
	maybeTab?: ClassTab,
	storage: Storage | null = defaultStorage()
): void {
	const tab = maybeTab ?? courseIdOrTab;
	if (!isTab(tab) || !storage) return;
	try {
		storage.setItem(KEY, tab);
	} catch {
		// The choice just isn't remembered.
	}
}
