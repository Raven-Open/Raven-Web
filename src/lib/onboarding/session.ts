import { errorMessage, goToLogin } from '$lib/auth/guard';
import { authStore } from '$lib/stores/auth.svelte';
import { studentVueStore } from '$lib/stores/studentvue.svelte';
import { signupToGradesMs } from './helpers';

/** The signup moment, for measuring how long the first grades take (#42a). Cleared once read. */
const SIGNUP_START_KEY = 'raven-signup-start';
/** Whether signup connected StudentVUE, handed from the signup page to the backup codes page. */
const SIGNUP_SV_KEY = 'raven-signup-studentvue';

/** The signed-in student, or null after sending a logged-out one to /login. Throws if the server can't be reached. */
export async function requireStudent() {
	const user = authStore.user ?? (await authStore.refreshMe());
	if (!user) await goToLogin();
	return user;
}

export function unreachableMessage(err: unknown): string {
	return errorMessage(err, 'Unable to reach the Raven server.');
}

function store(): Storage | null {
	try {
		return typeof sessionStorage === 'undefined' ? null : sessionStorage;
	} catch {
		return null;
	}
}

/** Notes the moment the account was created, for this tab only. */
export function recordSignupStart(now = Date.now()): void {
	try {
		store()?.setItem(SIGNUP_START_KEY, String(now));
	} catch {
		// Not measured: nothing depends on it.
	}
}

export function readSignupStart(): number | null {
	try {
		const raw = store()?.getItem(SIGNUP_START_KEY);
		const value = raw ? Number(raw) : Number.NaN;
		return Number.isFinite(value) ? value : null;
	} catch {
		return null;
	}
}

export function clearSignupStart(): void {
	try {
		store()?.removeItem(SIGNUP_START_KEY);
	} catch {
		// Nothing was stored.
	}
}

/**
 * Milliseconds from signup to now (the first real grades), once; the start is cleared so
 * only the first grades are timed. Null when this tab didn't just sign up.
 */
export function takeSignupToGradesMs(now = Date.now()): number | null {
	const ms = signupToGradesMs(readSignupStart(), now);
	clearSignupStart();
	return ms;
}

/** Signup remembers whether StudentVUE connected, so the backup codes page knows where to go. */
export function rememberSignupStudentvue(connected: boolean): void {
	try {
		store()?.setItem(SIGNUP_SV_KEY, connected ? '1' : '0');
	} catch {
		// The next page asks the server instead.
	}
}

/** What signup said about StudentVUE, once; null when unknown (a reload, another tab). */
export function takeSignupStudentvue(): boolean | null {
	try {
		const raw = store()?.getItem(SIGNUP_SV_KEY) ?? null;
		store()?.removeItem(SIGNUP_SV_KEY);
		return raw === '1' ? true : raw === '0' ? false : null;
	} catch {
		return null;
	}
}

/**
 * Starts loading the grades now, before the app layout is even on screen: opens this student's
 * cache, loads the course list and syncs if it's stale. A never-synced account syncs at once.
 */
export function startFirstGrades(userId: string, persistent: boolean): void {
	studentVueStore.open(userId, persistent);
	void studentVueStore.refresh().catch(() => {});
	void studentVueStore.autoSyncIfStale();
}
