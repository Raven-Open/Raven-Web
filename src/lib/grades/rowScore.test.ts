import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowScoreDisplay, type RowScoreInput } from './rowScore.ts';

/** A real, unedited StudentVUE row; override per test. */
function row(over: Partial<RowScoreInput> = {}): RowScoreInput {
	return {
		hypoOn: false,
		edited: false,
		added: false,
		sv: { score: '', pointsEarned: 18, pointsPossible: 20, percent: 90 },
		status: 'counted',
		calc: { pointsEarned: 18, pointsPossible: 20, isMissing: false },
		result: { earned: 18, possible: 20 },
		...over
	};
}

/** A real Missing item with no score: the calculator counts it as 0 / 55. */
function missingRow(over: Partial<RowScoreInput> = {}): RowScoreInput {
	return row({
		sv: { score: '', pointsEarned: null, pointsPossible: 55, percent: null },
		calc: { pointsEarned: null, pointsPossible: 55, isMissing: true },
		result: { earned: 0, possible: 55 },
		...over
	});
}

test('real Missing row with no score, Hypothetical off: "— / 55", no percent, no missing style', () => {
	const d = rowScoreDisplay(missingRow());
	assert.deepEqual(d, { points: '— / 55', percent: null, missing: false });
});

test('real Missing row with no score, Hypothetical on: "0 / 55", 0%, missing style', () => {
	const d = rowScoreDisplay(missingRow({ hypoOn: true }));
	assert.deepEqual(d, { points: '0 / 55', percent: 0, missing: true });
});

test('real Missing row WITH a score is never turned into 0 outside Hypothetical mode', () => {
	const d = rowScoreDisplay(
		row({
			sv: { score: '', pointsEarned: 5, pointsPossible: 5, percent: 100 },
			calc: { pointsEarned: 5, pointsPossible: 5, isMissing: true },
			result: { earned: 5, possible: 5 }
		})
	);
	assert.deepEqual(d, { points: '5 / 5', percent: 100, missing: false });
});

test('real scored row, Hypothetical off: StudentVUE score text and percent win', () => {
	const d = rowScoreDisplay(
		row({ sv: { score: '', pointsEarned: 18, pointsPossible: 20, percent: 89.7 } })
	);
	assert.deepEqual(d, { points: '18 / 20', percent: 89.7, missing: false });
});

test('real scored row without a StudentVUE percent falls back to the calculator', () => {
	const d = rowScoreDisplay(
		row({ sv: { score: '', pointsEarned: 18, pointsPossible: 20, percent: null } })
	);
	assert.equal(d.points, '18 / 20');
	assert.equal(d.percent, 90);
});

test('real scored row, Hypothetical on: calculator points and percent agree', () => {
	const d = rowScoreDisplay(
		row({
			hypoOn: true,
			sv: { score: '', pointsEarned: 18, pointsPossible: 20, percent: 89.7 }
		})
	);
	assert.deepEqual(d, { points: '18 / 20', percent: 90, missing: false });
});

test('Hypothetical on: score and percent both use the calculator points (penalty included)', () => {
	const d = rowScoreDisplay(
		row({ hypoOn: true, result: { earned: 16, possible: 20 } })
	);
	assert.equal(d.points, '16 / 20');
	assert.equal(d.percent, 80);
});

test('edited row: calculator numbers even with Hypothetical off, no missing style when scored', () => {
	const d = rowScoreDisplay(
		row({
			hypoOn: true,
			edited: true,
			calc: { pointsEarned: 10, pointsPossible: 20, isMissing: false },
			result: { earned: 10, possible: 20 }
		})
	);
	assert.deepEqual(d, { points: '10 / 20', percent: 50, missing: false });
	const off = rowScoreDisplay(
		row({
			edited: true,
			calc: { pointsEarned: 10, pointsPossible: 20, isMissing: false },
			result: { earned: 10, possible: 20 }
		})
	);
	assert.deepEqual(off, d);
});

test('edited row marked missing shows 0 / possible with the missing style', () => {
	const d = rowScoreDisplay(
		missingRow({ hypoOn: true, edited: true, sv: { score: '', pointsEarned: 18, pointsPossible: 55, percent: 33 } })
	);
	assert.deepEqual(d, { points: '0 / 55', percent: 0, missing: true });
});

test('added row: no StudentVUE data, shows the calculator numbers', () => {
	const d = rowScoreDisplay(
		row({
			hypoOn: true,
			added: true,
			sv: null,
			calc: { pointsEarned: 8, pointsPossible: 10, isMissing: false },
			result: { earned: 8, possible: 10 }
		})
	);
	assert.deepEqual(d, { points: '8 / 10', percent: 80, missing: false });
});

test('added ungraded row shows "— / possible" and no percent', () => {
	const d = rowScoreDisplay(
		row({
			hypoOn: true,
			added: true,
			sv: null,
			status: 'ungraded',
			calc: { pointsEarned: null, pointsPossible: 10, isMissing: false },
			result: { earned: 0, possible: 0 }
		})
	);
	assert.deepEqual(d, { points: '— / 10', percent: null, missing: false });
});

test('excused row is not counted: StudentVUE text, no percent, in both modes', () => {
	const excused = row({
		sv: { score: 'Excused', pointsEarned: null, pointsPossible: 20, percent: null },
		status: 'excused',
		calc: { pointsEarned: null, pointsPossible: 20, isMissing: false },
		result: { earned: 0, possible: 0 }
	});
	const expected = { points: 'Excused', percent: null, missing: false };
	assert.deepEqual(rowScoreDisplay(excused), expected);
	assert.deepEqual(rowScoreDisplay({ ...excused, hypoOn: true }), expected);
});

test('Missing + Excused row never gets the missing style', () => {
	const d = rowScoreDisplay(
		missingRow({
			hypoOn: true,
			sv: { score: 'Excused', pointsEarned: null, pointsPossible: 55, percent: null },
			status: 'excused',
			result: { earned: 0, possible: 0 }
		})
	);
	assert.deepEqual(d, { points: 'Excused', percent: null, missing: false });
});

test('not-for-grading row: StudentVUE text, no computed percent, in Hypothetical mode', () => {
	const d = rowScoreDisplay(
		row({
			hypoOn: true,
			status: 'not-for-grading',
			sv: { score: '', pointsEarned: 7, pointsPossible: 10, percent: 70 },
			result: { earned: 0, possible: 0 }
		})
	);
	assert.equal(d.points, '7 / 10');
	assert.equal(d.percent, null);
	assert.equal(d.missing, false);
});

test('dropped row still shows its points and percent', () => {
	const d = rowScoreDisplay(row({ hypoOn: true, status: 'dropped', result: { earned: 12, possible: 20 } }));
	assert.deepEqual(d, { points: '12 / 20', percent: 60, missing: false });
});
