import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allStepsDone, isNextStepsDismissed, shouldShowNextSteps } from './nextSteps.ts';

test('allStepsDone is true only when every step is complete', () => {
	assert.equal(
		allStepsDone({ classroom: true, minga: true, notifications: true, installed: true }),
		true
	);
	assert.equal(
		allStepsDone({ classroom: false, minga: true, notifications: true, installed: true }),
		false
	);
	assert.equal(
		allStepsDone({ classroom: true, minga: false, notifications: true, installed: true }),
		false
	);
	assert.equal(
		allStepsDone({ classroom: true, minga: true, notifications: false, installed: true }),
		false
	);
	assert.equal(
		allStepsDone({ classroom: true, minga: true, notifications: true, installed: false }),
		false
	);
});

test('shouldShowNextSteps hides when loading, dismissed, or all done', () => {
	const incomplete = { classroom: false, minga: false, notifications: true, installed: false };
	const complete = { classroom: true, minga: true, notifications: true, installed: true };

	assert.equal(shouldShowNextSteps(false, null), false);
	assert.equal(shouldShowNextSteps(true, incomplete), false);
	assert.equal(shouldShowNextSteps(false, complete), false);
	assert.equal(shouldShowNextSteps(false, incomplete), true);
});

test('isNextStepsDismissed only matches the saved flag', () => {
	assert.equal(isNextStepsDismissed('1'), true);
	assert.equal(isNextStepsDismissed('0'), false);
	assert.equal(isNextStepsDismissed(null), false);
});
