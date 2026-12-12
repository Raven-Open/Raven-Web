/**
 * Pure state and device-local dismissal helpers for the post-onboarding "Next steps" checklist.
 * Only dependency-free logic so `node --test` can run it directly.
 */

const KEY = 'raven-next-steps-dismissed';

export interface NextStepsState {
	classroom: boolean;
	minga: boolean;
	notifications: boolean;
	installed: boolean;
}

export function allStepsDone(state: NextStepsState): boolean {
	return state.classroom && state.minga && state.notifications && state.installed;
}

export function shouldShowNextSteps(dismissed: boolean, state: NextStepsState | null): boolean {
	return Boolean(state && !dismissed && !allStepsDone(state));
}

export function isNextStepsDismissed(saved: string | null): boolean {
	return saved === '1';
}

export function readNextStepsDismissed(): boolean {
	try {
		return isNextStepsDismissed(localStorage.getItem(KEY));
	} catch {
		return false;
	}
}

export function dismissNextSteps(): void {
	try {
		localStorage.setItem(KEY, '1');
	} catch {
		// Dismissal just isn't remembered across reloads.
	}
}

export function clearNextStepsDismissed(): void {
	try {
		localStorage.removeItem(KEY);
	} catch {
		// Ignore storage errors on logout.
	}
}
