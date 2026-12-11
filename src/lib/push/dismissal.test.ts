import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dismissalValue, isDismissed } from './dismissal.ts';

test('"remind me tomorrow" hides the prompt until the next local day', () => {
	const saved = dismissalValue('tomorrow', new Date(2026, 11, 31, 0, 5));
	assert.equal(isDismissed(saved, new Date(2026, 11, 31, 23, 59)), true);
	assert.equal(isDismissed(saved, new Date(2027, 0, 1, 0, 0)), false);
});

test('"don’t show again" hides it for good', () => {
	const saved = dismissalValue('never', new Date(2026, 11, 11));
	assert.equal(isDismissed(saved, new Date(2030, 0, 1)), true);
});

test('nothing saved shows the prompt', () => {
	assert.equal(isDismissed(null, new Date()), false);
});
