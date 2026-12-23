import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	formatAssignmentPercent,
	formatAssignmentScore,
	formatScorePoints
} from './assignmentScore.ts';

test('shows points as "earned / possible" with trimmed decimals', () => {
	const r = formatAssignmentScore({ pointsEarned: 18, pointsPossible: 20 });
	assert.equal(r.points, '18 / 20');
	assert.equal(r.kind, 'points');
	assert.equal(r.hasScore, true);
	assert.equal(formatAssignmentScore({ pointsEarned: 4.5, pointsPossible: 5.25 }).points, '4.5 / 5.25');
	assert.equal(formatAssignmentScore({ pointsEarned: 0, pointsPossible: 10 }).points, '0 / 10');
	assert.equal(formatScorePoints(2.005 + 0.0001), '2.01');
});

test('a real earned score of 0 is a real score', () => {
	const r = formatAssignmentScore({ pointsEarned: 0, pointsPossible: 10, percent: null });
	assert.equal(r.hasScore, true);
	assert.equal(r.percent, 0);
	assert.equal(r.percentLabel, '0%');
	assert.equal(r.percentSource, 'computed');
});

test('StudentVUE percent wins over earned / possible', () => {
	// Extra credit or weights make StudentVUE's number differ from the plain ratio.
	const r = formatAssignmentScore({ pointsEarned: 18, pointsPossible: 20, percent: 95 });
	assert.equal(r.percent, 95);
	assert.equal(r.percentSource, 'studentvue');
	assert.equal(r.percentLabel, '95%');
});

test('StudentVUE percent of 0 is still StudentVUE\'s', () => {
	const r = formatAssignmentScore({ pointsEarned: 3, pointsPossible: 10, percent: 0 });
	assert.equal(r.percent, 0);
	assert.equal(r.percentSource, 'studentvue');
});

test('computes the percent only when StudentVUE sent none', () => {
	const r = formatAssignmentScore({ pointsEarned: 18, pointsPossible: 20, percent: null });
	assert.equal(r.percent, 90);
	assert.equal(r.percentSource, 'computed');
	assert.equal(r.percentLabel, '90%');
	assert.equal(formatAssignmentScore({ pointsEarned: 18, pointsPossible: 20 }).percent, 90);
});

test('no computed percent without a positive total', () => {
	assert.equal(formatAssignmentScore({ pointsEarned: 5, pointsPossible: 0 }).percent, null);
	assert.equal(formatAssignmentScore({ pointsEarned: 5 }).percent, null);
	assert.equal(formatAssignmentScore({ pointsEarned: 5 }).percentLabel, '');
});

test('a calculator percent replaces earned / possible only when StudentVUE sent none', () => {
	const calc = formatAssignmentScore({ pointsEarned: 18, pointsPossible: 20 }, { computedPercent: 92 });
	assert.equal(calc.percent, 92);
	assert.equal(calc.percentSource, 'computed');
	const sv = formatAssignmentScore({ pointsEarned: 18, pointsPossible: 20, percent: 95 }, { computedPercent: 92 });
	assert.equal(sv.percent, 95);
	// null means "the calculator shows none" (excused, ungraded): no fallback to the ratio.
	const none = formatAssignmentScore({ pointsEarned: 18, pointsPossible: 20 }, { computedPercent: null });
	assert.equal(none.percent, null);
	assert.equal(none.percentSource, null);
});

test('Missing with no score: "— / 55" and no percent, even when the calculator says 0', () => {
	const r = formatAssignmentScore({ pointsEarned: null, pointsPossible: 55, percent: null, score: null });
	assert.equal(r.points, '— / 55');
	assert.equal(r.kind, 'none');
	assert.equal(r.hasScore, false);
	assert.equal(r.percent, null);
	assert.equal(r.percentLabel, '');
	const withCalc = formatAssignmentScore({ pointsEarned: null, pointsPossible: 55 }, { computedPercent: 0 });
	assert.equal(withCalc.points, '— / 55');
	assert.equal(withCalc.percent, null);
	assert.equal(formatAssignmentScore({ pointsEarned: null, pointsPossible: 55, score: '  ' }).points, '— / 55');
});

test('Missing with a real score shows that score and its percent (the flag is not an input)', () => {
	const r = formatAssignmentScore({ pointsEarned: 5, pointsPossible: 5, percent: null });
	assert.equal(r.points, '5 / 5');
	assert.equal(r.percent, 100);
	const sv = formatAssignmentScore({ pointsEarned: 5, pointsPossible: 5, percent: 100, score: '5 / 5' });
	assert.equal(sv.points, '5 / 5');
	assert.equal(sv.percentLabel, '100%');
});

test("StudentVUE's score text is shown when there are no points", () => {
	const r = formatAssignmentScore({ score: ' NT ', pointsEarned: null, pointsPossible: 20 });
	assert.equal(r.points, 'NT');
	assert.equal(r.kind, 'text');
	assert.equal(r.hasScore, true);
	assert.equal(r.percent, null);
	assert.equal(formatAssignmentScore({ score: '4 out of 4' }).points, '4 out of 4');
});

test('points win over score text when both are present', () => {
	assert.equal(formatAssignmentScore({ score: '18 / 20', pointsEarned: 18, pointsPossible: 20 }).points, '18 / 20');
});

test('earned without a total', () => {
	const r = formatAssignmentScore({ pointsEarned: 5 });
	assert.equal(r.points, '5');
	assert.equal(r.kind, 'earned-only');
	assert.equal(r.hasScore, true);
});

test('nothing known', () => {
	const r = formatAssignmentScore({});
	assert.equal(r.points, 'Not graded');
	assert.equal(r.hasScore, false);
	assert.equal(r.percent, null);
	assert.equal(formatAssignmentScore({ pointsEarned: null, pointsPossible: null, score: null }).points, 'Not graded');
});

test('a percent without any score still shows (StudentVUE sent it)', () => {
	const r = formatAssignmentScore({ percent: 87.25 });
	assert.equal(r.points, 'Not graded');
	assert.equal(r.hasScore, false);
	assert.equal(r.percentLabel, '87.3%');
});

test('non-finite numbers count as absent', () => {
	const r = formatAssignmentScore({ pointsEarned: Number.NaN, pointsPossible: 20, percent: Number.NaN });
	assert.equal(r.points, '— / 20');
	assert.equal(r.percent, null);
});

test('percent rounds to one place by default, on every surface', () => {
	assert.equal(formatAssignmentScore({ percent: 88.888 }).percentLabel, '88.9%');
	assert.equal(formatAssignmentScore({ percent: 90 }).percentLabel, '90%');
	assert.equal(formatAssignmentScore({ percent: 90.04 }).percentLabel, '90%');
	assert.equal(formatAssignmentScore({ pointsEarned: 2, pointsPossible: 3 }).percentLabel, '66.7%');
	assert.equal(formatAssignmentPercent(87.25), '87.3%');
});

test('places can be overridden', () => {
	assert.equal(formatAssignmentScore({ percent: 88.888 }, { places: 2 }).percentLabel, '88.89%');
	assert.equal(formatAssignmentScore({ percent: 88.888 }, { places: 0 }).percentLabel, '89%');
	assert.equal(formatAssignmentPercent(66.666, 3), '66.666%');
});
