import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	aggregateAttendanceByClass,
	buildUnverifiedWatchList,
	classifyAttendanceMark,
	groupAttendanceByDay,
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

test('aggregateAttendanceByClass sorts by unverified desc then absences desc and links courseId', () => {
	const byClass: AttendanceClassRowLike[] = [
		{ course_name: 'English 10', period: '1', absences: 4, excused: 4, unexcused: 0, tardies: 1 },
		{ course_name: 'Biology', period: '4', absences: 2, excused: 1, unexcused: 1, tardies: 0 },
		{ course_name: 'Algebra 2', period: '2', absences: 2, excused: 0, unexcused: 2, tardies: 3 }
	];
	const records: AttendanceRecordLike[] = [
		{ id: '1', date: '2026-10-01', period: '2', course_name: 'Algebra 2', code: 'U', reason: null },
		{ id: '2', date: '2026-10-02', period: '2', course_name: 'Algebra 2', code: 'U', reason: null },
		{ id: '3', date: '2026-10-03', period: '4', course_name: 'Biology', code: 'U', reason: null }
	];
	const courses = [
		{ id: 'c-alg', name: 'Algebra 2' },
		{ id: 'c-bio', name: 'Biology' }
	];

	const agg = aggregateAttendanceByClass(byClass, records, courses);
	assert.equal(agg.length, 3);
	assert.deepEqual(
		agg.map((r) => r.courseName),
		['Algebra 2', 'Biology', 'English 10']
	);
	assert.equal(agg[0].courseId, 'c-alg');
	assert.equal(agg[0].unverified, 2);
	assert.equal(agg[0].tardies, 3);
	assert.equal(agg[1].courseId, 'c-bio');
	assert.equal(agg[1].unverified, 1);
	assert.equal(agg[2].courseId, undefined);
	assert.equal(agg[2].absences, 4);
	assert.equal(agg[2].unverified, 0);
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
