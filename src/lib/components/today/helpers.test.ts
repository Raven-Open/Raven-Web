import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	dueSummary,
	EMPTY_MESSAGE,
	flexTimeView,
	groupDue,
	isTodayClear,
	missingLabel,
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
	assert.equal(missingLabel(1), '1 missing assignment');
	assert.equal(missingLabel(3), '3 missing assignments');
});

test('confirmed flex shows Booked and Change class when open', () => {
	const v = flexTimeView(flex({ confirmed: true, activity_name: 'AP Bio review', room: '204', registration_open: true }));
	assert.equal(v.booked, true);
	assert.equal(v.kind, 'confirmed');
	assert.equal(v.headline, 'Next Flex: Tue, Dec 15 · AP Bio review · Rm 204 · Booked');
	assert.deepEqual(v.actions, [{ label: 'Change class', href: '/flextime' }]);
});

test('planned pick is never booked', () => {
	const v = flexTimeView(flex({ planned_pick: 'AP Bio review' }));
	assert.equal(v.booked, false);
	assert.equal(v.headline, 'Planned: AP Bio review (not registered yet)');
	assert.ok(!/booked|signed up/i.test(v.headline));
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
	assert.deepEqual(v.actions, [{ label: 'Pick backup', href: '/flextime' }]);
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
