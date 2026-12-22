import { authStore } from '$lib/stores/auth.svelte';
import type { Flag } from '$lib/generated/flags';
import { userHasFlag } from '$lib/userFlags';

export type { Flag, FlagStage } from '$lib/generated/flags';

/**
 * Whether a feature flag is on for the signed-in student. Reads the `flags` of the last
 * `/auth/me`, so it is reactive inside `$derived` and templates, and false until that answer
 * arrives or when the server is too old to send flags.
 */
export function hasFlag(flag: Flag): boolean {
	return userHasFlag(authStore.user, flag);
}
