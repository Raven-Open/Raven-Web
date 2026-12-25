/**
 * Per-device memory for whether the Grades Categories breakdown is collapsed.
 * Pure helper (no `$lib` or Svelte imports) so `node --test` runs it directly.
 */

export const CATEGORIES_COLLAPSED_KEY = 'raven-grades-categories-collapsed:v1';

function resolveStorage(storage?: Storage | null): Storage | null {
	if (storage !== undefined) return storage;
	try {
		return typeof localStorage !== 'undefined' ? localStorage : null;
	} catch {
		return null;
	}
}

/** The student's saved choice (`true` = collapsed), or null when there is none to read. */
export function readCategoriesPreference(storage?: Storage | null): boolean | null {
	const store = resolveStorage(storage);
	if (!store) return null;
	try {
		const raw = store.getItem(CATEGORIES_COLLAPSED_KEY);
		if (raw === '1') return true;
		if (raw === '0') return false;
		return null;
	} catch {
		return null;
	}
}

/** A saved choice wins; without one the breakdown is collapsed unless the layout has room for it. */
export function resolveCategoriesCollapsed(preference: boolean | null, expandedByDefault = false): boolean {
	return preference ?? !expandedByDefault;
}

export function readCategoriesCollapsed(storage?: Storage | null): boolean {
	return resolveCategoriesCollapsed(readCategoriesPreference(storage));
}

export function writeCategoriesCollapsed(collapsed: boolean, storage?: Storage | null): void {
	const store = resolveStorage(storage);
	if (!store) return;
	try {
		store.setItem(CATEGORIES_COLLAPSED_KEY, collapsed ? '1' : '0');
	} catch {
		// Device storage may be full or blocked; the preference just isn't remembered.
	}
}
