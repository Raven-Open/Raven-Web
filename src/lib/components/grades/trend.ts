/**
 * Pure helper to build a cumulative grade-over-time trend strictly from
 * StudentVUE assignment dates (Stage 0 #37: no per-sync snapshots).
 *
 * Uses `calculateClassGrade` from `$lib/grades/calcs` at each distinct
 * assignment date. No Svelte or `$lib` imports so `node --test` runs directly.
 */

import {
	calculateClassGrade,
	type VectorAssignmentInput,
	type VectorCategoryInput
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

function hasScore(a: TrendAssignmentInput): boolean {
	if (a.is_excused || a.is_dropped || !a.is_for_grading) return false;
	if (a.points_earned !== null && Number.isFinite(a.points_earned)) return true;
	if (a.score !== null) {
		const t = a.score.trim();
		if (t.length > 0 && !/^(n\/?a|ex|excused|ng|-)$/i.test(t)) {
			const parsed = Number.parseFloat(t);
			return Number.isFinite(parsed);
		}
	}
	return false;
}

function resolveScoreText(a: TrendAssignmentInput): string | null {
	if (a.points_earned !== null && Number.isFinite(a.points_earned)) {
		return String(a.points_earned);
	}
	return a.score;
}

/**
 * Builds a chronological cumulative grade trend from graded assignment dates.
 * Falls back from `due_date` to `assigned_date`. Needs at least 2 distinct
 * dates yielding a numeric grade to return a plottable series.
 */
export function buildGradeTrend(input: GradeTrendInput): GradeTrendSeries {
	const uncertain = Boolean(input.uncertain);

	// Map string category ids to numeric ids for `calculateClassGrade`.
	const catIdMap = new Map<string, number>();
	const vectorCategories: VectorCategoryInput[] = input.categories.map((c, idx) => {
		const numId = idx + 1;
		catIdMap.set(c.id, numId);
		return {
			id: numId,
			name: c.name,
			weight: c.weight,
			drop_scores: c.drop_scores ?? 0
		};
	});

	if (vectorCategories.length === 0) {
		vectorCategories.push({ id: 0, name: 'All', weight: 100, drop_scores: 0 });
	}
	const categoryNames = new Map(input.categories.map((c) => [c.id, c.name ?? null]));
	const fallbackCatId = vectorCategories[0].id;

	const dated: Array<{ date: string; assignment: VectorAssignmentInput; info: GradeTrendAssignment }> = [];
	let nextAssignId = 1;

	for (const a of input.assignments) {
		if (!hasScore(a)) continue;
		const date = normalizeTrendDate(a.due_date) ?? normalizeTrendDate(a.assigned_date);
		if (!date) continue;

		const possible = a.points_possible ?? a.max_score ?? 0;
		const maxVal = a.max_score ?? a.points_possible ?? 0;
		const catId = (a.category_id !== null ? catIdMap.get(a.category_id) : undefined) ?? fallbackCatId;

		const earned = a.points_earned !== null && Number.isFinite(a.points_earned) ? a.points_earned : Number.parseFloat(a.score ?? '');
		const info: GradeTrendAssignment = {
			id: a.gradebook_id,
			name: a.name?.trim() || 'Assignment',
			category: a.category ?? categoryNames.get(a.category_id ?? '') ?? null,
			scoreText: `${resolveScoreText(a) ?? '—'}${possible > 0 ? ` / ${possible}` : ''}`,
			percent: Number.isFinite(earned) && possible > 0 ? (earned / possible) * 100 : null
		};
		dated.push({
			date,
			info,
			assignment: {
				id: nextAssignId++,
				category_id: catId,
				score: resolveScoreText(a),
				max_value: maxVal,
				points_possible: possible,
				weight: a.weight ?? 1,
				is_extra_credit: a.is_extra_credit,
				is_for_grading: a.is_for_grading,
				is_excused: a.is_excused,
				is_missing: a.is_missing,
				penalty_pct: a.penalty_pct ?? 0,
				due_date: date
			}
		});
	}

	if (dated.length < 2) {
		return { points: [], min: null, max: null, latest: null, uncertain };
	}

	dated.sort((a, b) => a.date.localeCompare(b.date) || a.assignment.id - b.assignment.id);

	const uniqueDates: string[] = [];
	for (const item of dated) {
		if (uniqueDates[uniqueDates.length - 1] !== item.date) {
			uniqueDates.push(item.date);
		}
	}

	if (uniqueDates.length < 2) {
		return { points: [], min: null, max: null, latest: null, uncertain };
	}

	const cumulative: VectorAssignmentInput[] = [];
	let cursor = 0;
	const points: GradeTrendPoint[] = [];

	for (const date of uniqueDates) {
		while (cursor < dated.length && dated[cursor].date <= date) {
			cumulative.push(dated[cursor].assignment);
			cursor += 1;
		}
		const calc = calculateClassGrade({
			is_weighting_on: input.isWeightingOn,
			percentage_rounding_on: input.percentageRoundingOn ?? true,
			percentage_rounding_places: input.percentageRoundingPlaces ?? 2,
			categories: vectorCategories,
			assignments: cumulative
		});
		if (calc.percentage !== null && Number.isFinite(calc.percentage)) {
			points.push({
				date,
				percent: calc.percentage,
				count: cumulative.length,
				delta: points.length ? calc.percentage - points[points.length - 1].percent : null,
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
