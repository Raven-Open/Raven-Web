/**
 * Pure decision helpers for shell keyboard shortcuts.
 * No Svelte or `$lib` imports so `node --test` can run them directly.
 */

export interface FocusableSearchInput {
	disabled?: boolean;
	getClientRects: () => { length: number };
	focus: () => void;
}

/**
 * Picks the sync callback for the `s` shortcut: the active page's own footer
 * sync when registered, otherwise the shell's default sync.
 */
export function resolveSyncHandler(
	pageOnSync: (() => void) | undefined,
	shellOnSync: (() => void) | undefined
): (() => void) | undefined {
	return pageOnSync ?? shellOnSync;
}

/**
 * Returns the first visible, enabled search input for the `/` shortcut, or
 * `null` when the current page has no usable search field.
 */
export function findSearchInput<T extends FocusableSearchInput>(
	inputs: Iterable<T>
): T | null {
	for (const el of inputs) {
		if (!el.disabled && el.getClientRects().length > 0) {
			return el;
		}
	}
	return null;
}

/**
 * Focuses the first visible, enabled search input for the `/` shortcut.
 * Returns `false` (doing nothing) when none is present.
 */
export function focusSearchInput<T extends FocusableSearchInput>(
	inputs: Iterable<T>
): boolean {
	const visible = findSearchInput(inputs);
	if (!visible) return false;
	visible.focus();
	return true;
}
