<script lang="ts">
	import { onMount } from 'svelte';
	import { version } from '$app/environment';
	import { beforeNavigate } from '$app/navigation';
	import '@fontsource/commissioner/latin-400.css';
	import '@fontsource/commissioner/latin-500.css';
	import '@fontsource/commissioner/latin-600.css';
	import '@fontsource/red-hat-display/latin-600.css';
	import '@fontsource/red-hat-display/latin-700.css';
	import '@fontsource/spline-sans-mono/latin-500.css';
	import '$lib/styles/tokens.css';
	import '$lib/styles/global.css';
	import { startPwaAutoUpdater } from '$lib/pwa/updater';
	import { setCurrentVersion } from '$lib/pwa/release';
	import { updateStore } from '$lib/stores/update.svelte';
	import UpdatingScreen from '$lib/components/UpdatingScreen.svelte';
	// Loaded here so it hears the browser's install offer, which fires once, early.
	import '$lib/stores/ui.svelte';

	let { children } = $props();

	// Before any child runs, so every API call carries its release in `Accept`.
	setCurrentVersion(version);

	let updater: ReturnType<typeof startPwaAutoUpdater> | null = null;

	onMount(() => {
		if (!import.meta.env.PROD) return;
		updater = startPwaAutoUpdater(version, (state) => (updateStore.state = state));
		updateStore.applyNow = () => updater?.applyNow();
		return () => {
			updater?.stop();
			updater = null;
			updateStore.applyNow = () => {};
		};
	});

	// A pending update applies on the next navigation to another page: the updater loads that
	// page itself, so SvelteKit's own navigation is cancelled.
	beforeNavigate(({ from, to, type, cancel }) => {
		if (!updater || type === 'leave' || !to || !from || to.url.pathname === from.url.pathname) return;
		if (updater.navigating(to.url.href)) cancel();
	});
</script>

<a href="#main-content" class="skip-link">Skip to main content</a>
{@render children()}
{#if updateStore.state === 'updating'}
	<UpdatingScreen />
{/if}
