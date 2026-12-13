import test from 'node:test';
import assert from 'node:assert/strict';
import {
	formatCategoryWhy,
	formatChangedTodaySummary,
	formatGradeChangeLine,
	formatPercentDiff,
	formatPercentValue,
	formatRelativeTime,
	groupGradeChangesByCourse,
	recentGradeChanges
} from './helpers.ts';

const NOW = Date.parse('2026-12-13T18:00:00Z');

test('formatRelativeTime handles seconds, minutes, hours, and days', () => {
	assert.equal(formatRelativeTime(NOW - 10_000, NOW), 'just now');
	assert.equal(formatRelativeTime(NOW - 5 * 60_000, NOW), '5m ago');
	assert.equal(formatRelativeTime(NOW - 2 * 3_600_000, NOW), '2h ago');
	assert.equal(formatRelativeTime(NOW - 3 * 86_400_000, NOW), '3d ago');
	assert.equal(formatRelativeTime(null, NOW), '');
	assert.equal(formatRelativeTime('not-a-date', NOW), '');
});

test('formatPercentValue trims .0 and handles decimals and null', () => {
	assert.equal(formatPercentValue(91), '91%');
	assert.equal(formatPercentValue(88.5), '88.5%');
	assert.equal(formatPercentValue(null), null);
	assert.equal(formatPercentValue(undefined), null);
	assert.equal(formatPercentValue(Number.NaN), null);
});

test('formatPercentDiff omits missing or unchanged percents', () => {
	assert.equal(formatPercentDiff(91, 88), '91% → 88%');
	assert.equal(formatPercentDiff(91.0, 91.0), null);
	assert.equal(formatPercentDiff(null, 88), null);
	assert.equal(formatPercentDiff(91, null), null);
});

test('formatCategoryWhy formats name and weight cleanly', () => {
	assert.equal(formatCategoryWhy('Tests', 50), '(Tests 50%)');
	assert.equal(formatCategoryWhy('Homework', null), '(Homework)');
	assert.equal(formatCategoryWhy(null, 20), '(20%)');
	assert.equal(formatCategoryWhy(null, null), null);
});

test('formatGradeChangeLine keeps score and diff separate for GradeValue', () => {
	const formatted = formatGradeChangeLine(
		{
			class_name: 'Chem',
			assignment_name: 'Quiz 4',
			score_text: '18/20',
			category_name: 'Tests',
			category_weight: 50,
			old_percent: 91,
			new_percent: 88,
			created_at: new Date(NOW - 2 * 3_600_000).toISOString()
		},
		NOW
	);
	assert.deepEqual(formatted, {
		title: 'Quiz 4',
		score: '18/20',
		diff: '91% → 88%',
		why: '(Tests 50%)',
		time: '2h ago'
	});
});

test('formatChangedTodaySummary is strictly grade-free', () => {
	const summary = formatChangedTodaySummary(
		{
			class_name: 'Chem',
			created_at: new Date(NOW - 2 * 3_600_000).toISOString()
		},
		NOW
	);
	assert.equal(summary, 'New grade in Chem · 2h ago');
	assert.equal(summary.includes('%'), false);
	assert.equal(summary.includes('/'), false);
	assert.equal(summary.includes('→'), false);

	const plural = formatChangedTodaySummary(
		{
			class_name: 'Chem',
			created_at: new Date(NOW - 2 * 3_600_000).toISOString(),
			count: 3
		},
		NOW
	);
	assert.equal(plural, '3 new grades in Chem · 2h ago');
});

test('groupGradeChangesByCourse collapses multiple assignments per class using newest timestamp', () => {
	const older = new Date(NOW - 5 * 3_600_000).toISOString();
	const newer = new Date(NOW - 2 * 3_600_000).toISOString();
	const grouped = groupGradeChangesByCourse([
		{ course_id: 'c1', course_gu: 'CHEM', class_name: 'Chem', created_at: older },
		{ course_id: 'c1', course_gu: 'CHEM', class_name: 'Chem', created_at: newer },
		{ course_id: 'c2', course_gu: 'ALG', class_name: 'Algebra', created_at: older }
	]);
	assert.equal(grouped.length, 2);
	assert.equal(grouped[0].course_id, 'c1');
	assert.equal(grouped[0].count, 2);
	assert.equal(grouped[0].created_at, newer);
	assert.equal(grouped[1].course_id, 'c2');
	assert.equal(grouped[1].count, 1);
});

test('recentGradeChanges filters to items within 48 hours', () => {
	const recent = { id: '1', created_at: new Date(NOW - 47 * 3_600_000).toISOString() };
	const stale = { id: '2', created_at: new Date(NOW - 49 * 3_600_000).toISOString() };
	const missing = { id: '3', created_at: null };
	const result = recentGradeChanges([recent, stale, missing], NOW, 48);
	assert.deepEqual(
		result.map((r) => r.id),
		['1']
	);
});
