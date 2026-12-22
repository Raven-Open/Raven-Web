import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hiddenIssueKinds, TRANSIENT_ISSUES } from './pageIssues.ts';

test('transient source errors show only where that source is used', () => {
	for (const path of ['/home', '/classes', '/classes/abc', '/classes/due', '/classes/abc/sv/1', '/due']) {
		assert.deepEqual(hiddenIssueKinds(path), [], path);
	}
	for (const path of ['/me', '/flextime', '/attendance', '/settings', '/dev/flags']) {
		assert.deepEqual(hiddenIssueKinds(path), [...TRANSIENT_ISSUES], path);
	}
});

test('paused, redeploy and offline banners are never hidden by the transient rule', () => {
	for (const path of ['/me', '/flextime', '/attendance', '/settings', '/home']) {
		const hidden = hiddenIssueKinds(path);
		for (const kind of [
			'wrong_password',
			'worker_paused',
			'worker_resumed',
			'offline',
			'classroom_redeploy',
			'classroom_auth_failed',
			'minga_login_refused',
			'flextime_signup_refused'
		] as const) {
			assert.equal(hidden.includes(kind), false, `${kind} on ${path}`);
		}
	}
});

test('a connection page still hides the one banner its own screen already says', () => {
	assert.deepEqual(hiddenIssueKinds('/settings/classroom/redeploy'), ['classroom_redeploy', 'classroom_auth_failed']);
	assert.deepEqual(hiddenIssueKinds('/settings/studentvue'), ['wrong_password']);
	assert.deepEqual(hiddenIssueKinds('/settings/minga'), ['minga_login_refused']);
});

test('a path that only starts with a source page name is not that page', () => {
	assert.deepEqual(hiddenIssueKinds('/homework'), [...TRANSIENT_ISSUES]);
});
