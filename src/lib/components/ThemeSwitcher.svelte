<script lang="ts">
	import { themeStore } from '$lib/stores/theme.svelte';

	const isDark = $derived(themeStore.resolved === 'dark');
</script>

<button
	type="button"
	class="theme-toggle"
	aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
	title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
	onclick={() => themeStore.toggle()}
>
	{#if isDark}
		<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<circle cx="12" cy="12" r="4" />
			<path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
		</svg>
	{:else}
		<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
		</svg>
	{/if}
</button>

<style>
	.theme-toggle {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		min-height: 36px;
		padding: 0;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-lowest);
		color: var(--color-on-surface-variant);
		cursor: pointer;
		flex-shrink: 0;
		transition:
			background-color var(--duration-state) var(--ease-state),
			color var(--duration-state) var(--ease-state),
			border-color var(--duration-state) var(--ease-state);
	}

	:global(:root[data-theme='dark']) .theme-toggle {
		background-color: var(--color-surface-container);
	}

	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .theme-toggle {
			background-color: var(--color-surface-container);
		}
	}

	.theme-toggle:hover {
		background-color: var(--color-surface-container-high);
		color: var(--color-on-surface);
		border-color: var(--color-outline);
	}

	@media (pointer: coarse) {
		.theme-toggle {
			width: 44px;
			min-height: 44px;
		}
	}
</style>
