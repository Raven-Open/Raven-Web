import { goto } from '$app/navigation';

/** Set by `?restart` (Settings' dev "Restart onboarding" link) for the rest of this tab. */
const RESTART_KEY = 'raven-onboarding-restart';

/** `?restart` on this page, or earlier in this tab's walk through onboarding. */
export function restarting(): boolean {
	const here = new URL(location.href).searchParams.has('restart');
	try {
		if (here) sessionStorage.setItem(RESTART_KEY, '1');
		return here || sessionStorage.getItem(RESTART_KEY) === '1';
	} catch {
		return here;
	}
}

/** Sends a student who already finished onboarding to /classes. Returns true if it did. */
export async function leaveIfOnboarded(user: { onboarding_completed?: boolean }): Promise<boolean> {
	if (!user.onboarding_completed || restarting()) return false;
	await goto('/classes', { replaceState: true });
	return true;
}

/** Ends the dev restart once onboarding is finished. */
export function clearRestart(): void {
	try {
		sessionStorage.removeItem(RESTART_KEY);
	} catch {
		// Nothing was stored.
	}
}
