/**
 * Type-ahead prefix matching for `Select.svelte` (`FIX-PLAN #101`).
 * Pure (no Svelte imports) so `node --test` runs it directly.
 */

export const TYPE_AHEAD_RESET_MS = 500;

export interface TypeAheadState {
	buffer: string;
	lastKeyAt: number;
}

export interface TypeAheadOptionLike {
	label: string;
	disabled?: boolean;
}

export const EMPTY_TYPE_AHEAD: TypeAheadState = { buffer: '', lastKeyAt: 0 };

/** Returns true when a key event is a printable type-ahead character without modifier keys. */
export function isTypeAheadKey(
	event: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean },
	hasActiveBuffer: boolean
): boolean {
	if (event.ctrlKey || event.metaKey || event.altKey) return false;
	if (event.key.length !== 1) return false;
	// Space opens/selects when the buffer is empty; inside a phrase it extends the query.
	if (event.key === ' ' && !hasActiveBuffer) return false;
	return true;
}

/** True when the buffered query has not yet timed out. */
export function isBufferActive(
	state: TypeAheadState,
	now: number,
	resetMs = TYPE_AHEAD_RESET_MS
): boolean {
	return state.buffer.length > 0 && now - state.lastKeyAt <= resetMs;
}

/** Appends a key to the buffer, resetting it if more than `resetMs` passed since the last key. */
export function nextTypeAheadBuffer(
	state: TypeAheadState,
	key: string,
	now: number,
	resetMs = TYPE_AHEAD_RESET_MS
): TypeAheadState {
	const base = isBufferActive(state, now, resetMs) ? state.buffer : '';
	return {
		buffer: base + key.toLowerCase(),
		lastKeyAt: now
	};
}

/**
 * Finds the matching enabled option index for `query`.
 * - For a single character (or repeated same character like `"aa"`), searches after
 *   `currentIndex` and wraps around so pressing the same letter cycles matches.
 * - For a multi-character prefix (like `"al"`), searches from `currentIndex` onward so
 *   extending a prefix keeps focus on the current matching option.
 */
export function findTypeAheadMatch(
	options: readonly TypeAheadOptionLike[],
	query: string,
	currentIndex: number
): number {
	const q = query.trimStart().toLowerCase();
	const len = options.length;
	if (!q || len === 0) return -1;

	const repeatedChar = q.length > 1 && [...q].every((ch) => ch === q[0]);
	const needle = repeatedChar ? q[0] : q;
	const cycle = q.length === 1 || repeatedChar;
	const start = cycle
		? currentIndex >= 0
			? (currentIndex + 1) % len
			: 0
		: currentIndex >= 0 && currentIndex < len
			? currentIndex
			: 0;

	for (let offset = 0; offset < len; offset += 1) {
		const idx = (start + offset) % len;
		const option = options[idx];
		if (option.disabled) continue;
		if (option.label.trimStart().toLowerCase().startsWith(needle)) return idx;
	}
	return -1;
}
