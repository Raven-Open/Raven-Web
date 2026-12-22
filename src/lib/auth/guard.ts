import { loginPath } from './redirect.ts';
import type { LastUserHint } from './lastUser.ts';

/*
 * What a failed request means for the session (#2, DESIGN.md §8).
 *
 * Only a real 401 from the server says the session is gone. Offline, a network error (status 0),
 * a timeout or abort, a 429, or a 5xx say nothing about the session: the student stays where they
 * are, with their cached data on screen.
 *
 * The pure helpers below take no framework imports, so `node --test` runs them directly; the
 * SvelteKit parts are loaded on demand.
 */

/** True only for an error the server answered with HTTP 401. Never for offline, 5xx, 429 or aborts. */
export function isUnauthorizedError(err: unknown): boolean {
	if (typeof err !== 'object' || err === null) return false;
	const e = err as { name?: unknown; status?: unknown };
	return e.name === 'ApiError' && e.status === 401;
}

/** Alias that reads as the question a call site asks. */
export function shouldRedirectToLogin(err: unknown): boolean {
	return isUnauthorizedError(err);
}

/** Local data (the last-user hint and cached grades) is wiped on a 401 and never on anything else. */
export function shouldWipeLocalData(err: unknown): boolean {
	return isUnauthorizedError(err);
}

/** True when the server's answer is for a different account than the one this browser last knew. */
export function isAccountSwitch(hint: Pick<LastUserHint, 'userId'> | null, serverUserId: string): boolean {
	return hint !== null && hint.userId !== serverUserId;
}

export type SessionCheck =
	| { kind: 'user'; userId: string; onboardingCompleted: boolean }
	| { kind: 'unauthorized' }
	| { kind: 'failed'; err: unknown };

/** What the app does once `/auth/me` has answered (or failed). */
export type SessionAction =
	/** Stay put and keep cached data. */
	| { type: 'keep' }
	/** Wipe local data and go to /login. */
	| { type: 'login' }
	/** The account changed: reset caches, then reopen for the new user. */
	| { type: 'switch'; userId: string; onboardingCompleted: boolean }
	/** Same account, onboarding unfinished: go to the resume page. */
	| { type: 'onboarding' };

/**
 * Decides what to do after a background session check.
 * `failed` is a 401 only when it says so; every other failure keeps the shell and the cache.
 */
export function decideSessionAction(check: SessionCheck, hint: Pick<LastUserHint, 'userId'> | null): SessionAction {
	if (check.kind === 'unauthorized') return { type: 'login' };
	if (check.kind === 'failed') return shouldRedirectToLogin(check.err) ? { type: 'login' } : { type: 'keep' };
	if (isAccountSwitch(hint, check.userId)) {
		return { type: 'switch', userId: check.userId, onboardingCompleted: check.onboardingCompleted };
	}
	return check.onboardingCompleted ? { type: 'keep' } : { type: 'onboarding' };
}

/**
 * Where the root page sends a student before the server has answered: the app. An unfinished
 * onboarding is picked up by the app layout, which knows the resume page.
 */
export function rootDestination(hint: Pick<LastUserHint, 'userId'> | null): string | null {
	return hint ? '/classes' : null;
}

/**
 * Whether the app shell may render before `/auth/me` answers. A student with unfinished onboarding
 * is about to be moved on, so the shell would only flash.
 */
export function canRenderShellEarly(hint: Pick<LastUserHint, 'onboardingCompleted'> | null): boolean {
	return hint === null || hint.onboardingCompleted;
}

/** Sends a logged-out student to /login, which brings them back to this page. */
export async function goToLogin(): Promise<void> {
	const { goto } = await import('$app/navigation');
	await goto(loginPath(location.pathname + location.search + location.hash), { replaceState: true });
}

/** On a 401, clears the local session and cached data and sends the student to /login. Returns true if it did. */
export async function redirectIfUnauthorized(err: unknown): Promise<boolean> {
	if (!isUnauthorizedError(err)) return false;
	const { authStore } = await import('$lib/stores/auth.svelte');
	authStore.setUser(null);
	await goToLogin();
	return true;
}

export function errorMessage(err: unknown, fallback: string): string {
	return err instanceof Error && err.message ? err.message : fallback;
}

/**
 * Student-facing text for a failed request. A server message (an `ApiError`) stays, since the
 * server wrote it for the student; anything else, such as the runtime's "Failed to fetch", gets the
 * plain fallback. An `ApiError` with an empty message also gets the fallback.
 */
export function userError(err: unknown, fallback: string): string {
	if (typeof err !== 'object' || err === null) return fallback;
	const e = err as { name?: unknown; message?: unknown };
	if (e.name !== 'ApiError') return fallback;
	return typeof e.message === 'string' && e.message.trim() ? e.message : fallback;
}
