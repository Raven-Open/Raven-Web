import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	assignmentPairKey,
	coursePairKey,
	groupCourses,
	pointsLabel,
	reasonLabel,
	scoreFlags,
	scoreParts,
	splitReasons,
	svCourseMeta
} from './helpers.ts';
import type { CourseMatchingResponse, SvAssignmentSummary } from '../../api/matching.ts';

const sv = (id: string) => ({
	id,
	external_id: id,
	name: id.toUpperCase(),
	period: null,
	teacher: null,
	room: null,
	google_classroom_url: null
});
const gc = (id: string) => ({ id, external_id: id, name: id.toUpperCase(), room: null, google_classroom_url: null });

const data: CourseMatchingResponse = {
	sv_courses: [sv('s1'), sv('s2'), sv('s3')],
	gc_courses: [gc('g1'), gc('g2'), gc('g3')],
	links: [
		{ sv_course_id: 's1', gc_course_id: 'g1', source: 'auto' },
		{ sv_course_id: 's1', gc_course_id: 'g2', source: 'manual' },
		{ sv_course_id: 's2', gc_course_id: 'g1', source: 'manual' },
		{ sv_course_id: 's2', gc_course_id: 'gone', source: 'manual' }
	],
	suggestions: [
		{ sv_course_id: 's3', gc_course_id: 'g3', score: 0.6, reasons: [] },
		{ sv_course_id: 's3', gc_course_id: 'gone', score: 0.6, reasons: [] }
	],
	rejections: []
};

test('groupCourses handles many-to-many links, unlinked classes and unknown ids', () => {
	const { groups, classroomOnly, suggestions } = groupCourses(data);
	assert.deepEqual(
		groups.map((g) => [g.course.id, g.linked.map((l) => l.course.id), g.available.map((c) => c.id)]),
		[
			['s1', ['g1', 'g2'], ['g3']],
			['s2', ['g1'], ['g3']],
			['s3', [], ['g3']]
		]
	);
	assert.deepEqual(classroomOnly.map((c) => c.id), ['g3']);
	assert.deepEqual(suggestions.map((s) => s.gc.id), ['g3']);
});

test('a Classroom class linked to one StudentVUE class is not offered to another', () => {
	const { groups } = groupCourses({
		...data,
		links: [{ sv_course_id: 's1', gc_course_id: 'g1', source: 'manual' }]
	});
	const available = (id: string) => groups.find((g) => g.course.id === id)?.available.map((c) => c.id);
	assert.deepEqual(available('s1'), ['g2', 'g3']);
	assert.deepEqual(available('s2'), ['g2', 'g3']);
	assert.ok(!available('s2')?.includes('g1'));
});

test('groupCourses keeps Classroom classes when there are no StudentVUE classes', () => {
	const { groups, classroomOnly } = groupCourses({ ...data, sv_courses: [], links: [], suggestions: [] });
	assert.equal(groups.length, 0);
	assert.equal(classroomOnly.length, 3);
});

test('pair keys do not collide across id boundaries', () => {
	assert.notEqual(
		coursePairKey({ sv_course_id: 'a|b', gc_course_id: 'c' }),
		coursePairKey({ sv_course_id: 'a', gc_course_id: 'b|c' })
	);
	const base = { sv_course_id: 's', sv_assignment_id: '1', gc_course_id: 'g', gc_coursework_id: '2' };
	assert.notEqual(assignmentPairKey(base), assignmentPairKey({ ...base, gc_coursework_id: '3' }));
});

test('svCourseMeta, reasonLabel and pointsLabel', () => {
	assert.equal(svCourseMeta({ period: '3', teacher: 'Ms. Lee' }), 'Period 3 · Ms. Lee');
	assert.equal(svCourseMeta({ period: null, teacher: null }), '');
	assert.equal(reasonLabel('Similar name'), 'Similar name');
	assert.equal(reasonLabel('teacher_match'), 'Teacher match');
	assert.equal(pointsLabel(20), '20 pts');
	assert.equal(pointsLabel(1), '1 pt');
	assert.equal(pointsLabel(0), '0 pts');
	assert.equal(pointsLabel(null), '');
});

test('splitReasons separates positive and negative rationales', () => {
	assert.deepEqual(
		splitReasons([
			'Titles match',
			'Same number',
			'Due dates 2 days apart',
			'Due dates 20 days apart',
			'Different points',
			'Different period',
			'Different course level',
			'Teacher name match'
		]),
		{
			pros: ['Titles match', 'Same number', 'Due dates 2 days apart', 'Teacher name match'],
			cons: ['Due dates 20 days apart', 'Different points', 'Different period', 'Different course level']
		}
	);
});

const summary: SvAssignmentSummary = {
	name: 'HW 1',
	due_date: null,
	score: null,
	points_earned: null,
	points_possible: null,
	percent: null,
	is_missing: false,
	is_late: false,
	is_excused: false
};

test('scoreParts prefers points, then the portal score text, then percent', () => {
	assert.deepEqual(scoreParts({ ...summary, points_earned: 18, points_possible: 20, percent: 90 }), {
		points: '18 / 20',
		percent: '90%',
		graded: true
	});
	assert.equal(scoreParts({ ...summary, points_earned: 0, points_possible: 10, percent: 0 }).points, '0 / 10');
	assert.equal(scoreParts({ ...summary, points_earned: 5 }).points, '5 pts');
	assert.equal(scoreParts({ ...summary, score: '4 out of 4' }).points, '4 out of 4');
	assert.deepEqual(scoreParts({ ...summary, percent: 87.25 }), { points: '', percent: '87.3%', graded: true });
	assert.deepEqual(scoreParts({ ...summary, points_possible: 20 }), {
		points: 'Not graded',
		percent: '',
		graded: false
	});
});

test('scoreFlags: excused wins over missing', () => {
	assert.deepEqual(scoreFlags(summary), []);
	assert.deepEqual(scoreFlags({ ...summary, is_missing: true, is_late: true }), [
		{ label: 'Missing', error: true },
		{ label: 'Late', error: false }
	]);
	assert.deepEqual(scoreFlags({ ...summary, is_missing: true, is_excused: true }), [
		{ label: 'Excused', error: false }
	]);
});
