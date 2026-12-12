<script lang="ts">
	import { ONBOARDING_STEPS, type OnboardingStep } from '$lib/onboarding/helpers';

	/** 1 StudentVUE, 2 Google Classroom, 3 Minga, 4 Notifications, 5 Done. */
	let { current }: { current: OnboardingStep } = $props();
</script>

<ol class="steps" aria-label="Setup progress">
	{#each ONBOARDING_STEPS as label, i (label)}
		{@const n = i + 1}
		<li class:done={n < current} class:current={n === current} aria-current={n === current ? 'step' : undefined}>
			<span class="num tabular-nums" aria-hidden="true">
				{#if n < current}
					<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
						<path d="m5 12 5 5 9-10" />
					</svg>
				{:else}
					{n}
				{/if}
			</span>
			<span class="label">{label}{#if n < current}<span class="sr-only"> (done)</span>{/if}</span>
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
