import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cardSecondaryLine, classIcon, compactCardSecondaryLine, upcomingDueForCourse } from './subjectIcon.ts';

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

describe('cardSecondaryLine', () => {
	const base = { missing_count: 0, upcoming_count: 0, teacher: 'Mrs. Patel', period: '3' };

	test('missing work always shows, with or without the strip', () => {
		for (const strip of [true, false]) {
			assert.deepEqual(cardSecondaryLine({ ...base, missing_count: 2, upcoming_count: 4 }, strip), {
				text: '2 missing',
				error: true
			});
		}
	});

	test('drops "N upcoming" while the due-soon strip is on the card', () => {
		assert.deepEqual(cardSecondaryLine({ ...base, upcoming_count: 3 }, true), {
			text: 'Mrs. Patel · Period 3'
		});
		assert.deepEqual(cardSecondaryLine({ ...base, upcoming_count: 3 }, false), { text: '3 upcoming' });
	});

	test('falls back to teacher and period, or nothing', () => {
		assert.deepEqual(cardSecondaryLine({ ...base, teacher: null }, false), { text: 'Period 3' });
		assert.equal(cardSecondaryLine({ missing_count: 0, upcoming_count: 0, teacher: null, period: null }, false), null);
	});
});

describe('compactCardSecondaryLine', () => {
	const base = { missing_count: 0, upcoming_count: 0, teacher: 'Mrs. Patel', period: '3' };
	const essay = { title: 'Essay draft', bucket: 'today' };
	const lab = { title: 'Lab report', bucket: 'tomorrow' };

	test('missing work comes before anything due', () => {
		assert.deepEqual(compactCardSecondaryLine({ ...base, missing_count: 2, upcoming_count: 4 }, [essay, lab]), {
			text: '2 missing',
			error: true
		});
	});

	test('names the first item due today or tomorrow', () => {
		assert.deepEqual(compactCardSecondaryLine({ ...base, upcoming_count: 3 }, [essay]), {
			text: 'Due today · Essay draft'
		});
		assert.deepEqual(compactCardSecondaryLine({ ...base, upcoming_count: 3 }, [lab]), {
			text: 'Due tomorrow · Lab report'
		});
	});

	test('counts the items it does not name', () => {
		assert.deepEqual(compactCardSecondaryLine(base, [essay, lab]), { text: 'Due today · Essay draft (+1)' });
		assert.deepEqual(compactCardSecondaryLine(base, [lab, lab, lab]), { text: 'Due tomorrow · Lab report (+2)' });
	});

	test('falls back to the upcoming count, then teacher and period, or nothing', () => {
		assert.deepEqual(compactCardSecondaryLine({ ...base, upcoming_count: 3 }, []), { text: '3 upcoming' });
		assert.deepEqual(compactCardSecondaryLine(base, []), { text: 'Mrs. Patel · Period 3' });
		assert.equal(
			compactCardSecondaryLine({ missing_count: 0, upcoming_count: 0, teacher: null, period: null }, []),
			null
		);
	});
});
