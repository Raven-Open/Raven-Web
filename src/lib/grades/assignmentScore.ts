/**
 * One formatter for an assignment's score and percent, shared by the grades table, the StudentVUE
 * assignment page and the Classroom link badge, so the same assignment never shows two answers.
 * Pure: no Svelte, no `$lib`, so `node --test` runs it directly.
 *
 * Rules (AGENTS.md "StudentVUE data always wins"):
 * - StudentVUE's own `percent` is shown whenever it sent one. Raven computes a percent only when
 *   StudentVUE sent none, and only from a real earned score.
 * - A real score is checked before anything else. The Missing flag never changes what is shown:
 *   a Missing item with a score shows that score, one without shows "— / 55" and no percent.
 *   Raven's 0 for missing work lives only in the calculator and in what-if rows.
 * - What-if (Hypothetical) values must NOT go through this module. Edited and added rows keep
 *   Raven's own numbers; the caller decides which path a row takes.
 */

/** The StudentVUE fields that decide an assignment's score text and percent. */
export interface AssignmentScoreInput {
	/** StudentVUE's own score text ("18 / 20", "NT", "Not Graded"). */
	score?: string | null;
	pointsEarned?: number | null;
	pointsPossible?: number | null;
	/** StudentVUE's own percent (0-100). */
	percent?: number | null;
}

export interface AssignmentScoreOptions {
	/**
	 * Raven's own percent for this item, used only when StudentVUE sent none and there is a real
	 * score (so a Missing item with no score never gets one). Pass `null` to say "the calculator
	 * has no percent for this item" (excused, ungraded) and skip the earned/possible fallback;
	 * leave it out to fall back to earned / possible.
	 */
	computedPercent?: number | null;
	/** Decimal places for the percent label. Default 1, on every surface. */
	places?: number;
}

/** How the points text was chosen. */
export type AssignmentScoreKind =
	/** "18 / 20", from earned and possible. */
	| 'points'
	/** Earned without a possible total: "5". */
	| 'earned-only'
	/** StudentVUE's own score text. */
	| 'text'
	/** No score: "— / 55" when the total is known, else "Not graded". */
	| 'none';

export interface AssignmentScoreDisplay {
	/** "18 / 20", StudentVUE's score text, "— / 55" or "Not graded". */
	points: string;
	kind: AssignmentScoreKind;
	/** True when there is a real score (earned points or StudentVUE score text). */
	hasScore: boolean;
	/** Percent 0-100, or null when there is none to show. */
	percent: number | null;
	/** Where `percent` came from. */
	percentSource: 'studentvue' | 'computed' | null;
	/** "90%", or '' when there is no percent. */
	percentLabel: string;
}

export const DEFAULT_PERCENT_PLACES = 1;

function finite(value: number | null | undefined): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

/** Points with at most two decimals and no trailing zeros ("5", "4.5"). */
export function formatScorePoints(value: number): string {
	return String(Number(value.toFixed(2)));
}

/** A percent with at most `places` decimals and no trailing zeros ("87.5%", "90%"). */
export function formatAssignmentPercent(value: number, places = DEFAULT_PERCENT_PLACES): string {
	return `${Number(value.toFixed(places))}%`;
}

export function formatAssignmentScore(
	input: AssignmentScoreInput,
	options: AssignmentScoreOptions = {}
): AssignmentScoreDisplay {
	const earned = finite(input.pointsEarned) ? input.pointsEarned : null;
	const possible = finite(input.pointsPossible) ? input.pointsPossible : null;
	const text = input.score?.trim() ?? '';
	const places = options.places ?? DEFAULT_PERCENT_PLACES;

	let points: string;
	let kind: AssignmentScoreKind;
	if (earned !== null && possible !== null) {
		points = `${formatScorePoints(earned)} / ${formatScorePoints(possible)}`;
		kind = 'points';
	} else if (text) {
		points = text;
		kind = 'text';
	} else if (earned !== null) {
		points = formatScorePoints(earned);
		kind = 'earned-only';
	} else if (possible !== null) {
		points = `— / ${formatScorePoints(possible)}`;
		kind = 'none';
	} else {
		points = 'Not graded';
		kind = 'none';
	}
	const hasScore = earned !== null || text !== '';

	let percent: number | null = null;
	let percentSource: AssignmentScoreDisplay['percentSource'] = null;
	if (finite(input.percent)) {
		percent = input.percent;
		percentSource = 'studentvue';
	} else if (earned !== null) {
		// Only with a real earned score: a Missing item with none must not become "0%".
		const computed =
			options.computedPercent !== undefined
				? options.computedPercent
				: possible !== null && possible > 0
					? (earned / possible) * 100
					: null;
		if (finite(computed)) {
			percent = computed;
			percentSource = 'computed';
		}
	}

	return {
		points,
		kind,
		hasScore,
		percent,
		percentSource,
		percentLabel: percent === null ? '' : formatAssignmentPercent(percent, places)
	};
}
