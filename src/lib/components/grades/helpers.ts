/**
 * Pure helpers for the class page's grades, what-if and target solver (CHANGES.md #16, #27, #43).
 * Relative `.ts` imports only (no `$lib`, no Svelte) so `node --test` runs them directly.
 *
 * Hard rule (#1, DESIGN.md §9): StudentVUE's grade is authoritative. Compare Raven's math only
 * with `official_percent`, never with `percent` (which falls back to Raven's own calculation).
 */

import {
	letterGrade,
	type CalcAssignment,
	type GradeCheck,
	type HypotheticalAddition,
	type HypotheticalEdit,
	type MarkScale,
	type TargetScoreResult
} from '../../grades/calcs.ts';
import { formatDelta, formatPercent, formatPoints } from '../../format.ts';

// ---------------------------------------------------------------------------
// Official grade
// ---------------------------------------------------------------------------

/** The fields of a grades response that carry StudentVUE's grade. */
export interface OfficialSource {
	mark: string | null;
	percent: number | null;
	official_percent?: number | null;
}

/**
 * StudentVUE's own percent for the official-vs-Raven check. A missing field (older server,
 * cached blob from before the field, vault not re-synced) reads as `null`: Raven can't check
 * its math, so what-if stays labelled as an estimate until a sync fills it.
 */
export function officialPercentOf(source: OfficialSource): number | null {
	const v = source.official_percent;
	return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * The grade to show as the real grade. `official_percent: null` means StudentVUE sent no
 * percent, so `percent` is Raven's own fallback and is never shown as the official grade.
 * Only when the field is absent (older server or cache) is `percent` the portal's number.
 */
export function officialDisplay(source: OfficialSource): { percent: number | null; mark: string | null } {
	const percent =
		source.official_percent === undefined ? source.percent : officialPercentOf(source);
	return { percent: percent ?? null, mark: source.mark?.trim() || null };
}

/** "88.4% B+", "88.4%", "B+" or "—". */
export function gradeText(
	percent: number | null | undefined,
	mark: string | null | undefined,
	places = 1
): string {
	const pct = percent === null || percent === undefined ? null : formatPercent(percent, places);
	const parts = [pct, mark?.trim() || null].filter((p): p is string => !!p && p !== '—');
	return parts.length > 0 ? parts.join(' ') : '—';
}

/** "+1.8%" / "−0.5%" / "0%" for a change in percentage points. */
export function deltaText(delta: number | null, places = 2): string | null {
	if (delta === null || !Number.isFinite(delta)) return null;
	return `${formatDelta(delta, places)}%`;
}

export interface ImpactDeltaFormat {
	places: 1 | 2;
	prefix: string;
	text: string;
}

/**
 * Formats a per-assignment grade-change delta. When Raven's math disagrees with
 * StudentVUE (`uncertain`), prefixes `≈` and rounds to 1 decimal so the value
 * clearly reads as an estimate (FIX-PLAN #50).
 */
export function formatImpactDelta(impact: number | null, uncertain: boolean): ImpactDeltaFormat | null {
	if (impact === null || !Number.isFinite(impact)) return null;
	const places: 1 | 2 = uncertain ? 1 : 2;
	const delta = formatDelta(impact, places);
	if (delta === '0') return null;
	const prefix = uncertain ? '≈' : '';
	return { places, prefix, text: `${prefix}${delta}%` };
}

/** Formats a StudentVUE late penalty as `"−10%"`, or `null` when absent/zero. */
export function formatPenaltyPercent(penaltyPct: number | null | undefined): string | null {
	if (penaltyPct === null || penaltyPct === undefined || !Number.isFinite(penaltyPct) || penaltyPct === 0) {
		return null;
	}
	return `−${formatPoints(Math.abs(penaltyPct))}%`;
}

export interface GradePrecisionParts {
	/** Digits before the animated extra decimals (e.g. `"91"` or `"91.5"`). */
	head: string;
	/** Extra decimal portion animated in during hypothetical mode (e.g. `".905"` or `"38"`). */
	extra: string;
	/** Trailing percent sign and letter grade (e.g. `"% A-"` or `"%"`). */
	suffix: string;
	/** Whether the extra decimal digits are currently expanded. */
	expanded: boolean;
	/** Plain text matching what is currently visible (for accessible labels). */
	text: string;
}

/**
 * Splits a class grade into a stable prefix, an animatable 3-decimal extra-digit tail,
 * and the `% Letter` suffix so toggling Hypothetical mode smoothly expands/collapses
 * the extra precision digits.
 */
export function splitGradePrecision(
	officialPercent: number | null | undefined,
	hypoPercent: number | null | undefined,
	officialMark: string | null | undefined,
	hypoMark: string | null | undefined,
	hypoOn: boolean
): GradePrecisionParts {
	const mark = (hypoOn ? hypoMark : officialMark)?.trim() || '';
	const hasOfficial = typeof officialPercent === 'number' && Number.isFinite(officialPercent);
	const hasHypo = typeof hypoPercent === 'number' && Number.isFinite(hypoPercent);
	const activePct = hypoOn ? (hasHypo ? hypoPercent : hasOfficial ? officialPercent : null) : hasOfficial ? officialPercent : null;

	if (activePct === null) {
		const fallback = mark || '—';
		return { head: fallback, extra: '', suffix: '', expanded: false, text: fallback };
	}

	const officialFormatted = hasOfficial ? formatPercent(officialPercent, 2).slice(0, -1) : null;
	const officialDot = officialFormatted ? officialFormatted.indexOf('.') : -1;
	const officialDecimals = officialDot >= 0 && officialFormatted ? officialFormatted.length - officialDot - 1 : 0;

	const expandedSource = hasHypo ? hypoPercent : officialPercent!;
	const fixed3 = expandedSource.toFixed(3);
	const dot = fixed3.indexOf('.');
	const splitAt = officialDecimals > 0 ? dot + 1 + officialDecimals : dot;
	const hypoHead = fixed3.slice(0, splitAt);
	const extra = fixed3.slice(splitAt);
	const suffix = mark ? `% ${mark}` : '%';

	if (hypoOn) {
		return {
			head: hypoHead,
			extra,
			suffix,
			expanded: extra.length > 0,
			text: `${hypoHead}${extra}${suffix}`
		};
	}

	const head = officialFormatted ?? hypoHead;
	return {
		head,
		extra,
		suffix,
		expanded: false,
		text: `${head}${suffix}`
	};
}

// ---------------------------------------------------------------------------
// Mismatch / uncertain (#1)
// ---------------------------------------------------------------------------

/**
 * The quiet inline notice for an uncertain what-if, or `null` when Raven agrees with
 * StudentVUE. Words a missing official percent as "can't check", not "differs".
 */
export function mismatchNotice(check: GradeCheck | null, uncertain: boolean): string | null {
	if (!uncertain || !check) return null;
	if (check.officialPercent === null) {
		return 'Raven can’t check its math against StudentVUE for this class. What-if estimates may be off.';
	}
	if (check.calculatedPercent === null) {
		return 'Raven can’t calculate this class’s grade from its assignments. What-if estimates may be off.';
	}
	return 'StudentVUE’s calculation differs from Raven’s for this class. What-if estimates may be off.';
}

/** The label on the hypothetical readout. */
export function whatIfLabel(uncertain: boolean): string {
	return uncertain ? 'Estimate' : 'What-if';
}

// ---------------------------------------------------------------------------
// Letter-boundary crossing (#27)
// ---------------------------------------------------------------------------

/**
 * True when one edit moved the hypothetical grade into another letter (B+ → A-, A- → B+).
 * No pulse for the first value, for a reset, or when either side has no letter.
 */
export function crossedLetterBoundary(prev: string | null | undefined, next: string | null | undefined): boolean {
	if (!prev || !next) return false;
	return prev !== next;
}

// ---------------------------------------------------------------------------
// Inline score input
// ---------------------------------------------------------------------------

export type ParsedScore =
	| { kind: 'empty' }
	/** `possible` is null when the text didn't name one (keep the current points possible). */
	| { kind: 'score'; earned: number; possible: number | null }
	| { kind: 'invalid'; message: string };

const NUM = String.raw`(\d+(?:\.\d+)?|\.\d+)`;
const PLAIN_RE = new RegExp(`^${NUM}$`);
const FRACTION_RE = new RegExp(`^${NUM}\\s*(?:/|out of)\\s*${NUM}$`, 'i');
const PERCENT_RE = new RegExp(`^${NUM}\\s*%$`);

/**
 * Reads what the student typed into a score cell: `"18"` (points earned), `"18/20"` or
 * `"18 out of 20"` (earned and possible), `"90%"` (of `possible`). Blank clears the score.
 */
export function parseScoreInput(raw: string, possible: number | null): ParsedScore {
	const text = raw.trim();
	if (text === '') return { kind: 'empty' };
	let m = PLAIN_RE.exec(text);
	if (m) return { kind: 'score', earned: Number(m[1]), possible: null };
	m = FRACTION_RE.exec(text);
	if (m) {
		const out = Number(m[2]);
		return { kind: 'score', earned: Number(m[1]), possible: out };
	}
	m = PERCENT_RE.exec(text);
	if (m) {
		if (possible === null || !Number.isFinite(possible) || possible <= 0) {
			return { kind: 'invalid', message: 'Enter points, like 18/20.' };
		}
		const earned = Number(((Number(m[1]) / 100) * possible).toFixed(2));
		return { kind: 'score', earned, possible: null };
	}
	return { kind: 'invalid', message: 'Enter a score like 18, 18/20 or 90%.' };
}

/** The text a score cell starts with when opened for editing. */
export function scoreInputText(earned: number | null, possible: number | null): string {
	if (earned === null) return '';
	return possible === null ? formatPoints(earned) : `${formatPoints(earned)}/${formatPoints(possible)}`;
}

// ---------------------------------------------------------------------------
// Edits, removal and undo (#10, #27)
// ---------------------------------------------------------------------------

/**
 * Merges `patch` into the edit for `base`, dropping fields that match the real assignment.
 * Returns `null` when nothing differs any more (the edit should be removed).
 */
export function mergeEdit(
	base: Pick<CalcAssignment, 'pointsEarned' | 'pointsPossible' | 'isExcused' | 'isMissing'>,
	current: HypotheticalEdit | undefined,
	patch: HypotheticalEdit
): HypotheticalEdit | null {
	const next: HypotheticalEdit = { ...current, ...patch };
	if (next.earned !== undefined && next.earned === base.pointsEarned) delete next.earned;
	if (next.possible !== undefined && next.possible === base.pointsPossible) delete next.possible;
	if (next.excused !== undefined && next.excused === base.isExcused) delete next.excused;
	if (next.missing !== undefined && next.missing === base.isMissing) delete next.missing;
	return Object.keys(next).length === 0 ? null : next;
}

/** Sets or clears one edit without mutating `edits`. */
export function withEdit(
	edits: Record<string, HypotheticalEdit>,
	id: string,
	edit: HypotheticalEdit | null
): Record<string, HypotheticalEdit> {
	const { [id]: _old, ...rest } = edits;
	return edit ? { ...rest, [id]: edit } : rest;
}

/** Removes one edit; `removed` is what Undo puts back. */
export function removeEdit(
	edits: Record<string, HypotheticalEdit>,
	id: string
): { edits: Record<string, HypotheticalEdit>; removed: HypotheticalEdit | null } {
	const removed = edits[id] ?? null;
	return { edits: withEdit(edits, id, null), removed };
}

/** Removes one added assignment; `index` lets Undo put it back in the same place. */
export function removeAddition(
	additions: HypotheticalAddition[],
	id: string
): { additions: HypotheticalAddition[]; removed: HypotheticalAddition | null; index: number } {
	const index = additions.findIndex((a) => a.id === id);
	if (index < 0) return { additions, removed: null, index: -1 };
	return { additions: additions.filter((a) => a.id !== id), removed: additions[index], index };
}

/** Puts a removed addition back (no-op if one with its id is already there). */
export function restoreAddition(
	additions: HypotheticalAddition[],
	item: HypotheticalAddition,
	index: number
): HypotheticalAddition[] {
	if (additions.some((a) => a.id === item.id)) return additions;
	const at = Math.max(0, Math.min(index, additions.length));
	return [...additions.slice(0, at), item, ...additions.slice(at)];
}

/** Everything a reset clears, kept so Undo can bring it back. */
export interface WhatIfState {
	edits: Record<string, HypotheticalEdit>;
	additions: HypotheticalAddition[];
}

/** Reset what-if: returns the empty state and the snapshot Undo restores. */
export function resetWhatIf(state: WhatIfState): { next: WhatIfState; saved: WhatIfState | null } {
	const changed = Object.keys(state.edits).length > 0 || state.additions.length > 0;
	return {
		next: { edits: {}, additions: [] },
		saved: changed ? { edits: { ...state.edits }, additions: [...state.additions] } : null
	};
}

// ---------------------------------------------------------------------------
// Target-grade solver (#27)
// ---------------------------------------------------------------------------

/** Lower bound of each letter on the standard scale (the fallback `letterGrade` uses). */
const LETTER_MIN: Record<string, number> = {
	'A+': 97,
	A: 93,
	'A-': 90,
	'B+': 87,
	B: 83,
	'B-': 80,
	'C+': 77,
	C: 73,
	'C-': 70,
	'D+': 67,
	D: 63,
	'D-': 60
};

/** The letter choices offered next to the target field. */
export const TARGET_LETTERS = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C'] as const;

export interface LetterScaleResolution {
	cutoffs: Record<string, number>;
	/** True when StudentVUE didn't supply a mark scale and the standard fallback is assumed. */
	assumed: boolean;
}

export interface TargetLetterChip {
	letter: string;
	percent: number;
	/** Display label pairing letter and cutoff percent (e.g. `"A- · 90%"`). */
	label: string;
}

/**
 * Resolves letter-grade lower bounds from a StudentVUE mark scale when available,
 * falling back to the standard 10-point scale (`assumed: true`).
 */
export function resolveLetterScale(markScale?: MarkScale | null): LetterScaleResolution {
	if (markScale?.ranges?.length) {
		const max = Number.isFinite(markScale.max) && markScale.max > 0 ? Math.min(markScale.max, 100) : 100;
		const cutoffs: Record<string, number> = {};
		for (const range of markScale.ranges) {
			const key = range.score.trim().toUpperCase().replace(/\s+/g, '');
			if (!key || !Number.isFinite(range.low_score)) continue;
			const pct = max === 100 ? range.low_score : Number(((range.low_score / max) * 100).toFixed(2));
			if (pct > 0 && pct <= 100 && (cutoffs[key] === undefined || pct < cutoffs[key])) {
				cutoffs[key] = pct;
			}
		}
		if (Object.keys(cutoffs).length > 0) {
			return { cutoffs, assumed: false };
		}
	}
	return { cutoffs: { ...LETTER_MIN }, assumed: true };
}

/** Builds the target-grade letter chips showing each letter's cutoff percent (`"A- · 90%"`). */
export function targetLetterChips(markScale?: MarkScale | null): TargetLetterChip[] {
	const { cutoffs } = resolveLetterScale(markScale);
	const chips: TargetLetterChip[] = [];
	for (const letter of TARGET_LETTERS) {
		const percent = cutoffs[letter];
		if (percent === undefined) continue;
		chips.push({ letter, percent, label: `${letter} · ${formatPercent(percent, 2)}` });
	}
	return chips;
}

/** Reads a target: `"90"`, `"90%"`, `"89.5"`, or a letter (`"A-"` → cutoff from scale). `null` if unreadable. */
export function parseTargetInput(raw: string, markScale?: MarkScale | null): number | null {
	const text = raw.trim();
	if (text === '') return null;
	const { cutoffs } = resolveLetterScale(markScale);
	const letter = text.toUpperCase().replace(/\s+/g, '');
	if (letter in cutoffs && letter !== 'A+') return cutoffs[letter];
	const m = /^(\d+(?:\.\d+)?)\s*%?$/.exec(text);
	if (!m) return null;
	const n = Number(m[1]);
	return Number.isFinite(n) && n > 0 && n <= 200 ? n : null;
}

/** The letter a target percent lands in, on the fallback scale ("A-" for 90). */
export function targetLetter(percent: number): string | null {
	return letterGrade(percent);
}

export interface TargetMessageContext {
	targetPercent: number;
	/** "Final exam", or "a new assignment" phrasing comes from the caller. */
	assignmentName: string;
	/** For `impossible` on a new assignment ("in Tests"); null for an existing one. */
	categoryName: string | null;
}

/** One calm sentence for each solver outcome. */
export function targetMessage(result: TargetScoreResult, ctx: TargetMessageContext): string {
	const target = formatPercent(ctx.targetPercent, 2);
	const max = formatPoints(result.maxPoints);
	switch (result.status) {
		case 'reached':
			return `Already at or above ${target}.`;
		case 'needed': {
			const pts = formatPoints(result.requiredPoints);
			const pct = result.requiredPercent === null ? '' : ` (${formatPercent(result.requiredPercent, 1)})`;
			return `You need ${pts} / ${max}${pct} on ${ctx.assignmentName} to reach ${target}.`;
		}
		case 'impossible': {
			const where = ctx.categoryName ? `in ${ctx.categoryName}` : `on ${ctx.assignmentName}`;
			return `${target} isn’t reachable with ${max} points ${where}.`;
		}
		case 'uncertain':
			return 'Raven’s math doesn’t match StudentVUE for this class, so a target score can’t be calculated.';
		case 'unavailable':
		default:
			return unavailableReason(result);
	}
}

function unavailableReason(result: TargetScoreResult): string {
	if (!(result.maxPoints > 0)) return 'That assignment has no points to score, so no target can be worked out.';
	return 'That assignment doesn’t count toward the grade, so no target can be worked out.';
}

/** What "Try in what-if" puts into the what-if: a score on an existing assignment, or a new one. */
export type TryTarget =
	| { kind: 'existing'; id: string; earned: number; possible: number }
	| { kind: 'new'; categoryId: string | null; earned: number; possible: number };

/** Whether "Try in what-if" makes sense for a result. */
export function canTryTarget(result: TargetScoreResult | null): boolean {
	return result?.status === 'needed' && result.requiredPoints !== null;
}

// ---------------------------------------------------------------------------
// Table rows
// ---------------------------------------------------------------------------

/** The assignment filter on the Grades tab. */
export type GradeFilter = 'all' | 'missing' | 'graded' | 'ungraded';

/** Whether a row's inline hypothetical-mode chips (Excused/Missing/Extra credit/Remove/Undo edit) show. */
export function shouldShowRowToggles(
	hypoOn: boolean,
	row: { added: boolean; edited: boolean },
	isExpanded: boolean
): boolean {
	return hypoOn && (row.added || isExpanded || row.edited);
}

/** "Drops lowest 2" for a category drop rule, or null. */
export function dropRuleText(dropScores: number): string | null {
	if (!(dropScores > 0)) return null;
	return dropScores === 1 ? 'Drops lowest score' : `Drops lowest ${dropScores}`;
}
