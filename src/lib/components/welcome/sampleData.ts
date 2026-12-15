/**
 * Synthetic, PII-free sample course for the public `/welcome` what-if preview.
 * Runs entirely through Raven's real Synergy grade engine (`evaluateWhatIf` /
 * `calculateClassGrade` in `$lib/grades/calcs.ts`) with no API calls.
 */

import {
	calculateClassGrade,
	evaluateWhatIf,
	type CalcAssignment,
	type CalcCategory,
	type CalcOptions,
	type ClassGradeInput,
	type HypotheticalEdit,
	type WhatIfResult
} from '../../grades/calcs.ts';

export const SAMPLE_COURSE_TITLE = 'AP Chemistry';

export const SAMPLE_CATEGORIES: readonly CalcCategory[] = [
	{ id: 'tests', name: 'Tests', weight: 50, dropScores: 0 },
	{ id: 'labs', name: 'Labs', weight: 30, dropScores: 0 },
	{ id: 'hw', name: 'Homework', weight: 20, dropScores: 0 }
];

export const SAMPLE_ASSIGNMENTS: readonly CalcAssignment[] = [
	{
		id: '101',
		name: 'Unit 4 Exam',
		categoryId: 'tests',
		pointsEarned: 42,
		pointsPossible: 50,
		isMissing: false,
		isExcused: false,
		isForGrading: true,
		isExtraCredit: false,
		weight: 50,
		penaltyPct: null,
		dueDate: null
	},
	{
		id: '102',
		name: 'Unit 5 Exam',
		categoryId: 'tests',
		pointsEarned: null,
		pointsPossible: 50,
		isMissing: false,
		isExcused: false,
		isForGrading: true,
		isExtraCredit: false,
		weight: 50,
		penaltyPct: null,
		dueDate: null
	},
	{
		id: '103',
		name: 'Acid-Base Titration Lab',
		categoryId: 'labs',
		pointsEarned: 28,
		pointsPossible: 30,
		isMissing: false,
		isExcused: false,
		isForGrading: true,
		isExtraCredit: false,
		weight: 30,
		penaltyPct: null,
		dueDate: null
	},
	{
		id: '104',
		name: 'Calorimetry Lab',
		categoryId: 'labs',
		pointsEarned: 27,
		pointsPossible: 30,
		isMissing: false,
		isExcused: false,
		isForGrading: true,
		isExtraCredit: false,
		weight: 30,
		penaltyPct: null,
		dueDate: null
	},
	{
		id: '105',
		name: 'Problem Set 5.2',
		categoryId: 'hw',
		pointsEarned: 19,
		pointsPossible: 20,
		isMissing: false,
		isExcused: false,
		isForGrading: true,
		isExtraCredit: false,
		weight: 20,
		penaltyPct: null,
		dueDate: null
	}
];

export const SAMPLE_OPTIONS: CalcOptions = {
	isWeightingOn: true,
	roundingOn: true,
	roundingPlaces: 1
};

export const SAMPLE_OFFICIAL_PERCENT = 88.5;

/** Evaluates what-if edits on the sample course using the real grade engine. */
export function evaluateSampleWhatIf(edits: Record<string, HypotheticalEdit>): WhatIfResult {
	return evaluateWhatIf({
		categories: SAMPLE_CATEGORIES.map((c) => ({ ...c })),
		assignments: SAMPLE_ASSIGNMENTS.map((a) => ({ ...a })),
		edits,
		additions: [],
		options: SAMPLE_OPTIONS,
		officialPercent: SAMPLE_OFFICIAL_PERCENT
	});
}

/** Direct `ClassGradeInput` view for verifying parity with `calculateClassGrade`. */
export function buildSampleClassGradeInput(): ClassGradeInput {
	return {
		is_weighting_on: true,
		percentage_rounding_on: true,
		percentage_rounding_places: 1,
		categories: [
			{ id: 1, name: 'Tests', weight: 50 },
			{ id: 2, name: 'Labs', weight: 30 },
			{ id: 3, name: 'Homework', weight: 20 }
		],
		assignments: [
			{ id: 101, category_id: 1, score: '42', score_type_id: 2, max_value: 50, points_possible: 50 },
			{ id: 102, category_id: 1, score: null, score_type_id: 2, max_value: 50, points_possible: 50 },
			{ id: 103, category_id: 2, score: '28', score_type_id: 2, max_value: 30, points_possible: 30 },
			{ id: 104, category_id: 2, score: '27', score_type_id: 2, max_value: 30, points_possible: 30 },
			{ id: 105, category_id: 3, score: '19', score_type_id: 2, max_value: 20, points_possible: 20 }
		]
	};
}

/** Convenience wrapper calling `calculateClassGrade` directly on the sample course. */
export function calculateSampleBaseline() {
	return calculateClassGrade(buildSampleClassGradeInput());
}

/** Parses an inline score field into a non-negative number, or `null` when blank/invalid. */
export function parseScoreInput(raw: string): number | null {
	const trimmed = raw.trim();
	if (trimmed === '') return null;
	const parsed = Number(trimmed);
	if (!Number.isFinite(parsed) || parsed < 0) return null;
	return parsed;
}

export function formatSamplePercent(percent: number | null): string {
	if (percent === null || !Number.isFinite(percent)) return '—';
	return `${percent.toFixed(1)}%`;
}

export function formatSampleDelta(delta: number | null): string | null {
	if (delta === null || !Number.isFinite(delta) || Math.abs(delta) < 0.05) return null;
	const sign = delta > 0 ? '+' : '';
	return `${sign}${delta.toFixed(1)}%`;
}

export function categoryLabelFor(categoryId: string | null): string {
	return SAMPLE_CATEGORIES.find((c) => c.id === categoryId)?.name ?? 'Other';
}
