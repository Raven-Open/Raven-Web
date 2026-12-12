import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingPermissionNames } from './classroomPermissions.ts';

test('names the missing permissions from the server message', () => {
	assert.deepEqual(
		missingPermissionNames(
			'Your Classroom script is missing permissions: Google Classroom, Google Docs. Open the script, select grantPermissions, click Run, and allow all permissions, then try again.'
		),
		['Google Classroom', 'Google Docs']
	);
});

test('returns none when the message does not say which', () => {
	assert.deepEqual(
		missingPermissionNames(
			'Your Classroom script is missing some permissions. Open the script, select grantPermissions, click Run, and allow all permissions, then try again.'
		),
		[]
	);
	assert.deepEqual(missingPermissionNames(''), []);
});
