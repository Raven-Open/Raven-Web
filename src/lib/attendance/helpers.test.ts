import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	aggregateAttendanceByClass,
	buildUnverifiedWatchList,
	classifyAttendanceMark,
	formatAttendanceMarkLabel,
	legendLabelFor,
	groupAttendanceByDay,
	isAllPeriodsRecord,
	summarizeAttendanceDay,
	summarizeTardyBreakdown,
	type AttendanceClassRowLike,
	type AttendanceRecordLike
} from './helpers.ts';

test('classifyAttendanceMark categorizes unverified, excused, tardy, and other marks', () => {
	assert.equal(classifyAttendanceMark('U'), 'unverified');
	assert.equal(classifyAttendanceMark('A'), 'unverified');
	assert.equal(classifyAttendanceMark('A', 'Illness'), 'excused_absence');
	assert.equal(classifyAttendanceMark('A', 'Medical appointment'), 'excused_absence');
	assert.equal(classifyAttendanceMark('A', 'Field Trip'), 'excused_absence');
	assert.equal(classifyAttendanceMark('Unexcused Absence'), 'unverified');
	assert.equal(classifyAttendanceMark('Unverified', 'Parent call needed'), 'unverified');
	assert.equal(classifyAttendanceMark('E'), 'excused_absence');
	assert.equal(classifyAttendanceMark('Excused', 'Medical appointment'), 'excused_absence');
	assert.equal(classifyAttendanceMark('School Activity'), 'excused_absence');
	assert.equal(classifyAttendanceMark('T'), 'tardy');
	assert.equal(classifyAttendanceMark('Unexcused Tardy'), 'tardy');
	assert.equal(classifyAttendanceMark('Excused Tardy'), 'tardy');
	assert.equal(classifyAttendanceMark('Present'), 'other');
	assert.equal(classifyAttendanceMark(''), 'other');
});

test('buildUnverifiedWatchList filters and sorts newest first', () => {
	const records: AttendanceRecordLike[] = [
		{ id: '1', date: '2026-10-01', period: '2', course_name: 'Algebra 2', code: 'U', reason: 'Unverified absence' },
		{ id: '2', date: '2026-10-05', period: '1', course_name: 'English 10', code: 'E', reason: 'Illness' },
		{ id: '3', date: '2026-10-07', period: '4', course_name: 'Biology', code: 'Unexcused', reason: null },
		{ id: '4', date: '2026-10-06', period: '3', course_name: 'History', code: 'T', reason: 'Late' }
	];

	const watch = buildUnverifiedWatchList(records);
	assert.equal(watch.length, 2);
	assert.equal(watch[0].id, '3');
	assert.equal(watch[1].id, '1');
});

test('aggregateAttendanceByClass orders by period, skips all-periods records and links courseId', () => {
	const byClass: AttendanceClassRowLike[] = [
		{ course_name: 'English 10', period: '1', absences: 4, excused: 4, unexcused: 0, tardies: 1 },
		{ course_name: 'Biology', period: '4', absences: 2, excused: 1, unexcused: 1, tardies: 0 },
		{ course_name: 'Algebra 2', period: '2', absences: 2, excused: 0, unexcused: 2, tardies: 3 }
	];
	const records: AttendanceRecordLike[] = [
		{ id: '1', date: '2026-10-01', period: '2', course_name: 'Algebra 2', code: 'U', reason: null },
		{ id: '2', date: '2026-10-02', period: '2', course_name: 'Algebra 2', code: 'U', reason: null },
		{ id: '3', date: '2026-10-03', period: '4', course_name: 'Biology', code: 'U', reason: null },
		{ id: '4', date: '2026-10-04', period: null, course_name: null, code: 'U', reason: null }
	];
	const courses = [
		{ id: 'c-alg', name: 'Algebra 2' },
		{ id: 'c-bio', name: 'Biology' }
	];

	const agg = aggregateAttendanceByClass(byClass, records, courses);
	assert.equal(agg.length, 3);
	assert.deepEqual(
		agg.map((r) => r.courseName),
		['English 10', 'Algebra 2', 'Biology']
	);
	assert.equal(agg[0].courseId, undefined);
	assert.equal(agg[0].absences, 4);
	assert.equal(agg[0].unverified, 0);
	assert.equal(agg[1].courseId, 'c-alg');
	assert.equal(agg[1].unverified, 2);
	assert.equal(agg[1].tardies, 3);
	assert.equal(agg[2].courseId, 'c-bio');
	assert.equal(agg[2].unverified, 1);
});

test('groupAttendanceByDay groups same-day records, orders periods, and counts codes', () => {
	const rec = (id: string, date: string, period: string | null, code: string): AttendanceRecordLike => ({
		id,
		date,
		period,
		course_name: null,
		code,
		reason: null
	});
	const groups = groupAttendanceByDay([
		rec('1', '2026-12-10', '3', 'Unexcused'),
		rec('2', '2026-12-09', '2', 'Tardy'),
		rec('3', '2026-12-10', '1', 'Unexcused'),
		rec('4', '2026-12-10', null, 'Excused'),
		rec('5', '2026-12-10', '10', 'Tardy')
	]);
	assert.deepEqual(groups.map((g) => g.date), ['2026-12-10', '2026-12-09']);
	assert.deepEqual(groups[0].records.map((r) => r.id), ['3', '1', '5', '4']);
	assert.deepEqual(groups[0].codeCounts, [
		{ code: 'Unexcused', count: 2 },
		{ code: 'Tardy', count: 1 },
		{ code: 'Excused', count: 1 }
	]);
	assert.deepEqual(groups[1].codeCounts, [{ code: 'Tardy', count: 1 }]);
});

test('groupAttendanceByDay returns empty array for empty input', () => {
	assert.deepEqual(groupAttendanceByDay([]), []);
});

test('groupAttendanceByDay only marks days collapsible when multiple events or all periods', () => {
	const rec = (
		id: string,
		date: string,
		period: string | null,
		course_name: string | null,
		code: string
	): AttendanceRecordLike => ({ id, date, period, course_name, code, reason: null });

	const groups = groupAttendanceByDay([
		// Single period event -> not collapsible
		rec('1', '2026-12-07', '1', 'AP Stats', 'TAR'),
		// Single all-periods event -> collapsible
		rec('2', '2026-12-06', null, null, 'EXC'),
		// Multiple periods + redundant all-periods EXC -> collapsible, EXC not double-counted
		rec('3', '2026-12-15', '1', 'AP Stats', 'EXC'),
		rec('4', '2026-12-15', '2', 'AP Chem', 'EXC'),
		rec('5', '2026-12-15', null, null, 'EXC')
	]);

	assert.equal(isAllPeriodsRecord(groups[1].records[0]), true);
	assert.equal(groups[0].collapsible, false);
	assert.equal(groups[1].collapsible, true);
	assert.equal(groups[1].hasAllPeriods, true);
	assert.equal(groups[2].collapsible, true);
	assert.equal(groups[2].hasAllPeriods, true);
	assert.equal(groups[2].periodCount, 2);
	assert.deepEqual(groups[2].codeCounts, [{ code: 'EXC', count: 2 }]);
});

test('summarizeTardyBreakdown separates excused and unexcused tardies', () => {
	const rec = (id: string, date: string, period: string | null, code: string, reason: string | null = null): AttendanceRecordLike => ({
		id,
		date,
		period,
		course_name: period ? 'Class' : null,
		code,
		reason
	});

	const counts = summarizeTardyBreakdown([
		rec('1', '2026-12-01', '1', 'TAR', 'Tardy'),
		rec('2', '2026-12-02', '1', 'TDY', 'Excused Tardy'),
		rec('3', '2026-12-03', '2', 'T', 'Medical appointment'),
		rec('4', '2026-12-04', '3', 'TAR', 'Unexcused Tardy'),
		// Redundant all-periods tardy on same day as period tardy is skipped
		rec('5', '2026-12-01', null, 'TAR', 'Tardy'),
		// Absence ignored
		rec('6', '2026-12-05', '1', 'EXC', 'Illness')
	]);
	assert.deepEqual(counts, { excused: 2, unexcused: 2 });

	// Synergy codes alone, with no "Tardy" in the reason, still count.
	const bare = summarizeTardyBreakdown([
		rec('7', '2026-12-08', '1', 'TAR'),
		rec('8', '2026-12-09', '2', 'TDY'),
		rec('9', '2026-12-10', '3', 'TAR', 'Bus late')
	]);
	assert.deepEqual(bare, { excused: 1, unexcused: 2 });
});

test('formatAttendanceMarkLabel: fallback wording only for documented Synergy codes', () => {
	assert.deepEqual(formatAttendanceMarkLabel('TDY'), { label: 'Excused tardy', title: 'TDY' });
	assert.deepEqual(formatAttendanceMarkLabel('TAR', 'Late'), { label: 'Unexcused tardy', title: 'TAR' });
	assert.deepEqual(formatAttendanceMarkLabel('UNX'), { label: 'Unexcused', title: 'UNX' });
	assert.deepEqual(formatAttendanceMarkLabel('une'), { label: 'Unexcused', title: 'une' });
	assert.deepEqual(formatAttendanceMarkLabel('UNV'), { label: 'Unverified', title: 'UNV' });
	assert.deepEqual(formatAttendanceMarkLabel('EXC'), { label: 'Excused', title: 'EXC' });
	assert.deepEqual(formatAttendanceMarkLabel('ACT'), { label: 'School activity', title: 'ACT' });
	assert.deepEqual(formatAttendanceMarkLabel('HOL'), { label: 'Not scheduled', title: 'HOL' });

	// Guessed codes are gone: they show as sent.
	for (const guess of ['T', 'TE', 'TU', 'A', 'E', 'U', 'P', 'NA', 'ILL', 'MED', 'TRU']) {
		assert.deepEqual(formatAttendanceMarkLabel(guess), { label: guess, title: undefined }, guess);
	}

	// Descriptions from StudentVUE render verbatim with no redundant title.
	assert.deepEqual(formatAttendanceMarkLabel('Unexcused Absence'), {
		label: 'Unexcused Absence',
		title: undefined
	});
	assert.deepEqual(formatAttendanceMarkLabel('', 'Medical appointment'), {
		label: 'Medical appointment',
		title: undefined
	});
	assert.deepEqual(formatAttendanceMarkLabel(''), { label: 'Other', title: undefined });
});

test("formatAttendanceMarkLabel: StudentVUE's legend word wins over Raven's table", () => {
	const legend = [
		{ code: 'EXC', label: 'Excused Absence' },
		{ code: 'ZZ', label: ' Band trip ' },
		{ code: 'ACT', label: '' }
	];
	// The legend beats the fallback table for the same code, matched without case or spaces.
	assert.deepEqual(formatAttendanceMarkLabel('EXC', null, legend), { label: 'Excused Absence', title: 'EXC' });
	assert.deepEqual(formatAttendanceMarkLabel(' exc ', null, legend), { label: 'Excused Absence', title: 'exc' });
	// A code only the legend knows.
	assert.deepEqual(formatAttendanceMarkLabel('ZZ', null, legend), { label: 'Band trip', title: 'ZZ' });
	// An empty legend label falls back to Raven's table; an unknown code shows as sent.
	assert.deepEqual(formatAttendanceMarkLabel('ACT', null, legend), { label: 'School activity', title: 'ACT' });
	assert.deepEqual(formatAttendanceMarkLabel('QQ', null, legend), { label: 'QQ', title: undefined });
	// A legend that says the code itself adds no title.
	assert.deepEqual(formatAttendanceMarkLabel('QQ', null, [{ code: 'QQ', label: 'QQ' }]), {
		label: 'QQ',
		title: undefined
	});
});

test('legendLabelFor tolerates a missing or malformed legend', () => {
	assert.equal(legendLabelFor('EXC', undefined), undefined);
	assert.equal(legendLabelFor('EXC', null), undefined);
	assert.equal(legendLabelFor('EXC', 'nope' as never), undefined);
	assert.equal(legendLabelFor('', [{ code: '', label: 'x' }]), undefined);
	assert.equal(legendLabelFor('EXC', [null, { code: 5, label: 'x' }, { code: 'EXC', label: 'Excused' }] as never), 'Excused');
});

test('summarizeAttendanceDay shows marks on collapsed day rows', () => {
	assert.equal(
		summarizeAttendanceDay({
			codeCounts: [{ code: 'UNX', count: 1 }],
			hasAllPeriods: true,
			periodCount: 0
		}),
		'Unexcused · all periods'
	);
	assert.equal(
		summarizeAttendanceDay({
			codeCounts: [{ code: 'EXC', count: 2 }],
			hasAllPeriods: false,
			periodCount: 2
		}),
		'Excused · 2 periods'
	);
	assert.equal(
		summarizeAttendanceDay({
			codeCounts: [
				{ code: 'UNX', count: 2 },
				{ code: 'TAR', count: 1 }
			],
			hasAllPeriods: false,
			periodCount: 3
		}),
		'Unexcused (2), Unexcused tardy · 3 periods'
	);
	assert.equal(
		summarizeAttendanceDay({
			codeCounts: [{ code: 'Unexcused Absence', count: 1 }],
			hasAllPeriods: true,
			periodCount: 0
		}),
		'Unexcused Absence · all periods'
	);
	assert.equal(
		summarizeAttendanceDay({
			codeCounts: [],
			hasAllPeriods: true,
			periodCount: 0
		}),
		'All periods'
	);
});

test("summarizeAttendanceDay uses StudentVUE's legend words", () => {
	assert.equal(
		summarizeAttendanceDay(
			{ codeCounts: [{ code: 'EXC', count: 1 }], hasAllPeriods: true, periodCount: 0 },
			[{ code: 'EXC', label: 'Excused Absence' }]
		),
		'Excused Absence · all periods'
	);
});
