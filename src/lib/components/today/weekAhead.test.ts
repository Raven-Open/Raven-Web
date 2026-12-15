import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
	addDays,
	buildWeekAhead,
	formatDaySummary,
	formatFullDateLabel,
	isAssessmentTitle,
	isEffectiveTest,
	isTestCategoryName,
	toSchoolDateKey,
	weekdayOf
} from './weekAhead.ts';

describe('isAssessmentTitle', () => {
	test('detects tests, exams, midterms, finals, quizzes, and assessments', () => {
		assert.equal(isAssessmentTitle('Unit 4 Test'), true);
		assert.equal(isAssessmentTitle('AP Bio Exam'), true);
		assert.equal(isAssessmentTitle('Midterm'), true);
		assert.equal(isAssessmentTitle('Final Project'), true);
		assert.equal(isAssessmentTitle('Pop Quiz 3'), true);
		assert.equal(isAssessmentTitle('Chapter 7 Assessment'), true);
	});

	test('real tests stay tests', () => {
		assert.equal(isAssessmentTitle('Unit 5 Exam'), true);
		assert.equal(isAssessmentTitle('Chapter 4 Test'), true);
		assert.equal(isAssessmentTitle('AP Bio Quiz 3'), true);
		assert.equal(isAssessmentTitle('Review Quiz'), true);
		assert.equal(isAssessmentTitle('Chapter 5 Quiz (no notes)'), true);
		assert.equal(isAssessmentTitle('Mock Exam'), true);
	});

	test('practice, homework and review items are not tests', () => {
		assert.equal(isAssessmentTitle('DEC 11 HW: Unit 3AB Practice Test (Achieve)'), false);
		assert.equal(isAssessmentTitle('Test Review'), false);
		assert.equal(isAssessmentTitle('Midterm Review'), false);
		assert.equal(isAssessmentTitle('Final Exam Study Guide'), false);
		assert.equal(isAssessmentTitle('Test Prep'), false);
		assert.equal(isAssessmentTitle('Test Corrections'), false);
		assert.equal(isAssessmentTitle('Exam Notes'), false);
		assert.equal(isAssessmentTitle('Quiz Notes'), false);
		assert.equal(isAssessmentTitle('Sample Test Packet'), false);
		assert.equal(isAssessmentTitle('Unit 3 WS: Test Prep'), false);
		assert.equal(isAssessmentTitle('Pre-lab Quiz'), false);
		assert.equal(isAssessmentTitle('Prelab Test'), false);
		assert.equal(isAssessmentTitle('Quiz Redo'), false);
		assert.equal(isAssessmentTitle('Test Re-do'), false);
		assert.equal(isAssessmentTitle('Extra Credit Test'), false);
		assert.equal(isAssessmentTitle('Syllabus Quiz'), false);
	});

	test('ignores non-assessment titles and partial word matches', () => {
		assert.equal(isAssessmentTitle('Worksheet 5'), false);
		assert.equal(isAssessmentTitle('Contest Essay'), false);
		assert.equal(isAssessmentTitle('Protesting Laws Reading'), false);
		assert.equal(isAssessmentTitle('Lab Report: Osmosis'), false);
	});
});

describe('toSchoolDateKey', () => {
	test('keeps date-only strings unshifted', () => {
		assert.equal(toSchoolDateKey('2026-12-17'), '2026-12-17');
	});

	test('converts UTC timestamps into America/Los_Angeles calendar date', () => {
		// 2026-12-18T02:00:00Z is 2026-12-17 18:00 PST
		assert.equal(toSchoolDateKey('2026-12-18T02:00:00Z'), '2026-12-17');
	});

	test('rejects invalid dates', () => {
		assert.equal(toSchoolDateKey(null), null);
		assert.equal(toSchoolDateKey(''), null);
		assert.equal(toSchoolDateKey('2026-02-30'), null);
		assert.equal(toSchoolDateKey('not-a-date'), null);
	});
});

describe('formatDaySummary', () => {
	test('formats clear, due-only, test-only, and mixed counts', () => {
		assert.equal(formatDaySummary(0, 0), 'Clear');
		assert.equal(formatDaySummary(0, 2), '2 due');
		assert.equal(formatDaySummary(1, 1), '1 test');
		assert.equal(formatDaySummary(2, 2), '2 tests');
		assert.equal(formatDaySummary(1, 5), '1 test + 4 due');
		assert.equal(formatDaySummary(2, 3), '2 tests + 1 due');
	});
});

describe('buildWeekAhead', () => {
	// Monday 2026-12-14 09:00 PST (17:00 UTC)
	const NOW = '2026-12-14T17:00:00Z';

	test('returns 7 clear days and hasItems=false when empty', () => {
		const res = buildWeekAhead([], NOW);
		assert.equal(res.hasItems, false);
		assert.equal(res.totalItems, 0);
		assert.equal(res.totalTests, 0);
		assert.equal(res.days.length, 7);
		assert.equal(res.days[0].dateKey, '2026-12-14');
		assert.equal(res.days[0].weekday, 'Mon');
		assert.equal(res.days[0].isToday, true);
		assert.equal(res.days[0].label, 'Mon: Clear');
		assert.equal(res.days[0].loadPct, 0);
		assert.equal(res.days[6].dateKey, '2026-12-20');
		assert.equal(res.days[6].weekday, 'Sun');
	});

	test('buckets items across days, scales load bars, and formats labels', () => {
		const res = buildWeekAhead(
			[
				// Out of window (yesterday and 7 days out)
				{ title: 'Old HW', due_at: '2026-12-13' },
				{ title: 'Next Mon Exam', due_at: '2026-12-21' },
				{ title: 'Undated Task', due_at: null },
				// Thu 2026-12-17: 1 test + 4 due (max load = 5)
				{ title: 'Unit 4 Test', due_at: '2026-12-18T02:00:00Z' }, // PST Thu
				{ title: 'HW 4.1', due_at: '2026-12-17' },
				{ title: 'HW 4.2', due_at: '2026-12-17' },
				{ title: 'Lab Notes', due_at: '2026-12-17' },
				{ title: 'Reading Ch 8', due_at: '2026-12-17' },
				// Fri 2026-12-18: 2 due (40% of 5)
				{ title: 'Essay Draft', due_at: '2026-12-18' },
				{ title: 'Reflection', due_at: '2026-12-18' }
			],
			NOW
		);

		assert.equal(res.hasItems, true);
		assert.equal(res.totalItems, 7);
		assert.equal(res.totalTests, 1);

		const mon = res.days[0];
		const thu = res.days[3];
		const fri = res.days[4];

		assert.equal(mon.label, 'Mon: Clear');
		assert.equal(mon.loadPct, 0);

		assert.equal(thu.weekday, 'Thu');
		assert.equal(thu.tests, 1);
		assert.equal(thu.total, 5);
		assert.equal(thu.loadPct, 100);
		assert.equal(thu.label, 'Thu: 1 test + 4 due');

		assert.equal(fri.weekday, 'Fri');
		assert.equal(fri.tests, 0);
		assert.equal(fri.total, 2);
		assert.equal(fri.loadPct, 40);
		assert.equal(fri.label, 'Fri: 2 due');
	});
});

describe('date formatting helpers', () => {
	test('addDays, weekdayOf, and formatFullDateLabel stay unshifted', () => {
		assert.equal(addDays('2026-12-17', 1), '2026-12-18');
		assert.equal(weekdayOf('2026-12-17'), 'Thu');
		assert.equal(formatFullDateLabel('2026-12-17'), 'Thursday, Dec 17');
	});
});

describe('buildWeekAhead testTitles', () => {
	const NOW = '2026-12-14T17:00:00Z';

	test('collects trimmed titles of assessments per day only', () => {
		const res = buildWeekAhead(
			[
				{ title: '  Unit 5 Exam ', due_at: '2026-12-17' },
				{ title: 'Bio Quiz', due_at: '2026-12-17' },
				{ title: 'Worksheet 5', due_at: '2026-12-17' },
				{ title: 'Essay', due_at: '2026-12-18' }
			],
			NOW
		);
		const thu = res.days.find((d) => d.dateKey === '2026-12-17')!;
		const fri = res.days.find((d) => d.dateKey === '2026-12-18')!;
		assert.deepEqual(thu.testTitles, ['Unit 5 Exam', 'Bio Quiz']);
		assert.equal(thu.tests, 2);
		assert.deepEqual(fri.testTitles, []);
		assert.deepEqual(res.days[0].testTitles, []);
	});
});

describe('buildWeekAhead notATestIds', () => {
	const items = [
		{ id: 'a', title: 'Unit 5 Exam', due_at: '2026-12-14' },
		{ id: 'b', title: 'Chapter 4 Test', due_at: '2026-12-14' }
	];

	test('counts tests without exclusions', () => {
		const r = buildWeekAhead(items, '2026-12-14T12:00:00Z');
		assert.equal(r.totalTests, 2);
	});

	test('skips items marked not a test', () => {
		const r = buildWeekAhead(items, '2026-12-14T12:00:00Z', new Set(['a']));
		assert.equal(r.totalTests, 1);
		assert.equal(r.days[0].tests, 1);
		assert.deepEqual(r.days[0].testTitles, ['Chapter 4 Test']);
		assert.equal(r.days[0].total, 2);
	});
});

describe('isTestCategoryName', () => {
	test('matches test-like categories', () => {
		for (const c of ['Tests', 'Quizzes', 'Quiz', 'Exam', 'Exams', 'Midterm', 'Final', 'Assessments', 'Unit Test']) {
			assert.equal(isTestCategoryName(c), true, c);
		}
	});
	test('excludes corrections, practice, review, prep, study guide', () => {
		for (const c of ['Test Corrections', 'Practice Quiz', 'Test Review', 'Exam Prep', 'Study Guide Quiz']) {
			assert.equal(isTestCategoryName(c), false, c);
		}
	});
	test('non-test and empty', () => {
		assert.equal(isTestCategoryName('Homework'), false);
		assert.equal(isTestCategoryName(null), false);
		assert.equal(isTestCategoryName(undefined), false);
		assert.equal(isTestCategoryName(''), false);
	});
});

describe('isEffectiveTest', () => {
	const sig = (is_test: boolean) => ({
		is_test,
		base_is_test: false,
		modal_mode: 'ask_is_test' as const,
		user_vote: null,
		category_match: false
	});
	test('backend signal overrides everything', () => {
		assert.equal(isEffectiveTest({ id: 'a', title: 'Unit 3 Test' }, { a: sig(false) }, new Set()), false);
		assert.equal(isEffectiveTest({ id: 'a', title: 'Reading' }, { a: sig(true) }, new Set(['a'])), true);
	});
	test('not-a-test ids hide when there is no signal', () => {
		assert.equal(isEffectiveTest({ id: 'a', title: 'Unit 3 Test' }, {}, new Set(['a'])), false);
	});
	test('category match and title fallback', () => {
		assert.equal(isEffectiveTest({ id: 'a', title: 'Ch 4', category_name: 'Tests' }), true);
		assert.equal(isEffectiveTest({ id: 'a', title: 'Unit 3 Test' }), true);
		assert.equal(isEffectiveTest({ id: 'a', title: 'Ch 4', category_name: 'Homework' }), false);
		assert.equal(isEffectiveTest({ title: 'Ch 4' }), false);
	});
	test('buildWeekAhead uses signals', () => {
		const now = '2026-12-14T18:00:00Z';
		const items = [{ id: 'a', title: 'Ch 4', due_at: '2026-12-14' }];
		assert.equal(buildWeekAhead(items, now, undefined, { a: sig(true) }).totalTests, 1);
		assert.equal(buildWeekAhead(items, now).totalTests, 0);
	});
});
