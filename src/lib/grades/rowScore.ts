/**
 * What one Grades-table row shows in its score column: the score text, the percent and whether the
 * "missing" style applies. Pure: no Svelte, no `$lib`, so `node --test` runs it directly.
 *
 * Two modes (AGENTS.md "StudentVUE data always wins", with its Hypothetical exception):
 * - Normal: the row goes through `formatAssignmentScore`, so StudentVUE's own score text and percent
 *   win. A Missing item with no score reads "— / 55" with no percent and no missing style; nothing
 *   is inferred from the Missing flag.
 * - Raven's numbers (Hypothetical mode on, or the row is edited or added): a row the calculator
 *   counts shows the calculator's effective points and the percent computed from those same
 *   points, so the two always agree. A Missing item with no score is a real 0 here ("0 / 55", 0%,
 *   missing style).
 */
import { formatAssignmentScore, formatScorePoints, type AssignmentScoreInput } from './assignmentScore.ts';

/** The calculator's effective values for one row (`AssignmentResult`). */
export interface RowCalcResult {
	/** Effective points after penalty; 0 when the row does not count. */
	earned: number;
	possible: number;
}

/** The row's assignment with edits applied (`CalcAssignment`). */
export interface RowCalcAssignment {
	pointsEarned: number | null;
	pointsPossible: number | null;
	isMissing: boolean;
}

export interface RowScoreInput {
	/** The page's Hypothetical switch. */
	hypoOn: boolean;
	edited: boolean;
	added: boolean;
	/** StudentVUE's own fields; null for an added row. */
	sv: AssignmentScoreInput | null;
	/** The calculator's status for the row ('counted', 'dropped', 'excused', ...). */
	status: string;
	calc: RowCalcAssignment;
	/** The calculator's result for the row, if any. */
	result: RowCalcResult | null;
}

export interface RowScoreDisplay {
	/** "18 / 20", "0 / 55", "— / 55", StudentVUE's score text, ... */
	points: string;
	/** Percent 0-100, or null when the row has none to show. */
	percent: number | null;
	/** True when the red "missing" style applies (a missing item scored 0 by Raven). */
	missing: boolean;
}

function points(value: number | null | undefined): string {
	return typeof value === 'number' && Number.isFinite(value) ? formatScorePoints(value) : '—';
}

export function rowScoreDisplay(input: RowScoreInput): RowScoreDisplay {
	const { hypoOn, edited, added, sv, status, calc, result } = input;
	const userEdited = edited || added;
	const ravenNumbers = hypoOn || userEdited;

	const counted =
		(status === 'counted' || status === 'dropped') && result !== null && result.possible > 0;
	const computed = counted ? (result.earned / result.possible) * 100 : null;

	let text: string;
	if (ravenNumbers && counted) {
		text = `${points(result.earned)} / ${points(result.possible)}`;
	} else if (userEdited) {
		text =
			calc.isMissing && calc.pointsEarned === null
				? `0 / ${points(calc.pointsPossible)}`
				: `${points(calc.pointsEarned)} / ${points(calc.pointsPossible)}`;
	} else {
		text = sv ? formatAssignmentScore(sv).points : '—';
	}

	let percent: number | null;
	if (ravenNumbers || !sv) percent = computed;
	else percent = formatAssignmentScore(sv, { computedPercent: computed }).percent;

	const missing = ravenNumbers && calc.isMissing && !calc.pointsEarned && (counted || userEdited);

	return { points: text, percent, missing };
}
