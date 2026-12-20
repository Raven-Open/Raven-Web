/**
 * Honest sync state (UX change #3). Pure and deterministic: given what the stores know and
 * the clock, it says how fresh the data is, which problems to show and the one action for each.
 *
 * No `$lib` or framework imports, so `node --test` runs it directly. Copy follows DESIGN.md §10:
 * plain and deadpan, sentence case, what happened and then what to do.
 */

export type SyncStatus = 'idle' | 'syncing' | 'ok' | 'error';

/** What a failed request means. `unknown` is anything Raven can't name. */
export type SyncErrorKind =
	| 'portal_down'
	| 'wrong_password'
	| 'rate_limited'
	| 'worker_paused'
	| 'offline'
	| 'classroom_redeploy'
	| 'unknown';

/** Everything the page-level banners can show. */
export type SyncIssueKind =
	| 'portal_down'
	| 'wrong_password'
	| 'rate_limited'
	| 'worker_paused'
	| 'worker_resumed'
	| 'offline'
	| 'classroom_redeploy'
	| 'classroom_auth_failed'
	| 'sync_failed'
	| 'minga_login_refused'
	| 'flextime_signup_refused';

export type SyncSourceId = 'studentvue' | 'classroom';
export type IssueSeverity = 'error' | 'warning' | 'info';
/** `link` goes to `actionHref`; `retry` and `resume` sync again; `dismiss` hides it; `wait` is disabled. */
export type IssueActionKind = 'link' | 'retry' | 'resume' | 'dismiss' | 'wait';

export interface SyncIssue {
	/** Unique among the issues shown together, so a list can key on it: `source:kind`, or `raven:portal_down`. */
	id: string;
	kind: SyncIssueKind;
	/** The source it belongs to, when one does. */
	source: SyncSourceId | 'minga' | null;
	severity: IssueSeverity;
	title: string;
	reason: string;
	actionLabel: string;
	actionKind: IssueActionKind;
	actionHref?: string;
	actionDisabled?: boolean;
}

/* ------------------------------------------------------------------ */
/* Classifying failures                                                */
/* ------------------------------------------------------------------ */

/**
 * The server allows one on-demand sync a minute per student (and 20 an hour). With no
 * `Retry-After` to go on, a rate-limit banner stays this long and promises no exact wait.
 */
export const RATE_LIMIT_RETRY_SEC = 60;

const REDEPLOY_CODES = new Set([
	'classroom_needs_setup',
	'classroom_missing_permissions',
	'classroom_invalid_secret',
	'redeploy_needed',
	'audit_failed'
]);
const PORTAL_DOWN_CODES = new Set(['studentvue_unavailable', 'classroom_unavailable', 'portal_timeout']);
const WRONG_PASSWORD_CODES = new Set(['studentvue_invalid_credentials', 'worker_needs_relogin']);
const WORKER_PAUSED_CODES = new Set(['worker_paused', 'sync_paused']);

/**
 * Names a failed sync request. Takes anything with an optional numeric `status` and string
 * `code` (an `ApiError`), so it needs no import of the client. `online` is
 * `navigator.onLine`; a request that never got an answer is offline either way.
 */
export function classifySyncError(err: unknown, online: boolean = true): SyncErrorKind {
	const fields = (err ?? {}) as { status?: unknown; code?: unknown };
	const status = typeof fields.status === 'number' ? fields.status : undefined;
	const code = typeof fields.code === 'string' ? fields.code : '';

	// No answer from the server at all.
	if (code === 'network_error' || status === undefined || status === 0) {
		return online === false || code === 'network_error' || status === 0 ? 'offline' : 'unknown';
	}
	if (status === 429 || code === 'rate_limited') return 'rate_limited';
	if (WRONG_PASSWORD_CODES.has(code)) return 'wrong_password';
	if (REDEPLOY_CODES.has(code)) return 'classroom_redeploy';
	if (WORKER_PAUSED_CODES.has(code)) return 'worker_paused';
	if (PORTAL_DOWN_CODES.has(code) || status === 408 || status === 502 || status === 503 || status === 504) {
		return 'portal_down';
	}
	return 'unknown';
}

/* ------------------------------------------------------------------ */
/* Age                                                                 */
/* ------------------------------------------------------------------ */

function parseTime(value: string | null | undefined): number | null {
	if (!value) return null;
	const ms = Date.parse(value);
	return Number.isNaN(ms) ? null : ms;
}

/** "just now", "3 min ago", "2 h ago", "yesterday", "5 days ago". `null` when there is no time. */
export function formatAge(value: string | null | undefined, now: number): string | null {
	const at = parseTime(value);
	if (at === null) return null;
	const minutes = Math.floor(Math.max(0, now - at) / 60_000);
	if (minutes < 1) return 'just now';
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} h ago`;
	const days = Math.floor(hours / 24);
	return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** "Updated 3 min ago", "Updated just now", or "Not synced yet". */
export function formatUpdated(value: string | null | undefined, now: number): string {
	const age = formatAge(value, now);
	return age === null ? 'Not synced yet' : `Updated ${age}`;
}

/**
 * The oldest last-good sync among connected sources. `null` when any connected source never
 * synced (the whole picture is only as fresh as its stalest part) or none is connected.
 */
export function oldestSyncedAt(sources: readonly { connected: boolean; syncedAt: string | null }[]): string | null {
	let oldest: string | null = null;
	let oldestMs = Infinity;
	for (const source of sources) {
		if (!source.connected) continue;
		const ms = parseTime(source.syncedAt);
		if (ms === null) return null;
		if (ms < oldestMs) {
			oldestMs = ms;
			oldest = source.syncedAt;
		}
	}
	return oldest;
}

/* ------------------------------------------------------------------ */
/* Inputs and snapshot                                                 */
/* ------------------------------------------------------------------ */

export interface SourceInput {
	connected: boolean;
	/** Last good sync. Kept when a later sync fails. */
	syncedAt: string | null;
	syncing: boolean;
	/** The last sync failed with this; `null` after a good one. */
	errorKind: SyncErrorKind | null;
	/** Seconds the server asked to wait after a 429; `null` or missing when it didn't say. */
	retryAfterSec?: number | null;
	/** `Date.now()` when the error happened. */
	errorAt?: number | null;
	/** The student must act on the account itself. StudentVUE: the saved password failed. Classroom: redeploy. */
	needsAction?: boolean;
	/** In cooldown after a sync, so syncing again would be refused. */
	cooling?: boolean;
}

export interface SyncInputs {
	/** `Date.now()`. */
	now: number;
	/** `navigator.onLine`. */
	online: boolean;
	/** The grade list has been loaded at least once (so "Sync now" is worth offering). */
	loaded: boolean;
	studentvue: SourceInput;
	classroom: SourceInput;
	/** Sync is paused until the student opens Raven again (a worker restart). */
	workerPaused?: boolean;
	/** The server just handed the login back to the worker. */
	syncResumed?: boolean;
	/** Minga rejected the saved password, so FlexTime auto-signup is off. */
	mingaLoginRefused?: boolean;
	/** A FlexTime signup that Minga refused or didn't confirm. */
	flexTimeRefusal?: FlexTimeAttempt | null;
}

export interface SyncSourceView {
	id: SyncSourceId;
	name: string;
	connected: boolean;
	syncedAt: string | null;
	/** One line for the tooltip, e.g. "StudentVUE: updated 3 min ago". */
	line: string;
}

export interface SyncSnapshot {
	sources: SyncSourceView[];
	/** The stalest connected source's last good sync; `null` if none or one never synced. */
	oldestSyncedAt: string | null;
	/** "Updated 3 min ago", "Not synced yet", or "" when there is nothing to sync. */
	ageText: string;
	syncing: boolean;
	/** Whether pressing the control would start a sync Raven will accept. */
	canSync: boolean;
	/** One line per source, for the hover title and the accessible name. */
	tooltip: string[];
	/** Most urgent first. At most one per source, plus any account-level ones. */
	issues: SyncIssue[];
}

const NAMES: Record<SyncSourceId, string> = { studentvue: 'StudentVUE', classroom: 'Google Classroom' };

function sourceLine(id: SyncSourceId, input: SourceInput, now: number): string {
	const name = NAMES[id];
	if (input.needsAction) return `${name}: paused`;
	if (!input.connected) return `${name}: not connected`;
	const age = formatAge(input.syncedAt, now);
	return age === null ? `${name}: not synced yet` : `${name}: updated ${age}`;
}

/** The lower-case age phrase used inside reasons ("3 min ago"). */
function agePhrase(syncedAt: string | null, now: number): string | null {
	return formatAge(syncedAt, now);
}

/** "Showing grades from 3 min ago." or, with nothing cached, "No grades on this device yet." */
function stale(noun: string, syncedAt: string | null, now: number): string {
	const age = agePhrase(syncedAt, now);
	return age === null ? `No ${noun} on this device yet.` : `Showing ${noun} from ${age}.`;
}

function minutesLeft(input: SourceInput, now: number): number {
	const sec = input.retryAfterSec ?? RATE_LIMIT_RETRY_SEC;
	const until = (input.errorAt ?? now) + sec * 1000;
	return Math.max(1, Math.ceil((until - now) / 60_000));
}

function rateLimitActive(input: SourceInput, now: number): boolean {
	const sec = input.retryAfterSec ?? RATE_LIMIT_RETRY_SEC;
	return (input.errorAt ?? now) + sec * 1000 > now;
}

function sourceIssue(id: SyncSourceId, input: SourceInput, now: number): SyncIssue | null {
	const kind = input.errorKind;
	const name = NAMES[id];
	const noun = id === 'studentvue' ? 'grades' : 'classwork';

	if (id === 'studentvue' && input.needsAction) {
		return {
			id: 'studentvue:wrong_password',
			kind: 'wrong_password',
			source: id,
			severity: 'error',
			title: 'StudentVUE sync is paused.',
			reason: `StudentVUE didn't accept the saved password, so background sync is paused. ${stale(noun, input.syncedAt, now)}`,
			actionLabel: 'Update password',
			actionKind: 'link',
			actionHref: '/settings/studentvue'
		};
	}
	if (id === 'classroom' && (input.needsAction || kind === 'classroom_redeploy')) {
		return {
			id: 'classroom:classroom_redeploy',
			kind: 'classroom_redeploy',
			source: id,
			severity: 'warning',
			title: 'Google Classroom is paused.',
			reason: `Raven's script needs an update, so Classroom sync is paused until you redeploy it. ${stale(noun, input.syncedAt, now)}`,
			actionLabel: 'Update script',
			actionKind: 'link',
			actionHref: '/settings/classroom/redeploy'
		};
	}
	if (!input.connected && !input.needsAction) return null;

	switch (kind) {
		case 'wrong_password':
			// Classroom has no password: a refused sign-in there is about Raven's script access.
			if (id === 'classroom') {
				return {
					id: 'classroom:classroom_auth_failed',
					kind: 'classroom_auth_failed',
					source: id,
					severity: 'error',
					title: 'Google Classroom sync is paused.',
					reason: `Google didn't accept Raven's script access, so Classroom sync is paused. ${stale(noun, input.syncedAt, now)}`,
					actionLabel: 'Check Classroom',
					actionKind: 'link',
					actionHref: '/settings/classroom'
				};
			}
			return {
				id: 'studentvue:wrong_password',
				kind: 'wrong_password',
				source: id,
				severity: 'error',
				title: `${name} sync is paused.`,
				reason: `${name} didn't accept the saved password, so background sync is paused. ${stale(noun, input.syncedAt, now)}`,
				actionLabel: 'Update password',
				actionKind: 'link',
				actionHref: '/settings/studentvue'
			};
		case 'portal_down':
			return {
				id: `${id}:portal_down`,
				kind: 'portal_down',
				source: id,
				severity: 'warning',
				title: `${name} isn't responding.`,
				reason: stale(noun, input.syncedAt, now),
				actionLabel: 'Try again',
				actionKind: 'retry'
			};
		case 'rate_limited': {
			if (!rateLimitActive(input, now)) return null;
			// Only a wait the server named is quoted: the hourly cap may be what tripped.
			const wait =
				typeof input.retryAfterSec === 'number' ? `Try again in ${minutesLeft(input, now)} min.` : 'Try again shortly.';
			return {
				id: `${id}:rate_limited`,
				kind: 'rate_limited',
				source: id,
				severity: 'info',
				title: 'Synced too recently.',
				reason: `${name} syncs at most once a minute and 20 times an hour. ${wait} ${stale(noun, input.syncedAt, now)}`,
				actionLabel: 'Try again',
				actionKind: 'wait',
				actionDisabled: true
			};
		}
		case 'worker_paused':
			return {
				id: `${id}:worker_paused`,
				kind: 'worker_paused',
				source: id,
				severity: 'warning',
				title: 'Sync is paused.',
				reason: `Sync paused after a server restart. ${stale(noun, input.syncedAt, now)}`,
				actionLabel: 'Resume sync',
				actionKind: 'resume'
			};
		case 'unknown':
			return {
				id: `${id}:sync_failed`,
				kind: 'sync_failed',
				source: id,
				severity: 'warning',
				title: `${name} didn't sync.`,
				reason: stale(noun, input.syncedAt, now),
				actionLabel: 'Try again',
				actionKind: 'retry'
			};
		default:
			return null;
	}
}

const PRIORITY: Record<SyncIssueKind, number> = {
	wrong_password: 0,
	flextime_signup_refused: 1,
	minga_login_refused: 2,
	classroom_redeploy: 3,
	classroom_auth_failed: 3,
	worker_paused: 4,
	portal_down: 5,
	sync_failed: 6,
	offline: 7,
	rate_limited: 8,
	worker_resumed: 9
};

/**
 * When both sources fail the same transient way (Raven or the portal unreachable), the fault is
 * Raven's own, not two portals': one calm banner replaces the pair. Edits `issues` in place.
 */
function collapseOutage(issues: SyncIssue[], syncedAt: string | null, now: number): void {
	const transient: SyncIssueKind[] = ['portal_down', 'sync_failed'];
	const sv = issues.find((i) => i.source === 'studentvue' && transient.includes(i.kind));
	const gc = issues.find((i) => i.source === 'classroom' && transient.includes(i.kind));
	if (!sv || !gc || sv.kind !== gc.kind) return;
	const age = agePhrase(syncedAt, now);
	const merged: SyncIssue = {
		id: 'raven:portal_down',
		kind: 'portal_down',
		source: null,
		severity: 'warning',
		title: "Raven isn't responding.",
		reason: age === null ? 'No data on this device yet.' : `Showing data from ${age}.`,
		actionLabel: 'Try again',
		actionKind: 'retry'
	};
	const rest = issues.filter((i) => i !== sv && i !== gc);
	issues.length = 0;
	issues.push(...rest, merged);
}

/** Everything the sync control and the banners need, from one set of inputs. */
export function deriveSyncSnapshot(inputs: SyncInputs): SyncSnapshot {
	const { now, studentvue, classroom } = inputs;
	const sources: SyncSourceView[] = (['studentvue', 'classroom'] as const).map((id) => {
		const input = inputs[id];
		return {
			id,
			name: NAMES[id],
			connected: input.connected,
			syncedAt: input.syncedAt,
			line: sourceLine(id, input, now)
		};
	});
	const connected = sources.filter((s) => s.connected);
	const oldest = oldestSyncedAt(connected);
	const syncing = studentvue.syncing || classroom.syncing;

	let ageText = '';
	if (connected.length > 0 || inputs.loaded) ageText = formatUpdated(oldest, now);

	// A source can sync when it's connected and not waiting on the student.
	const svCanSync = !studentvue.needsAction;
	const gcCanSync = classroom.connected && !classroom.needsAction;
	const canSync = !syncing && (svCanSync || gcCanSync);

	// Network trouble is one problem however many requests hit it.
	const offline =
		!inputs.online || studentvue.errorKind === 'offline' || classroom.errorKind === 'offline';

	const issues: SyncIssue[] = [];
	for (const id of ['studentvue', 'classroom'] as const) {
		const issue = sourceIssue(id, inputs[id], now);
		if (!issue) continue;
		// Offline explains transient failures; it doesn't hide ones that need the student.
		if (offline && (issue.kind === 'portal_down' || issue.kind === 'rate_limited' || issue.kind === 'sync_failed')) {
			continue;
		}
		issues.push(issue);
	}
	collapseOutage(issues, oldest ?? latestOf(connected), now);
	if (inputs.workerPaused && !issues.some((i) => i.kind === 'wrong_password' || i.kind === 'worker_paused')) {
		issues.push({
			id: 'studentvue:worker_paused',
			kind: 'worker_paused',
			source: 'studentvue',
			severity: 'warning',
			title: 'Sync is paused.',
			reason: `Sync paused after a server restart. ${stale('grades', studentvue.syncedAt, now)}`,
			actionLabel: 'Resume sync',
			actionKind: 'resume'
		});
	}
	if (offline) {
		const age = agePhrase(oldest ?? latestOf(connected), now);
		issues.push({
			id: 'app:offline',
			kind: 'offline',
			source: null,
			severity: 'info',
			title: "You're offline.",
			reason: age === null ? 'No data on this device yet.' : `Showing data from ${age}.`,
			actionLabel: 'Try again',
			actionKind: 'retry'
		});
	}
	if (inputs.syncResumed) {
		issues.push({
			id: 'studentvue:worker_resumed',
			kind: 'worker_resumed',
			source: 'studentvue',
			severity: 'info',
			title: 'Sync resumed.',
			reason: '',
			actionLabel: 'Dismiss',
			actionKind: 'dismiss'
		});
	}
	if (inputs.mingaLoginRefused) {
		issues.push(mingaLoginIssue());
	}
	if (inputs.flexTimeRefusal) {
		const state = deriveFlexTimeDisplayState({
			status: inputs.flexTimeRefusal.status ?? 'unavailable',
			confirmed: false,
			attempt: inputs.flexTimeRefusal,
			loginRefused: false
		});
		if (state.issue) issues.push(state.issue);
	}

	issues.sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind]);

	return {
		sources,
		oldestSyncedAt: oldest,
		ageText,
		syncing,
		canSync,
		tooltip: sources.map((s) => s.line),
		issues
	};
}

/** The newest time among connected sources, for the offline line when one never synced. */
function latestOf(sources: readonly { syncedAt: string | null }[]): string | null {
	let latest: string | null = null;
	let latestMs = -Infinity;
	for (const s of sources) {
		const ms = parseTime(s.syncedAt);
		if (ms !== null && ms > latestMs) {
			latestMs = ms;
			latest = s.syncedAt;
		}
	}
	return latest;
}

/** What a sync control shows while it works. */
export const SYNCING_LABEL = 'Syncing…';

/** The control's accessible name: the action first, then each source's age. */
export function controlLabel(snapshot: SyncSnapshot, spinnerShown: boolean): string {
	const state = spinnerShown ? 'Syncing' : 'Sync now';
	return `${state}. ${snapshot.tooltip.join('. ')}`;
}

/* ------------------------------------------------------------------ */
/* FlexTime                                                            */
/* ------------------------------------------------------------------ */

export type FlexTimeAttemptResult = 'refused' | 'full' | 'unconfirmed';

/** A signup Raven tried that didn't end with Minga confirming it. */
export interface FlexTimeAttempt {
	result: FlexTimeAttemptResult;
	/** The class Raven tried to sign up for. */
	name?: string | null;
	/** The pre-registration status the attempt left behind, if any. */
	status?: FlexTimeStatus;
}

/** Mirrors `MingaPreregistrationStatus` without importing the API module. */
export type FlexTimeStatus = 'waiting' | 'signed_up' | 'used_backup' | 'unavailable' | 'cap_full' | 'already_signed_up';

export interface FlexTimeInput {
	/** What Raven recorded for the day's pre-registration. */
	status: FlexTimeStatus;
	/**
	 * True only when Minga itself reported the registration (a registration read back from the
	 * period, or Minga answering "already signed up"). Raven's own record never counts.
	 */
	confirmed: boolean;
	/** The class Minga confirmed, when `confirmed`. */
	signedUpName?: string | null;
	attempt?: FlexTimeAttempt | null;
	/** Minga refused the saved password, so nothing can be signed up. */
	loginRefused: boolean;
}

export type FlexTimeStateKind =
	| 'signed_up'
	| 'waiting'
	| 'not_signed_up'
	| 'login_refused'
	| 'refused'
	| 'full'
	| 'unconfirmed';

export interface FlexTimeDisplayState {
	state: FlexTimeStateKind;
	/** Never true unless Minga confirmed it. */
	isSignedUp: boolean;
	/** One plain line for the screen. */
	label: string;
	issue: SyncIssue | null;
}

const SIGNED_UP_STATUSES: readonly FlexTimeStatus[] = ['signed_up', 'used_backup', 'already_signed_up'];

/** Auto-signup stops; signups already made in Minga still stand. */
function mingaLoginIssue(): SyncIssue {
	return {
		id: 'minga:minga_login_refused',
		kind: 'minga_login_refused',
		source: 'minga',
		severity: 'error',
		title: 'FlexTime auto-signup is paused.',
		reason: "Minga didn't accept the saved password.",
		actionLabel: 'Update Minga login',
		actionKind: 'link',
		actionHref: '/settings/minga'
	};
}

function flexIssue(reason: string): SyncIssue {
	return {
		id: 'minga:flextime_signup_refused',
		kind: 'flextime_signup_refused',
		source: 'minga',
		severity: 'error',
		title: "FlexTime signup wasn't confirmed.",
		reason,
		actionLabel: 'Pick another class',
		actionKind: 'link',
		actionHref: '/flextime'
	};
}

/**
 * FlexTime is never shown as signed up unless Minga confirmed it. A refusal, a full class or a
 * signup nothing confirmed all read as "not signed up", with the reason and the next step.
 */
export function deriveFlexTimeDisplayState(input: FlexTimeInput): FlexTimeDisplayState {
	if (input.loginRefused) {
		return {
			state: 'login_refused',
			isSignedUp: false,
			label: 'Not signed up',
			issue: mingaLoginIssue()
		};
	}

	const tried = input.attempt?.name?.trim();
	const named = tried ? tried : 'that class';

	if (input.attempt?.result === 'refused') {
		return {
			state: 'refused',
			isSignedUp: false,
			label: 'Not signed up',
			issue: flexIssue(`Minga refused the signup for ${named}. You're not signed up.`)
		};
	}
	if (input.attempt?.result === 'full') {
		return {
			state: 'full',
			isSignedUp: false,
			label: 'Not signed up',
			issue: flexIssue(`${tried ? tried : 'That class'} is full. You're not signed up.`)
		};
	}
	if (input.attempt?.result === 'unconfirmed') {
		return {
			state: 'unconfirmed',
			isSignedUp: false,
			label: 'Not signed up',
			issue: flexIssue(`Minga didn't confirm the signup for ${named}. You're not signed up.`)
		};
	}

	if (SIGNED_UP_STATUSES.includes(input.status)) {
		if (input.confirmed) {
			const name = input.signedUpName?.trim();
			return {
				state: 'signed_up',
				isSignedUp: true,
				label: name ? `Signed up for ${name}` : 'Signed up',
				issue: null
			};
		}
		// Raven's record says signed up, but Minga never said so.
		return {
			state: 'unconfirmed',
			isSignedUp: false,
			label: 'Not signed up',
			issue: flexIssue("Minga didn't confirm the signup. You're not signed up.")
		};
	}
	if (input.status === 'waiting') {
		return { state: 'waiting', isSignedUp: false, label: 'Waiting for registration to open', issue: null };
	}
	if (input.status === 'cap_full') {
		return {
			state: 'full',
			isSignedUp: false,
			label: 'Not signed up',
			issue: flexIssue("Raven's queue for this class was full — not retrying. Pick another class.")
		};
	}
	return { state: 'not_signed_up', isSignedUp: false, label: 'Not signed up', issue: null };
}
