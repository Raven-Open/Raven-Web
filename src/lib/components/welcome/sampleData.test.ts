import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	SAMPLE_ASSIGNMENTS,
	SAMPLE_CATEGORIES,
	SAMPLE_COURSE_TITLE,
	SAMPLE_OFFICIAL_PERCENT,
	calculateSampleBaseline,
	evaluateSampleWhatIf,
	formatSampleDelta,
	formatSamplePercent,
	parseScoreInput
} from './sampleData.ts';

describe('welcome sample what-if data', () => {
	it('calculates the baseline cleanly with no mismatch against calculateClassGrade', () => {
		const direct = calculateSampleBaseline();
		const whatIf = evaluateSampleWhatIf({});

		assert.equal(direct.percentage, SAMPLE_OFFICIAL_PERCENT);
		assert.equal(whatIf.real.percent, SAMPLE_OFFICIAL_PERCENT);
		assert.equal(whatIf.hypothetical.percent, SAMPLE_OFFICIAL_PERCENT);
		assert.equal(whatIf.real.letter, 'B+');
		assert.equal(whatIf.uncertain, false);
		assert.equal(whatIf.changed, false);
		assert.equal(whatIf.delta, 0);
	});

	it('includes weighted categories totaling 100% and one ungraded exam', () => {
		const totalWeight = SAMPLE_CATEGORIES.reduce((sum, c) => sum + c.weight, 0);
		assert.equal(totalWeight, 100);
		assert.equal(SAMPLE_ASSIGNMENTS.length, 5);

		const ungraded = SAMPLE_ASSIGNMENTS.filter((a) => a.pointsEarned === null);
		assert.equal(ungraded.length, 1);
		assert.equal(ungraded[0].name, 'Unit 5 Exam');
	});

	it('crosses a letter boundary when Unit 5 Exam is scored', () => {
		const result = evaluateSampleWhatIf({
			'102': { earned: 47 }
		});

		assert.equal(result.changed, true);
		assert.equal(result.uncertain, false);
		assert.equal(result.real.letter, 'B+');
		assert.equal(result.hypothetical.percent, 91);
		assert.equal(result.hypothetical.letter, 'A-');
		assert.equal(result.delta, 2.5);
	});

	it('drops a letter grade on a lower exam score and resets cleanly', () => {
		const lowered = evaluateSampleWhatIf({ '102': { earned: 28 } });
		assert.equal(lowered.hypothetical.percent, 81.5);
		assert.equal(lowered.hypothetical.letter, 'B-');
		assert.ok((lowered.delta ?? 0) < 0);

		const reset = evaluateSampleWhatIf({});
		assert.equal(reset.hypothetical.percent, SAMPLE_OFFICIAL_PERCENT);
		assert.equal(reset.hypothetical.letter, 'B+');
		assert.equal(reset.changed, false);
	});

	it('parses and formats inline score values safely', () => {
		assert.equal(parseScoreInput('47'), 47);
		assert.equal(parseScoreInput(' 42.5 '), 42.5);
		assert.equal(parseScoreInput(''), null);
		assert.equal(parseScoreInput('-5'), null);
		assert.equal(parseScoreInput('abc'), null);

		assert.equal(formatSamplePercent(88.5), '88.5%');
		assert.equal(formatSamplePercent(null), '—');
		assert.equal(formatSampleDelta(2.5), '+2.5%');
		assert.equal(formatSampleDelta(-1.2), '-1.2%');
		assert.equal(formatSampleDelta(0), null);
	});

	it('contains zero real student PII (no emails, URLs, or personal names)', () => {
		const serialized = JSON.stringify({
			title: SAMPLE_COURSE_TITLE,
			categories: SAMPLE_CATEGORIES,
			assignments: SAMPLE_ASSIGNMENTS
		});

		assert.doesNotMatch(serialized, /@/);
		assert.doesNotMatch(serialized, /https?:\/\//i);
		assert.doesNotMatch(serialized, /\b(maya|lin|alvarez|bennett|patel|okafor|melby|rivera)\b/i);
		assert.doesNotMatch(serialized, /pleasantonusd/i);
	});
});
