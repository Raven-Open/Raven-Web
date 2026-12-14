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

export function readCategoriesCollapsed(storage?: Storage | null): boolean {
	const store = resolveStorage(storage);
	if (!store) return false;
	try {
		return store.getItem(CATEGORIES_COLLAPSED_KEY) === '1';
	} catch {
		return false;
	}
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
