import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CalcAssignment } from '../../grades/calcs.ts';
import {
	assignmentImpacts,
	buildGradeTrend,
	normalizeTrendDate,
	trendDatePositions,
	type TrendAssignmentInput,
	type TrendCategoryInput
} from './trend.ts';

function assignment(overrides: Partial<TrendAssignmentInput>): TrendAssignmentInput {
	return {
		gradebook_id: 'a1',
		category_id: 'hw',
		due_date: null,
		assigned_date: null,
		score: null,
		points_earned: null,
		points_possible: 100,
		max_score: 100,
		is_for_grading: true,
		is_excused: false,
		is_dropped: false,
		is_extra_credit: false,
		is_missing: false,
		weight: 1,
		penalty_pct: 0,
		...overrides
	};
}

const unweightedCats: TrendCategoryInput[] = [{ id: 'hw', name: 'Homework', weight: 100 }];

test('normalizeTrendDate handles ISO and slash dates', () => {
	assert.equal(normalizeTrendDate('2026-09-14'), '2026-09-14');
	assert.equal(normalizeTrendDate('2026-09-14T23:59:00Z'), '2026-09-14');
	assert.equal(normalizeTrendDate('9/4/2026'), '2026-09-04');
	assert.equal(normalizeTrendDate(''), null);
	assert.equal(normalizeTrendDate(null), null);
});

test('buildGradeTrend computes chronological cumulative points and falls back to assigned_date', () => {
	const series = buildGradeTrend({
		categories: unweightedCats,
		isWeightingOn: false,
		assignments: [
			assignment({
				gradebook_id: 'a2',
				due_date: '2026-09-20',
				points_earned: 80,
				points_possible: 100,
				max_score: 100
			}),
			assignment({
				gradebook_id: 'a1',
				due_date: null,
				assigned_date: '2026-09-10',
				points_earned: 100,
				points_possible: 100,
				max_score: 100
			}),
			assignment({
				gradebook_id: 'a3',
				due_date: '2026-09-20',
				points_earned: 90,
				points_possible: 100,
				max_score: 100
			})
		]
	});

	assert.equal(series.uncertain, false);
	assert.equal(series.points.length, 2);
	assert.deepEqual(series.points[0], { date: '2026-09-10', percent: 100, count: 1, delta: null, assignments: [
		{ id: 'a1', name: 'Assignment', category: 'Homework', scoreText: '100 / 100', percent: 100 }
	] });
	assert.equal(series.points[1].date, '2026-09-20');
	assert.equal(series.points[1].percent, 90);
	assert.equal(series.points[1].count, 3);
	assert.equal(series.points[1].delta, -10);
	assert.deepEqual(series.points[1].assignments.map((a) => a.id), ['a2', 'a3']);
	assert.equal(series.min, 90);
	assert.equal(series.max, 100);
	assert.equal(series.latest, 90);
});

test('buildGradeTrend hides series when fewer than 2 dated graded points exist', () => {
	const single = buildGradeTrend({
		categories: unweightedCats,
		isWeightingOn: false,
		assignments: [
			assignment({ gradebook_id: 'a1', due_date: '2026-09-10', points_earned: 95 }),
			assignment({ gradebook_id: 'a2', due_date: null, assigned_date: null, points_earned: 85 }),
			assignment({ gradebook_id: 'a3', due_date: '2026-09-15', points_earned: null, score: null })
		]
	});
	assert.deepEqual(single.points, []);
	assert.equal(single.latest, null);

	const sameDay = buildGradeTrend({
		categories: unweightedCats,
		isWeightingOn: false,
		assignments: [
			assignment({ gradebook_id: 'a1', due_date: '2026-09-10', points_earned: 90 }),
			assignment({ gradebook_id: 'a2', due_date: '2026-09-10', points_earned: 80 })
		]
	});
	assert.deepEqual(sameDay.points, []);
});

test('buildGradeTrend excludes excused and not-for-grading assignments without pre-excluding is_dropped', () => {
	const series = buildGradeTrend({
		categories: unweightedCats,
		isWeightingOn: false,
		assignments: [
			assignment({ gradebook_id: 'a1', due_date: '2026-09-01', points_earned: 90 }),
			assignment({ gradebook_id: 'a2', due_date: '2026-09-05', points_earned: 0, is_excused: true }),
			assignment({ gradebook_id: 'a3', due_date: '2026-09-06', points_earned: 0, is_dropped: true }),
			assignment({ gradebook_id: 'a4', due_date: '2026-09-07', points_earned: 0, is_for_grading: false }),
			assignment({ gradebook_id: 'a5', due_date: '2026-09-10', points_earned: 100 })
		]
	});

	assert.equal(series.points.length, 3);
	assert.equal(series.points[0].percent, 90);
	// a3 is no longer statically skipped up front because calculateGrade evaluates drop rules dynamically.
	assert.equal(series.points[1].percent, 45);
	assert.equal(series.points[2].percent, 63.33);
});

test('buildGradeTrend respects weighted categories and uncertain flag', () => {
	const series = buildGradeTrend({
		categories: [
			{ id: 'hw', name: 'Homework', weight: 20 },
			{ id: 'tests', name: 'Tests', weight: 80 }
		],
		isWeightingOn: true,
		uncertain: true,
		assignments: [
			assignment({ gradebook_id: 'a1', category_id: 'hw', due_date: '2026-10-01', points_earned: 100 }),
			assignment({ gradebook_id: 'a2', category_id: 'tests', due_date: '2026-10-10', points_earned: 80 })
		]
	});

	assert.equal(series.uncertain, true);
	assert.equal(series.points.length, 2);
	assert.equal(series.points[0].percent, 100);
	assert.equal(series.points[1].percent, 84);
});

test('buildGradeTrend carries assignment names and explicit categories per date', () => {
	const series = buildGradeTrend({
		categories: unweightedCats,
		isWeightingOn: false,
		assignments: [
			assignment({ gradebook_id: 'a1', name: 'Quiz 1', category: 'Quizzes', due_date: '2026-09-01', points_earned: 8, points_possible: 10, max_score: 10 }),
			assignment({ gradebook_id: 'a2', name: 'Essay', due_date: '2026-09-05', points_earned: 10, points_possible: 10, max_score: 10 })
		]
	});
	assert.equal(series.points[0].assignments[0].name, 'Quiz 1');
	assert.equal(series.points[0].assignments[0].category, 'Quizzes');
	assert.equal(series.points[0].assignments[0].percent, 80);
	assert.equal(series.points[1].assignments[0].category, 'Homework');
	assert.ok(Math.abs((series.points[1].delta ?? 0) - 10) < 1e-6);
});

test('buildGradeTrend does not double-scale scaled assignments (points_possible != max_score)', () => {
	const series = buildGradeTrend({
		categories: unweightedCats,
		isWeightingOn: false,
		assignments: [
			assignment({ gradebook_id: '1', due_date: '2026-09-01', points_earned: 30, points_possible: 30, max_score: 20 }),
			assignment({ gradebook_id: '2', due_date: '2026-09-05', points_earned: 27, points_possible: 30, max_score: 20 })
		]
	});

	assert.equal(series.points.length, 2);
	assert.equal(series.points[0].percent, 100);
	assert.equal(series.points[1].percent, 95);
	assert.equal(series.points[0].assignments[0].percent, 100);
});

test('buildGradeTrend handles Percentage score type without crushing points_earned', () => {
	const series = buildGradeTrend({
		categories: unweightedCats,
		isWeightingOn: false,
		assignments: [
			assignment({ gradebook_id: '1', due_date: '2026-09-01', points_earned: 4.8, points_possible: 5, max_score: 100 }),
			assignment({ gradebook_id: '2', due_date: '2026-09-05', points_earned: 5, points_possible: 5, max_score: 100 })
		]
	});

	assert.equal(series.points.length, 2);
	assert.equal(series.points[0].percent, 96);
	assert.equal(series.points[1].percent, 98);
	assert.equal(series.points[0].assignments[0].percent, 96);
});

test('buildGradeTrend counts extra credit using weight without inflating denominator', () => {
	const series = buildGradeTrend({
		categories: unweightedCats,
		isWeightingOn: false,
		assignments: [
			assignment({ gradebook_id: '1', due_date: '2026-09-01', points_earned: 9, points_possible: 10, max_score: 10 }),
			assignment({
				gradebook_id: '2',
				due_date: '2026-09-05',
				points_earned: 1,
				points_possible: 0,
				max_score: 0,
				is_extra_credit: true,
				weight: 1
			})
		]
	});

	assert.equal(series.points.length, 2);
	assert.equal(series.points[0].percent, 90);
	assert.equal(series.points[1].percent, 100);
});

test('buildGradeTrend keeps undeclared/orphan categories at weight 0 in weighted mode', () => {
	const series = buildGradeTrend({
		categories: [
			{ id: 'assessments', name: 'Assessments', weight: 65 },
			{ id: 'hw', name: 'Homework', weight: 35 }
		],
		isWeightingOn: true,
		assignments: [
			assignment({ gradebook_id: '1', category_id: 'assessments', due_date: '2026-09-01', points_earned: 100, points_possible: 100 }),
			assignment({ gradebook_id: '2', category_id: 'orphan-cat', due_date: '2026-09-05', points_earned: 0, points_possible: 100 })
		]
	});

	assert.equal(series.points.length, 2);
	assert.equal(series.points[0].percent, 100);
	assert.equal(series.points[1].percent, 100);
});

test('buildGradeTrend does not double-apply penalty_pct already in points_earned', () => {
	const series = buildGradeTrend({
		categories: unweightedCats,
		isWeightingOn: false,
		assignments: [
			assignment({ gradebook_id: '1', due_date: '2026-09-01', points_earned: 80, points_possible: 100, penalty_pct: 20 }),
			assignment({ gradebook_id: '2', due_date: '2026-09-05', points_earned: 100, points_possible: 100, penalty_pct: 0 })
		]
	});

	assert.equal(series.points.length, 2);
	assert.equal(series.points[0].percent, 80);
	assert.equal(series.points[1].percent, 90);
});

test('buildGradeTrend counts missing unscored assignments as 0 out of points_possible', () => {
	const series = buildGradeTrend({
		categories: unweightedCats,
		isWeightingOn: false,
		assignments: [
			assignment({ gradebook_id: '1', due_date: '2026-09-01', points_earned: 10, points_possible: 10, max_score: 10 }),
			assignment({
				gradebook_id: '2',
				due_date: '2026-09-05',
				points_earned: null,
				score: null,
				points_possible: 10,
				max_score: 10,
				is_missing: true
			})
		]
	});

	assert.equal(series.points.length, 2);
	assert.equal(series.points[0].percent, 100);
	assert.equal(series.points[1].percent, 50);
	assert.equal(series.points[1].assignments[0].scoreText, '0 / 10');
	assert.equal(series.points[1].assignments[0].percent, 0);
});

test('buildGradeTrend applies category drop_scores dynamically as dates progress', () => {
	const series = buildGradeTrend({
		categories: [{ id: 'hw', name: 'Homework', weight: 100, drop_scores: 1 }],
		isWeightingOn: false,
		assignments: [
			assignment({ gradebook_id: '1', due_date: '2026-09-01', points_earned: 100, points_possible: 100 }),
			assignment({ gradebook_id: '2', due_date: '2026-09-05', points_earned: 50, points_possible: 100 }),
			assignment({ gradebook_id: '3', due_date: '2026-09-10', points_earned: 80, points_possible: 100 })
		]
	});

	// Day 1: only 1 assignment -> dropped, points_possible = 0 -> no plottable point.
	// Day 2: [100, 50] -> drops 50 -> 100%.
	// Day 3: [100, 50, 80] -> drops 50 -> (100 + 80) / 200 = 90%.
	assert.equal(series.points.length, 2);
	assert.equal(series.points[0].date, '2026-09-05');
	assert.equal(series.points[0].percent, 100);
	assert.equal(series.points[1].date, '2026-09-10');
	assert.equal(series.points[1].percent, 90);
});

function calc(id: string, earned: number | null, possible: number, dueDate: string | null): CalcAssignment {
	return {
		id,
		name: id,
		categoryId: 'hw',
		pointsEarned: earned,
		pointsPossible: possible,
		isMissing: false,
		isExcused: false,
		isForGrading: true,
		isExtraCredit: false,
		weight: null,
		penaltyPct: null,
		dueDate
	};
}

const impactOptions = { isWeightingOn: false, roundingOn: true, roundingPlaces: 0 };
const hw = [{ id: 'hw', name: 'HW', weight: 100, dropScores: 0 }];

test('assignmentImpacts: change from the grade before each assignment, by due date', () => {
	const impacts = assignmentImpacts(
		hw,
		[calc('b', 5, 10, '2026-12-02'), calc('a', 10, 10, '2026-12-01'), calc('c', 10, 10, '2026-12-03')],
		impactOptions
	);
	assert.equal(impacts.has('a'), false);
	assert.ok(Math.abs((impacts.get('b') ?? 0) - (75 - 100)) < 1e-9);
	assert.ok(Math.abs((impacts.get('c') ?? 0) - (25 / 30 * 100 - 75)) < 1e-9);
});

test('assignmentImpacts: ungraded items are skipped and undated ones count as newest', () => {
	const impacts = assignmentImpacts(
		hw,
		[calc('added', 0, 10, null), calc('a', 10, 10, '2026-12-01'), calc('todo', null, 10, '2026-12-05')],
		impactOptions
	);
	assert.equal(impacts.has('todo'), false);
	assert.ok(Math.abs((impacts.get('added') ?? 0) - (50 - 100)) < 1e-9);
});

// ---- Date-proportional x-axis scaling (FIX-PLAN #60) ----

test('trendDatePositions scales proportionally by calendar date', () => {
	const pos = trendDatePositions(['2026-09-01', '2026-09-02', '2026-10-01']);
	assert.equal(pos.length, 3);
	assert.equal(pos[0], 0);
	assert.ok(Math.abs(pos[1] - 1 / 30) < 1e-9);
	assert.equal(pos[2], 1);
});

test('trendDatePositions handles edge cases without NaN', () => {
	assert.deepEqual(trendDatePositions([]), []);
	assert.deepEqual(trendDatePositions(['2026-09-01']), [0]);
	assert.deepEqual(trendDatePositions(['2026-09-01', '2026-09-01']), [0, 1]);
	// Unparseable dates fall back to even index spacing.
	assert.deepEqual(trendDatePositions(['bad', 'mid', 'end']), [0, 0.5, 1]);
});
