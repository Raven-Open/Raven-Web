import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	assignmentPairKey,
	coursePairKey,
	groupCourses,
	pointsLabel,
	rankAssignmentCandidates,
	rankSvForGc,
	reasonLabel,
	scoreFlags,
	scoreParts,
	splitReasons,
	svCourseMeta
} from './helpers.ts';
import type { AssignmentMatchingResponse, CourseMatchingResponse, SvAssignmentSummary } from '../../api/matching.ts';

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
	// A Missing item with no score reads "— / 20", never 0, and has no percent.
	assert.deepEqual(scoreParts({ ...summary, points_possible: 20, is_missing: true }), {
		points: '— / 20',
		percent: '',
		graded: false
	});
	assert.deepEqual(scoreParts(summary), { points: 'Not graded', percent: '', graded: false });
	// StudentVUE's percent wins over earned / possible; the ratio is only a fallback.
	assert.equal(scoreParts({ ...summary, points_earned: 18, points_possible: 20, percent: 95 }).percent, '95%');
	assert.equal(scoreParts({ ...summary, points_earned: 18, points_possible: 20 }).percent, '90%');
	assert.equal(scoreParts({ ...summary, points_earned: 5, points_possible: 5, is_missing: true }).points, '5 / 5');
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

test('groupCourses ranks available Classroom classes by descending score with alphabetical tie-break', () => {
	const gA = { ...gc('gA'), name: 'Alpha' };
	const gB = { ...gc('gB'), name: 'Beta' };
	const gC = { ...gc('gC'), name: 'Gamma' };
	const gD = { ...gc('gD'), name: 'Delta' };
	const resp: CourseMatchingResponse = {
		sv_courses: [sv('s1')],
		gc_courses: [gC, gA, gB, gD],
		links: [],
		suggestions: [{ sv_course_id: 's1', gc_course_id: 'gB', score: 0.7, reasons: [] }],
		rejections: [],
		pair_scores: {
			's1|gD': 0.9,
			's1|gC': 0.2
		}
	};
	const { groups } = groupCourses(resp);
	// gD (0.9) > gB (0.7 from suggestion) > gC (0.2) > gA (0.0)
	assert.deepEqual(
		groups[0].available.map((c) => c.id),
		['gD', 'gB', 'gC', 'gA']
	);

	// Tie-break alphabetically when scores match
	const tied: CourseMatchingResponse = {
		...resp,
		suggestions: [],
		pair_scores: { 's1|gC': 0.5, 's1|gA': 0.5 }
	};
	assert.deepEqual(
		groupCourses(tied).groups[0].available.map((c) => c.name),
		['Alpha', 'Gamma', 'Beta', 'Delta']
	);
});

test('rankSvForGc sorts descending by pair_scores/suggestions then name', () => {
	const sA = { ...sv('sA'), name: 'Art' };
	const sB = { ...sv('sB'), name: 'Biology' };
	const sC = { ...sv('sC'), name: 'Chemistry' };
	const resp: CourseMatchingResponse = {
		sv_courses: [sC, sB, sA],
		gc_courses: [gc('g1')],
		links: [],
		suggestions: [{ sv_course_id: 'sA', gc_course_id: 'g1', score: 0.6, reasons: [] }],
		rejections: [],
		pair_scores: { 'sC|g1': 0.85, 'sB|g1': 0.6 }
	};
	// sC (0.85) > sA (0.6, 'Art') > sB (0.6, 'Biology')
	assert.deepEqual(
		rankSvForGc('g1', [sC, sB, sA], resp).map((c) => c.id),
		['sC', 'sA', 'sB']
	);
});

test('rankAssignmentCandidates sorts descending by pair_scores/suggestions then label', () => {
	const items = [
		{ id: 'sv3', label: 'Zebra HW' },
		{ id: 'sv1', label: 'Alpha Quiz' },
		{ id: 'sv2', label: 'Beta Lab' },
		{ id: 'sv4', label: 'Delta Essay' }
	];
	const matching: AssignmentMatchingResponse = {
		course_id: 'c1',
		linked_courses: [],
		links: [],
		suggestions: [
			{
				sv_course_id: 'sc',
				sv_assignment_id: 'sv2',
				sv_name: 'Beta Lab',
				sv_due_date: null,
				sv_points_possible: null,
				gc_course_id: 'gc',
				gc_coursework_id: 'w1',
				gc_title: 'Lab',
				gc_due_at: null,
				gc_max_points: null,
				score: 0.75,
				reasons: []
			}
		],
		pair_scores: {
			'sv3|w1': 0.9,
			'sv4|w1': 0.75
		}
	};
	// sv3 (0.9) > sv2 (0.75, 'Beta Lab') > sv4 (0.75, 'Delta Essay') > sv1 (0.0)
	assert.deepEqual(
		rankAssignmentCandidates('w1', items, matching).map((c) => c.id),
		['sv3', 'sv2', 'sv4', 'sv1']
	);
});
