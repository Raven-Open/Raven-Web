<script lang="ts">
	import type { OfficialGpa } from '$lib/api/gpa';
	import GradeValue from '$lib/components/GradeValue.svelte';

	/**
	 * Compact, calm inline readout of official StudentVUE report-card GPAs (#37).
	 * Raven never computes its own GPA; this component hides completely when empty.
	 */
	let {
		gpas = []
	}: {
		gpas: readonly OfficialGpa[];
	} = $props();
</script>

{#if gpas.length > 0}
	<dl class="gpa-summary" aria-label="Official StudentVUE GPA">
		{#each gpas as entry, i (`${entry.title}:${entry.period_name ?? ''}:${i}`)}
			<div class="gpa-item">
				<dt class="gpa-label">{entry.title}</dt>
				<dd class="gpa-value tabular-nums">
					<GradeValue value={entry.gpa} ariaLabel={`Reveal ${entry.title}`} />
				</dd>
			</div>
		{/each}
	</dl>
{/if}

<style>
	.gpa-summary {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-sm) var(--space-lg);
		margin: 0;
		padding: var(--space-sm) 0;
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.gpa-item {
		display: inline-flex;
		align-items: baseline;
		gap: var(--space-sm);
		min-width: 0;
	}

	.gpa-label {
		margin: 0;
		font-size: 13px;
		line-height: 1.3;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
	}

	.gpa-value {
		margin: 0;
		font-family: var(--font-display);
		font-size: 18px;
		font-weight: 600;
		line-height: 1.2;
		color: var(--color-on-surface);
		font-variant-numeric: tabular-nums;
	}
</style>
