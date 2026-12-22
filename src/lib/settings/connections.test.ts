import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mingaState, studentVueState } from './connections.ts';

const status = (over: Partial<{ connected: boolean; needs_relogin: boolean; inactive_off: boolean }> = {}) => ({
	connected: true,
	needs_relogin: false,
	inactive_off: false,
	...over
});

test('mingaState: one answer for Settings and the Minga page', () => {
	assert.deepEqual(mingaState(status()), { kind: 'connected', label: 'Connected', warn: false });
	assert.equal(mingaState(status({ needs_relogin: true })).label, 'Sync paused');
	// The state the two pages used to disagree on.
	const off = mingaState(status({ inactive_off: true }));
	assert.equal(off.label, 'Sync paused');
	assert.equal(off.warn, true);
	assert.equal(mingaState(status({ connected: false })).label, 'Not connected');
	// Flags on a disconnected account mean nothing.
	assert.equal(mingaState(status({ connected: false, needs_relogin: true, inactive_off: true })).kind, 'not_connected');
	assert.equal(mingaState(null).kind, 'unknown');
});

test('studentVueState: connected, or paused when the worker lost the login', () => {
	assert.deepEqual(studentVueState(false), { kind: 'connected', label: 'Connected', warn: false });
	assert.deepEqual(studentVueState(true), { kind: 'paused', label: 'Sync paused', warn: true });
});
