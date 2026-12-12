import { errorMessage, goToLogin } from '$lib/auth/guard';
import { authStore } from '$lib/stores/auth.svelte';

/** The signed-in student, or null after sending a logged-out one to /login. Throws if the server can't be reached. */
export async function requireStudent() {
	const user = authStore.user ?? (await authStore.refreshMe());
	if (!user) await goToLogin();
	return user;
}

export function unreachableMessage(err: unknown): string {
	return errorMessage(err, 'Unable to reach the Raven server.');
}
