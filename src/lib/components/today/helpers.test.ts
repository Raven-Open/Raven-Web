import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	dayPageHeading,
	dueSummary,
	EMPTY_MESSAGE,
	flexTimeView,
	formatDueTime,
	groupDue,
	isTodayClear,
	missingLabel,
	projectTodayForDate,
	todaySyncedAt,
	type DueItemLike,
	type FlexTimeLike
} from './helpers.ts';

const item = (id: string, bucket: DueItemLike['bucket'], due_at: string | null = null): DueItemLike => ({
	id,
	course_id: 'c1',
	class_name: 'Bio',
	title: `Task ${id}`,
	due_at,
	bucket,
	is_missing: false
});

const flex = (over: Partial<FlexTimeLike> = {}): FlexTimeLike => ({
	connected: true,
	needs_relogin: false,
	next_date: '2026-12-15',
	next_label: null,
	registration_open: false,
	opens_at: null,
	confirmed: false,
	activity_name: null,
	room: null,
	teacher: null,
	crowding_warning: null,
	planned_pick: null,
	...over
});

test('groups Overdue, Today, Tomorrow in order, sorted, dropping later', () => {
	const groups = groupDue([
		item('a', 'tomorrow', '2026-12-14T15:00:00Z'),
		item('b', 'later', '2026-12-20T15:00:00Z'),
		item('c', 'today', '2026-12-13T20:00:00Z'),
		item('d', 'today', '2026-12-13T14:00:00Z'),
		item('e', 'overdue', '2026-12-10T14:00:00Z')
	]);
	assert.deepEqual(groups.map((g) => g.label), ['Overdue', 'Today', 'Tomorrow']);
	assert.deepEqual(groups[1].items.map((i) => i.id), ['d', 'c']);
});

test('empty state triggers when only later items or none', () => {
	assert.equal(isTodayClear([]), true);
	assert.equal(isTodayClear([item('x', 'later')]), true);
	assert.equal(isTodayClear([item('x', 'today')]), false);
	assert.equal(dueSummary([]), EMPTY_MESSAGE);
	assert.equal(dueSummary([item('a', 'overdue'), item('b', 'today'), item('c', 'today')]), '1 overdue · 2 due today');
});

test('missing label only when > 0', () => {
	assert.equal(missingLabel(0), null);
	assert.equal(missingLabel(1), '1 missing from earlier');
	assert.equal(missingLabel(3), '3 missing from earlier');
});

test('confirmed flex shows Booked and Change class when open', () => {
	const v = flexTimeView(flex({ confirmed: true, activity_name: 'AP Bio review', room: '204', registration_open: true }));
	assert.equal(v.booked, true);
	assert.equal(v.kind, 'confirmed');
	assert.equal(v.headline, 'Next Flex: Tue, Dec 15 · AP Bio review · Rm 204 · Booked');
	assert.deepEqual(v.actions, [{ label: 'Change class', href: '/flextime?pick=2026-12-15' }]);
});

test('planned pick is never booked', () => {
	const v = flexTimeView(flex({ planned_pick: 'AP Bio review' }));
	assert.equal(v.booked, false);
	assert.equal(v.headline, 'Planned: AP Bio review (not registered yet)');
	assert.ok(!/booked|signed up/i.test(v.headline));
});

test('cap_full pre-registration falls back to default when planned, or prompts to pick another class', () => {
	const withDefault = flexTimeView(
		flex({ planned_pick: 'AP Bio review', prereg_status: 'cap_full', next_date: '2026-12-15' })
	);
	assert.equal(withDefault.booked, false);
	assert.equal(withDefault.kind, 'cap_full');
	assert.equal(withDefault.headline, 'Next Flex: Tue, Dec 15 · Queue full — trying default: AP Bio review');
	assert.equal(withDefault.warning, 'Pre-registration queue was full. Your default will try when seats open.');
	assert.deepEqual(withDefault.actions, [{ label: 'Pick another class', href: '/flextime?pick=2026-12-15' }]);

	const withDefaultAndCrowding = flexTimeView(
		flex({
			planned_pick: 'AP Bio review',
			prereg_status: 'cap_full',
			next_date: '2026-12-15',
			crowding_warning: 'AP Bio review is filling up.'
		})
	);
	assert.equal(withDefaultAndCrowding.warning, 'AP Bio review is filling up.');
	assert.deepEqual(withDefaultAndCrowding.actions, [
		{ label: 'Pick another class', href: '/flextime?pick=2026-12-15' },
		{ label: 'Pick backup', href: '/flextime?pick=2026-12-15' }
	]);

	const withDefaultNoDate = flexTimeView(
		flex({ planned_pick: 'Lab', prereg_status: 'cap_full', next_date: null })
	);
	assert.equal(withDefaultNoDate.headline, 'Queue full — trying default: Lab');
	assert.equal(withDefaultNoDate.warning, 'Pre-registration queue was full. Your default will try when seats open.');
	assert.deepEqual(withDefaultNoDate.actions, [{ label: 'Pick another class', href: '/flextime' }]);

	const withoutDefault = flexTimeView(
		flex({ planned_pick: null, prereg_status: 'cap_full', next_date: '2026-12-15' })
	);
	assert.equal(withoutDefault.booked, false);
	assert.equal(withoutDefault.kind, 'cap_full');
	assert.equal(withoutDefault.headline, 'Next Flex: Tue, Dec 15 · FlexTime queue full');
	assert.equal(withoutDefault.warning, 'Not retrying and holding no spot. Choose another class in FlexTime.');
	assert.deepEqual(withoutDefault.actions, [{ label: 'Pick another class', href: '/flextime?pick=2026-12-15' }]);

	const withoutDefaultOrDate = flexTimeView(
		flex({ planned_pick: '   ', prereg_status: 'cap_full', next_date: null })
	);
	assert.equal(withoutDefaultOrDate.headline, 'FlexTime queue full');
	assert.equal(withoutDefaultOrDate.warning, 'Not retrying and holding no spot. Choose another class in FlexTime.');
	assert.deepEqual(withoutDefaultOrDate.actions, [{ label: 'Pick another class', href: '/flextime' }]);
});

test('booked is false unless confirmed === true, whatever else is set', () => {
	const truthy = { confirmed: 'yes' as unknown as boolean, activity_name: 'X', planned_pick: 'X' };
	const v = flexTimeView(flex(truthy));
	assert.equal(v.booked, false);
	assert.ok(!/booked/i.test(v.headline));
	assert.equal(flexTimeView(flex({ activity_name: 'X', room: '1' })).booked, false);
});

test('crowding warning offers Pick backup', () => {
	const v = flexTimeView(flex({ planned_pick: 'Lab', crowding_warning: 'Lab is filling up.' }));
	assert.equal(v.warning, 'Lab is filling up.');
	assert.deepEqual(v.actions, [{ label: 'Pick backup', href: '/flextime?pick=2026-12-15' }]);
});

test('needs_relogin offers Update Minga login', () => {
	const v = flexTimeView(flex({ needs_relogin: true }));
	assert.deepEqual(v.actions[0], { label: 'Update Minga login', href: '/settings/minga' });
});

test('unconnected: Minga prompt only when registration known', () => {
	assert.equal(flexTimeView(flex({ connected: false })).showMingaPrompt, false);
	assert.equal(flexTimeView(flex({ connected: false, registration_open: true })).showMingaPrompt, true);
	assert.equal(flexTimeView(flex({ connected: false, opens_at: '2026-12-14T15:00:00Z' })).showMingaPrompt, true);
	assert.equal(flexTimeView(flex({ connected: false, confirmed: true })).booked, false);
});

test('Today copy never carries grades or scores', () => {
	const copy = [
		dueSummary([item('a', 'overdue'), item('b', 'today'), item('c', 'tomorrow')]),
		missingLabel(2) ?? '',
		EMPTY_MESSAGE,
		flexTimeView(flex({ confirmed: true, activity_name: 'Lab', room: '2' })).headline,
		flexTimeView(flex({ planned_pick: 'Lab' })).headline
	].join(' ');
	assert.ok(!/\d%|grade|score|points/i.test(copy));
});

test('formatDueTime avoids misleading times for date-only YYYY-MM-DD values', () => {
	assert.equal(formatDueTime('2026-12-17', 'today'), '');
	assert.equal(formatDueTime('2026-12-17', 'tomorrow'), '');
	assert.equal(formatDueTime('2026-12-17', 'overdue'), 'Thu');
	assert.equal(formatDueTime('not-a-date', 'today'), '');
});

test('projectTodayForDate returns normal Today when selectedDateKey is null or today', () => {
	const items = [item('o1', 'overdue', '2026-12-13'), item('t1', 'today', '2026-12-14')];
	const real = projectTodayForDate(items, null, '2026-12-14');
	assert.equal(real.isToday, true);
	assert.equal(real.heading, 'Today');
	assert.deepEqual(real.groups.map((g) => g.label), ['Overdue', 'Today']);
	assert.equal(real.summary, '1 overdue · 1 due today');

	const same = projectTodayForDate(items, '2026-12-14', '2026-12-14');
	assert.equal(same.isToday, true);
});

test('projectTodayForDate projects selected day D and D+1 as if D were today', () => {
	const items: DueItemLike[] = [
		{ ...item('thu-test', 'later', '2026-12-18T02:00:00Z'), title: 'Unit 4 Test' }, // Thu Dec 17 PST
		{ ...item('thu-hw', 'later', '2026-12-17'), title: 'HW 4.1' },
		{ ...item('fri-1', 'later', '2026-12-18'), title: 'Essay Draft' },
		{ ...item('sat-1', 'later', '2026-12-19'), title: 'Weekend Reading' }
	];
	const projected = projectTodayForDate(items, '2026-12-17', '2026-12-14');
	assert.equal(projected.isToday, false);
	assert.equal(projected.heading, 'Thursday, Dec 17');
	assert.equal(projected.isClear, false);
	assert.deepEqual(
		projected.groups.map((g) => ({ bucket: g.bucket, label: g.label, ids: g.items.map((i) => i.id) })),
		[
			{ bucket: 'today', label: 'Thursday, Dec 17', ids: ['thu-hw', 'thu-test'] },
			{ bucket: 'tomorrow', label: 'Next day · Fri', ids: ['fri-1'] }
		]
	);
	assert.equal(projected.summary, '1 test · 1 other due Thu · 1 due Fri');

	const empty = projectTodayForDate(items, '2026-12-15', '2026-12-14');
	assert.equal(empty.isClear, true);
	assert.equal(empty.summary, 'Nothing due Tue or Wed.');
});

test('flex actions deep-link to the next date picker', () => {
	const open = flexTimeView(flex({ registration_open: true, next_date: '2026-12-15' }));
	assert.deepEqual(open.actions, [{ label: 'Pick a class', href: '/flextime?pick=2026-12-15' }]);
	const booked = flexTimeView(flex({ confirmed: true, registration_open: true, next_date: '2026-12-15' }));
	assert.deepEqual(booked.actions, [{ label: 'Change class', href: '/flextime?pick=2026-12-15' }]);
	const backup = flexTimeView(flex({ planned_pick: 'Lab', crowding_warning: 'Full', next_date: '2026-12-15' }));
	assert.deepEqual(backup.actions, [{ label: 'Pick backup', href: '/flextime?pick=2026-12-15' }]);
});

test('flex actions fall back to /flextime without a next date', () => {
	const v = flexTimeView(flex({ registration_open: true, next_date: null }));
	assert.deepEqual(v.actions, [{ label: 'Pick a class', href: '/flextime' }]);
});

test('Today overdue shows only yesterday; older overdue is counted as earlier', () => {
	const items = [
		item('y1', 'overdue', '2026-12-13'),
		item('y2', 'overdue', '2026-12-14T07:59:00Z'), // Dec 13 PST
		item('old1', 'overdue', '2026-12-12'),
		item('old2', 'overdue', '2026-12-01'),
		item('nodate', 'overdue', null),
		item('t1', 'today', '2026-12-14')
	];
	const r = projectTodayForDate(items, null, '2026-12-14');
	const overdue = r.groups.find((g) => g.bucket === 'overdue');
	assert.deepEqual(overdue?.items.map((i) => i.id).sort(), ['y1', 'y2']);
	assert.equal(r.earlierOverdueCount, 3);
	assert.equal(r.summary, '2 overdue · 1 due today');
});

test('Today with only older overdue is clear and counts them', () => {
	const r = projectTodayForDate([item('old', 'overdue', '2026-12-01')], null, '2026-12-14');
	assert.equal(r.isClear, true);
	assert.equal(r.earlierOverdueCount, 1);
});

test('yesterday handles month and year boundaries', () => {
	const jan = projectTodayForDate([item('a', 'overdue', '2025-12-31'), item('b', 'overdue', '2025-12-30')], null, '2026-01-01');
	assert.deepEqual(jan.groups[0].items.map((i) => i.id), ['a']);
	assert.equal(jan.earlierOverdueCount, 1);
	const mar = projectTodayForDate([item('a', 'overdue', '2026-02-28'), item('b', 'overdue', '2026-02-27')], null, '2026-03-01');
	assert.deepEqual(mar.groups[0].items.map((i) => i.id), ['a']);
	assert.equal(mar.earlierOverdueCount, 1);
	const leap = projectTodayForDate([item('a', 'overdue', '2028-02-29')], null, '2028-03-01');
	assert.deepEqual(leap.groups[0].items.map((i) => i.id), ['a']);
});

test('selected other day reports no earlier overdue', () => {
	assert.equal(projectTodayForDate([], '2026-12-17', '2026-12-14').earlierOverdueCount, 0);
});

test('Today overdue includes same-day past-time items and promotes stale today items at nowMs', () => {
	// 2026-12-15 PST: 8:00 AM = 16:00Z, 8:57 PM = 2026-12-16T04:57Z, 11:59 PM = 2026-12-16T07:59Z
	const nowMs = Date.parse('2026-12-16T04:57:00Z');
	const items = [
		item('y1', 'overdue', '2026-12-14'),
		item('same_overdue', 'overdue', '2026-12-15T16:00:00Z'), // server already marked overdue
		item('stale_morning', 'today', '2026-12-15T16:30:00Z'), // cached as today, now past 8:30 AM
		item('night', 'today', '2026-12-16T07:59:00Z'), // still upcoming at 11:59 PM
		item('sv_date_only', 'today', '2026-12-15'), // date-only stays today all day
		item('older', 'overdue', '2026-12-10')
	];
	const r = projectTodayForDate(items, null, '2026-12-15', undefined, nowMs);
	const overdue = r.groups.find((g) => g.bucket === 'overdue');
	const todayGroup = r.groups.find((g) => g.bucket === 'today');
	assert.deepEqual(
		overdue?.items.map((i) => i.id),
		['y1', 'same_overdue', 'stale_morning']
	);
	assert.deepEqual(
		todayGroup?.items.map((i) => i.id),
		['sv_date_only', 'night']
	);
	assert.equal(r.earlierOverdueCount, 1);
	assert.equal(r.summary, '3 overdue · 2 due today');
});

test('dayPageHeading shows the date on today and the picked day otherwise', () => {
	const today = projectTodayForDate([], null, '2026-12-21');
	assert.equal(today.heading, 'Today');
	assert.equal(dayPageHeading(today, '2026-12-21'), 'Monday, Dec 21');
	// Before the clock is known there is no date to show.
	assert.equal(dayPageHeading(today, ''), 'Today');
	const other = projectTodayForDate([], '2026-12-23', '2026-12-21');
	assert.equal(dayPageHeading(other, '2026-12-21'), 'Wednesday, Dec 23');
});

test('todaySyncedAt is the older connected source and never a fetch time', () => {
	const sv = '2026-12-21T15:00:00Z';
	const gc = '2026-12-21T14:00:00Z';
	assert.equal(todaySyncedAt({ connected: true, syncedAt: sv }, { connected: true, syncedAt: gc }), gc);
	assert.equal(todaySyncedAt({ connected: true, syncedAt: sv }, { connected: false, syncedAt: null }), sv);
	// A connected source that hasn't synced makes the whole picture "not synced yet".
	assert.equal(todaySyncedAt({ connected: true, syncedAt: sv }, { connected: true, syncedAt: null }), null);
	assert.equal(todaySyncedAt({ connected: false, syncedAt: null }, { connected: false, syncedAt: null }), null);
});
