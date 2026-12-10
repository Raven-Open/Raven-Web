<script lang="ts">
	import { onMount } from 'svelte';
	import { version } from '$app/environment';
	import '@fontsource/commissioner/latin-400.css';
	import '@fontsource/commissioner/latin-500.css';
	import '@fontsource/commissioner/latin-600.css';
	import '@fontsource/red-hat-display/latin-600.css';
	import '@fontsource/red-hat-display/latin-700.css';
	import '@fontsource/spline-sans-mono/latin-500.css';
	import '$lib/styles/tokens.css';
	import '$lib/styles/global.css';
	import { startPwaAutoUpdater } from '$lib/pwa/updater';
	// Loaded here so it hears the browser's install offer, which fires once, early.
	import '$lib/stores/ui.svelte';

	let { children } = $props();

	onMount(() => {
		if (!import.meta.env.PROD) return;
		if ('serviceWorker' in navigator) {
			navigator.serviceWorker.register('/sw.js').catch(() => {
				// Ignore registration failure in unsupported/private contexts
			});
		}
		return startPwaAutoUpdater(version);
	});
</script>

<a href="#main-content" class="skip-link">Skip to main content</a>
{@render children()}
