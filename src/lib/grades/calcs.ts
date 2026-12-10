/**
 * Synergy-style grade calculator (`txpapp_scripts.gb-calcs.js`) used by
 * hypothetical mode and validated against the shared Rust/TS test vectors in
 * `crates/raven-studentvue/tests/fixtures/calcs_vectors.json`.
 *
 * Pure TypeScript with no DOM or framework imports so it runs under
 * `node --test --experimental-strip-types`. Only erasable syntax here.
 *
 * Rules (matching `crates/raven-studentvue/src/calcs.rs`):
 * - Excused and not-for-grading assignments are excluded.
 * - A missing, unscored assignment counts as a score of 0.
 * - An ungraded assignment (no score, not missing) is excluded.
 * - Extra credit uses `weight` as its point basis (falling back to `pointsPossible`
 *   when `weight` is absent/non-positive) and adds 0 to the denominator.
 *   `weight` is NOT a multiplier for normal assignments (Synergy stores
 *   `points_possible` in `weight` for normal work).
 * - `penaltyPct` reduces earned points by `(100 - penaltyPct) / 100`.
 * - Drops: per category, drops the `dropScores` lowest regular counted
 *   assignments by `calcValue` (ties: larger `pointsPossible`, earlier `dueDate`,
 *   lower `id`). Extra credit, excused, and not-for-grading never drop.
 * - Extra-credit-only categories (points > 0, possible == 0) have category
 *   percent `null` and contribute a flat `100` to weighted totals (Synergy quirk).
 * - Weighted mode: `sum(category weighted_percentage) / sum(active weights) * 100`.
 * - Unweighted mode: `sum(points_earned) / sum(points_possible) * 100`.
 * - Rounding: JS `toFixed` when `roundingOn` is true, truncation when false.
 */

import type { SvAssignment } from '../api/studentvue.ts';

export const SCORE_TYPE_PERCENTAGE = 1;
export const SCORE_TYPE_RAW = 2;
export const SCORE_TYPE_RUBRIC = 5;

const MAX_PLACES = 10;

// ---------------------------------------------------------------------------
// Shared Synergy gb-calcs contract (matches crates/raven-studentvue/src/calcs.rs)
// ---------------------------------------------------------------------------

export interface ScoreTypeDetail {
	score: string;
	value: number;
}

export interface ScoreTypeDef {
	id: number;
	name?: string;
	max: number;
	details?: ScoreTypeDetail[];
}

export type MarkType = 'alpha' | 'numeric' | 'both';

export interface MarkRange {
	score: string;
	low_score: number;
	high_score: number;
}

export interface MarkScale {
	id?: number;
	name?: string;
	max: number;
	ranges: MarkRange[];
}

export interface VectorCategoryInput {
	id: number;
	name?: string;
	weight: number;
	drop_scores?: number;
}

export interface VectorAssignmentInput {
	id: number;
	category_id: number;
	score?: string | null;
	score_type_id?: number;
	max_value: number;
	points_possible: number;
	weight?: number;
	is_extra_credit?: boolean;
	is_for_grading?: boolean;
	is_excused?: boolean;
	is_missing?: boolean;
	penalty_pct?: number;
	due_date?: string | null;
}

export interface ClassGradeInput {
	is_weighting_on: boolean;
	percentage_rounding_on?: boolean;
	percentage_rounding_places?: number;
	mark_rounding_on?: boolean;
	mark_rounding_places?: number;
	categories: VectorCategoryInput[];
	assignments: VectorAssignmentInput[];
	score_types?: ScoreTypeDef[];
	mark_scale?: MarkScale | null;
	mark_type?: MarkType;
}

export type VectorAssignmentStatus =
	| 'counted'
	| 'dropped'
	| 'excused'
	| 'not_for_grading'
	| 'ungraded'
	| 'no_points';

export interface AssignmentGrade {
	id: number;
	status: VectorAssignmentStatus;
	calc_value: number | null;
	points_earned: number;
	points_possible: number;
}

export interface CategoryGrade {
	id: number;
	name: string;
	weight: number;
	drop_scores: number;
	assignment_count: number;
	missing_count: number;
	points_earned: number;
	points_possible: number;
	percentage: number | null;
	weighted_percentage: number;
	normalized_weight: number | null;
}

export interface CalculatedGrade {
	percentage: number | null;
	raw_percentage: number | null;
	mark: string | null;
	points_earned: number;
	points_possible: number;
	total_weight: number;
	categories: CategoryGrade[];
	assignments: AssignmentGrade[];
}

// ---------------------------------------------------------------------------
// Hypothetical-mode UI types (used by classes/[id]/+page.svelte)
// ---------------------------------------------------------------------------

export interface CalcCategory {
	id: string;
	name: string;
	weight: number;
	dropScores: number;
}

export interface CalcAssignment {
	id: string;
	name: string;
	categoryId: string | null;
	pointsEarned: number | null;
	pointsPossible: number | null;
	isMissing: boolean;
	isExcused: boolean;
	isForGrading: boolean;
	isExtraCredit: boolean;
	weight: number | null;
	penaltyPct: number | null;
	dueDate?: string | null;
}

export interface CalcOptions {
	isWeightingOn: boolean;
	roundingOn: boolean;
	roundingPlaces: number;
	/** The class's mark scale. Without one the letter falls back to a fixed A-F table. */
	markScale?: MarkScale | null;
	markType?: MarkType;
}

export type AssignmentStatus =
	| 'counted'
	| 'dropped'
	| 'excused'
	| 'not-for-grading'
	| 'ungraded'
	| 'no-points';

export interface AssignmentResult {
	id: string;
	status: AssignmentStatus;
	/** Effective points after penalty (0 when the assignment does not count). */
	earned: number;
	possible: number;
}

export interface CategoryResult {
	id: string;
	name: string;
	weight: number;
	dropScores: number;
	earned: number;
	possible: number;
	/** null when the category has no points possible. */
	percent: number | null;
	counted: number;
	droppedIds: string[];
}

export interface GradeResult {
	percent: number | null;
	letter: string | null;
	earned: number;
	possible: number;
	categories: CategoryResult[];
	assignments: Record<string, AssignmentResult>;
}

/** Edit applied on top of a real assignment while hypothetical mode is on. */
export interface HypotheticalEdit {
	earned?: number | null;
	possible?: number | null;
	excused?: boolean;
	missing?: boolean;
}

/** An assignment the student added in hypothetical mode. */
export interface HypotheticalAddition {
	id: string;
	name: string;
	categoryId: string | null;
	earned: number;
	possible: number;
	isExtraCredit: boolean;
}

// ---------------------------------------------------------------------------
// Rounding & JavaScript number semantics
// ---------------------------------------------------------------------------

function finite(value: number | null | undefined): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

/** JS `Number.parseFloat(value.toFixed(places))` matching Synergy `helpers.round`. */
export function jsRoundPlaces(value: number, places: number): number {
	const p = Math.max(0, Math.min(MAX_PLACES, Math.trunc(places)));
	if (!Number.isFinite(value) || Math.abs(value) >= 1e21) return value;
	const parsed = Number.parseFloat(value.toFixed(p));
	return Object.is(parsed, -0) ? 0 : parsed;
}

/** Synergy `helpers.truncate`: `Math.trunc(value * 10^places) / 10^places`. */
export function jsTruncatePlaces(value: number, places: number): number {
	const p = Math.max(0, Math.min(MAX_PLACES, Math.trunc(places)));
	if (!Number.isFinite(value)) return value;
	const factor = 10 ** p;
	const truncated = Math.trunc(value * factor) / factor;
	return Object.is(truncated, -0) ? 0 : truncated;
}

/** Synergy rounding to `places` decimals (`toFixed`). */
export function roundTo(value: number, places: number): number {
	return jsRoundPlaces(value, places);
}

interface RoundingSettings {
	on: boolean;
	places: number;
	markOn: boolean;
	markPlaces: number;
}

function roundValue(r: RoundingSettings, value: number): number {
	return r.on ? jsRoundPlaces(value, r.places) : jsTruncatePlaces(value, r.places);
}

function markValue(r: RoundingSettings, value: number): number {
	const pre = roundValue(r, value);
	return r.markOn ? jsRoundPlaces(pre, r.markPlaces) : roundValue(r, pre);
}

/** `helpers.calculateAssignmentAreaPercentage` (Synergy extra-credit-only quirk). */
function areaPercentage(points: number, pointsPossible: number, weight: number): number {
	if (pointsPossible === 0 && points === 0) return 0;
	if (pointsPossible === 0) return 100;
	return (points / pointsPossible) * weight;
}

/** Standard 10-point scale with plus/minus. Returns null when there is no percent. */
export function letterGrade(percent: number | null): string | null {
	if (!finite(percent)) return null;
	const scale: [number, string][] = [
		[93, 'A'],
		[90, 'A-'],
		[87, 'B+'],
		[83, 'B'],
		[80, 'B-'],
		[77, 'C+'],
		[73, 'C'],
		[70, 'C-'],
		[67, 'D+'],
		[63, 'D'],
		[60, 'D-']
	];
	for (const [min, letter] of scale) {
		if (percent >= min) return letter;
	}
	return 'F';
}

// ---------------------------------------------------------------------------
// Synergy gb-calcs engine (shared with crates/raven-studentvue/src/calcs.rs)
// ---------------------------------------------------------------------------

export function assignmentCalcValue(
	score: string | null | undefined,
	scoreTypeId: number,
	maxValue: number,
	penaltyPct: number,
	scoreTypes: ScoreTypeDef[]
): number {
	if (score === null || score === undefined || score === '') return 0;
	let output: number;
	if (scoreTypeId === SCORE_TYPE_PERCENTAGE) {
		output = Number.parseFloat(score);
	} else if (scoreTypeId === SCORE_TYPE_RAW) {
		output = maxValue > 0 ? (Number.parseFloat(score) / maxValue) * 100 : 0;
	} else {
		const def = scoreTypes.find((t) => t.id === scoreTypeId);
		if (def && maxValue > 0) {
			const detail = def.details?.find((d) => d.score === score);
			if (detail) {
				output = (detail.value / def.max) * 100;
			} else {
				const parsed = Number.parseFloat(score);
				output = Number.isNaN(parsed) ? 0 : (parsed / def.max) * 100;
			}
		} else {
			output = 0;
		}
	}
	if (penaltyPct > 0) {
		output *= (100 - penaltyPct) / 100;
	}
	return output;
}

interface WorkItem {
	id: string;
	numId: number | null;
	categoryKey: string;
	calcValue: number;
	points: number;
	possible: number;
	dueDate: string | null;
	isExtraCredit: boolean;
	isForGrading: boolean;
	isExcused: boolean;
	isMissing: boolean;
	scored: boolean;
	affects: boolean;
	dropped: boolean;
}

function compareNullableDates(a: string | null, b: string | null): number {
	if (a === b) return 0;
	if (a === null) return -1;
	if (b === null) return 1;
	return a < b ? -1 : 1;
}

function compareWorkIds(a: WorkItem, b: WorkItem): number {
	if (a.numId !== null && b.numId !== null) return a.numId - b.numId;
	if (a.id === b.id) return 0;
	return a.id < b.id ? -1 : 1;
}

function applyDropsForCategory(categoryKey: string, dropScores: number, work: WorkItem[]): void {
	const drops = Math.trunc(dropScores);
	if (!(drops > 0)) return;
	const members = work
		.map((w, index) => ({ w, index }))
		.filter(({ w }) => w.categoryKey === categoryKey);
	members.sort((x, y) => {
		const cmpVal = x.w.calcValue - y.w.calcValue;
		if (cmpVal !== 0 && !Number.isNaN(cmpVal)) return cmpVal;
		const cmpPoss = y.w.possible - x.w.possible;
		if (cmpPoss !== 0 && !Number.isNaN(cmpPoss)) return cmpPoss;
		const cmpDate = compareNullableDates(x.w.dueDate, y.w.dueDate);
		if (cmpDate !== 0) return cmpDate;
		return compareWorkIds(x.w, y.w);
	});
	let remaining = drops;
	for (const { w } of members) {
		if (remaining > 0 && w.calcValue >= 0 && !w.isExcused && w.affects && !w.isExtraCredit) {
			w.dropped = true;
			remaining -= 1;
		}
	}
}

function lookupMark(
	base100: number,
	scale: MarkScale,
	markType: MarkType,
	rounding: RoundingSettings
): string | null {
	const max = Math.min(scale.max, 100);
	const value =
		max === 100
			? markValue(rounding, (base100 / 100) * max)
			: markValue(rounding, jsRoundPlaces((base100 / 100) * max, 2));
	const matched = scale.ranges.find((r) => r.low_score <= value && value <= r.high_score);
	if (matched) return matched.score;
	if (value > max) {
		if (markType === 'numeric' || markType === 'both') {
			return String(jsRoundPlaces(value, 0));
		}
		let best: MarkRange | null = null;
		for (const r of scale.ranges) {
			if (!best || r.high_score >= best.high_score) best = r;
		}
		return best ? best.score : null;
	}
	return null;
}

/** Exact TypeScript implementation of `raven_studentvue::calcs::calculate_class_grade`. */
export function calculateClassGrade(input: ClassGradeInput): CalculatedGrade {
	const rounding: RoundingSettings = {
		on: input.percentage_rounding_on ?? true,
		places: Math.max(0, Math.min(MAX_PLACES, input.percentage_rounding_places ?? 2)),
		markOn: input.mark_rounding_on ?? false,
		markPlaces: Math.max(0, Math.min(MAX_PLACES, input.mark_rounding_places ?? 0))
	};
	const scoreTypes = input.score_types ?? [];
	const work: WorkItem[] = input.assignments.map((a) => {
		const isForGrading = a.is_for_grading ?? true;
		const isExcused = a.is_excused ?? false;
		const isMissing = a.is_missing ?? false;
		const isExtraCredit = a.is_extra_credit ?? false;
		const weight = a.weight ?? 0;
		const penaltyPct = a.penalty_pct ?? 0;
		const scoreTypeId = a.score_type_id ?? SCORE_TYPE_RAW;
		const effectiveScore =
			a.score !== null && a.score !== undefined && a.score !== ''
				? a.score
				: isMissing
					? '0'
					: null;
		const calcValue = assignmentCalcValue(
			effectiveScore,
			scoreTypeId,
			a.max_value,
			penaltyPct,
			scoreTypes
		);
		const basis = isExtraCredit ? (weight > 0 ? weight : a.points_possible) : a.points_possible;
		const points = calcValue > 0 ? basis * (calcValue / 100) : 0;
		const possible = isExtraCredit ? 0 : a.points_possible;
		const scored = effectiveScore !== null;
		const kindOk = isExtraCredit ? points > 0 : possible > 0;
		return {
			id: String(a.id),
			numId: a.id,
			categoryKey: String(a.category_id),
			calcValue,
			points,
			possible,
			dueDate: a.due_date ?? null,
			isExtraCredit,
			isForGrading,
			isExcused,
			isMissing,
			scored,
			affects: kindOk && isForGrading && scored && !isExcused,
			dropped: false
		};
	});

	const categories: { id: number; name: string; weight: number; drop_scores: number }[] = [];
	const seenCatIds = new Set<number>();
	for (const c of input.categories) {
		if (seenCatIds.has(c.id)) continue;
		seenCatIds.add(c.id);
		categories.push({
			id: c.id,
			name: c.name ?? '',
			weight: c.weight,
			drop_scores: c.drop_scores ?? 0
		});
	}
	for (const a of input.assignments) {
		if (!seenCatIds.has(a.category_id)) {
			seenCatIds.add(a.category_id);
			categories.push({
				id: a.category_id,
				name: '',
				weight: 0,
				drop_scores: 0
			});
		}
	}

	for (const c of categories) {
		applyDropsForCategory(String(c.id), c.drop_scores, work);
	}

	const categoryGrades: CategoryGrade[] = categories.map((c) => {
		const key = String(c.id);
		let points = 0;
		let possible = 0;
		let count = 0;
		let missing = 0;
		for (const w of work) {
			if (w.categoryKey !== key) continue;
			if (w.affects && !w.dropped) {
				points += w.points;
				possible += w.possible;
				count += 1;
			}
			if (w.isMissing) missing += 1;
		}
		return {
			id: c.id,
			name: c.name,
			weight: c.weight,
			drop_scores: c.drop_scores,
			assignment_count: count,
			missing_count: missing,
			points_earned: points,
			points_possible: possible,
			percentage: possible !== 0 ? markValue(rounding, areaPercentage(points, possible, 100)) : null,
			weighted_percentage: areaPercentage(points, possible, c.weight),
			normalized_weight: null
		};
	});

	let pointsEarned = 0;
	let pointsPossible = 0;
	let totalWeighted = 0;
	let totalWeight = 0;
	for (const g of categoryGrades) {
		if (g.assignment_count > 0) {
			pointsEarned += g.points_earned;
			pointsPossible += g.points_possible;
			totalWeighted += g.weighted_percentage;
			totalWeight += g.weight;
		}
	}
	if (input.is_weighting_on && totalWeight > 0) {
		for (const g of categoryGrades) {
			if (g.assignment_count > 0) {
				g.normalized_weight = (g.weight / totalWeight) * 100;
			}
		}
	}

	const rawPercentage =
		pointsPossible !== 0
			? input.is_weighting_on
				? totalWeight > 0
					? (totalWeighted / totalWeight) * 100
					: 0
				: (pointsEarned / pointsPossible) * 100
			: null;
	const percentage = rawPercentage !== null ? markValue(rounding, rawPercentage) : null;
	const mark =
		input.mark_scale && percentage !== null
			? lookupMark(percentage, input.mark_scale, input.mark_type ?? 'alpha', rounding)
			: null;

	const assignmentGrades: AssignmentGrade[] = work.map((w) => {
		let status: VectorAssignmentStatus;
		if (!w.isForGrading) status = 'not_for_grading';
		else if (w.isExcused) status = 'excused';
		else if (!w.scored) status = 'ungraded';
		else if (w.dropped) status = 'dropped';
		else if (w.affects) status = 'counted';
		else status = 'no_points';
		return {
			id: w.numId ?? 0,
			status,
			calc_value: Number.isFinite(w.calcValue) ? w.calcValue : null,
			points_earned: w.points,
			points_possible: w.possible
		};
	});

	return {
		percentage,
		raw_percentage: rawPercentage,
		mark,
		points_earned: pointsEarned,
		points_possible: pointsPossible,
		total_weight: totalWeight,
		categories: categoryGrades,
		assignments: assignmentGrades
	};
}

// ---------------------------------------------------------------------------
// Hypothetical-mode helpers & calculator (used by classes/[id]/+page.svelte)
// ---------------------------------------------------------------------------

const UNCATEGORIZED = '__uncategorized__';

/** Turns a StudentVUE assignment into the hypothetical calculator's input shape. */
export function toCalcAssignment(a: SvAssignment): CalcAssignment {
	return {
		id: a.gradebook_id,
		name: a.name,
		categoryId: a.category_id,
		pointsEarned: a.points_earned,
		pointsPossible: a.points_possible,
		isMissing: a.is_missing,
		isExcused: a.is_excused,
		isForGrading: a.is_for_grading,
		isExtraCredit: a.is_extra_credit,
		weight: a.weight,
		// `a.points_earned` from raven-studentvue already includes any late penalty.
		penaltyPct: null,
		dueDate: a.due_date
	};
}

/** Layers the student's edits and added assignments over the real ones. Inputs are not mutated. */
export function applyHypothetical(
	base: CalcAssignment[],
	edits: Record<string, HypotheticalEdit>,
	additions: HypotheticalAddition[]
): CalcAssignment[] {
	const edited = base.map((a) => {
		const edit = edits[a.id];
		if (!edit) return a;
		const next: CalcAssignment = { ...a };
		if (edit.earned !== undefined) {
			next.pointsEarned = edit.earned;
			// A typed score replaces the missing flag and any late penalty.
			next.isMissing = false;
			next.penaltyPct = null;
		}
		if (edit.possible !== undefined) next.pointsPossible = edit.possible;
		if (edit.excused !== undefined) next.isExcused = edit.excused;
		if (edit.missing !== undefined) {
			next.isMissing = edit.missing;
			if (edit.missing && edit.earned === undefined) {
				next.pointsEarned = null;
				next.penaltyPct = null;
			}
		}
		return next;
	});
	const added: CalcAssignment[] = additions.map((h) => ({
		id: h.id,
		name: h.name,
		categoryId: h.categoryId,
		pointsEarned: h.earned,
		pointsPossible: h.possible,
		isMissing: false,
		isExcused: false,
		isForGrading: true,
		isExtraCredit: h.isExtraCredit,
		weight: null,
		penaltyPct: null,
		dueDate: null
	}));
	return [...edited, ...added];
}

/**
 * The hypothetical calculator the UI runs. A thin adapter: it maps the UI's
 * categories and assignments into a [`ClassGradeInput`], runs the one
 * Synergy-faithful engine ([`calculateClassGrade`], the one the shared vectors test)
 * and maps the result back. There is no second calculation here.
 *
 * Mapping: the student's typed points become a raw score out of the assignment's
 * point basis (`pointsPossible`, or `weight` for extra credit), so one assignment is
 * worth exactly the points typed. The letter comes from the class's `markScale`;
 * the fixed A-F table is only a fallback when there is no mark scale.
 */
export function calculateGrade(
	categories: CalcCategory[],
	assignments: CalcAssignment[],
	options: CalcOptions
): GradeResult {
	// Engine ids are numbers: known categories get 1..n, anything else is orphaned (0).
	const categoryNumber = new Map<string, number>();
	const engineCategories: VectorCategoryInput[] = [];
	for (const c of categories) {
		if (categoryNumber.has(c.id)) continue;
		const n = categoryNumber.size + 1;
		categoryNumber.set(c.id, n);
		engineCategories.push({ id: n, name: c.name, weight: c.weight, drop_scores: c.dropScores });
	}
	const categoryKeys = new Map<number, string>([...categoryNumber].map(([key, n]) => [n, key]));

	const engineAssignments: VectorAssignmentInput[] = assignments.map((a, index) => {
		const hasEarned = finite(a.pointsEarned);
		const earned = hasEarned ? Math.max(0, a.pointsEarned as number) : 0;
		const possible = finite(a.pointsPossible) ? Math.max(0, a.pointsPossible) : 0;
		const extraBasis = finite(a.weight) && a.weight > 0 ? a.weight : possible;
		// The point basis the engine scales a score against.
		let basis = a.isExtraCredit ? extraBasis : possible;
		let pointsPossible = possible;
		if (a.isExtraCredit && basis <= 0 && earned > 0) {
			// Extra credit with no stated basis is worth what was typed.
			basis = earned;
			pointsPossible = earned;
		}
		const num = Number(a.id);
		return {
			// Only used to break drop ties ("lower id"); the result is mapped back by position.
			id: Number.isInteger(num) ? num : Number.MAX_SAFE_INTEGER - (assignments.length - index),
			category_id: (a.categoryId !== null && categoryNumber.get(a.categoryId)) || 0,
			score: hasEarned ? String(earned) : null,
			score_type_id: SCORE_TYPE_RAW,
			max_value: basis,
			points_possible: pointsPossible,
			weight: a.isExtraCredit ? extraBasis : possible,
			is_extra_credit: a.isExtraCredit,
			is_for_grading: a.isForGrading,
			is_excused: a.isExcused,
			is_missing: a.isMissing,
			penalty_pct: finite(a.penaltyPct) ? Math.min(100, Math.max(0, a.penaltyPct)) : 0,
			due_date: a.dueDate ?? null
		};
	});

	const hasMarkScale = !!options.markScale && options.markScale.ranges.length > 0;
	const result = calculateClassGrade({
		is_weighting_on: options.isWeightingOn,
		percentage_rounding_on: options.roundingOn,
		percentage_rounding_places: options.roundingPlaces,
		categories: engineCategories,
		assignments: engineAssignments,
		mark_scale: hasMarkScale ? options.markScale : null,
		mark_type: options.markType ?? 'alpha'
	});

	const statuses: Record<VectorAssignmentStatus, AssignmentStatus> = {
		counted: 'counted',
		dropped: 'dropped',
		excused: 'excused',
		not_for_grading: 'not-for-grading',
		ungraded: 'ungraded',
		no_points: 'no-points'
	};
	const droppedByCategory = new Map<string, string[]>();
	const assignmentResults: Record<string, AssignmentResult> = {};
	result.assignments.forEach((g, index) => {
		const source = assignments[index];
		const status = statuses[g.status];
		// A dropped assignment still carries its points, shown struck through.
		const counts = status === 'counted' || status === 'dropped';
		assignmentResults[source.id] = {
			id: source.id,
			status,
			earned: counts ? g.points_earned : 0,
			possible: counts ? g.points_possible : 0
		};
		if (status === 'dropped') {
			const key = categoryKeys.get(engineAssignments[index].category_id) ?? UNCATEGORIZED;
			droppedByCategory.set(key, [...(droppedByCategory.get(key) ?? []), source.id]);
		}
	});

	const categoryResults: CategoryResult[] = result.categories.map((c) => {
		const key = categoryKeys.get(c.id) ?? UNCATEGORIZED;
		return {
			id: key,
			name: key === UNCATEGORIZED ? 'Uncategorized' : c.name,
			weight: c.weight,
			dropScores: c.drop_scores,
			earned: c.points_earned,
			possible: c.points_possible,
			percent: c.percentage,
			counted: c.assignment_count,
			droppedIds: droppedByCategory.get(key) ?? []
		};
	});

	return {
		percent: result.percentage,
		letter: hasMarkScale ? result.mark : letterGrade(result.percentage),
		earned: result.points_earned,
		possible: result.points_possible,
		categories: categoryResults,
		assignments: assignmentResults
	};
}
