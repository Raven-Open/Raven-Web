import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	PUSH_PROMPT_EVENTS,
	hasRealGrades,
	hasSeenRealGrades,
	markRealGradesSeen,
	notificationPromptContext,
	shouldShowPushPrompt
} from './prompt.ts';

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
		notificationPromptContext('/home'),
		'Turn on notifications so Raven can keep you updated.'
	);
});

test('notificationPromptContext shows no prompt on Settings, which has its own control', () => {
	assert.equal(notificationPromptContext('/settings'), null);
});

const base = { pushState: 'off', hasRealGrades: true, dismissed: false, pathname: '/classes' } as const;

test('the soft prompt waits until the student has seen real grades', () => {
	assert.equal(shouldShowPushPrompt(base), true);
	assert.equal(shouldShowPushPrompt({ ...base, hasRealGrades: false }), false);
});

test('the soft prompt shows only where a tap can help', () => {
	assert.equal(shouldShowPushPrompt({ ...base, pushState: 'needs-install' }), true);
	for (const pushState of ['on', 'denied', 'unsupported', 'hidden', null] as const) {
		assert.equal(shouldShowPushPrompt({ ...base, pushState }), false, String(pushState));
	}
});

test('a dismissed prompt and the Settings page stay quiet', () => {
	assert.equal(shouldShowPushPrompt({ ...base, dismissed: true }), false);
	assert.equal(shouldShowPushPrompt({ ...base, pathname: '/settings' }), false);
	assert.equal(shouldShowPushPrompt({ ...base, pathname: '/settings/classroom' }), false);
});

test('hasRealGrades counts only grades StudentVUE sent', () => {
	const sv = { source: 'sv', mark: null, percent: null } as const;
	assert.equal(hasRealGrades([]), false);
	assert.equal(hasRealGrades([sv]), false);
	assert.equal(hasRealGrades([{ ...sv, percent: 91.2 }]), true);
	assert.equal(hasRealGrades([{ ...sv, mark: 'A-' }]), true);
	assert.equal(hasRealGrades([{ ...sv, mark: '  ' }]), false);
	// Raven's own fallback percent isn't a real grade.
	assert.equal(hasRealGrades([{ ...sv, percent: 88, official_percent: null }]), false);
	assert.equal(hasRealGrades([{ ...sv, percent: 88, official_percent: 87.5 }]), true);
	// Classroom classes carry no grade of their own.
	assert.equal(hasRealGrades([{ source: 'gc', mark: 'A', percent: 99 }]), false);
});

function memoryStorage() {
	const data = new Map<string, string>();
	return {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v),
		data
	};
}

test('seen grades are remembered per student, as a flag only', () => {
	const storage = memoryStorage();
	assert.equal(hasSeenRealGrades('u1', storage), false);
	markRealGradesSeen('u1', storage);
	assert.equal(hasSeenRealGrades('u1', storage), true);
	assert.equal(hasSeenRealGrades('u2', storage), false);
	assert.equal(hasSeenRealGrades(null, storage), false);
	assert.deepEqual([...storage.data.values()], ['1']);
});

test('blocked storage never throws and remembers nothing', () => {
	const blocked = {
		getItem: () => {
			throw new Error('blocked');
		},
		setItem: () => {
			throw new Error('blocked');
		}
	};
	assert.doesNotThrow(() => markRealGradesSeen('u1', blocked));
	assert.equal(hasSeenRealGrades('u1', blocked), false);
});

test('the funnel event names match the server list', () => {
	assert.deepEqual(Object.values(PUSH_PROMPT_EVENTS), [
		'push_prompt_shown',
		'push_prompt_accepted',
		'push_prompt_denied',
		'push_prompt_never'
	]);
});
