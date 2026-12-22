import type { UpdaterState } from '$lib/pwa/updater';

/** What the PWA updater is doing, for the shell: nothing, "Update ready", or "Updating Raven". */
class UpdateStore {
	state = $state<UpdaterState>('idle');
	/** Set by the root layout once the updater is running; the shell's "Update ready" calls it. */
	applyNow: () => void = () => {};
}

export const updateStore = new UpdateStore();
