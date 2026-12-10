import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	applyHypothetical,
	calculateClassGrade,
	calculateGrade,
	jsRoundPlaces,
	jsTruncatePlaces,
	letterGrade,
	roundTo,
	toCalcAssignment,
	type CalcAssignment,
	type CalcCategory,
	type CalcOptions,
	type ClassGradeInput,
	type VectorAssignmentStatus
} from './calcs.ts';
import type { SvAssignment } from '../api/studentvue.ts';

// Ten places leaves percents effectively unrounded, so the assertions below can use
// exact fractions; the shared engine rounds like Synergy.
const WEIGHTED: CalcOptions = { isWeightingOn: true, roundingOn: true, roundingPlaces: 10 };
const UNWEIGHTED: CalcOptions = { isWeightingOn: false, roundingOn: true, roundingPlaces: 10 };

function cat(id: string, weight: number, dropScores = 0): CalcCategory {
	return { id, name: id.toUpperCase(), weight, dropScores };
}

function asg(
	id: string,
	categoryId: string | null,
	earned: number | null,
	possible: number | null,
	extra: Partial<CalcAssignment> = {}
): CalcAssignment {
	return {
		id,
		name: id,
		categoryId,
		pointsEarned: earned,
		pointsPossible: possible,
		isMissing: false,
		isExcused: false,
		isForGrading: true,
		isExtraCredit: false,
		weight: null,
		penaltyPct: null,
		...extra
	};
}

function close(actual: number | null, expected: number, eps = 1e-9) {
	assert.ok(actual !== null, 'expected a number, got null');
	assert.ok(Math.abs(actual - expected) < eps, `expected ${expected}, got ${actual}`);
}

function closeOpt(actual: number | null, expected: number | null, label: string, eps = 1e-9) {
	if (expected === null) {
		assert.equal(actual, null, `${label}: expected null, got ${actual}`);
	} else {
		assert.ok(actual !== null, `${label}: expected ${expected}, got null`);
		assert.ok(Math.abs(actual - expected) < eps, `${label}: expected ${expected}, got ${actual}`);
	}
}

interface VectorFile {
	vectors: {
		name: string;
		input: ClassGradeInput;
		expected: {
			percentage?: number | null;
			mark?: string | null;
			points_earned?: number;
			points_possible?: number;
			total_weight?: number;
			categories?: Record<string, number | null>;
			normalized_weights?: Record<string, number | null>;
			missing_counts?: Record<string, number>;
			statuses?: Record<string, VectorAssignmentStatus>;
		};
	}[];
}

test('shared Synergy gb-calcs vectors: all 17 match', () => {
	const raw = readFileSync(
		new URL('./calcs_vectors.json', import.meta.url),
		'utf8'
	);
	const doc = JSON.parse(raw) as VectorFile;
	assert.equal(doc.vectors.length, 17);

	for (const v of doc.vectors) {
		const got = calculateClassGrade(v.input);
		const e = v.expected;
		if ('percentage' in e) {
			closeOpt(got.percentage, e.percentage ?? null, `${v.name}: percentage`);
		}
		if ('mark' in e) {
			assert.equal(got.mark, e.mark ?? null, `${v.name}: mark`);
		}
		if (e.points_earned !== undefined) {
			closeOpt(got.points_earned, e.points_earned, `${v.name}: points_earned`);
		}
		if (e.points_possible !== undefined) {
			closeOpt(got.points_possible, e.points_possible, `${v.name}: points_possible`);
		}
		if (e.total_weight !== undefined) {
			closeOpt(got.total_weight, e.total_weight, `${v.name}: total_weight`);
		}
		const catById = (idStr: string) => {
			const id = Number(idStr);
			const found = got.categories.find((c) => c.id === id);
			assert.ok(found, `${v.name}: missing category ${id}`);
			return found;
		};
		for (const [id, want] of Object.entries(e.categories ?? {})) {
			closeOpt(catById(id).percentage, want, `${v.name}: category ${id} percentage`);
		}
		for (const [id, want] of Object.entries(e.normalized_weights ?? {})) {
			closeOpt(catById(id).normalized_weight, want, `${v.name}: category ${id} weight`);
		}
		for (const [id, want] of Object.entries(e.missing_counts ?? {})) {
			assert.equal(catById(id).missing_count, want, `${v.name}: category ${id} missing`);
		}
		for (const [idStr, want] of Object.entries(e.statuses ?? {})) {
			const id = Number(idStr);
			const asgRow = got.assignments.find((a) => a.id === id);
			assert.ok(asgRow, `${v.name}: missing assignment ${id}`);
			assert.equal(asgRow.status, want, `${v.name}: assignment ${id} status`);
		}
	}
});

test('weighted: category percents combine by weight', () => {
	const cats = [cat('hw', 40), cat('tests', 60)];
	const list = [asg('h1', 'hw', 9, 10), asg('h2', 'hw', 10, 10), asg('t1', 'tests', 80, 100)];
	const r = calculateGrade(cats, list, WEIGHTED);
	// HW 95%, tests 80% -> 0.4*95 + 0.6*80 = 86
	close(r.percent, 86);
	close(r.categories[0].percent, 95);
	assert.equal(r.letter, 'B');
});

test('weighted: empty categories are normalized out instead of counting as 0', () => {
	const cats = [cat('hw', 30), cat('tests', 50), cat('final', 20)];
	const list = [asg('h1', 'hw', 8, 10), asg('t1', 'tests', 90, 100), asg('f1', 'final', null, 100)];
	const r = calculateGrade(cats, list, WEIGHTED);
	// final is ungraded: (30*80 + 50*90) / 80 = 86.25
	close(r.percent, 86.25);
	assert.equal(r.categories[2].percent, null);
	assert.equal(r.assignments['f1'].status, 'ungraded');
});

test('weighted: no graded categories gives null', () => {
	const r = calculateGrade([cat('hw', 100)], [asg('h1', 'hw', null, 10)], WEIGHTED);
	assert.equal(r.percent, null);
	assert.equal(r.letter, null);
});

test('weighted: uncategorized assignments have weight 0 and do not alter weighted grade', () => {
	const cats = [cat('hw', 100)];
	const list = [asg('h1', 'hw', 10, 10), asg('x', null, 0, 10)];
	close(calculateGrade(cats, list, WEIGHTED).percent, 100);
	const flat = calculateGrade(cats, list, UNWEIGHTED);
	close(flat.percent, 50);
	assert.equal(flat.categories.at(-1)?.name, 'Uncategorized');
});

test('unweighted: total points over total points, weights ignored', () => {
	const cats = [cat('hw', 10), cat('tests', 90)];
	const list = [asg('h1', 'hw', 10, 10), asg('t1', 'tests', 50, 100)];
	close(calculateGrade(cats, list, UNWEIGHTED).percent, (60 / 110) * 100);
});

test('drop lowest: drops the N lowest percents, never extra credit', () => {
	const cats = [cat('q', 100, 1)];
	const list = [
		asg('a', 'q', 5, 10),
		asg('b', 'q', 9, 10),
		asg('c', 'q', 10, 10),
		asg('ec', 'q', 1, 0, { weight: 2, isExtraCredit: true })
	];
	const r = calculateGrade(cats, list, UNWEIGHTED);
	assert.deepEqual(r.categories[0].droppedIds, ['a']);
	assert.equal(r.assignments['a'].status, 'dropped');
	assert.equal(r.assignments['ec'].status, 'counted');
	close(r.percent, (20 / 20) * 100); // 9 + 10 + 1 = 20 / 20
});

test('drop lowest: tie-breaker drops larger points possible, then earlier due date', () => {
	const cats = [cat('q', 100, 1)];
	const list = [
		asg('a', 'q', 5, 10, { dueDate: '2026-09-02' }),
		asg('b', 'q', 10, 20, { dueDate: '2026-09-03' }),
		asg('c', 'q', 10, 10, { dueDate: '2026-09-01' })
	];
	const r = calculateGrade(cats, list, UNWEIGHTED);
	assert.deepEqual(r.categories[0].droppedIds, ['b']);
	close(r.percent, 75);
});

test('drop lowest: excused, ungraded and not-for-grading are never dropped', () => {
	const cats = [cat('q', 100, 1)];
	const list = [
		asg('a', 'q', 2, 10),
		asg('b', 'q', 9, 10),
		asg('ex', 'q', 0, 10, { isExcused: true }),
		asg('ng', 'q', 0, 10, { isForGrading: false }),
		asg('un', 'q', null, 10)
	];
	const r = calculateGrade(cats, list, UNWEIGHTED);
	assert.deepEqual(r.categories[0].droppedIds, ['a']);
	assert.equal(r.assignments['ex'].status, 'excused');
	assert.equal(r.assignments['ng'].status, 'not-for-grading');
	assert.equal(r.assignments['un'].status, 'ungraded');
	close(r.percent, 90);
});

test('excused and not-for-grading are excluded from the grade', () => {
	const cats = [cat('hw', 100)];
	const list = [
		asg('a', 'hw', 10, 10),
		asg('ex', 'hw', 0, 10, { isExcused: true }),
		asg('ng', 'hw', 0, 10, { isForGrading: false })
	];
	close(calculateGrade(cats, list, UNWEIGHTED).percent, 100);
});

test('missing unscored counts as 0 of the possible points', () => {
	const cats = [cat('hw', 100)];
	const list = [asg('a', 'hw', 10, 10), asg('m', 'hw', null, 10, { isMissing: true })];
	const r = calculateGrade(cats, list, UNWEIGHTED);
	close(r.percent, 50);
	assert.equal(r.assignments['m'].status, 'counted');
});

test('extra credit adds to the numerator only and extra-credit-only category follows Synergy quirk', () => {
	const cats = [cat('hw', 50), cat('bonus', 50)];
	const list = [
		asg('a', 'hw', 8, 10),
		asg('ec', 'bonus', 2, 0, { weight: 2, isExtraCredit: true })
	];
	const r = calculateGrade(cats, list, WEIGHTED);
	close(r.percent, 140); // (40 + 100) / 100 * 100
	assert.equal(r.possible, 10);
	assert.equal(r.categories[1].percent, null);

	const onlyEc = calculateGrade(
		[cat('hw', 100)],
		[asg('ec', 'hw', 5, 0, { weight: 5, isExtraCredit: true })],
		UNWEIGHTED
	);
	assert.equal(onlyEc.percent, null);
});

test('normal assignment weight is not a multiplier; penalty reduces earned points', () => {
	const cats = [cat('hw', 100)];
	const list = [
		asg('a', 'hw', 10, 10, { weight: 10 }),
		asg('b', 'hw', 10, 10, { penaltyPct: 20 })
	];
	const r = calculateGrade(cats, list, UNWEIGHTED);
	// a: 10/10, b: 8/10 -> 18/20 = 90%
	close(r.percent, 90);
	close(r.assignments['b'].earned, 8);
	close(r.assignments['a'].possible, 10);
});

test('rounding: matches JS toFixed when on and truncates when off', () => {
	const cats = [cat('hw', 100)];
	const list = [asg('a', 'hw', 2, 3)];
	close(
		calculateGrade(cats, list, { isWeightingOn: false, roundingOn: true, roundingPlaces: 2 }).percent,
		66.67
	);
	close(
		calculateGrade(cats, list, { isWeightingOn: false, roundingOn: false, roundingPlaces: 2 }).percent,
		66.66
	);
	assert.equal(roundTo(1.005, 2), 1);
	assert.equal(jsRoundPlaces(2.5, 0), 3);
	assert.equal(jsTruncatePlaces(66.669, 2), 66.66);
});

test('the UI calculator is the shared engine: one assignment is worth the points typed', () => {
	const cats = [cat('hw', 60), cat('ex', 40)];
	const list = [
		asg('1', 'hw', 9, 10),
		asg('2', 'hw', 7, 10),
		asg('3', 'ex', 30, 40),
		asg('4', 'ex', 5, 5, { isExtraCredit: true, weight: 5 })
	];
	const ui = calculateGrade(cats, list, { isWeightingOn: true, roundingOn: true, roundingPlaces: 2 });
	const engine = calculateClassGrade({
		is_weighting_on: true,
		percentage_rounding_on: true,
		percentage_rounding_places: 2,
		categories: [
			{ id: 1, name: 'HW', weight: 60 },
			{ id: 2, name: 'EX', weight: 40 }
		],
		assignments: [
			{ id: 1, category_id: 1, score: '9', score_type_id: 2, max_value: 10, points_possible: 10 },
			{ id: 2, category_id: 1, score: '7', score_type_id: 2, max_value: 10, points_possible: 10 },
			{ id: 3, category_id: 2, score: '30', score_type_id: 2, max_value: 40, points_possible: 40 },
			{
				id: 4,
				category_id: 2,
				score: '5',
				score_type_id: 2,
				max_value: 5,
				points_possible: 5,
				weight: 5,
				is_extra_credit: true
			}
		]
	});
	assert.equal(ui.percent, engine.percentage);
	assert.equal(ui.earned, engine.points_earned);
	assert.equal(ui.possible, engine.points_possible);
});

test('the letter comes from the class mark scale, with the A-F table only as a fallback', () => {
	const cats = [cat('hw', 100)];
	const list = [asg('a', 'hw', 85, 100)];
	const scale = {
		max: 100,
		ranges: [
			{ score: 'Pass', low_score: 60, high_score: 100 },
			{ score: 'Fail', low_score: 0, high_score: 59.99 }
		]
	};
	const withScale = calculateGrade(cats, list, { ...UNWEIGHTED, markScale: scale });
	assert.equal(withScale.letter, 'Pass');
	assert.equal(calculateGrade(cats, list, UNWEIGHTED).letter, 'B');
	assert.equal(
		calculateGrade(cats, list, { ...UNWEIGHTED, markScale: { max: 100, ranges: [] } }).letter,
		'B'
	);
});

test('letter grades follow the standard scale', () => {
	const cases: [number, string][] = [
		[100, 'A'], [93, 'A'], [92.99, 'A-'], [90, 'A-'], [89.9, 'B+'], [87, 'B+'], [83, 'B'],
		[80, 'B-'], [77, 'C+'], [73, 'C'], [70, 'C-'], [67, 'D+'], [63, 'D'], [60, 'D-'], [59.99, 'F'], [0, 'F']
	];
	for (const [pct, letter] of cases) assert.equal(letterGrade(pct), letter, `${pct}`);
	assert.equal(letterGrade(null), null);
});

test('hypothetical: editing a score changes the grade and does not mutate the input', () => {
	const cats = [cat('hw', 100)];
	const base = [asg('a', 'hw', 5, 10), asg('b', 'hw', 10, 10)];
	const snapshot = JSON.stringify(base);
	const real = calculateGrade(cats, base, UNWEIGHTED);
	const hypo = calculateGrade(cats, applyHypothetical(base, { a: { earned: 10 } }, []), UNWEIGHTED);
	close(real.percent, 75);
	close(hypo.percent, 100);
	assert.equal(JSON.stringify(base), snapshot);
});

test('hypothetical: a typed score replaces missing and the late penalty', () => {
	const cats = [cat('hw', 100)];
	const base = [
		asg('m', 'hw', null, 10, { isMissing: true }),
		asg('l', 'hw', 10, 10, { penaltyPct: 50 })
	];
	close(calculateGrade(cats, base, UNWEIGHTED).percent, 25);
	const hypo = applyHypothetical(base, { m: { earned: 10 }, l: { earned: 10 } }, []);
	close(calculateGrade(cats, hypo, UNWEIGHTED).percent, 100);
});

test('hypothetical: toggling excused and missing', () => {
	const cats = [cat('hw', 100)];
	const base = [asg('a', 'hw', 10, 10), asg('b', 'hw', 0, 10)];
	close(calculateGrade(cats, base, UNWEIGHTED).percent, 50);
	const excused = applyHypothetical(base, { b: { excused: true } }, []);
	close(calculateGrade(cats, excused, UNWEIGHTED).percent, 100);
	const missing = applyHypothetical(base, { a: { missing: true } }, []);
	close(calculateGrade(cats, missing, UNWEIGHTED).percent, 0);
	const undone = applyHypothetical(base, {}, []);
	close(calculateGrade(cats, undone, UNWEIGHTED).percent, 50);
});

test('hypothetical: editing possible points', () => {
	const cats = [cat('hw', 100)];
	const base = [asg('a', 'hw', 5, 10)];
	const hypo = applyHypothetical(base, { a: { possible: 5 } }, []);
	close(calculateGrade(cats, hypo, UNWEIGHTED).percent, 100);
});

test('hypothetical: added assignments, including extra credit, and a drop that shifts', () => {
	const cats = [cat('tests', 70, 1), cat('hw', 30)];
	const base = [asg('t1', 'tests', 60, 100), asg('t2', 'tests', 90, 100), asg('h1', 'hw', 9, 10)];
	const real = calculateGrade(cats, base, WEIGHTED);
	// tests drops t1 -> 90; hw 90 -> 90
	close(real.percent, 90);
	const hypo = calculateGrade(
		cats,
		applyHypothetical(base, {}, [
			{ id: 'new1', name: 'Final', categoryId: 'tests', earned: 40, possible: 100, isExtraCredit: false },
			{ id: 'new2', name: 'Bonus', categoryId: 'hw', earned: 1, possible: 1, isExtraCredit: true }
		]),
		WEIGHTED
	);
	// tests: drops new1 (40%) -> still t1 + t2 = 150/200 = 75; hw: 10/10 = 100 -> 0.7*75 + 0.3*100 = 82.5
	assert.deepEqual(hypo.categories[0].droppedIds, ['new1']);
	close(hypo.categories[0].percent, 75);
	close(hypo.categories[1].percent, 100);
	close(hypo.percent, 82.5);
});

test('toCalcAssignment maps the StudentVUE shape without double-applying penalty', () => {
	const sv: SvAssignment = {
		gradebook_id: 'g1',
		name: 'Quiz',
		category: 'Quizzes',
		category_id: 'c1',
		due_date: '2026-09-10',
		assigned_date: null,
		score: '10',
		points_earned: 9,
		points_possible: 10,
		max_score: 10,
		percent: 90,
		is_missing: false,
		is_late: true,
		is_excused: false,
		is_dropped: true,
		is_for_grading: true,
		is_extra_credit: false,
		score_type: 'Raw Score',
		weight: 10,
		penalty_pct: 10,
		notes: null,
		google_assignment_url: null
	};
	const a = toCalcAssignment(sv);
	assert.equal(a.id, 'g1');
	assert.equal(a.categoryId, 'c1');
	assert.equal(a.pointsEarned, 9);
	assert.equal(a.weight, 10);
	assert.equal(a.penaltyPct, null);
	assert.equal(a.dueDate, '2026-09-10');
});
