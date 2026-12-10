<script lang="ts">
	import { themeStore, type ThemePreference } from '$lib/stores/theme.svelte';

	const options: { value: ThemePreference; label: string }[] = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	];
</script>

<div class="theme-switcher" role="group" aria-label="Appearance">
	{#each options as opt (opt.value)}
		<button
			type="button"
			aria-pressed={themeStore.preference === opt.value}
			class="theme-option"
			class:active={themeStore.preference === opt.value}
			onclick={() => themeStore.setTheme(opt.value)}
		>
			{opt.label}
		</button>
	{/each}
</div>

<style>
	.theme-switcher {
		display: inline-flex;
		padding: 3px;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-outline-variant);
		background-color: var(--color-surface-container-low);
		gap: 2px;
	}

	.theme-option {
		min-height: 36px;
		padding: 6px 12px;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-on-surface-variant);
		font-family: var(--font-sans);
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
		transition:
			background-color var(--duration-state) var(--ease-state),
			color var(--duration-state) var(--ease-state);
	}

	@media (max-width: 639px) {
		.theme-option {
			min-height: 44px;
		}
	}

	.theme-option:hover:not(.active) {
		color: var(--color-on-surface);
		background-color: var(--color-surface-container);
	}

	.theme-option.active {
		background-color: var(--color-primary);
		color: var(--color-on-primary);
		font-weight: 600;
	}
</style>
