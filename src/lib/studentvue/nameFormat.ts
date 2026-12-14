/**
 * Normalizes StudentVUE student names for display on the Student ID card.
 * Pure helper (no Svelte or `$lib` imports).
 */

const NAME_SUFFIX_RE = /^(?:jr\.?|sr\.?|ii|iii|iv|v)$/i;

/**
 * Formats a raw student name as "First [Middle] Last".
 *
 * - Collapses repeated whitespace and trims ends.
 * - Rewrites a single-comma `"Last, First"` or `"Last, First Middle"` value to
 *   `"First Last"` / `"First Middle Last"`, unless the part after the comma is
 *   a generational suffix (`Jr.`, `Sr.`, `II`, `III`, `IV`, `V`).
 * - Moves a trailing generational suffix on the right side after the last name
 *   (`"Rivera, Alex Jr."` → `"Alex Rivera Jr."`) and handles two-comma suffixes
 *   (`"Rivera, Alex, Jr."` → `"Alex Rivera Jr."`).
 * - Leaves `"First Middle Last"` and other formats unchanged.
 */
export function formatStudentFullName(raw: string | null | undefined): string {
	if (!raw) return '';
	const normalized = raw.trim().replace(/\s+/g, ' ');
	if (!normalized) return '';

	const parts = normalized.split(',').map((p) => p.trim());
	if (parts.length === 2) {
		const [left, right] = parts;
		if (!left || !right) return normalized;
		if (NAME_SUFFIX_RE.test(right)) return normalized;

		const rightTokens = right.split(' ');
		const trailing = rightTokens[rightTokens.length - 1];
		if (rightTokens.length > 1 && NAME_SUFFIX_RE.test(trailing)) {
			const given = rightTokens.slice(0, -1).join(' ');
			return `${given} ${left} ${trailing}`;
		}

		return `${right} ${left}`;
	}

	if (parts.length === 3) {
		const [left, middle, suffix] = parts;
		if (!left || !middle || !suffix) return normalized;
		if (NAME_SUFFIX_RE.test(suffix)) {
			return `${middle} ${left} ${suffix}`;
		}
		return normalized;
	}

	return normalized;
}
