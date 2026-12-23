<script lang="ts">
	import { themeStore } from '$lib/stores/theme.svelte';
	import { THEME_LABELS, THEME_OPTIONS, nextThemePreference } from '$lib/stores/themeCycle';

	interface Props {
		/**
		 * `toggle`: the public header's icon button, cycling System, Light and Dark.
		 * `segmented`: all three at once (Settings).
		 */
		variant?: 'toggle' | 'segmented';
		/** Names the segmented group for screen readers. */
		labelledby?: string;
	}

	let { variant = 'toggle', labelledby }: Props = $props();

	const pref = $derived(themeStore.preference);
	const nextLabel = $derived(THEME_LABELS[nextThemePreference(pref, themeStore.systemIsDark)]);
	const label = $derived(`Theme: ${THEME_LABELS[pref]}. Switch to ${nextLabel}.`);
</script>

{#if variant === 'segmented'}
	<div class="segmented theme-seg" role="group" aria-labelledby={labelledby}>
		{#each THEME_OPTIONS as option (option)}
			<button type="button" aria-pressed={pref === option} onclick={() => themeStore.setTheme(option)}>
				{THEME_LABELS[option]}
			</button>
		{/each}
	</div>
{:else}
	<button type="button" class="theme-toggle" aria-label={label} title={label} onclick={() => themeStore.cycle()}>
		<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			{#if pref === 'dark'}
				<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
			{:else if pref === 'light'}
				<circle cx="12" cy="12" r="4" />
				<path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
			{:else}
				<rect x="3" y="4" width="18" height="12" rx="2" />
				<path d="M8 20h8M12 16v4" />
			{/if}
		</svg>
	</button>
{/if}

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

	@media (hover: hover) and (pointer: fine) {
		.theme-toggle:hover {
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface);
			border-color: var(--color-outline);
		}
	}

	/* 44 px targets on touch (DESIGN.md §3). */
	@media (pointer: coarse) {
		.theme-toggle {
			width: 44px;
			min-height: 44px;
		}

		.theme-seg :global(button) {
			min-height: 44px;
			padding-inline: var(--space-md);
		}
	}
</style>
