import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { classIcon, upcomingDueForCourse } from './subjectIcon.ts';

describe('classIcon', () => {
	test('matches subject keywords', () => {
		assert.equal(classIcon('AP Biology'), 'bio');
		assert.equal(classIcon('Chemistry H'), 'bio');
		assert.equal(classIcon('US History'), 'history');
		assert.equal(classIcon('Algebra 2'), 'math');
		assert.equal(classIcon('Concert Band'), 'art');
		assert.equal(classIcon('English 10'), 'english');
		assert.equal(classIcon('Spanish III'), 'english');
		assert.equal(classIcon('Computer Science'), 'math');
		assert.equal(classIcon('AP Computer Science'), 'math');
		assert.equal(classIcon('Political Science'), 'history');
		assert.equal(classIcon('Physical Education'), 'school');
		assert.equal(classIcon('PE'), 'school');
	});
	test('falls back to school', () => {
		assert.equal(classIcon('Advisory'), 'school');
		assert.equal(classIcon(''), 'school');
	});
});

describe('upcomingDueForCourse', () => {
	const item = (id: string, course_id: string, bucket: string) => ({ id, course_id, title: id, bucket });
	const items = [
		item('a', 'c1', 'tomorrow'),
		item('b', 'c1', 'later'),
		item('c', 'c2', 'today'),
		item('d', 'c1', 'today'),
		item('e', 'c1', 'overdue'),
		item('f', 'c1', 'tomorrow')
	];
	test('today first, then tomorrow, order preserved', () => {
		assert.deepEqual(
			upcomingDueForCourse({ id: 'c1' }, items).map((i) => i.id),
			['d', 'a', 'f']
		);
	});
	test('includes linked course ids', () => {
		assert.deepEqual(
			upcomingDueForCourse({ id: 'c1', linked_course_ids: ['c2'] }, items).map((i) => i.id),
			['c', 'd', 'a', 'f']
		);
	});
	test('empty when nothing matches', () => {
		assert.deepEqual(upcomingDueForCourse({ id: 'zz' }, items), []);
		assert.deepEqual(upcomingDueForCourse({ id: 'c1' }, []), []);
	});
	test('excludes today items whose timestamp already passed at nowMs', () => {
		const nowMs = Date.parse('2026-12-16T04:57:00Z'); // 8:57 PM PST on Dec 15
		const timed = [
			{ id: 'morning', course_id: 'c1', title: 'Morning', bucket: 'today', due_at: '2026-12-15T16:00:00Z' },
			{ id: 'night', course_id: 'c1', title: 'Night', bucket: 'today', due_at: '2026-12-16T07:59:00Z' },
			{ id: 'sv_day', course_id: 'c1', title: 'SV', bucket: 'today', due_at: '2026-12-15' }
		];
		assert.deepEqual(
			upcomingDueForCourse({ id: 'c1' }, timed, nowMs).map((i) => i.id),
			['night', 'sv_day']
		);
	});
});
