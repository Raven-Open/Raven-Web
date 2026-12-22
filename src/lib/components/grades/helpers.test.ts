import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	canTryTarget,
	crossedLetterBoundary,
	deltaText,
	dropRuleText,
	formatImpactDelta,
	formatPenaltyPercent,
	gradeText,
	mergeEdit,
	mismatchNotice,
	officialDisplay,
	officialPercentOf,
	parseScoreInput,
	parseTargetInput,
	removeAddition,
	removeEdit,
	resetWhatIf,
	resolveLetterScale,
	restoreAddition,
	scoreInputText,
	shouldShowRowToggles,
	splitGradePrecision,
	targetLetterChips,
	targetMessage,
	whatIfLabel,
	withEdit
} from './helpers.ts';
import {
	evaluateWhatIf,
	solveTargetScore,
	type CalcAssignment,
	type CalcCategory,
	type GradeCheck,
	type HypotheticalAddition,
	type MarkScale,
	type TargetScoreResult
} from '../../grades/calcs.ts';

// Synthetic, PII-free fixtures.
const cats: CalcCategory[] = [{ id: 'T', name: 'Tests', weight: 100, dropScores: 0 }];

function asg(id: string, earned: number | null, possible: number | null, extra: Partial<CalcAssignment> = {}): CalcAssignment {
	return {
		id,
		name: `Test ${id}`,
		categoryId: 'T',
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

const options = { isWeightingOn: false, roundingOn: true, roundingPlaces: 2 };

function check(partial: Partial<GradeCheck>): GradeCheck {
	return { officialPercent: 88, calculatedPercent: 88, mismatch: false, mismatchDelta: 0, ...partial };
}

function result(partial: Partial<TargetScoreResult>): TargetScoreResult {
	return { status: 'needed', requiredPoints: null, requiredPercent: null, maxPoints: 100, ...partial };
}

// ---- Official grade (UX1 M1) ----

test('officialPercentOf never falls back to percent', () => {
	assert.equal(officialPercentOf({ mark: 'B+', percent: 88.4, official_percent: 88.4 }), 88.4);
	assert.equal(officialPercentOf({ mark: 'B+', percent: 88.4, official_percent: null }), null);
	// Older server or cached blob: unknown, read as null (can't check), not as `percent`.
	assert.equal(officialPercentOf({ mark: 'B+', percent: 88.4 }), null);
	assert.equal(officialPercentOf({ mark: null, percent: 1, official_percent: Number.NaN }), null);
});

test('officialDisplay hides Raven fallback percent when StudentVUE sent none', () => {
	assert.deepEqual(officialDisplay({ mark: 'B+', percent: 88.4, official_percent: 88.4 }), { percent: 88.4, mark: 'B+' });
	assert.deepEqual(officialDisplay({ mark: 'B+', percent: 87.9, official_percent: null }), { percent: null, mark: 'B+' });
	// Field absent: `percent` is the portal's own number (older server).
	assert.deepEqual(officialDisplay({ mark: ' ', percent: 91 }), { percent: 91, mark: null });
});

test('gradeText and deltaText expand to 3 decimals in hypothetical mode', () => {
	assert.equal(gradeText(91.90476, 'A-', 3), '91.905% A-');
	assert.equal(gradeText(90, 'A-', 3), '90% A-');
	assert.equal(deltaText(0.8764, 3), '+0.876%');
	assert.equal(deltaText(-0.0042, 3), '−0.004%');
});

test('splitGradePrecision separates animatable extra decimals for hypothetical mode', () => {
	// Integer official grade expands ".412"
	assert.deepEqual(splitGradePrecision(90, 90.4123, 'A-', 'A-', false), {
		head: '90',
		extra: '.412',
		suffix: '% A-',
		expanded: false,
		text: '90% A-'
	});
	assert.deepEqual(splitGradePrecision(90, 90.4123, 'A-', 'A-', true), {
		head: '90',
		extra: '.412',
		suffix: '% A-',
		expanded: true,
		text: '90.412% A-'
	});
	// 1-decimal official grade expands only the extra 2 digits ("38")
	assert.deepEqual(splitGradePrecision(91.5, 91.5382, 'A-', 'A-', false), {
		head: '91.5',
		extra: '38',
		suffix: '% A-',
		expanded: false,
		text: '91.5% A-'
	});
	assert.deepEqual(splitGradePrecision(91.5, 91.5382, 'A-', 'A-', true), {
		head: '91.5',
		extra: '38',
		suffix: '% A-',
		expanded: true,
		text: '91.538% A-'
	});
	// Rounded-up official integer (92 from 91.905) swaps head cleanly while expanding ".905"
	assert.deepEqual(splitGradePrecision(92, 91.90476, 'A-', 'A-', false), {
		head: '92',
		extra: '.905',
		suffix: '% A-',
		expanded: false,
		text: '92% A-'
	});
	assert.deepEqual(splitGradePrecision(92, 91.90476, 'A-', 'A-', true), {
		head: '91',
		extra: '.905',
		suffix: '% A-',
		expanded: true,
		text: '91.905% A-'
	});
	// Exact integer still expands to 3 decimals in hypothetical mode
	assert.deepEqual(splitGradePrecision(90, 90, 'A-', 'A-', true), {
		head: '90',
		extra: '.000',
		suffix: '% A-',
		expanded: true,
		text: '90.000% A-'
	});
	// Missing percent falls back to mark or em-dash
	assert.deepEqual(splitGradePrecision(null, null, 'A-', 'A-', false), {
		head: 'A-',
		extra: '',
		suffix: '',
		expanded: false,
		text: 'A-'
	});
});

test('gradeText and deltaText', () => {
	assert.equal(gradeText(88.4, 'B+'), '88.4% B+');
	assert.equal(gradeText(90.25, null), '90.3%');
	assert.equal(gradeText(null, 'A-'), 'A-');
	assert.equal(gradeText(null, null), '—');
	assert.equal(deltaText(1.8), '+1.8%');
	assert.equal(deltaText(-0.5), '−0.5%');
	assert.equal(deltaText(0), '0%');
	assert.equal(deltaText(null), null);
});

// ---- Mismatch / uncertain banner copy (#1) ----

test('mismatchNotice copy', () => {
	assert.equal(mismatchNotice(check({}), false), null);
	assert.equal(mismatchNotice(null, true), null);
	assert.equal(
		mismatchNotice(check({ mismatch: true, officialPercent: 88, calculatedPercent: 86 }), true),
		'StudentVUE’s calculation differs from Raven’s for this class. What-if estimates may be off.'
	);
	assert.equal(
		mismatchNotice(check({ mismatch: true, officialPercent: null, calculatedPercent: 86 }), true),
		'Raven can’t check its math against StudentVUE for this class. What-if estimates may be off.'
	);
	assert.match(
		mismatchNotice(check({ mismatch: true, officialPercent: 88, calculatedPercent: null }), true) ?? '',
		/can’t calculate/
	);
	assert.equal(whatIfLabel(true), 'Estimate');
	assert.equal(whatIfLabel(false), 'What-if');
});

test('a missing official percent makes what-if uncertain and the solver refuse', () => {
	const assignments = [asg('1', 18, 20), asg('2', null, 100)];
	const w = evaluateWhatIf({ categories: cats, assignments, edits: {}, additions: [], options, officialPercent: null });
	assert.equal(w.uncertain, true);
	const solved = solveTargetScore({
		categories: cats,
		assignments,
		options,
		check: w.check,
		target: { assignmentId: '2' },
		targetPercent: 90
	});
	assert.equal(solved.status, 'uncertain');
	assert.equal(solved.requiredPoints, null);
});

test('matching official percent is certain', () => {
	const assignments = [asg('1', 18, 20)];
	const w = evaluateWhatIf({ categories: cats, assignments, edits: {}, additions: [], options, officialPercent: 90 });
	assert.equal(w.uncertain, false);
	assert.equal(mismatchNotice(w.check, w.uncertain), null);
});

// ---- Letter-boundary crossing (#27) ----

test('crossedLetterBoundary', () => {
	assert.equal(crossedLetterBoundary('B+', 'A-'), true);
	assert.equal(crossedLetterBoundary('A-', 'B+'), true);
	assert.equal(crossedLetterBoundary('B+', 'B+'), false);
	assert.equal(crossedLetterBoundary(null, 'A-'), false);
	assert.equal(crossedLetterBoundary('A-', null), false);
	assert.equal(crossedLetterBoundary(undefined, undefined), false);
});

test('a what-if edit that moves 88% to 90% crosses B+ to A-', () => {
	const assignments = [asg('1', 88, 100), asg('2', null, 100)];
	const before = evaluateWhatIf({ categories: cats, assignments, edits: {}, additions: [], options, officialPercent: 88 });
	const after = evaluateWhatIf({
		categories: cats,
		assignments,
		edits: { '2': { earned: 92 } },
		additions: [],
		options,
		officialPercent: 88
	});
	assert.equal(before.hypothetical.letter, 'B+');
	assert.equal(after.hypothetical.letter, 'A-');
	assert.equal(crossedLetterBoundary(before.hypothetical.letter, after.hypothetical.letter), true);
});

// ---- Inline score parsing ----

test('parseScoreInput', () => {
	assert.deepEqual(parseScoreInput('18', 20), { kind: 'score', earned: 18, possible: null });
	assert.deepEqual(parseScoreInput(' 18.5 ', 20), { kind: 'score', earned: 18.5, possible: null });
	assert.deepEqual(parseScoreInput('18/20', null), { kind: 'score', earned: 18, possible: 20 });
	assert.deepEqual(parseScoreInput('18 / 25', 20), { kind: 'score', earned: 18, possible: 25 });
	assert.deepEqual(parseScoreInput('18 out of 20', null), { kind: 'score', earned: 18, possible: 20 });
	assert.deepEqual(parseScoreInput('90%', 20), { kind: 'score', earned: 18, possible: null });
	assert.deepEqual(parseScoreInput('87.5 %', 40), { kind: 'score', earned: 35, possible: null });
	assert.deepEqual(parseScoreInput('', 20), { kind: 'empty' });
	assert.deepEqual(parseScoreInput('   ', 20), { kind: 'empty' });
	assert.equal(parseScoreInput('90%', null).kind, 'invalid');
	assert.equal(parseScoreInput('90%', 0).kind, 'invalid');
	assert.equal(parseScoreInput('abc', 20).kind, 'invalid');
	assert.equal(parseScoreInput('-3', 20).kind, 'invalid');
	assert.equal(parseScoreInput('18/', 20).kind, 'invalid');
	assert.equal(parseScoreInput('1e3', 20).kind, 'invalid');
});

test('scoreInputText', () => {
	assert.equal(scoreInputText(18, 20), '18/20');
	assert.equal(scoreInputText(18, null), '18');
	assert.equal(scoreInputText(null, 20), '');
});

// ---- Target solver copy (all 5 statuses) ----

test('targetMessage covers every status', () => {
	const ctx = { targetPercent: 90, assignmentName: 'Final exam', categoryName: null };
	assert.equal(
		targetMessage(result({ status: 'needed', requiredPoints: 84, requiredPercent: 84, maxPoints: 100 }), ctx),
		'You need 84 / 100 (84%) on Final exam to reach 90%.'
	);
	assert.equal(targetMessage(result({ status: 'reached', requiredPoints: 0 }), ctx), 'Already at or above 90%.');
	assert.equal(
		targetMessage(result({ status: 'impossible', maxPoints: 100 }), {
			targetPercent: 90,
			assignmentName: 'a new assignment',
			categoryName: 'Tests'
		}),
		'90% isn’t reachable with 100 points in Tests.'
	);
	assert.equal(
		targetMessage(result({ status: 'impossible', maxPoints: 50 }), ctx),
		'90% isn’t reachable with 50 points on Final exam.'
	);
	assert.equal(
		targetMessage(result({ status: 'uncertain' }), ctx),
		'Raven’s math doesn’t match StudentVUE for this class, so a target score can’t be calculated.'
	);
	const unavailable = targetMessage(result({ status: 'unavailable', maxPoints: 0 }), ctx);
	assert.match(unavailable, /no points/);
	assert.doesNotMatch(unavailable, /\d/);
	assert.match(targetMessage(result({ status: 'unavailable', maxPoints: 10 }), ctx), /doesn’t count/);
});

test('canTryTarget only for a needed score', () => {
	assert.equal(canTryTarget(result({ status: 'needed', requiredPoints: 84 })), true);
	assert.equal(canTryTarget(result({ status: 'needed', requiredPoints: null })), false);
	assert.equal(canTryTarget(result({ status: 'reached', requiredPoints: 0 })), false);
	assert.equal(canTryTarget(result({ status: 'uncertain' })), false);
	assert.equal(canTryTarget(null), false);
});

test('solver end to end: needed on an ungraded final', () => {
	const assignments = [asg('1', 90, 100), asg('final', null, 100)];
	const w = evaluateWhatIf({ categories: cats, assignments, edits: {}, additions: [], options, officialPercent: 90 });
	const solved = solveTargetScore({
		categories: cats,
		assignments,
		options,
		check: w.check,
		target: { assignmentId: 'final' },
		targetPercent: 87
	});
	assert.equal(solved.status, 'needed');
	// Rounding to 2 places: 173.99 / 200 = 86.995 shows as 87.
	assert.equal(solved.requiredPoints, 83.99);
	assert.equal(
		targetMessage(solved, { targetPercent: 87, assignmentName: 'Final exam', categoryName: null }),
		'You need 83.99 / 100 (84%) on Final exam to reach 87%.'
	);
});

test('parseTargetInput', () => {
	assert.equal(parseTargetInput('90'), 90);
	assert.equal(parseTargetInput('89.5%'), 89.5);
	assert.equal(parseTargetInput(' a- '), 90);
	assert.equal(parseTargetInput('B+'), 87);
	assert.equal(parseTargetInput('A'), 93);
	assert.equal(parseTargetInput(''), null);
	assert.equal(parseTargetInput('0'), null);
	assert.equal(parseTargetInput('A+'), null);
	assert.equal(parseTargetInput('nope'), null);
});

// ---- Edits, removal, reset and undo (GradeCompass-style) ----

test('mergeEdit drops fields equal to the real assignment', () => {
	const base = asg('1', 18, 20);
	assert.deepEqual(mergeEdit(base, undefined, { earned: 19 }), { earned: 19 });
	assert.equal(mergeEdit(base, { earned: 19 }, { earned: 18 }), null);
	assert.deepEqual(mergeEdit(base, { earned: 19 }, { possible: 25 }), { earned: 19, possible: 25 });
	assert.equal(mergeEdit(base, undefined, { excused: false, missing: false }), null);
	assert.deepEqual(mergeEdit(base, undefined, { excused: true }), { excused: true });
});

test('removeEdit and Undo put the same edit back', () => {
	const edits = { a: { earned: 5 }, b: { excused: true } };
	const { edits: next, removed } = removeEdit(edits, 'a');
	assert.deepEqual(next, { b: { excused: true } });
	assert.deepEqual(removed, { earned: 5 });
	assert.deepEqual(edits, { a: { earned: 5 }, b: { excused: true } }, 'input not mutated');
	assert.deepEqual(withEdit(next, 'a', removed), edits);
	assert.equal(removeEdit(edits, 'zzz').removed, null);
});

test('removeAddition and restoreAddition keep the original position', () => {
	const mk = (id: string): HypotheticalAddition => ({
		id,
		name: id,
		categoryId: 'T',
		earned: 1,
		possible: 1,
		isExtraCredit: false
	});
	const list = [mk('h1'), mk('h2'), mk('h3')];
	const { additions, removed, index } = removeAddition(list, 'h2');
	assert.deepEqual(additions.map((a) => a.id), ['h1', 'h3']);
	assert.equal(index, 1);
	assert.ok(removed);
	assert.deepEqual(restoreAddition(additions, removed, index).map((a) => a.id), ['h1', 'h2', 'h3']);
	// Restoring twice is a no-op.
	const restored = restoreAddition(additions, removed, index);
	assert.equal(restoreAddition(restored, removed, index), restored);
	assert.deepEqual(removeAddition(list, 'none'), { additions: list, removed: null, index: -1 });
});

test('resetWhatIf clears everything and saves it for Undo', () => {
	const state = { edits: { a: { earned: 1 } }, additions: [] };
	const { next, saved } = resetWhatIf(state);
	assert.deepEqual(next, { edits: {}, additions: [] });
	assert.deepEqual(saved, state);
	assert.equal(resetWhatIf({ edits: {}, additions: [] }).saved, null);
});

test('dropRuleText', () => {
	assert.equal(dropRuleText(0), null);
	assert.equal(dropRuleText(1), 'Drops lowest score');
	assert.equal(dropRuleText(2), 'Drops lowest 2');
});

// ---- Uncertain Change estimate formatting (FIX-PLAN #50) ----

test('formatImpactDelta formats normal and uncertain estimates', () => {
	assert.deepEqual(formatImpactDelta(1.234, false), {
		places: 2,
		prefix: '',
		text: '+1.23%'
	});
	assert.deepEqual(formatImpactDelta(-15.034, false), {
		places: 2,
		prefix: '',
		text: '−15.03%'
	});
	assert.deepEqual(formatImpactDelta(-15.034, true), {
		places: 1,
		prefix: '≈',
		text: '≈−15%'
	});
	assert.deepEqual(formatImpactDelta(1.26, true), {
		places: 1,
		prefix: '≈',
		text: '≈+1.3%'
	});
	assert.equal(formatImpactDelta(0.04, true), null);
	assert.equal(formatImpactDelta(0.004, false), null);
	assert.equal(formatImpactDelta(null, true), null);
	assert.equal(formatImpactDelta(Number.NaN, false), null);
});

// ---- Late penalty formatting (FIX-PLAN #58) ----

test('formatPenaltyPercent always uses unicode minus and percent', () => {
	assert.equal(formatPenaltyPercent(10), '−10%');
	assert.equal(formatPenaltyPercent(-10), '−10%');
	assert.equal(formatPenaltyPercent(12.5), '−12.5%');
	assert.equal(formatPenaltyPercent(0), null);
	assert.equal(formatPenaltyPercent(null), null);
	assert.equal(formatPenaltyPercent(undefined), null);
	assert.equal(formatPenaltyPercent(Number.NaN), null);
});

// ---- Target scale & letter chips (FIX-PLAN #51) ----

test('resolveLetterScale and targetLetterChips use assumed standard scale when absent', () => {
	const res = resolveLetterScale(null);
	assert.equal(res.assumed, true);
	assert.equal(res.cutoffs['A-'], 90);
	assert.equal(res.cutoffs['B+'], 87);

	const chips = targetLetterChips(undefined);
	assert.deepEqual(chips[0], { letter: 'A', percent: 93, label: 'A · 93%' });
	assert.deepEqual(chips[1], { letter: 'A-', percent: 90, label: 'A- · 90%' });
});

test('resolveLetterScale and targetLetterChips follow StudentVUE mark scale when provided', () => {
	const customScale: MarkScale = {
		max: 100,
		ranges: [
			{ score: 'A', low_score: 94, high_score: 100 },
			{ score: 'A-', low_score: 89.5, high_score: 93.99 },
			{ score: 'B+', low_score: 86.5, high_score: 89.49 },
			{ score: 'B', low_score: 82.5, high_score: 86.49 },
			{ score: 'C', low_score: 72.5, high_score: 76.49 }
		]
	};
	const res = resolveLetterScale(customScale);
	assert.equal(res.assumed, false);
	assert.equal(res.cutoffs['A-'], 89.5);
	assert.equal(parseTargetInput('A-', customScale), 89.5);
	assert.equal(parseTargetInput('A', customScale), 94);
	// Letters absent from the custom scale aren't guessed or chipped.
	assert.equal(parseTargetInput('B-', customScale), null);
	assert.deepEqual(
		targetLetterChips(customScale).map((c) => c.label),
		['A · 94%', 'A- · 89.5%', 'B+ · 86.5%', 'B · 82.5%', 'C · 72.5%']
	);
});

test('resolveLetterScale normalizes scales whose max is below 100', () => {
	const fourPointScale: MarkScale = {
		max: 4,
		ranges: [
			{ score: 'A', low_score: 3.6, high_score: 4 },
			{ score: 'B', low_score: 3, high_score: 3.59 }
		]
	};
	assert.deepEqual(
		targetLetterChips(fourPointScale).map((c) => c.label),
		['A · 90%', 'B · 75%']
	);
});

test('resolveLetterScale returns no chips and assumed=false for non-letter scales and ignores cutoffs over 100', () => {
	const standardsScale: MarkScale = {
		max: 100,
		ranges: [
			{ score: '4', low_score: 90, high_score: 100 },
			{ score: '3', low_score: 75, high_score: 89.99 },
			{ score: 'A+', low_score: 105, high_score: 110 }
		]
	};
	const res = resolveLetterScale(standardsScale);
	assert.equal(res.assumed, false);
	assert.equal(res.cutoffs['A+'], undefined);
	assert.deepEqual(targetLetterChips(standardsScale), []);
	assert.equal(parseTargetInput('A-', standardsScale), null);
});

// ---- Hypothetical row toggles (FIX-PLAN #55) ----

test('shouldShowRowToggles shows chips for added, edited and expanded rows only while hypothetical is on', () => {
	assert.equal(shouldShowRowToggles(false, { added: true, edited: false }, false), false);
	assert.equal(shouldShowRowToggles(false, { added: false, edited: true }, true), false);

	assert.equal(shouldShowRowToggles(true, { added: true, edited: false }, false), true);
	assert.equal(shouldShowRowToggles(true, { added: false, edited: true }, false), true);
	assert.equal(shouldShowRowToggles(true, { added: false, edited: false }, true), true);
	assert.equal(shouldShowRowToggles(true, { added: false, edited: false }, false), false);
});
