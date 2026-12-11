import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	chosenPicks,
	classOptions,
	formatTimeRange,
	isOversubscribed,
	isoDate,
	menuValues,
	preregStatusText
} from './helpers.ts';

const pick = (activity_id: number, name: string) => ({ activity_id, name, teacher: null, location: null });

test('isoDate adds calendar days across months and years', () => {
	assert.equal(isoDate(new Date(2026, 11, 10, 23, 59)), '2026-12-10');
	assert.equal(isoDate(new Date(2026, 11, 10), 60), '2027-02-08');
});

test('classOptions merges by id, sorts by name and sends only pick fields', () => {
	const listed = [{ ...pick(2, 'Chess'), next_date: '2026-12-15' }, pick(1, 'Art')];
	assert.deepEqual(classOptions(listed, [pick(2, 'Chess (old name)'), pick(3, 'Band')]), [
		pick(1, 'Art'),
		pick(3, 'Band'),
		pick(2, 'Chess')
	]);
});

test('chosenPicks keeps menu order and skips empty menus', () => {
	const options = [pick(1, 'Art'), pick(2, 'Chess')];
	assert.deepEqual(chosenPicks(['2', '', '1'], options), [pick(2, 'Chess'), pick(1, 'Art')]);
	assert.deepEqual(menuValues([pick(2, 'Chess')], 3), ['2', '', '']);
});

test('isOversubscribed counts this student on top of the others', () => {
	assert.equal(isOversubscribed({ capacity: 30, others_default: 29 }), false);
	assert.equal(isOversubscribed({ capacity: 30, others_default: 30 }), true);
	assert.equal(isOversubscribed({ capacity: null, others_default: 500 }), false);
});

test('preregStatusText names what happened', () => {
	const base = { date: '2026-12-15', picks: [pick(1, 'Art')], signed_up_name: 'Chess' };
	assert.equal(preregStatusText({ ...base, status: 'used_backup' }), 'Art wasn’t available. Signed up for Chess.');
	assert.equal(preregStatusText({ ...base, status: 'signed_up' }), 'Signed up for Chess');
	assert.equal(
		preregStatusText({ ...base, status: 'already_signed_up', signed_up_name: null }),
		'You were already signed up, so Raven left it.'
	);
});

test('formatTimeRange reads HH:MM:SS and gives nothing for junk', () => {
	assert.match(formatTimeRange('10:15:00', '10:50:00'), /10:15.*10:50/);
	assert.equal(formatTimeRange('', '10:50:00'), '');
});
