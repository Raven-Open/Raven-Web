import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	testChipAriaLabel,
	testChipLabel,
	testChipMode,
	testVoteMessage,
	voteTestWithUndo,
	type TestVoteDeps
} from './testChip.ts';

function fakeDeps(failVote = false) {
	const calls: string[] = [];
	const toasts: { id: number; message: string; undoLabel: string; onUndo: () => void }[] = [];
	const dismissed: (number | undefined)[] = [];
	const deps: TestVoteDeps = {
		voteTest: async (id, vote) => {
			calls.push(`vote:${id}:${vote}`);
			if (failVote) throw new Error('nope');
		},
		undoNotATest: async (id) => {
			calls.push(`undo:${id}`);
		},
		showToast: (options) => {
			const id = toasts.length + 1;
			toasts.push({ id, ...options });
			return id;
		},
		dismissToast: (id) => void dismissed.push(id)
	};
	return { deps, calls, toasts, dismissed };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('testChipMode asks only when the server is unsure and the student hasn\'t said yes', () => {
	assert.equal(testChipMode(undefined), 'remove');
	assert.equal(testChipMode(null), 'remove');
	assert.equal(testChipMode({ modal_mode: 'not_a_test', user_vote: null }), 'remove');
	assert.equal(testChipMode({ modal_mode: 'ask_is_test', user_vote: null }), 'ask');
	assert.equal(testChipMode({ modal_mode: 'ask_is_test', user_vote: -1 }), 'ask');
	assert.equal(testChipMode({ modal_mode: 'ask_is_test', user_vote: 1 }), 'remove');
});

test('the chip says "Test?" only while it asks, and its name says what a tap does', () => {
	assert.equal(testChipLabel('ask'), 'Test?');
	assert.equal(testChipLabel('remove'), 'Test');
	assert.equal(testChipAriaLabel('ask', 'Unit 4 quiz'), 'Is Unit 4 quiz a test?');
	assert.equal(testChipAriaLabel('remove', 'Unit 4 quiz'), 'Remove Test label from Unit 4 quiz');
});

test('removing the label votes at once and toasts with Undo', async () => {
	const { deps, calls, toasts } = fakeDeps();
	await voteTestWithUndo(deps, 'a1', -1);
	assert.deepEqual(calls, ['vote:a1:-1']);
	assert.equal(toasts.length, 1);
	assert.equal(toasts[0].message, 'Removed Test label.');
	assert.equal(toasts[0].undoLabel, 'Undo');
	assert.equal(testVoteMessage(1), 'Marked as a test.');
});

test('Undo clears the vote once the vote has settled', async () => {
	const { deps, calls, toasts } = fakeDeps();
	const done = voteTestWithUndo(deps, 'a1', -1);
	toasts[0].onUndo();
	await done;
	await settle();
	assert.deepEqual(calls, ['vote:a1:-1', 'undo:a1']);
});

test('a failed vote dismisses its toast and Undo does nothing', async () => {
	const { deps, calls, toasts, dismissed } = fakeDeps(true);
	await voteTestWithUndo(deps, 'a1', 1);
	assert.deepEqual(dismissed, [1]);
	toasts[0].onUndo();
	await settle();
	assert.deepEqual(calls, ['vote:a1:1']);
});
