<script lang="ts">
	let { current }: { current: 1 | 2 | 3 } = $props();

	const steps = ['Account', 'Backup codes', 'Classroom'];
</script>

<ol class="steps" aria-label="Setup progress">
	{#each steps as label, i (label)}
		{@const n = i + 1}
		<li class:done={n < current} class:current={n === current} aria-current={n === current ? 'step' : undefined}>
			<span class="num tabular-nums" aria-hidden="true">{n < current ? '✓' : n}</span>
			<span>{label}{#if n < current}<span class="sr-only"> (done)</span>{/if}</span>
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
		width: clamp(12px, 4vw, 32px);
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

	@media print {
		.steps {
			display: none;
		}
	}
</style>
