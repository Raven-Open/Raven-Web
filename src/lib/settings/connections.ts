/**
 * How Settings and each connection's own page word a connection's state. One place, so the
 * Settings row and the full page never disagree (FIX-PLAN #83). No framework imports, so
 * `node --test` runs it directly.
 */

export type ConnectionKind = 'connected' | 'paused' | 'not_connected' | 'unknown';

export interface ConnectionState {
	kind: ConnectionKind;
	label: string;
	/** Show the warning sign: the connection is there but Raven isn't syncing with it. */
	warn: boolean;
}

export const CONNECTED: ConnectionState = { kind: 'connected', label: 'Connected', warn: false };
export const PAUSED: ConnectionState = { kind: 'paused', label: 'Sync paused', warn: true };
export const NOT_CONNECTED: ConnectionState = { kind: 'not_connected', label: 'Not connected', warn: false };
export const UNKNOWN: ConnectionState = { kind: 'unknown', label: 'Couldn’t check the connection', warn: false };

export interface MingaStatusLike {
	connected: boolean;
	needs_relogin: boolean;
	inactive_off: boolean;
}

/**
 * Minga is paused when it's connected but the worker no longer holds the login: refused,
 * restarted, or off after a quiet 15 days. `null` is a status that couldn't be fetched.
 */
export function mingaState(status: MingaStatusLike | null | undefined): ConnectionState {
	if (!status) return UNKNOWN;
	if (!status.connected) return NOT_CONNECTED;
	return status.needs_relogin || status.inactive_off ? PAUSED : CONNECTED;
}

/**
 * StudentVUE is optional (TECH.md), so it has a not-connected state too. `connected` is `null`
 * while Raven can't tell.
 */
export function studentVueState(connected: boolean | null, needsRelogin: boolean): ConnectionState {
	if (needsRelogin) return PAUSED;
	if (connected === null) return UNKNOWN;
	return connected ? CONNECTED : NOT_CONNECTED;
}
