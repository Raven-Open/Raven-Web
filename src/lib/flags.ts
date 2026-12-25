import { authStore } from '$lib/stores/auth.svelte';
import type { Flag, FlagVariant } from '$lib/generated/flags';
import { userFlagVariant, userHasFlag } from '$lib/userFlags';

export { FLAG_VARIANTS } from '$lib/generated/flags';
export type { Flag, FlagStage, FlagVariant } from '$lib/generated/flags';

/**
 * Whether a feature flag is on for the signed-in student. Reads the `flags` of the last
 * `/auth/me`, so it is reactive inside `$derived` and templates, and false until that answer
 * arrives or when the server is too old to send flags.
 */
export function hasFlag(flag: Flag): boolean {
	return userHasFlag(authStore.user, flag);
}

/** Which variant of a versioned flag the signed-in student gets, or null when it is off. Reactive like `hasFlag`. */
export function flagVariant<F extends Flag>(flag: F): FlagVariant<F> | null {
	return userFlagVariant(authStore.user, flag);
}
