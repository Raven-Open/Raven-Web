/**
 * Synergy-style grade calculator (`txpapp_scripts.gb-calcs.js`) used by
 * hypothetical mode and validated against the shared Rust/TS test vectors in
 * `calcs_vectors.json` (a byte-identical copy of
 * `crates/raven-studentvue/tests/fixtures/calcs_vectors.json`; the Rust suite
 * fails when the two differ).
 *
 * Pure TypeScript with no DOM or framework imports so it runs under
 * `node --test --experimental-strip-types`. Only erasable syntax here.
 *
 * Rules (matching `crates/raven-studentvue/src/calcs.rs`):
 * - Excused and not-for-grading assignments are excluded.
 * - A missing, unscored assignment counts as a score of 0.
 * - An ungraded assignment (no score, not missing) is excluded. A score the
 *   calculator can't value (`"Not Graded"`, `"Exempt"`, blank; see
 *   `scoreIsRecognized`) is ungraded too, never a 0, unless marked missing.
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
 *
 * Official grade: StudentVUE's grade is authoritative and Raven never shows its
 * own number as the real grade. `checkOfficialGrade` sets `mismatch` when the two
 * differ by more than `MISMATCH_TOLERANCE_PCT`; then what-if is uncertain
 * (`evaluateWhatIf`) and the target solver (`solveTargetScore`) gives no number.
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
	/**
	 * StudentVUE's official percent (`null` when it shows none). When given, the
	 * result's `check` compares it with the calculation; leave it out to skip that.
	 */
	officialPercent?: number | null;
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
	/** Rounded per the class settings, as Synergy shows it. */
	percent: number | null;
	/** Before rounding. */
	rawPercent: number | null;
	letter: string | null;
	earned: number;
	possible: number;
	categories: CategoryResult[];
	assignments: Record<string, AssignmentResult>;
	/** Comparison with `CalcOptions.officialPercent`; null when none was given. */
	check: GradeCheck | null;
}

/** Edit applied on top of a real assignment while hypothetical mode is on. */
export interface HypotheticalEdit {
	earned?: number | null;
	possible?: number | null;
	excused?: boolean;
	missing?: boolean;
}

/** Inline changes to an added row's name and category (ignored for real assignments). */
export interface AddedRowPatch {
	name?: string;
	categoryId?: string | null;
	isExtraCredit?: boolean;
}

/** An assignment the student added in hypothetical mode. */
export interface HypotheticalAddition {
	id: string;
	name: string;
	categoryId: string | null;
	/** `null` until the student types a score (a fresh row from +): it counts for nothing yet. */
	earned: number | null;
	possible: number | null;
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

/**
 * Whether `score` is something the calculator can value: a number (JS
 * `parseFloat` finds a numeric prefix, so `"85%"`, `"17 / 20"` and
 * `"8.5 out of 10"` all count) or a detail of its rubric score type. Display
 * words such as `"Not Graded"`, `"Exempt"`, `"Excused"`, `"N/A"` or `"Missing"`,
 * and blank or whitespace-only text, are not.
 */
export function scoreIsRecognized(
	score: string,
	scoreTypeId: number,
	scoreTypes: ScoreTypeDef[]
): boolean {
	if (!Number.isNaN(Number.parseFloat(score))) return true;
	if (scoreTypeId === SCORE_TYPE_PERCENTAGE || scoreTypeId === SCORE_TYPE_RAW) return false;
	const def = scoreTypes.find((t) => t.id === scoreTypeId);
	return !!def && (def.details ?? []).some((d) => d.score === score);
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
			a.score !== null &&
			a.score !== undefined &&
			scoreIsRecognized(a.score, scoreTypeId, scoreTypes)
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
// Official grade check & target solver (shared with calcs.rs)
// ---------------------------------------------------------------------------

/**
 * Largest gap, in percentage points, between StudentVUE's official percent and
 * Raven's calculated one that still counts as agreement. The official percent is
 * compared with both the rounded and the unrounded calculated percent, so an
 * official value shown at fewer or more places than the class setting still
 * matches. Same as `MISMATCH_TOLERANCE_PCT` in calcs.rs.
 */
export const MISMATCH_TOLERANCE_PCT = 0.05;

/** Float slack added to tolerances and targets. */
const EPSILON = 1e-9;

/** How StudentVUE's official percent compares with Raven's calculation. */
export interface GradeCheck {
	/** StudentVUE's percent (authoritative); null when it shows none. */
	officialPercent: number | null;
	/** Raven's percent, rounded per the class settings. */
	calculatedPercent: number | null;
	/**
	 * True when exactly one side has a percent, or both do and the official one is
	 * more than `MISMATCH_TOLERANCE_PCT` from both the rounded and the unrounded
	 * calculated percent. What-if built on this baseline is uncertain.
	 */
	mismatch: boolean;
	/** `calculated - official` (rounded calculated percent) when both exist. */
	mismatchDelta: number | null;
}

/**
 * Compares StudentVUE's official percent with a calculated grade (`rounded` as
 * shown, `raw` before rounding). A non-finite official value counts as none.
 */
function compareOfficial(
	official: number | null | undefined,
	rounded: number | null,
	raw: number | null
): GradeCheck {
	const o = finite(official) ? official : null;
	if (o === null && rounded === null) {
		return { officialPercent: null, calculatedPercent: null, mismatch: false, mismatchDelta: null };
	}
	if (o === null || rounded === null) {
		return { officialPercent: o, calculatedPercent: rounded, mismatch: true, mismatchDelta: null };
	}
	const unrounded = raw ?? rounded;
	const agrees =
		Math.abs(rounded - o) <= MISMATCH_TOLERANCE_PCT + EPSILON ||
		Math.abs(unrounded - o) <= MISMATCH_TOLERANCE_PCT + EPSILON;
	return { officialPercent: o, calculatedPercent: rounded, mismatch: !agrees, mismatchDelta: rounded - o };
}

/** `raven_studentvue::calcs::check_official_grade`. */
export function checkOfficialGrade(
	official: number | null | undefined,
	calculated: Pick<CalculatedGrade, 'percentage' | 'raw_percentage'>
): GradeCheck {
	return compareOfficial(official, calculated.percentage, calculated.raw_percentage);
}

/**
 * The assignment whose score the target solver looks for (engine ids).
 * `existing`: one already in the input, solved as a raw score out of its point
 * basis, unexcused, not missing, without a late penalty. `new`: a normal
 * assignment added to a category (`id` breaks drop ties; use an unused one).
 */
export type ClassTargetAssignment =
	| { kind: 'existing'; id: number }
	| { kind: 'new'; id: number; category_id: number; points_possible: number };

/**
 * - `reached`: any score, even 0, reaches the target.
 * - `needed`: the required score or more reaches it.
 * - `impossible`: not even full points reach it.
 * - `uncertain`: StudentVUE's grade disagrees with Raven's math; no number given.
 * - `unavailable`: unknown target, nothing to score against, not for grading, or
 *   a non-finite target percent.
 */
export type TargetStatus = 'reached' | 'needed' | 'impossible' | 'uncertain' | 'unavailable';

/** `raven_studentvue::calcs::TargetSolve`. */
export interface ClassTargetSolve {
	status: TargetStatus;
	/**
	 * Lowest score (to 0.01 point) from which every higher score up to full points
	 * reaches the target; 0 when reached, null unless reached or needed.
	 */
	required_points: number | null;
	/** `required_points` as a percent of `max_points`. */
	required_percent: number | null;
	/** The assignment's point basis (full points); 0 when unknown. */
	max_points: number;
}

function noAnswer(status: TargetStatus, maxPoints: number): ClassTargetSolve {
	return { status, required_points: null, required_percent: null, max_points: maxPoints };
}

/**
 * Where the target's drop standing can change; within one interval the dropped
 * set is fixed, so the grade only rises with the score. Mirrors calcs.rs.
 */
function intervalStarts(work: ClassGradeInput, index: number, last: number, basis: number): number[] {
	const starts = [0];
	const target = work.assignments[index];
	const categoryId = target.category_id;
	const drops = Math.trunc(work.categories.find((c) => c.id === categoryId)?.drop_scores ?? 0);
	if (!(drops > 0) || target.is_extra_credit) return starts;
	target.score = '0';
	const grade = calculateClassGrade(work);
	work.assignments.forEach((a, j) => {
		const g = grade.assignments[j];
		const counted = g.status === 'counted' || g.status === 'dropped';
		if (j === index || a.category_id !== categoryId || a.is_extra_credit || !counted) return;
		if (g.calc_value === null) return;
		const at = Math.floor(g.calc_value * basis);
		if (!Number.isFinite(at)) return;
		for (let step = -1; step <= 2; step++) {
			const k = at + step;
			if (k >= 0 && k <= last) starts.push(k);
		}
	});
	return [...new Set(starts)].sort((x, y) => x - y);
}

/** Lowest `k` from which `reaches` holds up to `last` (monotone per interval). */
function lowestGuaranteed(
	starts: number[],
	last: number,
	reaches: (k: number) => boolean
): number | null {
	if (!reaches(last)) return null;
	let answer = last;
	let hi = last;
	for (let i = starts.length - 1; i >= 0; i--) {
		const lo = starts[i];
		if (lo > hi) continue;
		if (hi !== answer && !reaches(hi)) break;
		if (reaches(lo)) {
			answer = lo;
			hi = lo - 1;
			continue;
		}
		let bad = lo;
		let good = hi;
		while (good - bad > 1) {
			const mid = bad + Math.floor((good - bad) / 2);
			if (reaches(mid)) good = mid;
			else bad = mid;
		}
		answer = good;
		break;
	}
	return answer;
}

/**
 * `raven_studentvue::calcs::solve_class_target`: the score an assignment needs for
 * the class grade, rounded as Synergy rounds it, to reach `targetPercent`.
 *
 * `baseline` is the check of the real (non-hypothetical) grade against
 * StudentVUE's; on a mismatch the answer is `uncertain` with no number. Scores are
 * searched in 0.01-point steps from 0 to full points. Drop rules can make the grade
 * dip as a score rises, so the answer is the lowest score from which every higher
 * score reaches the target. The input is not mutated.
 */
export function solveClassTarget(
	input: ClassGradeInput,
	target: ClassTargetAssignment,
	targetPercent: number,
	baseline: GradeCheck
): ClassTargetSolve {
	const work: ClassGradeInput = {
		...input,
		categories: input.categories.map((c) => ({ ...c })),
		assignments: input.assignments.map((a) => ({ ...a }))
	};
	let index: number;
	if (target.kind === 'existing') {
		index = work.assignments.findIndex((a) => a.id === target.id);
	} else {
		work.assignments.push({
			id: target.id,
			category_id: target.category_id,
			score: null,
			score_type_id: SCORE_TYPE_RAW,
			max_value: target.points_possible,
			points_possible: target.points_possible,
			weight: target.points_possible,
			is_extra_credit: false,
			is_for_grading: true,
			is_excused: false,
			is_missing: false,
			penalty_pct: 0,
			due_date: null
		});
		index = work.assignments.length - 1;
	}
	if (index < 0) return noAnswer('unavailable', 0);
	const a = work.assignments[index];
	const weight = a.weight ?? 0;
	let basis = a.is_extra_credit && weight > 0 ? weight : a.points_possible;
	if (!Number.isFinite(basis)) basis = 0;
	a.score_type_id = SCORE_TYPE_RAW;
	a.max_value = basis;
	a.is_excused = false;
	a.is_missing = false;
	a.penalty_pct = 0;
	if (!(a.is_for_grading ?? true) || !(basis > 0) || !Number.isFinite(targetPercent)) {
		return noAnswer('unavailable', Math.max(0, basis));
	}
	if (baseline.mismatch) return noAnswer('uncertain', basis);

	const last = Math.max(0, Math.ceil(basis * 100 - EPSILON));
	const scoreAt = (k: number) => Math.min(k / 100, basis);
	const starts = intervalStarts(work, index, last, basis);
	const reaches = (k: number) => {
		a.score = String(scoreAt(k));
		const p = calculateClassGrade(work).percentage;
		return p !== null && p >= targetPercent - EPSILON;
	};
	const k = lowestGuaranteed(starts, last, reaches);
	if (k === null) return noAnswer('impossible', basis);
	const required = scoreAt(k);
	return {
		status: k === 0 ? 'reached' : 'needed',
		required_points: required,
		required_percent: (required / basis) * 100,
		max_points: basis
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
	const { input, engineAssignments, categoryKeys, hasMarkScale } = buildEngineInput(
		categories,
		assignments,
		options
	);
	const result = calculateClassGrade(input);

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
		rawPercent: result.raw_percentage,
		letter: hasMarkScale ? result.mark : letterGrade(result.percentage),
		earned: result.points_earned,
		possible: result.points_possible,
		categories: categoryResults,
		assignments: assignmentResults,
		check:
			options.officialPercent === undefined ? null : checkOfficialGrade(options.officialPercent, result)
	};
}

interface EngineMapping {
	input: ClassGradeInput;
	engineAssignments: VectorAssignmentInput[];
	/** Engine category number -> UI category id. */
	categoryKeys: Map<number, string>;
	/** UI category id -> engine category number. */
	categoryNumbers: Map<string, number>;
	hasMarkScale: boolean;
}

/**
 * Maps the UI's categories and assignments into a `ClassGradeInput`. The
 * student's typed points become a raw score out of the assignment's point basis
 * (`pointsPossible`, or `weight` for extra credit), so one assignment is worth
 * exactly the points typed.
 */
function buildEngineInput(
	categories: CalcCategory[],
	assignments: CalcAssignment[],
	options: CalcOptions
): EngineMapping {
	// Engine ids are numbers: known categories get 1..n, anything else is orphaned (0).
	const categoryNumbers = new Map<string, number>();
	const engineCategories: VectorCategoryInput[] = [];
	for (const c of categories) {
		if (categoryNumbers.has(c.id)) continue;
		const n = categoryNumbers.size + 1;
		categoryNumbers.set(c.id, n);
		engineCategories.push({ id: n, name: c.name, weight: c.weight, drop_scores: c.dropScores });
	}
	const categoryKeys = new Map<number, string>([...categoryNumbers].map(([key, n]) => [n, key]));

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
			category_id: (a.categoryId !== null && categoryNumbers.get(a.categoryId)) || 0,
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
	return {
		input: {
			is_weighting_on: options.isWeightingOn,
			percentage_rounding_on: options.roundingOn,
			percentage_rounding_places: options.roundingPlaces,
			categories: engineCategories,
			assignments: engineAssignments,
			mark_scale: hasMarkScale ? options.markScale : null,
			mark_type: options.markType ?? 'alpha'
		},
		engineAssignments,
		categoryKeys,
		categoryNumbers,
		hasMarkScale
	};
}

// ---------------------------------------------------------------------------
// What-if and target grade (UI shapes)
// ---------------------------------------------------------------------------

export interface WhatIfInput {
	categories: CalcCategory[];
	/** The real assignments (no edits). */
	assignments: CalcAssignment[];
	edits: Record<string, HypotheticalEdit>;
	additions: HypotheticalAddition[];
	options: CalcOptions;
	/** StudentVUE's official percent; null when it shows none. */
	officialPercent: number | null;
}

export interface WhatIfResult {
	/** Raven's calculation of the real grade; `real.check` compares it with StudentVUE's. */
	real: GradeResult;
	/** The grade with the edits and additions. */
	hypothetical: GradeResult;
	/** `real.check`, never null here. */
	check: GradeCheck;
	/**
	 * True whenever StudentVUE's grade disagrees with Raven's calculation of the
	 * real grade: label the what-if numbers uncertain.
	 */
	uncertain: boolean;
	/** `hypothetical.percent - real.percent` when both exist. */
	delta: number | null;
	/** Whether any edit or addition is in effect. */
	changed: boolean;
}

/** Runs a what-if, carrying the uncertain flag from the official-grade check. */
export function evaluateWhatIf(w: WhatIfInput): WhatIfResult {
	const options: CalcOptions = { ...w.options, officialPercent: w.officialPercent };
	const real = calculateGrade(w.categories, w.assignments, options);
	const hypothetical = calculateGrade(
		w.categories,
		applyHypothetical(w.assignments, w.edits, w.additions),
		options
	);
	const check = real.check ?? compareOfficial(w.officialPercent, real.percent, real.rawPercent);
	return {
		real,
		hypothetical,
		check,
		uncertain: check.mismatch,
		delta:
			hypothetical.percent !== null && real.percent !== null
				? hypothetical.percent - real.percent
				: null,
		changed: Object.keys(w.edits).length > 0 || w.additions.length > 0
	};
}

/** What to solve for: an existing assignment, or a new one in a category. */
export type TargetSpec = { assignmentId: string } | { categoryId: string | null; possible: number };

export interface TargetScoreInput {
	categories: CalcCategory[];
	/** The assignments to solve against (real, or with what-if edits applied). */
	assignments: CalcAssignment[];
	options: CalcOptions;
	/** The real grade's check (`real.check` / `evaluateWhatIf(...).check`). */
	check: GradeCheck;
	target: TargetSpec;
	/** The class percent wanted, e.g. 90. */
	targetPercent: number;
}

export interface TargetScoreResult {
	status: TargetStatus;
	/** Points needed (0.01 steps); 0 when reached, null otherwise unless needed. */
	requiredPoints: number | null;
	/** `requiredPoints` as a percent of `maxPoints`. */
	requiredPercent: number | null;
	maxPoints: number;
}

/**
 * Target-grade solver for the UI ("I want a 90 -> you need 84 on the final").
 * Refuses a number (`uncertain`) when `check.mismatch` is true. See
 * `solveClassTarget` for the rules.
 */
export function solveTargetScore(t: TargetScoreInput): TargetScoreResult {
	const { input, engineAssignments, categoryNumbers } = buildEngineInput(
		t.categories,
		t.assignments,
		t.options
	);
	let target: ClassTargetAssignment | null;
	if ('assignmentId' in t.target) {
		const id = t.target.assignmentId;
		const index = t.assignments.findIndex((a) => a.id === id);
		target = index >= 0 ? { kind: 'existing', id: engineAssignments[index].id } : null;
	} else {
		const possible = t.target.possible;
		target = {
			kind: 'new',
			id: Number.MAX_SAFE_INTEGER,
			category_id:
				(t.target.categoryId !== null && categoryNumbers.get(t.target.categoryId)) || 0,
			points_possible: finite(possible) ? possible : 0
		};
	}
	const solved = target
		? solveClassTarget(input, target, t.targetPercent, t.check)
		: noAnswer('unavailable', 0);
	return {
		status: solved.status,
		requiredPoints: solved.required_points,
		requiredPercent: solved.required_percent,
		maxPoints: solved.max_points
	};
}
