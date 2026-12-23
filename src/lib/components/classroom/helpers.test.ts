import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	checkLinks,
	isClassroomCourse,
	filterItems,
	groupByTopic,
	isSafeHttpUrl,
	isoToLocalInput,
	itemKind,
	itemTypeLabel,
	localInputToIso,
	safeHttpUrl
} from './helpers.ts';

test('isSafeHttpUrl allows http and https only', () => {
	assert.equal(isSafeHttpUrl('https://classroom.google.com/c/abc'), true);
	assert.equal(isSafeHttpUrl('http://example.com/a?b=1'), true);
	assert.equal(isSafeHttpUrl('  https://example.com  '), true);
});

test('isSafeHttpUrl rejects dangerous and malformed values', () => {
	for (const bad of [
		'javascript:alert(1)',
		'JaVaScRiPt:alert(1)',
		' javascript:alert(1)',
		'java\nscript:alert(1)',
		'data:text/html,<script>alert(1)</script>',
		'vbscript:msgbox(1)',
		'file:///etc/passwd',
		'ftp://example.com',
		'//example.com',
		'/relative/path',
		'example.com',
		'https://',
		'https://exa mple.com',
		'',
		'   '
	]) {
		assert.equal(isSafeHttpUrl(bad), false, `should reject ${JSON.stringify(bad)}`);
	}
	assert.equal(isSafeHttpUrl(null), false);
	assert.equal(isSafeHttpUrl(undefined), false);
});

test('safeHttpUrl returns the normalised href', () => {
	assert.equal(safeHttpUrl('https://Example.com'), 'https://example.com/');
	assert.equal(safeHttpUrl('javascript:alert(1)'), null);
});

const topics = [
	{ topic_id: 't1', name: 'Unit 1' },
	{ topic_id: 't2', name: 'Unit 2' },
	{ topic_id: 't3', name: 'Empty unit' }
];

function item(title: string, topic_id: string | null, item_type = 'ASSIGNMENT') {
	return { title, topic_id, item_type, due_at: null };
}

test('groupByTopic keeps topic order, drops empty topics and puts the rest under "No topic"', () => {
	const groups = groupByTopic(topics, [
		item('c', 't2'),
		item('a', 't1'),
		item('loose', null),
		item('b', 't1'),
		item('stale', 'deleted-topic')
	]);
	assert.deepEqual(
		groups.map((g) => [g.topicId, g.name, g.items.map((i) => i.title)]),
		[
			['t1', 'Unit 1', ['a', 'b']],
			['t2', 'Unit 2', ['c']],
			[null, 'No topic', ['loose', 'stale']]
		]
	);
});

test('groupByTopic with no items returns no groups', () => {
	assert.deepEqual(groupByTopic(topics, []), []);
});

test('filterItems matches type and title search', () => {
	const items = [
		item('Essay draft', 't1', 'ASSIGNMENT'),
		item('Reading notes', 't1', 'COURSE_WORK_MATERIAL'),
		item('Quick check', 't2', 'MULTIPLE_CHOICE_QUESTION'),
		item('Poll', 't2', 'SHORT_ANSWER_QUESTION')
	];
	assert.equal(filterItems(items, 'all', '').length, 4);
	assert.deepEqual(
		filterItems(items, 'question', '').map((i) => i.title),
		['Quick check', 'Poll']
	);
	assert.deepEqual(
		filterItems(items, 'material', '').map((i) => i.title),
		['Reading notes']
	);
	assert.deepEqual(
		filterItems(items, 'all', '  ESSAY ').map((i) => i.title),
		['Essay draft']
	);
	assert.deepEqual(filterItems(items, 'assignment', 'notes'), []);
});

test('itemKind maps Classroom work types', () => {
	assert.equal(itemKind('ASSIGNMENT'), 'assignment');
	assert.equal(itemKind('assignment'), 'assignment');
	assert.equal(itemKind('COURSE_WORK_MATERIAL'), 'material');
	assert.equal(itemKind('SHORT_ANSWER_QUESTION'), 'question');
	assert.equal(itemKind('SOMETHING_NEW'), 'other');
});

test('itemKind and itemTypeLabel understand the exact slugs the server sends', () => {
	assert.equal(itemKind('assignment'), 'assignment');
	assert.equal(itemKind('short_answer'), 'question');
	assert.equal(itemKind('multiple_choice'), 'question');
	assert.equal(itemKind('material'), 'material');
	assert.equal(itemKind('SHORT_ANSWER_QUESTION'), 'question');
	assert.equal(itemKind('MULTIPLE_CHOICE_QUESTION'), 'question');
	assert.equal(itemKind('QUESTION'), 'question');
	assert.equal(itemTypeLabel('short_answer'), 'Question');
	assert.equal(itemTypeLabel('multiple_choice'), 'Question');
	assert.equal(itemTypeLabel('material'), 'Material');
	assert.equal(itemTypeLabel('assignment'), 'Assignment');
	assert.equal(itemTypeLabel('mystery'), 'Classwork');
});

test('the Question filter matches the server slugs', () => {
	const row = (item_type: string, title: string) => ({ item_type, title, topic_id: null, due_at: null });
	const items = [
		row('assignment', 'Lab'),
		row('short_answer', 'Why?'),
		row('multiple_choice', 'Pick one'),
		row('material', 'Slides')
	];
	assert.deepEqual(
		filterItems(items, 'question', '').map((i) => i.title),
		['Why?', 'Pick one']
	);
	assert.deepEqual(
		filterItems(items, 'material', '').map((i) => i.title),
		['Slides']
	);
});

test('isClassroomCourse is true only for Classroom rows', () => {
	assert.equal(isClassroomCourse({ source: 'gc' }), true);
	assert.equal(isClassroomCourse({ source: 'sv' }), false);
	assert.equal(isClassroomCourse(null), false);
});

test('checkLinks validates every row and fills in a title', () => {
	const ok = checkLinks([
		{ title: ' Khan Academy ', url: 'https://khanacademy.org/x' },
		{ title: '', url: 'http://example.com/page' }
	]);
	assert.equal(ok.ok, true);
	assert.deepEqual(ok.links, [
		{ title: 'Khan Academy', url: 'https://khanacademy.org/x' },
		{ title: 'example.com', url: 'http://example.com/page' }
	]);

	const bad = checkLinks([
		{ title: 'fine', url: 'https://example.com' },
		{ title: 'evil', url: 'javascript:alert(1)' }
	]);
	assert.equal(bad.ok, false);
	assert.equal(bad.errors[0], null);
	assert.match(bad.errors[1] ?? '', /http/);
});

test('datetime-local conversion round-trips and handles empties', () => {
	const iso = '2026-12-09T15:30:00.000Z';
	assert.equal(localInputToIso(isoToLocalInput(iso)), iso);
	assert.equal(isoToLocalInput(null), '');
	assert.equal(isoToLocalInput('nonsense'), '');
	assert.equal(localInputToIso(''), null);
});

test('submissionInfo and isOverdue', async () => {
	const { submissionInfo, isOverdue } = await import('./helpers.ts');
	assert.deepEqual(submissionInfo('TURNED_IN'), { label: 'Turned in', tone: 'done' });
	assert.deepEqual(submissionInfo('CREATED'), { label: 'Not turned in', tone: 'open' });
	assert.equal(submissionInfo(null), null);
	assert.equal(submissionInfo('SOMETHING_NEW')?.label, 'Something new');
	const now = Date.parse('2026-12-09T12:00:00Z');
	assert.equal(isOverdue('2026-12-08T12:00:00Z', 'CREATED', now), true);
	assert.equal(isOverdue('2026-12-08T12:00:00Z', 'TURNED_IN', now), false);
	assert.equal(isOverdue('2026-12-10T12:00:00Z', 'CREATED', now), false);
	assert.equal(isOverdue(null, 'CREATED', now), false);
});

test('normalizeDescription ignores empty and unchanged text', async () => {
	const { normalizeDescription } = await import('./helpers.ts');
	assert.equal(normalizeDescription('  ', 'Read chapter 4'), null);
	assert.equal(normalizeDescription('Read chapter 4\r\n', 'Read chapter 4'), null);
	assert.equal(normalizeDescription('Read chapter 4 and 5', 'Read chapter 4'), 'Read chapter 4 and 5');
	assert.equal(normalizeDescription('Mine', null), 'Mine');
});

test('classroomDueBadge transitions Overdue -> Missing at 7 days, mutes after 14 days, respects SV missing, and marks Due soon within 3 days', async () => {
	const { classroomDueBadge, GC_OVERDUE_TO_MISSING_DAYS, GC_MISSING_MUTE_DAYS, DUE_SOON_DAYS } = await import(
		'./helpers.ts'
	);
	assert.equal(GC_OVERDUE_TO_MISSING_DAYS, 7);
	assert.equal(GC_MISSING_MUTE_DAYS, 14);
	assert.equal(DUE_SOON_DAYS, 3);

	const now = Date.parse('2026-12-13T18:00:00Z');
	const day = 86_400_000;

	// Done always wins
	assert.deepEqual(
		classroomDueBadge(new Date(now - 10 * day).toISOString(), 'TURNED_IN', true, now),
		{ label: 'Turned in', tone: 'done' }
	);
	assert.deepEqual(
		classroomDueBadge(new Date(now + 1 * day).toISOString(), 'RETURNED', false, now),
		{ label: 'Returned', tone: 'done' }
	);

	// Past due < 7 calendar days -> Overdue (Dec 13 10:00 AM PT minus 6 days = Dec 7 10:00 AM PT)
	assert.deepEqual(
		classroomDueBadge(new Date(now - 2 * day).toISOString(), 'CREATED', false, now),
		{ label: 'Overdue', tone: 'error' }
	);
	assert.deepEqual(
		classroomDueBadge(new Date(now - 6 * day).toISOString(), 'NEW', false, now),
		{ label: 'Overdue', tone: 'error' }
	);

	// Past due >= 7 calendar days -> Missing
	assert.deepEqual(
		classroomDueBadge(new Date(now - 7 * day).toISOString(), 'CREATED', false, now),
		{ label: 'Missing', tone: 'error' }
	);
	assert.deepEqual(
		classroomDueBadge(new Date(now - 12 * day).toISOString(), null, false, now),
		{ label: 'Missing', tone: 'error' }
	);
	assert.deepEqual(
		classroomDueBadge(new Date(now - 14 * day).toISOString(), 'CREATED', false, now),
		{ label: 'Missing', tone: 'error' }
	);

	// Past due > 14 calendar days without SV missing -> muted Missing
	assert.deepEqual(
		classroomDueBadge(new Date(now - 15 * day).toISOString(), 'CREATED', false, now),
		{ label: 'Missing', tone: 'muted' }
	);

	// Past due > 14 calendar days with SV missing -> emphasized Missing (error)
	assert.deepEqual(
		classroomDueBadge(new Date(now - 20 * day).toISOString(), 'CREATED', true, now),
		{ label: 'Missing', tone: 'error' }
	);

	// Past due 8 calendar days (within 14d) with non-missing SV score -> muted Missing
	assert.deepEqual(
		classroomDueBadge(new Date(now - 8 * day).toISOString(), 'CREATED', false, now, true),
		{ label: 'Missing', tone: 'muted' }
	);

	// Past due 8 calendar days without SV score -> emphasized Missing (error)
	assert.deepEqual(
		classroomDueBadge(new Date(now - 8 * day).toISOString(), 'CREATED', false, now, false),
		{ label: 'Missing', tone: 'error' }
	);

	// Past due 8 calendar days with SV missing AND SV score -> always emphasized Missing (error)
	assert.deepEqual(
		classroomDueBadge(new Date(now - 8 * day).toISOString(), 'CREATED', true, now, true),
		{ label: 'Missing', tone: 'error' }
	);

	// Pacific calendar-day cutoffs:
	// Dec 6 11:59 PM PT (2026-12-07T07:59:00Z) viewed Dec 13 12:05 AM PT (2026-12-13T08:05:00Z)
	// = 7 calendar days (only ~6.004 elapsed days) -> Missing
	assert.deepEqual(
		classroomDueBadge('2026-12-07T07:59:00Z', 'CREATED', false, Date.parse('2026-12-13T08:05:00Z')),
		{ label: 'Missing', tone: 'error' }
	);
	// Dec 16 11:59 PM PT (2026-12-17T07:59:00Z) viewed Dec 13 6:00 PM PT (2026-12-14T02:00:00Z)
	// = 3 calendar days (~3.25 elapsed days) -> Due soon
	assert.deepEqual(
		classroomDueBadge('2026-12-17T07:59:00Z', 'CREATED', false, Date.parse('2026-12-14T02:00:00Z')),
		{ label: 'Due soon', tone: 'warn' }
	);

	// Past due < 7 days but SV marked missing -> Missing
	assert.deepEqual(
		classroomDueBadge(new Date(now - 1 * day).toISOString(), 'CREATED', true, now),
		{ label: 'Missing', tone: 'error' }
	);

	// Upcoming <= 3 days -> Due soon (warn)
	assert.deepEqual(
		classroomDueBadge(new Date(now + 2 * day).toISOString(), 'CREATED', false, now),
		{ label: 'Due soon', tone: 'warn' }
	);
	assert.deepEqual(
		classroomDueBadge(new Date(now + 3 * day).toISOString(), 'NEW', false, now),
		{ label: 'Due soon', tone: 'warn' }
	);

	// Upcoming > 3 days -> neutral submission label or null
	assert.deepEqual(
		classroomDueBadge(new Date(now + 4 * day).toISOString(), 'CREATED', false, now),
		{ label: 'Not turned in', tone: 'neutral' }
	);
	assert.equal(
		classroomDueBadge(new Date(now + 4 * day).toISOString(), null, false, now),
		null
	);
});

test('itemStatusKey covers all 6 statuses and returns null for materials', async () => {
	const { itemStatusKey } = await import('./helpers.ts');
	const now = Date.parse('2026-12-13T18:00:00Z');
	const day = 86_400_000;

	assert.equal(itemStatusKey(new Date(now - 2 * day).toISOString(), 'RETURNED', false, now), 'returned');
	assert.equal(itemStatusKey(new Date(now - 2 * day).toISOString(), 'TURNED_IN', true, now), 'turned_in');
	// Missing: both error (7–14 days or SV missing) and muted (> 14 days)
	assert.equal(itemStatusKey(new Date(now - 8 * day).toISOString(), 'CREATED', false, now), 'missing');
	assert.equal(itemStatusKey(new Date(now - 20 * day).toISOString(), 'CREATED', false, now), 'missing');
	assert.equal(itemStatusKey(new Date(now - 1 * day).toISOString(), 'CREATED', true, now), 'missing');
	// Overdue: < 7 days, not done, not SV missing
	assert.equal(itemStatusKey(new Date(now - 2 * day).toISOString(), 'CREATED', false, now), 'overdue');
	// Due soon: upcoming <= 3 days
	assert.equal(itemStatusKey(new Date(now + 2 * day).toISOString(), 'NEW', false, now), 'due_soon');
	// Not turned in: upcoming > 3 days or no due date with open state
	assert.equal(itemStatusKey(new Date(now + 5 * day).toISOString(), 'CREATED', false, now), 'not_turned_in');
	assert.equal(itemStatusKey(null, 'CREATED', false, now), 'not_turned_in');
	// Materials / no submission state and no due date -> null
	assert.equal(itemStatusKey(null, null, false, now), null);

	// Manual ignore classifies under 'ignored' (even with SV Missing) unless done.
	assert.equal(itemStatusKey(new Date(now - 2 * day).toISOString(), 'CREATED', false, now, true), 'ignored');
	assert.equal(itemStatusKey(new Date(now - 8 * day).toISOString(), 'CREATED', false, now, true), 'ignored');
	assert.equal(itemStatusKey(new Date(now + 2 * day).toISOString(), 'NEW', false, now, true), 'ignored');
	assert.equal(itemStatusKey(new Date(now - 2 * day).toISOString(), 'CREATED', true, now, true, false), 'ignored');
	assert.equal(itemStatusKey(new Date(now - 2 * day).toISOString(), 'TURNED_IN', false, now, true), 'turned_in');
	assert.equal(itemStatusKey(new Date(now - 2 * day).toISOString(), 'RETURNED', false, now, true), 'returned');

	// Automatic rule ignore never hides SV Missing.
	assert.equal(itemStatusKey(new Date(now - 2 * day).toISOString(), 'CREATED', true, now, true, true), 'missing');
	assert.equal(itemStatusKey(new Date(now - 2 * day).toISOString(), 'CREATED', false, now, true, true), 'ignored');
});

test('resolveClassworkBadgeState distinguishes manual vs rule ignore while preserving SV Late/Excused and done pills', async () => {
	const { resolveClassworkBadgeState } = await import('./helpers.ts');

	// Overdue + SV Late while ignored -> shows Ignored AND leaves SV Late pill visible.
	assert.deepEqual(
		resolveClassworkBadgeState({ label: 'Overdue', tone: 'error' }, { is_late: true }, true),
		{ badge: { label: 'Ignored', tone: 'muted' }, hideSvFlags: false, suppressed: true }
	);

	// GC Missing + SV Excused while ignored -> shows Ignored AND leaves SV Excused pill visible.
	assert.deepEqual(
		resolveClassworkBadgeState({ label: 'Missing', tone: 'error' }, { is_excused: true }, true),
		{ badge: { label: 'Ignored', tone: 'muted' }, hideSvFlags: false, suppressed: true }
	);

	// Due soon without SV flags while ignored -> Ignored only.
	assert.deepEqual(
		resolveClassworkBadgeState({ label: 'Due soon', tone: 'warn' }, null, true),
		{ badge: { label: 'Ignored', tone: 'muted' }, hideSvFlags: true, suppressed: true }
	);

	// Manual ignore (ignoredByRule=false) shows Ignored even when SV flags Missing.
	assert.deepEqual(
		resolveClassworkBadgeState({ label: 'Missing', tone: 'error' }, { is_missing: true }, true, false),
		{ badge: { label: 'Ignored', tone: 'muted' }, hideSvFlags: true, suppressed: true }
	);
	assert.deepEqual(
		resolveClassworkBadgeState({ label: 'Missing', tone: 'error' }, { is_missing: true, is_late: true }, true, false),
		{ badge: { label: 'Ignored', tone: 'muted' }, hideSvFlags: false, suppressed: true }
	);

	// Automatic rule ignore (ignoredByRule=true) NEVER hides SV Missing.
	assert.deepEqual(
		resolveClassworkBadgeState({ label: 'Missing', tone: 'error' }, { is_missing: true }, true, true),
		{ badge: { label: 'Missing', tone: 'error' }, hideSvFlags: true, suppressed: false }
	);
	assert.deepEqual(
		resolveClassworkBadgeState({ label: 'Overdue', tone: 'error' }, { is_late: true }, true, true),
		{ badge: { label: 'Ignored', tone: 'muted' }, hideSvFlags: false, suppressed: true }
	);

	// Turned in / Returned are never replaced by Ignored.
	assert.deepEqual(
		resolveClassworkBadgeState({ label: 'Turned in', tone: 'done' }, { is_late: true }, true),
		{ badge: { label: 'Late', tone: 'neutral' }, hideSvFlags: true, suppressed: false }
	);

	// Non-ignored item keeps unified single-pill behavior.
	assert.deepEqual(
		resolveClassworkBadgeState({ label: 'Overdue', tone: 'error' }, { is_late: true }, false),
		{ badge: { label: 'Overdue', tone: 'error' }, hideSvFlags: true, suppressed: false }
	);
});

test('singleMaterialUrl returns normalised URL only for exact length 1 valid link', async () => {
	const { singleMaterialUrl } = await import('./helpers.ts');
	assert.equal(singleMaterialUrl(null), null);
	assert.equal(singleMaterialUrl(undefined), null);
	assert.equal(singleMaterialUrl([]), null);
	assert.equal(singleMaterialUrl([{ url: 'https://Example.com/doc' }]), 'https://example.com/doc');
	assert.equal(singleMaterialUrl([{ url: 'javascript:alert(1)' }]), null);
	assert.equal(
		singleMaterialUrl([{ url: 'https://example.com/a' }, { url: 'https://example.com/b' }]),
		null
	);
});

test('hasSvScore checks non-missing earned points, percent, or score text', async () => {
	const { hasSvScore } = await import('./helpers.ts');
	assert.equal(hasSvScore(null), false);
	assert.equal(hasSvScore(undefined), false);
	assert.equal(hasSvScore({ is_missing: false, points_earned: null, percent: null, score: null }), false);
	assert.equal(hasSvScore({ is_missing: false, points_earned: null, percent: null, score: '   ' }), false);
	assert.equal(hasSvScore({ is_missing: true, points_earned: 0, percent: 0, score: '0 / 10' }), false);
	assert.equal(hasSvScore({ is_missing: false, points_earned: 0, percent: null, score: null }), true);
	assert.equal(hasSvScore({ is_missing: false, points_earned: 8, percent: null, score: null }), true);
	assert.equal(hasSvScore({ is_missing: false, points_earned: null, percent: 90, score: null }), true);
	assert.equal(hasSvScore({ is_missing: false, points_earned: null, percent: null, score: '9/10' }), true);
	assert.equal(hasSvScore({ is_missing: false, points_earned: Number.NaN, percent: Number.POSITIVE_INFINITY, score: '' }), false);
});

test('resolveClassworkStatusBadge deduplicates identical states and picks the worse state', async () => {
	const { resolveClassworkStatusBadge } = await import('./helpers.ts');
	// Same state (both Missing) -> only 1 Missing
	assert.deepEqual(
		resolveClassworkStatusBadge({ label: 'Missing', tone: 'error' }, { is_missing: true }),
		{ label: 'Missing', tone: 'error' }
	);
	// Different states: SV Missing beats GC Turned in / Overdue / Due soon
	assert.deepEqual(
		resolveClassworkStatusBadge({ label: 'Turned in', tone: 'done' }, { is_missing: true }),
		{ label: 'Missing', tone: 'error' }
	);
	assert.deepEqual(
		resolveClassworkStatusBadge({ label: 'Overdue', tone: 'error' }, { is_missing: true }),
		{ label: 'Missing', tone: 'error' }
	);
	// Different states: GC Overdue beats SV Late; SV Late beats GC Turned in
	assert.deepEqual(
		resolveClassworkStatusBadge({ label: 'Overdue', tone: 'error' }, { is_late: true }),
		{ label: 'Overdue', tone: 'error' }
	);
	assert.deepEqual(
		resolveClassworkStatusBadge({ label: 'Turned in', tone: 'done' }, { is_late: true }),
		{ label: 'Late', tone: 'neutral' }
	);
	// Muted Missing loses to SV Late / Overdue / Missing error
	assert.deepEqual(
		resolveClassworkStatusBadge({ label: 'Missing', tone: 'muted' }, { is_late: true }),
		{ label: 'Late', tone: 'neutral' }
	);
	// Only GC badge or only SV flag
	assert.deepEqual(
		resolveClassworkStatusBadge({ label: 'Returned', tone: 'done' }, { is_missing: false }),
		{ label: 'Returned', tone: 'done' }
	);
	assert.deepEqual(
		resolveClassworkStatusBadge(null, { is_excused: true }),
		{ label: 'Excused', tone: 'neutral' }
	);
	assert.equal(resolveClassworkStatusBadge(null, null), null);
});

test('matchesStatusFilter groups the detailed statuses into To do, Missing, Done and Ignored', async () => {
	const { matchesStatusFilter } = await import('./helpers.ts');
	const filters = ['todo', 'missing', 'done', 'ignored'] as const;
	const expected = {
		due_soon: 'todo',
		overdue: 'todo',
		not_turned_in: 'todo',
		missing: 'missing',
		turned_in: 'done',
		returned: 'done',
		ignored: 'ignored'
	} as const;
	for (const [key, filter] of Object.entries(expected)) {
		for (const f of filters) {
			assert.equal(
				matchesStatusFilter(f, key as keyof typeof expected),
				f === filter,
				`${key} under ${f}`
			);
		}
		assert.equal(matchesStatusFilter('all', key as keyof typeof expected), true);
	}
	// A row without a status (a material) shows under All only.
	assert.equal(matchesStatusFilter('all', null), true);
	for (const f of filters) assert.equal(matchesStatusFilter(f, null), false);
});
