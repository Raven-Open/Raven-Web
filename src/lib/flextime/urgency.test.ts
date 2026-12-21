import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MingaPeriod } from '../api/minga.ts';
import { closesInText, deadlineNotice, needsRegistration, splitOpenFirst } from './urgency.ts';

const period = (over: Partial<MingaPeriod> & { period_id: number }): MingaPeriod => ({
	title: 'FlexTime',
	date: '2026-12-16',
	start_time: '12:46:00',
	end_time: '13:41:00',
	deadline: null,
	self_signup: true,
	open: true,
	registration: null,
	...over
});

const now = new Date(2026, 11, 16, 9, 0, 0);

test('closesInText counts down within 6 h with minutes, then in whole hours up to a day', () => {
	assert.equal(closesInText('2026-12-16T10:40:00', now), 'Closes in 1 h 40 min');
	assert.equal(closesInText('2026-12-16T10:00:00', now), 'Closes in 1 h');
	assert.equal(closesInText('2026-12-16T09:40:00', now), 'Closes in 40 min');
	assert.equal(closesInText('2026-12-16T09:01', now), 'Closes in 1 min');
	assert.equal(closesInText('2026-12-16T15:00:00', now), 'Closes in 6 h');
	assert.equal(closesInText('2026-12-16T15:30:00', now), 'Closes in 6 h');
	assert.equal(closesInText('2026-12-16T18:20:00', now), 'Closes in 9 h');
	assert.equal(closesInText('2026-12-17T09:00:00', now), 'Closes in 24 h');
});

test('closesInText is null when it is far off, past, or there is no deadline', () => {
	assert.equal(closesInText('2026-12-17T09:01:00', now), null);
	assert.equal(closesInText('2026-12-16T09:00:00', now), null);
	assert.equal(closesInText('2026-12-15T09:00:00', now), null);
	assert.equal(closesInText(null, now), null);
	assert.equal(closesInText('not a date', now), null);
});

test('closesInText rounds a partial minute up, so it never reads 0 min', () => {
	const justAfter = new Date(2026, 11, 16, 9, 0, 30);
	assert.equal(closesInText('2026-12-16T09:01:00', justAfter), 'Closes in 1 min');
	assert.equal(closesInText('2026-12-16T10:00:00', justAfter), 'Closes in 1 h');
	assert.equal(closesInText('2026-12-16T09:00:00', justAfter), null);
});

test('deadlineNotice keeps closed reasons, counts down when close, else falls back to the date', () => {
	const open = period({ period_id: 1, deadline: '2026-12-16T10:40:00' });
	assert.deepEqual(deadlineNotice(open, now), { closed: false, text: 'Closes in 1 h 40 min' });
	assert.deepEqual(deadlineNotice({ ...open, open: false }, now), { closed: true, text: 'Past deadline' });
	assert.deepEqual(deadlineNotice({ ...open, self_signup: false }, now), { closed: true, text: 'No self sign-up' });
	assert.match(deadlineNotice({ ...open, deadline: '2026-12-20T11:46:00' }, now).text, /^Register before /);
	assert.deepEqual(deadlineNotice({ ...open, deadline: null }, now), { closed: false, text: '' });
});

test('needsRegistration is true only for open, self sign-up periods the student is not in', () => {
	assert.equal(needsRegistration(period({ period_id: 1 })), true);
	assert.equal(needsRegistration(period({ period_id: 1, open: false })), false);
	assert.equal(needsRegistration(period({ period_id: 1, self_signup: false })), false);
	assert.equal(
		needsRegistration(period({ period_id: 1, registration: { activity_id: 1, name: 'Art', location: null, locked: false } })),
		false
	);
});

test('splitOpenFirst puts registrable periods first by soonest deadline and keeps the rest in order', () => {
	const signed = { activity_id: 1, name: 'Art', location: null, locked: false };
	const past = period({ period_id: 1, date: '2026-12-14', open: false });
	const signedUp = period({ period_id: 2, date: '2026-12-15', registration: signed });
	const later = period({ period_id: 3, date: '2026-12-18', deadline: '2026-12-18T08:00:00' });
	const soon = period({ period_id: 4, date: '2026-12-17', deadline: '2026-12-16T10:40:00' });
	const none = period({ period_id: 5, date: '2026-12-19', deadline: null });
	const { openNow, rest } = splitOpenFirst([past, signedUp, later, soon, none]);
	assert.deepEqual(openNow.map((p) => p.period_id), [4, 3, 5]);
	assert.deepEqual(rest.map((p) => p.period_id), [1, 2]);
});

test('splitOpenFirst does not change the list it is given', () => {
	const list = [period({ period_id: 1, deadline: '2026-12-17T08:00:00' }), period({ period_id: 2, deadline: '2026-12-16T08:00:00' })];
	splitOpenFirst(list);
	assert.deepEqual(list.map((p) => p.period_id), [1, 2]);
});
