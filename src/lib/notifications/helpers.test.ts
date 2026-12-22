import test from 'node:test';
import assert from 'node:assert/strict';
import {
	formatCategoryWhy,
	formatChangedTodaySummary,
	formatGradeChangeLine,
	formatMingaPreregStatusLine,
	formatPercentDiff,
	formatPercentValue,
	formatRelativeTime,
	formatShortSchoolDate,
	formatStatusNotificationLine,
	formatSyncStatusLine,
	groupGradeChangesByCourse,
	isGradeChangeItem,
	mergeNotificationsNewestFirst,
	recentGradeChanges,
	resolveClearAllOutcome,
	resolveGradeNotificationHref
} from './helpers.ts';

const NOW = Date.parse('2026-12-13T18:00:00Z');

test('formatRelativeTime handles seconds, minutes, hours, and days', () => {
	assert.equal(formatRelativeTime(NOW - 10_000, NOW), 'just now');
	assert.equal(formatRelativeTime(NOW - 5 * 60_000, NOW), '5m ago');
	assert.equal(formatRelativeTime(NOW - 2 * 3_600_000, NOW), '2h ago');
	assert.equal(formatRelativeTime(NOW - 3 * 86_400_000, NOW), '3d ago');
	assert.equal(formatRelativeTime(null, NOW), '');
	assert.equal(formatRelativeTime('not-a-date', NOW), '');
});

test('formatPercentValue trims trailing zeros and preserves up to 2 decimals', () => {
	assert.equal(formatPercentValue(91), '91%');
	assert.equal(formatPercentValue(90), '90%');
	assert.equal(formatPercentValue(89.5), '89.5%');
	assert.equal(formatPercentValue(88.5), '88.5%');
	assert.equal(formatPercentValue(89.46), '89.46%');
	assert.equal(formatPercentValue(89.95), '89.95%');
	assert.equal(formatPercentValue(88.86), '88.86%');
	assert.equal(formatPercentValue(88.91), '88.91%');
	assert.equal(formatPercentValue(null), null);
	assert.equal(formatPercentValue(undefined), null);
	assert.equal(formatPercentValue(Number.NaN), null);
});

test('formatPercentDiff preserves StudentVUE precision and omits missing or unchanged percents', () => {
	assert.equal(formatPercentDiff(91, 88), '91% → 88%');
	assert.equal(formatPercentDiff(90, 89.5), '90% → 89.5%');
	assert.equal(formatPercentDiff(89.46, 89.95), '89.46% → 89.95%');
	assert.equal(formatPercentDiff(88.86, 88.91), '88.86% → 88.91%');
	assert.equal(formatPercentDiff(91.0, 91.0), null);
	assert.equal(formatPercentDiff(null, 88), null);
	assert.equal(formatPercentDiff(91, null), null);
});

test('formatCategoryWhy formats name and weight cleanly', () => {
	assert.equal(formatCategoryWhy('Tests', 50), '(Tests 50%)');
	assert.equal(formatCategoryWhy('Homework', null), '(Homework)');
	assert.equal(formatCategoryWhy(null, 20), '(20%)');
	assert.equal(formatCategoryWhy(null, null), null);
});

test('formatGradeChangeLine keeps score and diff separate for GradeValue', () => {
	const formatted = formatGradeChangeLine(
		{
			class_name: 'Chem',
			assignment_name: 'Quiz 4',
			score_text: '18/20',
			category_name: 'Tests',
			category_weight: 50,
			old_percent: 91,
			new_percent: 88,
			created_at: new Date(NOW - 2 * 3_600_000).toISOString()
		},
		NOW
	);
	assert.deepEqual(formatted, {
		title: 'Quiz 4',
		score: '18/20',
		diff: '91% → 88%',
		why: '(Tests 50%)',
		time: '2h ago'
	});
});

test('formatChangedTodaySummary is strictly grade-free', () => {
	const summary = formatChangedTodaySummary(
		{
			class_name: 'Chem',
			created_at: new Date(NOW - 2 * 3_600_000).toISOString()
		},
		NOW
	);
	assert.equal(summary, 'New grade in Chem · 2h ago');
	assert.equal(summary.includes('%'), false);
	assert.equal(summary.includes('/'), false);
	assert.equal(summary.includes('→'), false);

	const plural = formatChangedTodaySummary(
		{
			class_name: 'Chem',
			created_at: new Date(NOW - 2 * 3_600_000).toISOString(),
			count: 3
		},
		NOW
	);
	assert.equal(plural, '3 new grades in Chem · 2h ago');
});

test('groupGradeChangesByCourse collapses multiple assignments per class using newest timestamp', () => {
	const older = new Date(NOW - 5 * 3_600_000).toISOString();
	const newer = new Date(NOW - 2 * 3_600_000).toISOString();
	const grouped = groupGradeChangesByCourse([
		{ course_id: 'c1', course_gu: 'CHEM', class_name: 'Chem', created_at: older },
		{ course_id: 'c1', course_gu: 'CHEM', class_name: 'Chem', created_at: newer },
		{ course_id: 'c2', course_gu: 'ALG', class_name: 'Algebra', created_at: older }
	]);
	assert.equal(grouped.length, 2);
	assert.equal(grouped[0].course_id, 'c1');
	assert.equal(grouped[0].count, 2);
	assert.equal(grouped[0].created_at, newer);
	assert.equal(grouped[1].course_id, 'c2');
	assert.equal(grouped[1].count, 1);
});

test('recentGradeChanges filters to items within 48 hours', () => {
	const recent = { id: '1', created_at: new Date(NOW - 47 * 3_600_000).toISOString() };
	const stale = { id: '2', created_at: new Date(NOW - 49 * 3_600_000).toISOString() };
	const missing = { id: '3', created_at: null };
	const result = recentGradeChanges([recent, stale, missing], NOW, 48);
	assert.deepEqual(
		result.map((r) => r.id),
		['1']
	);
});

test('isGradeChangeItem accepts explicit grade_change and missing kind, rejects other kinds', () => {
	type TestNotification =
		| { kind?: 'grade_change'; id: string }
		| { kind: 'sync_status'; id: string }
		| { kind: 'minga_prereg_status'; id: string };

	const explicit: TestNotification = { kind: 'grade_change', id: '1' };
	const legacy: TestNotification = { id: '2' };
	const syncStatus: TestNotification = { kind: 'sync_status', id: '3' };
	const mingaPrereg: TestNotification = { kind: 'minga_prereg_status', id: '4' };

	assert.equal(isGradeChangeItem(explicit), true);
	assert.equal(isGradeChangeItem(legacy), true);
	assert.equal(isGradeChangeItem(syncStatus), false);
	assert.equal(isGradeChangeItem(mingaPrereg), false);

	const filtered = [explicit, legacy, syncStatus, mingaPrereg].filter(isGradeChangeItem);
	assert.deepEqual(
		filtered.map((item) => item.id),
		['1', '2']
	);
});

test('filtering unified notifications for Changed today excludes sync_status and minga_prereg_status', () => {
	const ts = new Date(NOW - 2 * 3_600_000).toISOString();
	const unified = [
		{
			kind: 'grade_change' as const,
			id: 'g1',
			course_id: 'c1',
			course_gu: 'CHEM',
			class_name: 'Chem',
			created_at: ts
		},
		{
			id: 'g2',
			course_id: 'c2',
			course_gu: 'ALG',
			class_name: 'Algebra',
			created_at: ts
		},
		{
			kind: 'sync_status' as const,
			id: 's1',
			code: 'worker_restart_paused' as const,
			service: 'studentvue' as const,
			resolved: false,
			created_at: ts
		},
		{
			kind: 'minga_prereg_status' as const,
			id: 'm1',
			date: '2026-12-20',
			revision: 1,
			status: 'signed_up' as const,
			signed_up_activity_id: 42,
			signed_up_name: 'AP Chem Help',
			created_at: ts
		}
	];
	const grouped = groupGradeChangesByCourse(recentGradeChanges(unified.filter(isGradeChangeItem), NOW, 48));
	assert.deepEqual(
		grouped.map((g) => g.course_id),
		['c1', 'c2']
	);
});

test('formatShortSchoolDate formats YYYY-MM-DD without timezone shift', () => {
	assert.equal(formatShortSchoolDate('2026-12-19'), 'Dec 19');
	assert.equal(formatShortSchoolDate('2026-01-01'), 'Jan 1');
	assert.equal(formatShortSchoolDate('invalid'), 'invalid');
	assert.equal(formatShortSchoolDate(null), '');
});

test('formatSyncStatusLine covers all codes and resolved states', () => {
	const ts = new Date(NOW - 30 * 60_000).toISOString();

	const svPaused = formatSyncStatusLine(
		{ kind: 'sync_status', code: 'worker_restart_paused', service: 'studentvue', resolved: false, created_at: ts },
		NOW
	);
	assert.ok(svPaused);
	assert.equal(svPaused.source, 'StudentVUE');
	assert.equal(svPaused.title, 'StudentVUE sync paused');
	assert.equal(svPaused.href, '/settings/studentvue');
	assert.equal(svPaused.tone, 'warn');
	assert.equal(svPaused.time, '30m ago');

	const svResumed = formatSyncStatusLine(
		{ kind: 'sync_status', code: 'worker_restart_paused', service: 'studentvue', resolved: true, created_at: ts },
		NOW
	);
	assert.ok(svResumed);
	assert.equal(svResumed.title, 'StudentVUE sync resumed');
	assert.equal(svResumed.detail, null);
	assert.equal(svResumed.href, '/home');
	assert.equal(svResumed.tone, 'muted');

	const svPass = formatSyncStatusLine(
		{ kind: 'sync_status', code: 'sv_password_failed', service: 'studentvue', resolved: false, created_at: ts },
		NOW
	);
	assert.ok(svPass);
	assert.equal(svPass.title, 'StudentVUE password needs updating');
	assert.equal(svPass.href, '/settings/studentvue');
	assert.equal(svPass.tone, 'error');

	const mingaInactive = formatSyncStatusLine(
		{ kind: 'sync_status', code: 'minga_inactivity_off', service: 'minga', resolved: false, created_at: ts },
		NOW
	);
	assert.ok(mingaInactive);
	assert.equal(mingaInactive.source, 'FlexTime');
	assert.equal(mingaInactive.title, 'Auto-signup turned off');
	assert.equal(mingaInactive.detail, 'No activity recently. Open FlexTime to turn it back on.');
	assert.equal(mingaInactive.href, '/flextime');
	assert.equal(mingaInactive.tone, 'warn');

	const mingaInactiveResumed = formatSyncStatusLine(
		{ kind: 'sync_status', code: 'minga_inactivity_off', service: 'minga', resolved: true, created_at: ts },
		NOW
	);
	assert.ok(mingaInactiveResumed);
	assert.equal(mingaInactiveResumed.source, 'FlexTime');
	assert.equal(mingaInactiveResumed.title, 'FlexTime auto-signup resumed');
	assert.equal(mingaInactiveResumed.detail, null);
	assert.equal(mingaInactiveResumed.href, '/flextime');
	assert.equal(mingaInactiveResumed.tone, 'muted');

	const mingaPaused = formatSyncStatusLine(
		{ kind: 'sync_status', code: 'minga_restart_paused', service: 'minga', resolved: false, created_at: ts },
		NOW
	);
	assert.ok(mingaPaused);
	assert.equal(mingaPaused.source, 'FlexTime');
	assert.equal(mingaPaused.title, 'FlexTime auto-signup paused');
	assert.equal(mingaPaused.detail, 'Stopped after a restart. Opening Raven resumes it.');
	assert.equal(mingaPaused.href, '/flextime');
	assert.equal(mingaPaused.tone, 'warn');
	assert.notEqual(mingaPaused.title, mingaInactive.title);

	const mingaResumed = formatSyncStatusLine(
		{ kind: 'sync_status', code: 'minga_restart_paused', service: 'minga', resolved: true, created_at: ts },
		NOW
	);
	assert.ok(mingaResumed);
	assert.equal(mingaResumed.source, 'FlexTime');
	assert.equal(mingaResumed.title, 'FlexTime auto-signup resumed');
	assert.equal(mingaResumed.detail, null);
	assert.equal(mingaResumed.href, '/flextime');
	assert.equal(mingaResumed.tone, 'muted');

	const mingaPass = formatSyncStatusLine(
		{ kind: 'sync_status', code: 'minga_login_refused', service: 'minga', resolved: false, created_at: ts },
		NOW
	);
	assert.ok(mingaPass);
	assert.equal(mingaPass.source, 'FlexTime');
	assert.equal(mingaPass.title, 'Minga password needs updating');
	assert.equal(mingaPass.detail, 'Sign in again in Settings to resume auto-signup.');
	assert.equal(mingaPass.href, '/settings/minga');
	assert.equal(mingaPass.tone, 'error');
});

test('formatMingaPreregStatusLine covers all outcome statuses with and without names', () => {
	const ts = new Date(NOW - 10 * 60_000).toISOString();
	const base = {
		kind: 'minga_prereg_status' as const,
		date: '2026-12-20',
		revision: 2,
		signed_up_activity_id: 101,
		created_at: ts
	};

	const signedUp = formatMingaPreregStatusLine({ ...base, status: 'signed_up', signed_up_name: 'Band Practice' }, NOW);
	assert.ok(signedUp);
	assert.equal(signedUp.source, 'FlexTime');
	assert.equal(signedUp.title, 'Signed up for Band Practice');
	assert.equal(signedUp.detail, 'Dec 20');
	assert.equal(signedUp.href, '/flextime');
	assert.equal(signedUp.tone, 'primary');
	assert.equal(signedUp.time, '10m ago');

	const signedUpUnnamed = formatMingaPreregStatusLine({ ...base, status: 'signed_up', signed_up_name: null }, NOW);
	assert.ok(signedUpUnnamed);
	assert.equal(signedUpUnnamed.title, 'FlexTime signup confirmed');

	const usedBackup = formatMingaPreregStatusLine({ ...base, status: 'used_backup', signed_up_name: 'Study Hall' }, NOW);
	assert.ok(usedBackup);
	assert.equal(usedBackup.title, 'Signed up for backup: Study Hall');
	assert.equal(usedBackup.detail, "Dec 20 · First choice wasn't available.");
	assert.equal(usedBackup.tone, 'warn');

	const unavailable = formatMingaPreregStatusLine({ ...base, status: 'unavailable', signed_up_name: null }, NOW);
	assert.ok(unavailable);
	assert.equal(unavailable.title, 'No seats open yet');
	assert.equal(unavailable.detail, 'Dec 20 · Still retrying.');
	assert.equal(unavailable.href, '/flextime');
	assert.equal(unavailable.tone, 'warn');

	const capFull = formatMingaPreregStatusLine({ ...base, status: 'cap_full', signed_up_name: null }, NOW);
	assert.ok(capFull);
	assert.equal(capFull.title, 'Pre-registration queue full');
	assert.equal(capFull.detail, 'Dec 20 · Not retrying. Pick another class.');
	assert.equal(capFull.href, '/flextime');
	assert.equal(capFull.tone, 'error');
	assert.notEqual(capFull.title, unavailable.title);
	assert.notEqual(capFull.detail, unavailable.detail);
	assert.notEqual(capFull.tone, unavailable.tone);

	const promoted = formatMingaPreregStatusLine({ ...base, status: 'backup_promoted', signed_up_name: 'Art Studio' }, NOW);
	assert.ok(promoted);
	assert.equal(promoted.title, 'Backup moved to first choice: Art Studio');
	assert.equal(promoted.detail, 'Dec 20 · Original choice was full.');
	assert.equal(promoted.href, '/flextime');
	assert.equal(promoted.tone, 'warn');

	const promotedUnnamed = formatMingaPreregStatusLine({ ...base, status: 'backup_promoted', signed_up_name: null }, NOW);
	assert.ok(promotedUnnamed);
	assert.equal(promotedUnnamed.title, 'Backup moved to first choice');

	const already = formatMingaPreregStatusLine({ ...base, status: 'already_signed_up', signed_up_name: 'Math Lab' }, NOW);
	assert.ok(already);
	assert.equal(already.title, 'Already signed up: Math Lab');
	assert.equal(already.detail, 'Dec 20');
	assert.equal(already.href, '/flextime');
	assert.equal(already.tone, 'muted');

	const alreadyUnnamed = formatMingaPreregStatusLine({ ...base, status: 'already_signed_up', signed_up_name: '   ' }, NOW);
	assert.ok(alreadyUnnamed);
	assert.equal(alreadyUnnamed.title, 'Already signed up in Minga');
});

test('status formatters return null without throwing for unknown future kinds, codes, or statuses', () => {
	const ts = new Date(NOW - 5 * 60_000).toISOString();
	const futureItem = { kind: 'future_event', created_at: ts };

	assert.equal(isGradeChangeItem(futureItem), false);
	assert.equal(formatStatusNotificationLine(futureItem, NOW), null);
	assert.equal(formatSyncStatusLine(futureItem as never, NOW), null);
	assert.equal(formatMingaPreregStatusLine(futureItem as never, NOW), null);

	assert.equal(
		formatSyncStatusLine(
			{ kind: 'sync_status', code: 'unknown_code', service: 'studentvue', resolved: false, created_at: ts },
			NOW
		),
		null
	);
	assert.equal(
		formatSyncStatusLine(
			{ kind: 'sync_status', code: 'worker_restart_paused', service: 'canvas', resolved: false, created_at: ts },
			NOW
		),
		null
	);
	assert.equal(
		formatMingaPreregStatusLine(
			{
				kind: 'minga_prereg_status',
				date: '2026-12-20',
				revision: 1,
				status: 'unknown_status',
				signed_up_activity_id: null,
				signed_up_name: null,
				created_at: ts
			},
			NOW
		),
		null
	);

	const knownSync = {
		kind: 'sync_status' as const,
		code: 'worker_restart_paused' as const,
		service: 'studentvue' as const,
		resolved: false,
		created_at: ts
	};
	const knownMinga = {
		kind: 'minga_prereg_status' as const,
		date: '2026-12-20',
		revision: 1,
		status: 'signed_up' as const,
		signed_up_activity_id: 1,
		signed_up_name: 'Study Hall',
		created_at: ts
	};
	assert.ok(formatStatusNotificationLine(knownSync, NOW));
	assert.ok(formatStatusNotificationLine(knownMinga, NOW));

	const mixed = [futureItem, knownSync, knownMinga];
	const visible = mixed.filter((item) => isGradeChangeItem(item) || formatStatusNotificationLine(item, NOW) !== null);
	assert.equal(visible.length, 2);
});

test('resolveGradeNotificationHref prefers course_id, resolves course_gu, and falls back to /classes', () => {
	const courses = [
		{ id: 'gc-1', external_id: 'GUID-CHEM', source: 'gc' },
		{ id: 'sv-chem', external_id: 'GUID-CHEM', source: 'sv' },
		{ id: 'sv-alg', external_id: 'GUID-ALG', source: 'sv' }
	];

	assert.equal(
		resolveGradeNotificationHref({ course_id: 'c-direct', course_gu: 'GUID-CHEM' }, courses),
		'/classes/c-direct'
	);
	// Encodes special characters cleanly.
	assert.equal(
		resolveGradeNotificationHref({ course_id: 'c/1 2', course_gu: '' }, courses),
		'/classes/c%2F1%202'
	);
	// Prefers StudentVUE course when external_id collides with GC.
	assert.equal(
		resolveGradeNotificationHref({ course_id: null, course_gu: 'GUID-CHEM' }, courses),
		'/classes/sv-chem'
	);
	assert.equal(
		resolveGradeNotificationHref({ course_id: '', course_gu: 'GUID-ALG' }, courses),
		'/classes/sv-alg'
	);
	// Falls back to /classes instead of a dead row when neither matches.
	assert.equal(
		resolveGradeNotificationHref({ course_id: null, course_gu: 'UNKNOWN-GUID' }, courses),
		'/classes'
	);
	assert.equal(
		resolveGradeNotificationHref({ course_id: null, course_gu: '' }, []),
		'/classes'
	);
});

test('mergeNotificationsNewestFirst and resolveClearAllOutcome restore only failed deletes', () => {
	const t1 = new Date(NOW - 3 * 3_600_000).toISOString();
	const t2 = new Date(NOW - 2 * 3_600_000).toISOString();
	const t3 = new Date(NOW - 1 * 3_600_000).toISOString();

	const n1 = { id: 'n1', created_at: t1, unread: false };
	const n2 = { id: 'n2', created_at: t2, unread: true };
	const n3 = { id: 'n3', created_at: t3, unread: true };

	assert.deepEqual(
		mergeNotificationsNewestFirst([n3, n1], [n2, n3]).map((n) => n.id),
		['n3', 'n2', 'n1']
	);

	// All succeeded.
	assert.deepEqual(resolveClearAllOutcome([], [n3, n2, n1], new Set()), {
		items: [],
		unreadCount: 0,
		error: null
	});

	// Partial failure restores only failed items and recalculates unread.
	const partial = resolveClearAllOutcome([], [n3, n2, n1], new Set(['n2']));
	assert.deepEqual(
		partial.items.map((i) => i.id),
		['n2']
	);
	assert.equal(partial.unreadCount, 1);
	assert.equal(partial.error, "Couldn't clear 1 notification.");

	// Full failure shows plain retry message.
	const allFailed = resolveClearAllOutcome([], [n2, n1], new Set(['n2', 'n1']));
	assert.deepEqual(
		allFailed.items.map((i) => i.id),
		['n2', 'n1']
	);
	assert.equal(allFailed.unreadCount, 1);
	assert.equal(allFailed.error, "Couldn't clear notifications. Try again.");
});
