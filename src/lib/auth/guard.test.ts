import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	canRenderShellEarly,
	decideSessionAction,
	isAccountSwitch,
	isUnauthorizedError,
	rootDestination,
	shouldRedirectToLogin,
	shouldWipeLocalData,
	userError
} from './guard.ts';

/** Same shape as `ApiError` in `$lib/api/client` (which needs the framework to import). */
class FakeApiError extends Error {
	status: number;
	constructor(status: number) {
		super(`status ${status}`);
		this.name = 'ApiError';
		this.status = status;
	}
}

const abort = () => new DOMException('aborted', 'AbortError');

test('only a real 401 redirects to login and wipes local data', () => {
	const err = new FakeApiError(401);
	assert.equal(isUnauthorizedError(err), true);
	assert.equal(shouldRedirectToLogin(err), true);
	assert.equal(shouldWipeLocalData(err), true);
});

test('offline, network, 5xx, 429 and aborts never redirect or wipe', () => {
	const errors: unknown[] = [
		new FakeApiError(0), // fetch failed: offline or unreachable
		new FakeApiError(429),
		new FakeApiError(500),
		new FakeApiError(502),
		new FakeApiError(503),
		new FakeApiError(504),
		new FakeApiError(403),
		new FakeApiError(404),
		new FakeApiError(408),
		abort(),
		new TypeError('Failed to fetch'),
		new Error('timeout'),
		{ status: 401 }, // not an ApiError
		{ name: 'ApiError', status: '401' },
		null,
		undefined,
		'401'
	];
	for (const err of errors) {
		assert.equal(isUnauthorizedError(err), false, String(err));
		assert.equal(shouldRedirectToLogin(err), false, String(err));
		assert.equal(shouldWipeLocalData(err), false, String(err));
	}
});

test('a 401 from the server sends the student to login', () => {
	assert.deepEqual(decideSessionAction({ kind: 'unauthorized' }, { userId: 'a' }), { type: 'login' });
	assert.deepEqual(decideSessionAction({ kind: 'failed', err: new FakeApiError(401) }, { userId: 'a' }), {
		type: 'login'
	});
	assert.deepEqual(decideSessionAction({ kind: 'unauthorized' }, null), { type: 'login' });
});

test('a failed check that is not a 401 keeps the shell and the cache', () => {
	for (const status of [0, 429, 500, 502, 503, 504]) {
		assert.deepEqual(
			decideSessionAction({ kind: 'failed', err: new FakeApiError(status) }, { userId: 'a' }),
			{ type: 'keep' },
			String(status)
		);
	}
	assert.deepEqual(decideSessionAction({ kind: 'failed', err: abort() }, { userId: 'a' }), { type: 'keep' });
	assert.deepEqual(decideSessionAction({ kind: 'failed', err: new TypeError('x') }, null), { type: 'keep' });
});

test('the same account with onboarding done stays put', () => {
	assert.deepEqual(
		decideSessionAction({ kind: 'user', userId: 'a', onboardingCompleted: true }, { userId: 'a' }),
		{ type: 'keep' }
	);
	assert.deepEqual(decideSessionAction({ kind: 'user', userId: 'a', onboardingCompleted: true }, null), {
		type: 'keep'
	});
});

test('unfinished onboarding resumes', () => {
	assert.deepEqual(
		decideSessionAction({ kind: 'user', userId: 'a', onboardingCompleted: false }, { userId: 'a' }),
		{ type: 'onboarding' }
	);
});

test('a different account than the device remembered is an account switch', () => {
	assert.equal(isAccountSwitch({ userId: 'a' }, 'b'), true);
	assert.equal(isAccountSwitch({ userId: 'a' }, 'a'), false);
	assert.equal(isAccountSwitch(null, 'a'), false);
	assert.deepEqual(
		decideSessionAction({ kind: 'user', userId: 'b', onboardingCompleted: true }, { userId: 'a' }),
		{ type: 'switch', userId: 'b', onboardingCompleted: true }
	);
});

test('the root page goes straight in for a returning student', () => {
	assert.equal(rootDestination({ userId: 'a' }), '/classes');
	assert.equal(rootDestination(null), null);
});

test('the shell shows early unless onboarding is unfinished', () => {
	assert.equal(canRenderShellEarly(null), true);
	assert.equal(canRenderShellEarly({ onboardingCompleted: true }), true);
	assert.equal(canRenderShellEarly({ onboardingCompleted: false }), false);
});

test('userError keeps a server message and hides runtime text', () => {
	const fallback = "Couldn't do that. Try again.";
	const server = new FakeApiError(500);
	server.message = 'Minga is down for maintenance.';
	assert.equal(userError(server, fallback), 'Minga is down for maintenance.');
	assert.equal(userError(new TypeError('Failed to fetch'), fallback), fallback);
	assert.equal(userError(new Error('Load failed'), fallback), fallback);
	assert.equal(userError(abort(), fallback), fallback);
	const empty = new FakeApiError(500);
	empty.message = '';
	assert.equal(userError(empty, fallback), fallback);
	assert.equal(userError('Failed to fetch', fallback), fallback);
	assert.equal(userError(null, fallback), fallback);
});
