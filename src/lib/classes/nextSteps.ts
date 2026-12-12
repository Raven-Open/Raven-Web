/**
 * Pure state for the post-onboarding "Next steps" checklist. Dismissal is stored on the
 * server (`authStore.user.next_steps_dismissed`). Dependency-free so `node --test` can run it.
 */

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
