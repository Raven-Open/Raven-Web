import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hidesIssue, TRANSIENT_ISSUES } from './pageIssues.ts';
import type { SyncIssueKind, SyncSourceId } from './status.ts';

const sv = (kind: SyncIssueKind) => ({ kind, source: 'studentvue' as SyncSourceId });
const gc = (kind: SyncIssueKind) => ({ kind, source: 'classroom' as SyncSourceId });
const raven = (kind: SyncIssueKind) => ({ kind, source: null });

test("a source's transient failure shows where that source's data is on screen", () => {
	for (const kind of TRANSIENT_ISSUES) {
		for (const path of ['/home', '/classes', '/classes/abc', '/classes/due', '/classes/abc/sv/1', '/due']) {
			assert.equal(hidesIssue(path, sv(kind)), false, `studentvue ${kind} ${path}`);
			assert.equal(hidesIssue(path, gc(kind)), false, `classroom ${kind} ${path}`);
		}
		// Attendance shows StudentVUE data only.
		assert.equal(hidesIssue('/attendance', sv(kind)), false, `studentvue ${kind} /attendance`);
		assert.equal(hidesIssue('/attendance', gc(kind)), true, `classroom ${kind} /attendance`);
		for (const path of ['/me', '/flextime', '/settings', '/dev/flags']) {
			assert.equal(hidesIssue(path, sv(kind)), true, `studentvue ${kind} ${path}`);
			assert.equal(hidesIssue(path, gc(kind)), true, `classroom ${kind} ${path}`);
		}
	}
});

test("Raven's own unreachable banner (no source) shows on every page", () => {
	for (const path of ['/home', '/me', '/flextime', '/attendance', '/settings', '/settings/studentvue', '/dev/flags']) {
		assert.equal(hidesIssue(path, raven('portal_down')), false, path);
		assert.equal(hidesIssue(path, raven('sync_failed')), false, path);
		assert.equal(hidesIssue(path, raven('offline')), false, path);
	}
});

test('paused, redeploy and offline banners are never hidden by the transient rule', () => {
	for (const path of ['/me', '/flextime', '/attendance', '/settings', '/home']) {
		for (const kind of [
			'worker_paused',
			'worker_resumed',
			'offline',
			'flextime_signup_refused'
		] as const) {
			assert.equal(hidesIssue(path, sv(kind)), false, `${kind} on ${path}`);
		}
		assert.equal(hidesIssue(path, sv('wrong_password')), false, `wrong_password on ${path}`);
		assert.equal(hidesIssue(path, gc('classroom_redeploy')), false, `classroom_redeploy on ${path}`);
		assert.equal(hidesIssue(path, gc('classroom_auth_failed')), false, `classroom_auth_failed on ${path}`);
		assert.equal(hidesIssue(path, { kind: 'minga_login_refused', source: 'minga' }), false, `minga on ${path}`);
	}
});

test('a connection page still hides the one banner its own screen already says', () => {
	assert.equal(hidesIssue('/settings/classroom/redeploy', gc('classroom_redeploy')), true);
	assert.equal(hidesIssue('/settings/classroom/redeploy', gc('classroom_auth_failed')), true);
	assert.equal(hidesIssue('/settings/studentvue', sv('wrong_password')), true);
	assert.equal(hidesIssue('/settings/minga', { kind: 'minga_login_refused', source: 'minga' }), true);
	assert.equal(hidesIssue('/settings/studentvue', sv('worker_paused')), false);
});

test('a path that only starts with a source page name is not that page', () => {
	assert.equal(hidesIssue('/homework', sv('sync_failed')), true);
	assert.equal(hidesIssue('/attendance-x', sv('sync_failed')), true);
});
