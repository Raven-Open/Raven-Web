import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	classifySyncError,
	controlLabel,
	deriveFlexTimeDisplayState,
	deriveSyncSnapshot,
	formatAge,
	formatUpdated,
	oldestSyncedAt,
	type SourceInput,
	type SyncInputs,
	type SyncIssue
} from './status.ts';

const NOW = Date.parse('2026-12-13T15:00:00Z');
const minutesAgo = (n: number) => new Date(NOW - n * 60_000).toISOString();

function source(over: Partial<SourceInput> = {}): SourceInput {
	return { connected: true, syncedAt: minutesAgo(3), syncing: false, errorKind: null, ...over };
}

function inputs(over: Partial<SyncInputs> = {}): SyncInputs {
	return {
		now: NOW,
		online: true,
		loaded: true,
		studentvue: source(),
		classroom: source({ syncedAt: minutesAgo(10) }),
		...over
	};
}

function only(issues: SyncIssue[]): SyncIssue {
	assert.equal(issues.length, 1, `expected one issue, got ${issues.map((i) => i.kind).join(', ')}`);
	return issues[0];
}

/** The banner list is keyed by `id`, so two issues must never share one. */
function assertUniqueIds(issues: SyncIssue[]) {
	const ids = issues.map((i) => i.id);
	assert.equal(new Set(ids).size, ids.length, `duplicate ids: ${ids.join(', ')}`);
	for (const id of ids) assert.match(id, /^[a-z]+:[a-z_]+$/);
}

/** Copy rules from DESIGN.md §10 for every string Raven writes. */
function assertPlainCopy(issue: SyncIssue) {
	for (const text of [issue.title, issue.reason, issue.actionLabel]) {
		assert.doesNotMatch(text, /\b(please|oops|sorry|whoops|uh-oh)\b/i, text);
		assert.doesNotMatch(text, /!/, text);
		assert.doesNotMatch(text, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, text);
	}
	assert.match(issue.actionLabel, /^[A-Z][a-z]+( [A-Za-z]+)*$/, 'a verb, or a verb and an object, in sentence case');
}

/* ---------------- freshness ---------------- */

test('age reads calmly and in sentence case', () => {
	assert.equal(formatUpdated(minutesAgo(0), NOW), 'Updated just now');
	assert.equal(formatUpdated(minutesAgo(3), NOW), 'Updated 3 min ago');
	assert.equal(formatUpdated(minutesAgo(59), NOW), 'Updated 59 min ago');
	assert.equal(formatUpdated(minutesAgo(60 * 2 + 5), NOW), 'Updated 2 h ago');
	assert.equal(formatUpdated(minutesAgo(60 * 30), NOW), 'Updated yesterday');
	assert.equal(formatUpdated(minutesAgo(60 * 24 * 5), NOW), 'Updated 5 days ago');
	assert.equal(formatUpdated(null, NOW), 'Not synced yet');
	assert.equal(formatUpdated('not a date', NOW), 'Not synced yet');
	// A clock a little ahead of the server never shows a negative age.
	assert.equal(formatAge(new Date(NOW + 5 * 60_000).toISOString(), NOW), 'just now');
});

test('oldest sync is the stalest connected source', () => {
	const oldest = oldestSyncedAt([
		{ connected: true, syncedAt: minutesAgo(3) },
		{ connected: true, syncedAt: minutesAgo(40) },
		{ connected: false, syncedAt: minutesAgo(900) }
	]);
	assert.equal(oldest, minutesAgo(40));
	// A connected source that never synced makes the whole thing "not synced yet".
	assert.equal(
		oldestSyncedAt([
			{ connected: true, syncedAt: minutesAgo(3) },
			{ connected: true, syncedAt: null }
		]),
		null
	);
	assert.equal(oldestSyncedAt([{ connected: false, syncedAt: null }]), null);
});

test('snapshot shows the oldest age and each source on hover', () => {
	const snap = deriveSyncSnapshot(inputs());
	assert.equal(snap.oldestSyncedAt, minutesAgo(10));
	assert.equal(snap.ageText, 'Updated 10 min ago');
	assert.deepEqual(snap.tooltip, ['StudentVUE: updated 3 min ago', 'Google Classroom: updated 10 min ago']);
	assert.equal(snap.issues.length, 0);
	assert.equal(snap.canSync, true);
	assert.equal(controlLabel(snap, false), 'Sync now. StudentVUE: updated 3 min ago. Google Classroom: updated 10 min ago');
	assert.equal(controlLabel(snap, true).startsWith('Syncing.'), true);
});

test('unconnected Classroom does not drag the age down', () => {
	const snap = deriveSyncSnapshot(inputs({ classroom: source({ connected: false, syncedAt: null }) }));
	assert.equal(snap.ageText, 'Updated 3 min ago');
	assert.equal(snap.tooltip[1], 'Google Classroom: not connected');
});

test('never synced reads "Not synced yet"; nothing loaded or connected shows nothing', () => {
	const never = deriveSyncSnapshot(inputs({ studentvue: source({ syncedAt: null }), classroom: source({ connected: false }) }));
	assert.equal(never.ageText, 'Not synced yet');
	const nothing = deriveSyncSnapshot(
		inputs({ loaded: false, studentvue: source({ connected: false, syncedAt: null }), classroom: source({ connected: false }) })
	);
	assert.equal(nothing.ageText, '');
});

/* ---------------- classification ---------------- */

test('errors are named from what the backend sends', () => {
	assert.equal(classifySyncError({ status: 0, code: 'network_error' }), 'offline');
	assert.equal(classifySyncError(new TypeError('Failed to fetch'), false), 'offline');
	assert.equal(classifySyncError({ status: 429, code: 'rate_limited' }), 'rate_limited');
	assert.equal(classifySyncError({ status: 422, code: 'studentvue_invalid_credentials' }), 'wrong_password');
	assert.equal(classifySyncError({ status: 503, code: 'studentvue_unavailable' }), 'portal_down');
	for (const status of [502, 503, 504]) assert.equal(classifySyncError({ status, code: `http_${status}` }), 'portal_down');
	assert.equal(classifySyncError({ status: 422, code: 'classroom_needs_setup' }), 'classroom_redeploy');
	assert.equal(classifySyncError({ status: 422, code: 'classroom_missing_permissions' }), 'classroom_redeploy');
	assert.equal(classifySyncError({ status: 500, code: 'internal' }), 'unknown');
	// A real 401 is the session ending, not a sync problem.
	assert.equal(classifySyncError({ status: 401, code: 'unauthorized' }), 'unknown');
});

/* ---------------- the seven failure states ---------------- */

test('1. portal down: old grades stay with their age, one action to try again', () => {
	const snap = deriveSyncSnapshot(
		inputs({ studentvue: source({ errorKind: 'portal_down', syncedAt: minutesAgo(25) }) })
	);
	const issue = only(snap.issues);
	assert.equal(issue.kind, 'portal_down');
	assert.equal(issue.title, "StudentVUE isn't responding.");
	assert.equal(issue.reason, 'Showing grades from 25 min ago.');
	assert.equal(issue.actionLabel, 'Try again');
	assert.equal(issue.actionKind, 'retry');
	assert.equal(issue.severity, 'warning');
	// The last good sync survives, and so does the readout.
	assert.equal(snap.sources[0].syncedAt, minutesAgo(25));
	assert.equal(snap.ageText, 'Updated 25 min ago');
	assertPlainCopy(issue);
});

test('2. wrong password: sync paused, update the password in Settings', () => {
	for (const studentvue of [
		source({ needsAction: true, syncedAt: minutesAgo(90) }),
		source({ errorKind: 'wrong_password', syncedAt: minutesAgo(90) })
	]) {
		const snap = deriveSyncSnapshot(inputs({ studentvue }));
		const issue = only(snap.issues);
		assert.equal(issue.kind, 'wrong_password');
		assert.equal(issue.severity, 'error');
		assert.match(issue.reason, /^StudentVUE didn't accept the saved password, so background sync is paused\./);
		assert.match(issue.reason, /Showing grades from 1 h ago\.$/);
		assert.equal(issue.actionLabel, 'Update password');
		assert.equal(issue.actionKind, 'link');
		assert.equal(issue.actionHref, '/settings/studentvue');
		assert.equal(snap.canSync, true, 'Classroom can still sync');
		assertPlainCopy(issue);
	}
	// With Classroom unconnected there is nothing left to sync.
	const alone = deriveSyncSnapshot(
		inputs({ studentvue: source({ needsAction: true }), classroom: source({ connected: false, syncedAt: null }) })
	);
	assert.equal(alone.canSync, false);
	assert.equal(alone.tooltip[0], 'StudentVUE: paused');
});

test('3. rate limit: says when to try again, disabled until then, gone after', () => {
	const hit = source({ errorKind: 'rate_limited', retryAfterSec: 60, errorAt: NOW - 10_000 });
	const snap = deriveSyncSnapshot(inputs({ studentvue: hit }));
	const issue = only(snap.issues);
	assert.equal(issue.kind, 'rate_limited');
	assert.equal(issue.severity, 'info');
	assert.match(issue.reason, /^StudentVUE syncs at most once a minute and 20 times an hour\. Try again in 1 min\./);
	assert.match(issue.reason, /Showing grades from 3 min ago\.$/);
	assert.equal(issue.actionLabel, 'Try again');
	assert.equal(issue.actionKind, 'wait');
	assert.equal(issue.actionDisabled, true);
	assertPlainCopy(issue);

	const later = deriveSyncSnapshot(inputs({ now: NOW + 61_000, studentvue: hit }));
	assert.equal(later.issues.length, 0, 'the banner clears once the wait is over');

	const longer = deriveSyncSnapshot(
		inputs({ studentvue: source({ errorKind: 'rate_limited', retryAfterSec: 150, errorAt: NOW }) })
	);
	assert.match(only(longer.issues).reason, /Try again in 3 min\./);
});

test('3b. rate limit with no wait from the server never promises "1 min"', () => {
	// The 20-an-hour cap may be what tripped, so nothing exact is quoted.
	for (const retryAfterSec of [undefined, null]) {
		const snap = deriveSyncSnapshot(
			inputs({ studentvue: source({ errorKind: 'rate_limited', retryAfterSec, errorAt: NOW - 5_000 }) })
		);
		const issue = only(snap.issues);
		assert.equal(issue.title, 'Synced too recently.');
		assert.equal(
			issue.reason,
			'StudentVUE syncs at most once a minute and 20 times an hour. Try again shortly. Showing grades from 3 min ago.'
		);
		assert.doesNotMatch(issue.reason, /\d+ min\.(?! ago)/);
		assert.equal(issue.actionDisabled, true);
		assertPlainCopy(issue);
	}
	// A long wait from the server is kept, and is never shown as 0 min.
	const hourly = deriveSyncSnapshot(
		inputs({ studentvue: source({ errorKind: 'rate_limited', retryAfterSec: 1800, errorAt: NOW }) })
	);
	assert.match(only(hourly.issues).reason, /Try again in 30 min\./);
	const nearlyDone = deriveSyncSnapshot(
		inputs({ studentvue: source({ errorKind: 'rate_limited', retryAfterSec: 60, errorAt: NOW - 59_000 }) })
	);
	assert.match(only(nearlyDone.issues).reason, /Try again in 1 min\./);
});

test('4a. worker restart, paused: says why and offers Resume sync', () => {
	const snap = deriveSyncSnapshot(inputs({ workerPaused: true, studentvue: source({ syncedAt: minutesAgo(120) }) }));
	const issue = only(snap.issues);
	assert.equal(issue.kind, 'worker_paused');
	assert.equal(issue.title, 'Sync is paused.');
	assert.equal(issue.reason, 'Sync paused after a server restart. Showing grades from 2 h ago.');
	assert.equal(issue.actionLabel, 'Resume sync');
	assert.equal(issue.actionKind, 'resume');
	assertPlainCopy(issue);

	// The same state arrives from a failed sync request too.
	const fromError = deriveSyncSnapshot(inputs({ studentvue: source({ errorKind: 'worker_paused' }) }));
	assert.equal(only(fromError.issues).kind, 'worker_paused');
});

test('4b. worker restart, resumed: says "Sync resumed" once, dismissible', () => {
	const snap = deriveSyncSnapshot(inputs({ syncResumed: true }));
	const issue = only(snap.issues);
	assert.equal(issue.kind, 'worker_resumed');
	assert.equal(issue.title, 'Sync resumed.');
	assert.equal(issue.reason, '', 'the title says it all');
	assert.equal(issue.actionLabel, 'Dismiss');
	assert.equal(issue.actionKind, 'dismiss');
	assert.equal(issue.severity, 'info');
	assertPlainCopy(issue);
});

test('5. offline: shows data with its age, retry, and one banner however many requests failed', () => {
	for (const over of [
		{ online: false },
		{ studentvue: source({ errorKind: 'offline' as const }) },
		{
			studentvue: source({ errorKind: 'offline' as const }),
			classroom: source({ errorKind: 'offline' as const, syncedAt: minutesAgo(10) })
		}
	]) {
		const snap = deriveSyncSnapshot(inputs(over));
		const issue = only(snap.issues);
		assert.equal(issue.kind, 'offline');
		assert.equal(issue.title, "You're offline.");
		assert.equal(issue.reason, 'Showing data from 10 min ago.');
		assert.equal(issue.actionLabel, 'Try again');
		assert.equal(issue.actionKind, 'retry');
		assert.equal(snap.ageText, 'Updated 10 min ago');
		assertPlainCopy(issue);
	}
	// Nothing cached yet.
	const empty = deriveSyncSnapshot(
		inputs({ online: false, studentvue: source({ syncedAt: null }), classroom: source({ connected: false }) })
	);
	assert.equal(only(empty.issues).reason, 'No data on this device yet.');
});

test('5b. offline explains a transient failure but never hides one that needs the student', () => {
	const snap = deriveSyncSnapshot(
		inputs({
			online: false,
			studentvue: source({ errorKind: 'portal_down' }),
			classroom: source({ needsAction: true, connected: false })
		})
	);
	assert.deepEqual(
		snap.issues.map((i) => i.kind),
		['classroom_redeploy', 'offline']
	);
});

test('6. Classroom redeploy needed: paused, update the script', () => {
	for (const classroom of [
		source({ needsAction: true, connected: false, syncedAt: minutesAgo(30) }),
		source({ errorKind: 'classroom_redeploy', syncedAt: minutesAgo(30) })
	]) {
		const snap = deriveSyncSnapshot(inputs({ classroom }));
		const issue = only(snap.issues);
		assert.equal(issue.kind, 'classroom_redeploy');
		assert.equal(issue.title, 'Google Classroom is paused.');
		assert.match(issue.reason, /^Raven's script needs an update, so Classroom sync is paused until you redeploy it\./);
		assert.match(issue.reason, /Showing classwork from 30 min ago\.$/);
		assert.equal(issue.actionLabel, 'Update script');
		assert.equal(issue.actionKind, 'link');
		assert.equal(issue.actionHref, '/settings/classroom/redeploy');
		assertPlainCopy(issue);
		// StudentVUE keeps syncing, and the readout is StudentVUE's own age.
		assert.equal(snap.canSync, true);
	}
});

test('7a. FlexTime: Minga login refused is never shown as signed up', () => {
	const state = deriveFlexTimeDisplayState({ status: 'signed_up', confirmed: true, signedUpName: 'AP Bio review', loginRefused: true });
	assert.equal(state.state, 'login_refused');
	assert.equal(state.isSignedUp, false);
	const issue = state.issue!;
	assert.equal(issue.kind, 'minga_login_refused');
	assert.equal(issue.title, 'FlexTime auto-signup is paused.');
	assert.equal(issue.reason, "Minga didn't accept the saved password.");
	assert.equal(issue.actionLabel, 'Update Minga login');
	assert.equal(issue.actionHref, '/settings/minga');
	assertPlainCopy(issue);

	const snap = deriveSyncSnapshot(inputs({ mingaLoginRefused: true }));
	assert.equal(only(snap.issues).actionHref, '/settings/minga');
});

test('7b. FlexTime: refused, full and unconfirmed signups send the student to pick another class', () => {
	const cases = [
		{ result: 'refused', state: 'refused', reason: "Minga refused the signup for AP Bio review. You're not signed up." },
		{ result: 'full', state: 'full', reason: "AP Bio review is full. You're not signed up." },
		{ result: 'unconfirmed', state: 'unconfirmed', reason: "Minga didn't confirm the signup for AP Bio review. You're not signed up." }
	] as const;
	for (const c of cases) {
		const state = deriveFlexTimeDisplayState({
			status: 'signed_up',
			confirmed: false,
			attempt: { result: c.result, name: 'AP Bio review' },
			loginRefused: false
		});
		assert.equal(state.state, c.state);
		assert.equal(state.isSignedUp, false);
		assert.equal(state.label, 'Not signed up');
		const issue = state.issue!;
		assert.equal(issue.reason, c.reason);
		assert.equal(issue.actionLabel, 'Pick another class');
		assert.equal(issue.actionHref, '/flextime');
		assertPlainCopy(issue);
	}
	const snap = deriveSyncSnapshot(inputs({ flexTimeRefusal: { result: 'full', name: 'AP Bio review' } }));
	assert.equal(only(snap.issues).kind, 'flextime_signup_refused');
});

test('7c. FlexTime is signed up only when Minga confirmed it', () => {
	for (const status of ['signed_up', 'used_backup', 'already_signed_up'] as const) {
		const unconfirmed = deriveFlexTimeDisplayState({ status, confirmed: false, signedUpName: 'AP Bio review', loginRefused: false });
		assert.equal(unconfirmed.isSignedUp, false, `${status} without confirmation`);
		assert.equal(unconfirmed.state, 'unconfirmed');
		assert.equal(unconfirmed.label, 'Not signed up');
		assert.equal(unconfirmed.issue?.actionHref, '/flextime');

		const confirmed = deriveFlexTimeDisplayState({ status, confirmed: true, signedUpName: 'AP Bio review', loginRefused: false });
		assert.equal(confirmed.isSignedUp, true);
		assert.equal(confirmed.label, 'Signed up for AP Bio review');
		assert.equal(confirmed.issue, null);
	}
	// Confirmation alone isn't enough when Raven's record says nothing was signed up.
	for (const status of ['waiting', 'unavailable', 'cap_full'] as const) {
		const state = deriveFlexTimeDisplayState({ status, confirmed: true, loginRefused: false });
		assert.equal(state.isSignedUp, false);
	}
	assert.equal(
		deriveFlexTimeDisplayState({ status: 'waiting', confirmed: false, loginRefused: false }).label,
		'Waiting for registration to open'
	);
	const unavailable = deriveFlexTimeDisplayState({ status: 'unavailable', confirmed: false, loginRefused: false });
	const capFull = deriveFlexTimeDisplayState({ status: 'cap_full', confirmed: false, loginRefused: false });
	assert.equal(unavailable.state, 'not_signed_up');
	assert.equal(unavailable.issue, null);
	assert.equal(capFull.state, 'full');
	assert.equal(capFull.label, 'Not signed up');
	assert.equal(capFull.issue?.actionLabel, 'Pick another class');
	assert.equal(capFull.issue?.actionHref, '/flextime');
	assert.match(capFull.issue?.reason ?? '', /not retrying/i);
});

/* ---------------- unique ids, collapsed outage, attribution ---------------- */

test('every issue has a unique id, even when both sources fail the same way', () => {
	const snap = deriveSyncSnapshot(
		inputs({
			workerPaused: true,
			studentvue: source({ errorKind: 'worker_paused' }),
			classroom: source({ errorKind: 'worker_paused' })
		})
	);
	assert.deepEqual(snap.issues.map((i) => i.id).sort(), ['classroom:worker_paused', 'studentvue:worker_paused']);
	assertUniqueIds(snap.issues);

	const rateLimited = deriveSyncSnapshot(
		inputs({
			studentvue: source({ errorKind: 'rate_limited', errorAt: NOW }),
			classroom: source({ errorKind: 'rate_limited', errorAt: NOW })
		})
	);
	assert.deepEqual(rateLimited.issues.map((i) => i.id).sort(), ['classroom:rate_limited', 'studentvue:rate_limited']);

	// Every account-level issue has its own id as well.
	const everything = deriveSyncSnapshot(
		inputs({
			online: false,
			syncResumed: true,
			mingaLoginRefused: true,
			flexTimeRefusal: { result: 'full', name: 'Chess' },
			studentvue: source({ needsAction: true }),
			classroom: source({ errorKind: 'classroom_redeploy' })
		})
	);
	assertUniqueIds(everything.issues);
	assert.deepEqual(everything.issues.map((i) => i.id).sort(), [
		'app:offline',
		'classroom:classroom_redeploy',
		'minga:flextime_signup_refused',
		'minga:minga_login_refused',
		'studentvue:worker_resumed',
		'studentvue:wrong_password'
	]);
});

test('both sources failing the same way is one calm banner: Raven isn\'t responding', () => {
	for (const errorKind of ['portal_down', 'unknown'] as const) {
		const snap = deriveSyncSnapshot(
			inputs({
				studentvue: source({ errorKind, syncedAt: minutesAgo(25) }),
				classroom: source({ errorKind, syncedAt: minutesAgo(40) })
			})
		);
		const issue = only(snap.issues);
		assert.equal(issue.id, 'raven:portal_down');
		assert.equal(issue.kind, 'portal_down');
		assert.equal(issue.source, null);
		assert.equal(issue.title, "Raven isn't responding.");
		assert.equal(issue.reason, 'Showing data from 40 min ago.');
		assert.equal(issue.actionLabel, 'Try again');
		assert.equal(issue.actionKind, 'retry');
		assert.equal(issue.severity, 'warning');
		assertPlainCopy(issue);
	}
	// Nothing synced yet: say so.
	const cold = deriveSyncSnapshot(
		inputs({
			studentvue: source({ errorKind: 'portal_down', syncedAt: null }),
			classroom: source({ errorKind: 'portal_down', syncedAt: null })
		})
	);
	assert.equal(only(cold.issues).reason, 'No data on this device yet.');

	// One source down stays that source's own problem.
	const single = deriveSyncSnapshot(inputs({ classroom: source({ errorKind: 'portal_down' }) }));
	assert.equal(only(single.issues).id, 'classroom:portal_down');
	assert.equal(only(single.issues).title, "Google Classroom isn't responding.");

	// A collapsed outage doesn't swallow what needs the student.
	const mixed = deriveSyncSnapshot(
		inputs({
			studentvue: source({ errorKind: 'portal_down' }),
			classroom: source({ errorKind: 'portal_down' }),
			mingaLoginRefused: true
		})
	);
	assert.deepEqual(
		mixed.issues.map((i) => i.id),
		['minga:minga_login_refused', 'raven:portal_down']
	);
	assertUniqueIds(mixed.issues);
});

test('a Classroom credential error is Classroom\'s: no password, no StudentVUE link', () => {
	const snap = deriveSyncSnapshot(inputs({ classroom: source({ errorKind: 'wrong_password', syncedAt: minutesAgo(30) }) }));
	const issue = only(snap.issues);
	assert.equal(issue.id, 'classroom:classroom_auth_failed');
	assert.equal(issue.kind, 'classroom_auth_failed');
	assert.equal(issue.source, 'classroom');
	assert.equal(issue.severity, 'error');
	assert.equal(issue.title, 'Google Classroom sync is paused.');
	assert.equal(
		issue.reason,
		"Google didn't accept Raven's script access, so Classroom sync is paused. Showing classwork from 30 min ago."
	);
	assert.doesNotMatch(`${issue.title} ${issue.reason}`, /password/i);
	assert.equal(issue.actionHref, '/settings/classroom');
	assert.notEqual(issue.actionHref, '/settings/studentvue');
	assertPlainCopy(issue);

	// StudentVUE and Classroom failing credentials together are two separate, correctly-attributed banners.
	const both = deriveSyncSnapshot(
		inputs({ studentvue: source({ errorKind: 'wrong_password' }), classroom: source({ errorKind: 'wrong_password' }) })
	);
	assert.deepEqual(both.issues.map((i) => i.id), ['studentvue:wrong_password', 'classroom:classroom_auth_failed']);
	assertUniqueIds(both.issues);
});

/* ---------------- ordering and copy ---------------- */

test('issues are ordered by what needs the student first, one per source', () => {
	const snap = deriveSyncSnapshot(
		inputs({
			syncResumed: true,
			studentvue: source({ needsAction: true, errorKind: 'portal_down' }),
			classroom: source({ errorKind: 'portal_down' })
		})
	);
	assert.deepEqual(
		snap.issues.map((i) => i.kind),
		['wrong_password', 'portal_down', 'worker_resumed']
	);
	assert.equal(snap.issues.filter((i) => i.source === 'studentvue' && i.kind !== 'worker_resumed').length, 1);
	assertUniqueIds(snap.issues);
});

test('every banner follows the copy rules', () => {
	const snaps = [
		inputs({ studentvue: source({ errorKind: 'portal_down' }) }),
		inputs({ studentvue: source({ needsAction: true }) }),
		inputs({ studentvue: source({ errorKind: 'rate_limited', errorAt: NOW }) }),
		inputs({ workerPaused: true }),
		inputs({ syncResumed: true }),
		inputs({ online: false }),
		inputs({ classroom: source({ errorKind: 'classroom_redeploy' }) }),
		inputs({ classroom: source({ errorKind: 'wrong_password' }) }),
		inputs({ studentvue: source({ errorKind: 'portal_down' }), classroom: source({ errorKind: 'portal_down' }) }),
		inputs({ studentvue: source({ errorKind: 'rate_limited', errorAt: NOW, retryAfterSec: null }) }),
		inputs({ studentvue: source({ errorKind: 'unknown' }) }),
		inputs({ mingaLoginRefused: true }),
		inputs({ flexTimeRefusal: { result: 'refused', name: 'Study hall' } })
	].map(deriveSyncSnapshot);
	const issues = snaps.flatMap((s) => s.issues);
	assert.equal(issues.length, snaps.length);
	for (const issue of issues) assertPlainCopy(issue);
});
