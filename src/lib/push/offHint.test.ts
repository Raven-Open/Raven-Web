import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notificationsOffHint } from './offHint.ts';

test('the hint names only what the connections can send', () => {
	assert.equal(
		notificationsOffHint({ grades: true, flextime: true }),
		'Off. Get a ping when a grade posts or a FlexTime sign-up fails.'
	);
	assert.equal(notificationsOffHint({ grades: true, flextime: false }), 'Off. Get a ping when a grade posts.');
	assert.equal(
		notificationsOffHint({ grades: false, flextime: true }),
		'Off. Get a ping when a FlexTime sign-up fails.'
	);
});

test('a student with neither connection is not promised anything', () => {
	assert.equal(notificationsOffHint({ grades: false, flextime: false }), 'Off.');
});

test('a student without Minga is never told about FlexTime', () => {
	assert.equal(notificationsOffHint({ grades: true, flextime: false }).includes('FlexTime'), false);
});
