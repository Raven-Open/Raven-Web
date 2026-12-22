import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
	buildMergedCourseMap,
	buildTeacherEmailHref,
	dueRowStatusLabel,
	extractClassOptions,
	filterDueItems,
	formatDueDate,
	formatPointsAndGain,
	groupDueByBucket,
	hasMultipleSources,
	normalizeDueItemsForMerges,
	oldestSyncedAt,
	resolveCanonicalCourseId,
	resolveDueItemHref,
	safeHttpUrl,
	sortMissingItems,
	sourceIndicator,
	type DueItemLike
} from './helpers.ts';

function makeItem(overrides: Partial<DueItemLike> = {}): DueItemLike {
	return {
		id: 'item-1',
		course_id: 'course-1',
		class_name: 'AP Biology',
		title: 'Lab Report 3',
		due_at: '2026-12-14T23:59:00Z',
		bucket: 'today',
		sources: ['sv', 'gc'],
		is_missing: false,
		is_late: false,
		turned_in_not_entered: false,
		points_possible: 20,
		estimated_gain_pct: null,
		teacher_name: 'Ms. Rivera',
		teacher_email: 'rivera@school.example',
		classroom_url: 'https://classroom.google.com/c/abc/a/def/details',
		assignment_href: '/classes/course-1/assignments/item-1',
		...overrides
	};
}

describe('groupDueByBucket', () => {
	test('groups items in strict order overdue, today, tomorrow, later and omits empty buckets', () => {
		const items = [
			makeItem({ id: 'l1', bucket: 'later', title: 'Final Essay', due_at: '2026-12-20T20:00:00Z' }),
			makeItem({ id: 'o1', bucket: 'overdue', title: 'Worksheet 2', due_at: '2026-12-10T20:00:00Z' }),
			makeItem({ id: 't1', bucket: 'today', title: 'Reading Quiz', due_at: '2026-12-13T18:00:00Z' })
		];

		const groups = groupDueByBucket(items);
		assert.deepEqual(
			groups.map((g) => ({ bucket: g.bucket, label: g.label, ids: g.items.map((i) => i.id) })),
			[
				{ bucket: 'overdue', label: 'Overdue', ids: ['o1'] },
				{ bucket: 'today', label: 'Today', ids: ['t1'] },
				{ bucket: 'later', label: 'Later', ids: ['l1'] }
			]
		);
	});

	test('returns empty array when no items are passed', () => {
		assert.deepEqual(groupDueByBucket([]), []);
	});

	test('sorts items within a bucket by due date ascending, then title', () => {
		const items = [
			makeItem({ id: 'b', bucket: 'today', title: 'Beta', due_at: '2026-12-13T22:00:00Z' }),
			makeItem({ id: 'c', bucket: 'today', title: 'Undated', due_at: null }),
			makeItem({ id: 'a2', bucket: 'today', title: 'Zulu', due_at: '2026-12-13T18:00:00Z' }),
			makeItem({ id: 'a1', bucket: 'today', title: 'Alpha', due_at: '2026-12-13T18:00:00Z' })
		];
		const [group] = groupDueByBucket(items);
		assert.deepEqual(
			group.items.map((i) => i.id),
			['a1', 'a2', 'b', 'c']
		);
	});

	test('promotes timestamped today items past nowMs into overdue while keeping date-only and later times in today', () => {
		const nowMs = Date.parse('2026-12-16T04:57:00Z'); // 8:57 PM PST on Dec 15
		const items = [
			makeItem({ id: 'morning', bucket: 'today', title: 'Morning HW', due_at: '2026-12-15T16:00:00Z' }),
			makeItem({ id: 'night', bucket: 'today', title: 'Night HW', due_at: '2026-12-16T07:59:00Z' }),
			makeItem({ id: 'sv_day', bucket: 'today', title: 'SV Day', due_at: '2026-12-15' })
		];
		const groups = groupDueByBucket(items, nowMs);
		assert.deepEqual(
			groups.map((g) => ({ bucket: g.bucket, ids: g.items.map((i) => i.id) })),
			[
				{ bucket: 'overdue', ids: ['morning'] },
				{ bucket: 'today', ids: ['sv_day', 'night'] }
			]
		);
	});
});

describe('sortMissingItems', () => {
	test('sorts by estimated_gain_pct desc, then points_possible desc, then due date asc', () => {
		const items = [
			makeItem({ id: 'no-gain-low', estimated_gain_pct: null, points_possible: 10, due_at: '2026-12-10T10:00:00Z' }),
			makeItem({ id: 'gain-small', estimated_gain_pct: 1.2, points_possible: 50, due_at: '2026-12-12T10:00:00Z' }),
			makeItem({ id: 'gain-big', estimated_gain_pct: 4.5, points_possible: 20, due_at: '2026-12-13T10:00:00Z' }),
			makeItem({ id: 'no-gain-high-late', estimated_gain_pct: null, points_possible: 40, due_at: '2026-12-12T10:00:00Z' }),
			makeItem({ id: 'no-gain-high-early', estimated_gain_pct: null, points_possible: 40, due_at: '2026-12-09T10:00:00Z' }),
			makeItem({ id: 'no-meta', estimated_gain_pct: null, points_possible: null, due_at: null })
		];

		const sorted = sortMissingItems(items);
		assert.deepEqual(
			sorted.map((i) => i.id),
			['gain-big', 'gain-small', 'no-gain-high-early', 'no-gain-high-late', 'no-gain-low', 'no-meta']
		);
	});
});

describe('formatPointsAndGain', () => {
	test('formats points and positive estimated gain cleanly', () => {
		assert.deepEqual(formatPointsAndGain({ points_possible: 20, estimated_gain_pct: 2.4 }), [
			'20 pts',
			'Up to +2.4% in class'
		]);
		assert.deepEqual(formatPointsAndGain({ points_possible: 12.5, estimated_gain_pct: 3.0 }), [
			'12.5 pts',
			'Up to +3% in class'
		]);
	});

	test('omits estimated gain when null, zero, or negative', () => {
		assert.deepEqual(formatPointsAndGain({ points_possible: 15, estimated_gain_pct: null }), ['15 pts']);
		assert.deepEqual(formatPointsAndGain({ points_possible: 15, estimated_gain_pct: 0 }), ['15 pts']);
		assert.deepEqual(formatPointsAndGain({ points_possible: 15, estimated_gain_pct: -1 }), ['15 pts']);
	});

	test('omits points when null or non-positive', () => {
		assert.deepEqual(formatPointsAndGain({ points_possible: null, estimated_gain_pct: null }), []);
		assert.deepEqual(formatPointsAndGain({ points_possible: 0, estimated_gain_pct: 1.5 }), [
			'Up to +1.5% in class'
		]);
	});
});

describe('buildTeacherEmailHref', () => {
	test('includes teacher email, encoded subject, and polite factual body with no student PII', () => {
		const href = buildTeacherEmailHref(
			makeItem({
				title: 'Lab #3: Enzymes & pH',
				class_name: 'AP Biology',
				teacher_name: 'Ms. Rivera',
				teacher_email: 'rivera@school.example',
				due_at: '2026-12-10T23:59:00Z'
			})
		);

		assert.ok(href.startsWith('mailto:rivera%40school.example?'));
		const url = new URL(href);
		assert.equal(url.searchParams.get('subject'), 'Question about Lab #3: Enzymes & pH (AP Biology)');
		const body = url.searchParams.get('body') ?? '';
		assert.match(body, /^Hi Ms\. Rivera,/);
		assert.match(body, /Google Classroom/);
		assert.match(body, /StudentVUE/);
		assert.doesNotMatch(body, /student id|grade|%/i);
	});

	test('omits recipient when teacher_email is null or invalid', () => {
		const nullEmailHref = buildTeacherEmailHref(
			makeItem({ teacher_email: null, teacher_name: null, title: 'Quiz 4', class_name: 'Chemistry' })
		);
		assert.ok(nullEmailHref.startsWith('mailto:?subject='));
		const url = new URL(nullEmailHref);
		assert.equal(url.searchParams.get('subject'), 'Question about Quiz 4 (Chemistry)');
		assert.match(url.searchParams.get('body') ?? '', /^Hello,/);

		const badEmailHref = buildTeacherEmailHref(
			makeItem({ teacher_email: 'bad@example.com?bcc=evil@example.com' })
		);
		assert.ok(badEmailHref.startsWith('mailto:?subject='));
	});
});

describe('source and filter helpers', () => {
	test('sourceIndicator only labels single-source items in multi-source lists', () => {
		assert.equal(sourceIndicator(['gc'], true), 'Classroom');
		assert.equal(sourceIndicator(['sv'], true), 'StudentVUE');
		assert.equal(sourceIndicator(['sv', 'gc'], true), '');
		assert.equal(sourceIndicator(['gc'], false), '');
	});

	test('hasMultipleSources and extractClassOptions work cleanly', () => {
		const items = [
			makeItem({ id: '1', course_id: 'c2', class_name: 'Chemistry', sources: ['sv'] }),
			makeItem({ id: '2', course_id: 'c1', class_name: 'AP Biology', sources: ['gc'] })
		];
		assert.equal(hasMultipleSources(items), true);
		assert.equal(hasMultipleSources([items[0]]), false);
		assert.deepEqual(extractClassOptions(items), [
			{ course_id: 'c1', class_name: 'AP Biology' },
			{ course_id: 'c2', class_name: 'Chemistry' }
		]);
		assert.deepEqual(
			filterDueItems(items, 'c1', 'all').map((i) => i.id),
			['2']
		);
		assert.deepEqual(
			filterDueItems(items, 'all', 'sv').map((i) => i.id),
			['1']
		);
	});

	test('safeHttpUrl allows http/https only', () => {
		assert.equal(safeHttpUrl('https://classroom.google.com/c/1'), 'https://classroom.google.com/c/1');
		assert.equal(safeHttpUrl('javascript:alert(1)'), null);
		assert.equal(safeHttpUrl(null), null);
	});

	test('oldestSyncedAt picks older valid timestamp', () => {
		assert.equal(
			oldestSyncedAt('2026-12-13T10:00:00Z', '2026-12-13T09:50:00Z'),
			'2026-12-13T09:50:00Z'
		);
		assert.equal(oldestSyncedAt(null, '2026-12-13T09:50:00Z'), '2026-12-13T09:50:00Z');
		assert.equal(oldestSyncedAt(null, null), null);
	});

	test('dueRowStatusLabel prioritizes turned_in_not_entered, missing, late', () => {
		assert.deepEqual(
			dueRowStatusLabel({ turned_in_not_entered: true, is_missing: true, is_late: true }),
			{ label: 'Turned in, not entered', tone: 'primary' }
		);
		assert.deepEqual(
			dueRowStatusLabel({ turned_in_not_entered: false, is_missing: true, is_late: true }),
			{ label: 'Missing', tone: 'error' }
		);
		assert.deepEqual(
			dueRowStatusLabel({ turned_in_not_entered: false, is_missing: false, is_late: true }),
			{ label: 'Late', tone: 'neutral' }
		);
		assert.equal(
			dueRowStatusLabel({ turned_in_not_entered: false, is_missing: false, is_late: false }),
			null
		);
	});
});

describe('formatDueDate', () => {
	// 2026-12-13 12:00 PM PST (UTC-8)
	const now = new Date('2026-12-13T20:00:00Z');

	test('renders 11:59 PM Pacific as a real time (no EOD)', () => {
		// 2026-12-15 11:59 PM PST = 2026-12-16T07:59:00Z
		assert.equal(formatDueDate('2026-12-16T07:59:00Z', 'later', now), 'Dec 15, 11:59 PM');
		// 2026-12-13 11:59 PM PST = 2026-12-14T07:59:00Z
		assert.equal(formatDueDate('2026-12-14T07:59:00Z', undefined, now), 'Today, 11:59 PM');
		assert.equal(formatDueDate('2026-12-14T07:59:00Z', 'today', now), '11:59 PM');
	});

	test('hides time for past-day overdue items', () => {
		// 2026-12-11 11:59 PM PST = 2026-12-12T07:59:00Z
		assert.equal(formatDueDate('2026-12-12T07:59:00Z', 'overdue', now), 'Dec 11');
		// 2026-12-11 8:30 AM PST = 2026-12-11T16:30:00Z
		assert.equal(formatDueDate('2026-12-11T16:30:00Z', 'overdue', now), 'Dec 11');
	});

	test('keeps time for same-day overdue items', () => {
		// 2026-12-13 8:30 AM PST = 2026-12-13T16:30:00Z
		assert.equal(formatDueDate('2026-12-13T16:30:00Z', 'overdue', now), 'Today, 8:30 AM');
	});

	test('formats date-only strings without time or timezone shift', () => {
		assert.equal(formatDueDate('2026-12-15', 'later', now), 'Dec 15');
		assert.equal(formatDueDate(null, 'today', now), '');
		assert.equal(formatDueDate('not-a-date', 'today', now), '');
	});
});

describe('resolveDueItemHref', () => {
	test('links SV-only items to the native StudentVUE assignment page', () => {
		assert.equal(
			resolveDueItemHref({
				id: 'sv:course-1:98765',
				course_id: 'course-1',
				sources: ['sv'],
				classroom_url: null,
				assignment_href: '/classes/course-1'
			}),
			'/classes/course-1/sv/98765'
		);
	});

	test('prefers sv_assignment_id for SV-only items when present', () => {
		assert.equal(
			resolveDueItemHref({
				id: 'item-1',
				course_id: 'course-1',
				sources: ['sv'],
				sv_assignment_id: 'abc/123',
				classroom_url: null,
				assignment_href: '/classes/course-1'
			}),
			'/classes/course-1/sv/abc%2F123'
		);
	});

	test('keeps GC and paired items on assignment_href', () => {
		assert.equal(
			resolveDueItemHref({
				id: 'sv:course-1:98765',
				course_id: 'course-1',
				sources: ['sv', 'gc'],
				classroom_url: null,
				assignment_href: '/classes/course-1/assignments/w1'
			}),
			'/classes/course-1/assignments/w1'
		);
		assert.equal(
			resolveDueItemHref({
				id: 'gc:course-1:w1',
				course_id: 'course-1',
				sources: ['gc'],
				classroom_url: 'https://classroom.google.com/c/a/b/details',
				assignment_href: '/classes/course-1/assignments/w1'
			}),
			'/classes/course-1/assignments/w1'
		);
	});
});

describe('merged course helpers', () => {
	test('linked APUSH Period 5 (GC) and AP US History (HP) (SV) normalize to one class', () => {
		const courseMap = buildMergedCourseMap([
			{
				id: 'gc-apush-5',
				source: 'gc',
				name: 'APUSH Period 5',
				linked_course_ids: ['sv-apush-hp']
			},
			{
				id: 'sv-apush-hp',
				source: 'sv',
				name: 'AP US History (HP)',
				linked_course_ids: ['gc-apush-5']
			},
			{
				id: 'gc-chem',
				source: 'gc',
				name: 'Chemistry'
			}
		]);

		const items = [
			makeItem({
				id: 'gc:gc-apush-5:a1',
				course_id: 'gc-apush-5',
				class_name: 'APUSH Period 5',
				sources: ['gc'],
				assignment_href: '/classes/gc-apush-5/assignments/a1'
			}),
			makeItem({
				id: 'sv:sv-apush-hp:99',
				course_id: 'sv-apush-hp',
				class_name: 'AP US History (HP)',
				sources: ['sv'],
				assignment_href: '/classes/sv-apush-hp/sv/99'
			}),
			makeItem({
				id: 'gc:gc-chem:c1',
				course_id: 'gc-chem',
				class_name: 'Chemistry',
				sources: ['gc'],
				assignment_href: '/classes/gc-chem/assignments/c1'
			})
		];

		const normalized = normalizeDueItemsForMerges(items, courseMap);

		// Preserves item id and assignment_href while normalizing course_id and class_name.
		assert.equal(normalized[0].id, 'gc:gc-apush-5:a1');
		assert.equal(normalized[0].assignment_href, '/classes/gc-apush-5/assignments/a1');
		assert.equal(normalized[0].course_id, 'sv-apush-hp');
		assert.equal(normalized[0].class_name, 'AP US History (HP)');
		assert.equal(normalized[2].course_id, 'gc-chem');
		assert.equal(normalized[2].class_name, 'Chemistry');

		assert.deepEqual(extractClassOptions(normalized), [
			{ course_id: 'sv-apush-hp', class_name: 'AP US History (HP)' },
			{ course_id: 'gc-chem', class_name: 'Chemistry' }
		]);

		const canonicalFromGc = resolveCanonicalCourseId('gc-apush-5', courseMap);
		assert.equal(canonicalFromGc, 'sv-apush-hp');
		assert.equal(resolveCanonicalCourseId('sv-apush-hp', courseMap), 'sv-apush-hp');
		assert.equal(resolveCanonicalCourseId('gc-chem', courseMap), 'gc-chem');

		assert.deepEqual(
			filterDueItems(normalized, canonicalFromGc, 'all').map((i) => i.id),
			['gc:gc-apush-5:a1', 'sv:sv-apush-hp:99']
		);
	});

	test('buildMergedCourseMap handles one-sided link declarations', () => {
		const courseMap = buildMergedCourseMap([
			{
				id: 'gc-apush-5',
				source: 'gc',
				name: 'APUSH Period 5',
				linked_course_ids: ['sv-apush-hp']
			},
			{
				id: 'sv-apush-hp',
				source: 'sv',
				name: 'AP US History (HP)'
			}
		]);

		assert.equal(resolveCanonicalCourseId('gc-apush-5', courseMap), 'sv-apush-hp');
		assert.deepEqual(courseMap.get('gc-apush-5'), {
			course_id: 'sv-apush-hp',
			class_name: 'AP US History (HP)'
		});
	});
});
