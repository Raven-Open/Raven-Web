import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	buildGradeTrend,
	normalizeTrendDate,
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

test('buildGradeTrend excludes excused, dropped, and not-for-grading assignments', () => {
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

	assert.equal(series.points.length, 2);
	assert.equal(series.points[0].percent, 90);
	assert.equal(series.points[1].percent, 95);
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
