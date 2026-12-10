import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatTimeRange, moveItem } from './helpers.ts';

test('moveItem swaps neighbours without touching the original', () => {
	const list = ['a', 'b', 'c'];
	assert.deepEqual(moveItem(list, 1, -1), ['b', 'a', 'c']);
	assert.deepEqual(moveItem(list, 1, 1), ['a', 'c', 'b']);
	assert.deepEqual(list, ['a', 'b', 'c']);
});

test('moveItem ignores moves off either end', () => {
	assert.deepEqual(moveItem(['a', 'b'], 0, -1), ['a', 'b']);
	assert.deepEqual(moveItem(['a', 'b'], 1, 1), ['a', 'b']);
	assert.deepEqual(moveItem(['a', 'b'], -1, 1), ['a', 'b']);
});

test('formatTimeRange reads HH:MM:SS and gives nothing for junk', () => {
	assert.match(formatTimeRange('10:15:00', '10:50:00'), /10:15.*10:50/);
	assert.equal(formatTimeRange('', '10:50:00'), '');
});
