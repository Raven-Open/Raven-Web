import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notificationPromptContext } from './prompt.ts';

test('notificationPromptContext maps each app route to specific copy', () => {
	assert.equal(
		notificationPromptContext('/classes'),
		'Turn on notifications for new assignments, announcements, and grade changes.'
	);
	assert.equal(
		notificationPromptContext('/classes/'),
		'Turn on notifications for new assignments, announcements, and grade changes.'
	);
	assert.equal(
		notificationPromptContext('/classes/abc123'),
		'Turn on notifications for changes to this class.'
	);
	assert.equal(
		notificationPromptContext('/classes/abc123/assignments/xyz789'),
		'Turn on notifications for changes to this class.'
	);
	assert.equal(
		notificationPromptContext('/attendance'),
		'Turn on notifications for attendance changes.'
	);
	assert.equal(
		notificationPromptContext('/flextime'),
		'Turn on notifications so Raven can tell you when a sign-up fails.'
	);
	assert.equal(
		notificationPromptContext('/settings'),
		'Turn on notifications so Raven can keep you updated.'
	);
	assert.equal(
		notificationPromptContext('/home'),
		'Turn on notifications so Raven can keep you updated.'
	);
});

test('notificationPromptContext shows no prompt on Settings, which has its own control', () => {
	assert.equal(notificationPromptContext('/settings'), null);
});
