import { completeOnboarding } from '$lib/api/auth';
import { ApiError } from '$lib/api/client';
import { getStudentVueCredentials } from '$lib/api/studentvue';
import { authStore } from '$lib/stores/auth.svelte';
import { clearRestart } from './guard';
import { resumePath } from './helpers';
import { startFirstGrades } from './session';

/** The only onboarding screen that can still be mandatory: it checks StudentVUE and moves on. */
export const ONBOARDING_ENTRY = '/onboarding/studentvue';

/**
 * The page an unfinished onboarding continues on. The app layout calls this and then leaves its
 * own group, so the answer is always the entry page: that page finishes onboarding for a student
 * whose StudentVUE is connected (`finishIfConnected`) and shows the connect help otherwise.
 */
export async function onboardingResumePath(): Promise<string> {
	return ONBOARDING_ENTRY;
}

/** Whether StudentVUE is connected. A check that can't be made counts as not connected; a 401 throws. */
export async function studentvueConnected(): Promise<boolean> {
	try {
		return (await getStudentVueCredentials()).connected;
	} catch (err) {
		if (err instanceof ApiError && err.status === 401) throw err;
		return false;
	}
}

/**
 * With StudentVUE connected there is nothing left to set up: marks onboarding completed and
 * starts the grades loading. Returns the page to open (`/classes`), or null when the student
 * still has to connect StudentVUE. The marking waits and a failure throws, so the app never sends
 * them back here in a loop.
 */
export async function finishIfConnected(connected: boolean): Promise<string | null> {
	const path = resumePath({ studentvue: connected });
	if (path !== '/classes') return null;
	await completeOnboarding();
	clearRestart();
	const user = authStore.user;
	if (user) startFirstGrades(user.id, authStore.persistent);
	return path;
}
