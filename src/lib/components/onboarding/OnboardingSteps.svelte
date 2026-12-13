<script lang="ts">
	import { stepperItems, type OnboardingStepKey } from '$lib/onboarding/helpers';

	/**
	 * Where the student is. Account and StudentVUE are ticked before anything else, so the
	 * stepper starts ahead; `studentvueConnected` ticks StudentVUE on its own page too.
	 */
	let { current, studentvueConnected = false }: { current: OnboardingStepKey; studentvueConnected?: boolean } = $props();

	const items = $derived(stepperItems(current, { studentvueConnected }));
</script>

<ol class="steps" aria-label="Setup progress">
	{#each items as item, i (item.label)}
		<li
			class:done={item.status === 'done'}
			class:current={item.status === 'current'}
			aria-current={item.status === 'current' ? 'step' : undefined}
		>
			<span class="num tabular-nums" aria-hidden="true">
				{#if item.status === 'done'}
					<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
						<path d="m5 12 5 5 9-10" />
					</svg>
				{:else}
					{i + 1}
				{/if}
			</span>
			<span class="label">{item.label}{#if item.status === 'done'}<span class="sr-only"> (done)</span>{/if}</span>
		</li>
	{/each}
</ol>

<style>
	.steps {
		list-style: none;
		margin: 0 0 var(--space-xs);
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		row-gap: var(--space-xs);
	}

	li {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
	}

	li + li::before {
		content: '';
		width: clamp(8px, 3vw, 32px);
		height: 1px;
		margin: 0 4px 0 8px;
		background-color: var(--color-outline-variant);
	}

	li.current {
		color: var(--color-on-surface);
		font-weight: 600;
	}

	.num {
		display: inline-grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: var(--radius-full);
		border: 1px solid var(--color-outline-variant);
		font-size: 12px;
	}

	.done .num {
		background-color: var(--color-surface-container-high);
	}

	.current .num {
		background-color: var(--color-primary);
		border-color: var(--color-primary);
		color: var(--color-on-primary);
	}

	/* On a phone only the current step keeps its name; the numbers carry the rest. */
	@media (max-width: 639px) {
		li:not(.current) .label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		li:not(.current) {
			gap: 0;
		}
	}

	@media print {
		.steps {
			display: none;
		}
	}
</style>
