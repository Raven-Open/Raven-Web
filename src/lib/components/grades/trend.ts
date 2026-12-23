/**
 * Pure helper to build a cumulative grade-over-time trend strictly from
 * StudentVUE assignment dates (Stage 0 #37: no per-sync snapshots).
 *
 * Uses `calculateGrade` from `$lib/grades/calcs` at each distinct
 * assignment date. No Svelte or `$lib` imports so `node --test` runs directly.
 */

import {
	calculateGrade,
	type CalcAssignment,
	type CalcCategory
} from '../../grades/calcs.ts';

export interface TrendCategoryInput {
	id: string;
	name?: string;
	weight: number;
	drop_scores?: number;
}

export interface TrendAssignmentInput {
	gradebook_id: string;
	name?: string;
	category?: string | null;
	category_id: string | null;
	due_date: string | null;
	assigned_date: string | null;
	score: string | null;
	points_earned: number | null;
	points_possible: number | null;
	max_score: number | null;
	is_for_grading: boolean;
	is_excused: boolean;
	is_dropped?: boolean;
	is_extra_credit: boolean;
	is_missing: boolean;
	weight: number | null;
	penalty_pct: number | null;
}

export interface GradeTrendInput {
	categories: readonly TrendCategoryInput[];
	assignments: readonly TrendAssignmentInput[];
	isWeightingOn: boolean;
	percentageRoundingOn?: boolean;
	percentageRoundingPlaces?: number;
	/** True when Raven's calculation disagrees with StudentVUE's official grade (`check?.mismatch`). */
	uncertain?: boolean;
}

export interface GradeTrendPoint {
	/** Normalized calendar date key (`YYYY-MM-DD`). */
	date: string;
	/** Cumulative calculated percentage at this date. */
	percent: number;
	/** Number of graded, dated assignments included up through this date. */
	count: number;
	/** Change from the previous point's percent; `null` for the first point. */
	delta: number | null;
	/** Every graded assignment dated on this day. */
	assignments: GradeTrendAssignment[];
}

export interface GradeTrendAssignment {
	id: string;
	name: string;
	category: string | null;
	scoreText: string;
	percent: number | null;
}

export interface GradeTrendSeries {
	/** Empty unless at least 2 dated graded points exist. */
	points: GradeTrendPoint[];
	min: number | null;
	max: number | null;
	latest: number | null;
	uncertain: boolean;
}

/**
 * Normalizes common date strings (`YYYY-MM-DD`, ISO timestamps, `M/D/YYYY`)
 * into a sortable `YYYY-MM-DD` key. Returns `null` when absent or invalid.
 */
export function normalizeTrendDate(raw: string | null | undefined): string | null {
	if (!raw) return null;
	const trimmed = raw.trim();
	if (!trimmed) return null;

	const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
	if (isoMatch) {
		return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
	}

	const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(trimmed);
	if (slashMatch) {
		const month = slashMatch[1].padStart(2, '0');
		const day = slashMatch[2].padStart(2, '0');
		return `${slashMatch[3]}-${month}-${day}`;
	}

	return null;
}

/** UTC midnight epoch ms for a `YYYY-MM-DD` key, or `null` if invalid. */
function dateKeyMs(dateKey: string): number | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
	if (!m) return null;
	const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	return Number.isFinite(ms) ? ms : null;
}

/**
 * Returns normalized x fractions in `[0, 1]` scaled proportionally by calendar date
 * between the first and last point. Falls back to even index spacing when dates
 * cannot be parsed or share zero span.
 */
export function trendDatePositions(dates: readonly string[]): number[] {
	const n = dates.length;
	if (n === 0) return [];
	if (n === 1) return [0];

	const times = dates.map(dateKeyMs);
	const first = times[0];
	const last = times[n - 1];
	const allValid = times.every((t): t is number => t !== null);
	if (!allValid || first === null || last === null || last <= first) {
		return dates.map((_, i) => i / (n - 1));
	}

	const span = last - first;
	return (times as number[]).map((t) => Math.max(0, Math.min(1, (t - first) / span)));
}

function finiteNumber(v: number | null | undefined): number | null {
	return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function compareGradebookIds(a: string, b: string): number {
	const na = Number(a);
	const nb = Number(b);
	if (a.trim() !== '' && b.trim() !== '' && Number.isInteger(na) && Number.isInteger(nb)) {
		return na - nb;
	}
	return a.localeCompare(b);
}

/**
 * Builds a chronological cumulative grade trend from graded assignment dates.
 * Falls back from `due_date` to `assigned_date`. Needs at least 2 distinct
 * dates yielding a numeric grade to return a plottable series.
 */
export function buildGradeTrend(input: GradeTrendInput): GradeTrendSeries {
	const uncertain = Boolean(input.uncertain);

	const calcCategories: CalcCategory[] = input.categories.map((c) => ({
		id: c.id,
		name: c.name ?? '',
		weight: c.weight,
		dropScores: c.drop_scores ?? 0
	}));
	const categoryNames = new Map(input.categories.map((c) => [c.id, c.name ?? null]));

	const dated: Array<{ date: string; assignment: CalcAssignment; info: GradeTrendAssignment }> = [];

	for (const a of input.assignments) {
		if (!a.is_for_grading || a.is_excused) continue;

		// Match `toCalcAssignment` exactly: only finite `points_earned` (or `is_missing` as 0).
		const pointsEarned = finiteNumber(a.points_earned);
		if (pointsEarned === null && !a.is_missing) continue;

		const date = normalizeTrendDate(a.due_date) ?? normalizeTrendDate(a.assigned_date);
		if (!date) continue;

		const pointsPossible = finiteNumber(a.points_possible);
		const possibleForDisplay = pointsPossible ?? 0;
		const earnedForDisplay = pointsEarned ?? (a.is_missing ? 0 : null);
		const scoreText =
			pointsEarned !== null
				? `${pointsEarned}${possibleForDisplay > 0 ? ` / ${possibleForDisplay}` : ''}`
				: a.is_missing
					? possibleForDisplay > 0
						? `0 / ${possibleForDisplay}`
						: 'Missing'
					: `${a.score ?? '—'}${possibleForDisplay > 0 ? ` / ${possibleForDisplay}` : ''}`;

		const info: GradeTrendAssignment = {
			id: a.gradebook_id,
			name: a.name?.trim() || 'Assignment',
			category: a.category ?? categoryNames.get(a.category_id ?? '') ?? null,
			scoreText,
			percent:
				earnedForDisplay !== null && possibleForDisplay > 0
					? (earnedForDisplay / possibleForDisplay) * 100
					: null
		};
		dated.push({
			date,
			info,
			assignment: {
				id: a.gradebook_id,
				name: a.name?.trim() || 'Assignment',
				categoryId: a.category_id,
				pointsEarned,
				pointsPossible,
				isMissing: a.is_missing,
				isExcused: false,
				isForGrading: true,
				isExtraCredit: a.is_extra_credit,
				weight: a.weight,
				// `points_earned` from StudentVUE already includes any late penalty.
				penaltyPct: null,
				dueDate: date
			}
		});
	}

	if (dated.length < 2) {
		return { points: [], min: null, max: null, latest: null, uncertain };
	}

	dated.sort((a, b) => a.date.localeCompare(b.date) || compareGradebookIds(a.assignment.id, b.assignment.id));

	const uniqueDates: string[] = [];
	for (const item of dated) {
		if (uniqueDates[uniqueDates.length - 1] !== item.date) {
			uniqueDates.push(item.date);
		}
	}

	if (uniqueDates.length < 2) {
		return { points: [], min: null, max: null, latest: null, uncertain };
	}

	const cumulative: CalcAssignment[] = [];
	let cursor = 0;
	const points: GradeTrendPoint[] = [];

	for (const date of uniqueDates) {
		while (cursor < dated.length && dated[cursor].date <= date) {
			cumulative.push(dated[cursor].assignment);
			cursor += 1;
		}
		const calc = calculateGrade(calcCategories, cumulative, {
			isWeightingOn: input.isWeightingOn,
			roundingOn: input.percentageRoundingOn ?? true,
			roundingPlaces: input.percentageRoundingPlaces ?? 2
		});
		if (calc.percent !== null && Number.isFinite(calc.percent)) {
			points.push({
				date,
				percent: calc.percent,
				count: cumulative.length,
				delta: points.length ? calc.percent - points[points.length - 1].percent : null,
				assignments: dated.filter((d) => d.date === date).map((d) => d.info)
			});
		}
	}

	if (points.length < 2) {
		return { points: [], min: null, max: null, latest: null, uncertain };
	}

	let min = points[0].percent;
	let max = points[0].percent;
	for (const p of points) {
		if (p.percent < min) min = p.percent;
		if (p.percent > max) max = p.percent;
	}

	return {
		points,
		min,
		max,
		latest: points[points.length - 1].percent,
		uncertain
	};
}

export interface ImpactOptions {
	isWeightingOn: boolean;
	roundingOn: boolean;
	roundingPlaces: number;
}

/**
 * How much each graded assignment moved the class grade, in percentage points:
 * the grade with every assignment up to and including it (by due date) minus the
 * grade just before it. Works on edited assignments, so it follows hypothetical
 * changes. Undated assignments (hypothetical additions) count as the newest, in
 * the order given. The first graded assignment has no previous grade, so it gets
 * no entry; nor do ungraded, excused or not-for-grading ones.
 */
export function assignmentImpacts(
	categories: readonly CalcCategory[],
	assignments: readonly CalcAssignment[],
	options: ImpactOptions
): Map<string, number> {
	const graded = assignments
		.map((a, index) => ({ a, index, date: normalizeTrendDate(a.dueDate) }))
		.filter(
			({ a }) =>
				a.isForGrading &&
				!a.isExcused &&
				((typeof a.pointsEarned === 'number' && Number.isFinite(a.pointsEarned)) || a.isMissing)
		)
		.sort((x, y) => {
			if (x.date && y.date) return x.date.localeCompare(y.date) || compareGradebookIds(x.a.id, y.a.id);
			if (x.date) return -1;
			if (y.date) return 1;
			return x.index - y.index;
		});

	// Rounding off: the change of one assignment is often smaller than a rounding step.
	const calcOptions = { ...options, roundingOn: false };
	const out = new Map<string, number>();
	const cumulative: CalcAssignment[] = [];
	let previous: number | null = null;
	for (const { a } of graded) {
		cumulative.push(a);
		const percent = calculateGrade([...categories], cumulative, calcOptions).rawPercent;
		if (percent === null || !Number.isFinite(percent)) continue;
		if (previous !== null) out.set(a.id, percent - previous);
		previous = percent;
	}
	return out;
}
