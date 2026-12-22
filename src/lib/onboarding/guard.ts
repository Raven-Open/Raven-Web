import { goto } from '$app/navigation';

/** `?restart` on this page (Settings' dev "Restart onboarding" link). */
export function restarting(): boolean {
	return new URL(location.href).searchParams.has('restart');
}

/** Sends a student who already finished onboarding to /classes. Returns true if it did. */
export async function leaveIfOnboarded(user: { onboarding_completed?: boolean }): Promise<boolean> {
	if (!user.onboarding_completed || restarting()) return false;
	await goto('/classes', { replaceState: true });
	return true;
}
