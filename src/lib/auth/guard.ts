import { goto } from '$app/navigation';
import { ApiError } from '$lib/api/client';
import { authStore } from '$lib/stores/auth.svelte';

/** On a 401, clears the local session and sends the student to /login. Returns true if it did. */
export async function redirectIfUnauthorized(err: unknown): Promise<boolean> {
	if (err instanceof ApiError && err.status === 401) {
		authStore.setUser(null);
		await goto('/login', { replaceState: true });
		return true;
	}
	return false;
}

export function errorMessage(err: unknown, fallback: string): string {
	return err instanceof Error && err.message ? err.message : fallback;
}
