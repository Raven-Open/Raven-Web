<script lang="ts">
	import type { SvAssignmentSummary } from '$lib/api/matching';
	import { assignmentTitle, formatDate } from '$lib/format';
	import { scoreFlags, scoreParts } from './helpers';

	interface Props {
		summary: SvAssignmentSummary;
		/** Inline badge for list rows. Non-interactive, so it can sit inside a link. */
		compact?: boolean;
		/** Detail view only: shows an Unlink button. */
		onUnlink?: () => void;
		unlinking?: boolean;
	}

	let { summary, compact = false, onUnlink, unlinking = false }: Props = $props();

	const parts = $derived(scoreParts(summary));
	const flags = $derived(scoreFlags(summary));
	const scoreText = $derived([parts.points, parts.percent].filter(Boolean).join(' · '));
	/** "Not graded" adds nothing next to "Missing" or "Excused". */
	const showScore = $derived(parts.graded || flags.length === 0);
</script>

{#if compact}
	<span class="compact">
		<span class="sr-only">StudentVUE score: </span>
		{#if showScore}
			<span class="badge score">{scoreText}</span>
		{/if}
		{#each flags as flag (flag.label)}
			<span class="badge" class:badge-error={flag.error}>{flag.label}</span>
		{/each}
	</span>
{:else}
	<section class="detail" aria-label="StudentVUE score">
		<div class="text">
			{#if showScore || flags.length > 0}
				<div class="line">
					{#if showScore}
						<span class="big tabular-nums" class:ungraded={!parts.graded}>{scoreText}</span>
					{/if}
					{#each flags as flag (flag.label)}
						<span class="badge" class:badge-error={flag.error}>{flag.label}</span>
					{/each}
				</div>
			{/if}
			<p class="type-body-sm muted source">
				StudentVUE: {assignmentTitle(summary.name)}{summary.due_date ? ` · Due ${formatDate(summary.due_date)}` : ''}
			</p>
		</div>
		{#if onUnlink}
			<button type="button" class="btn btn-ghost btn-sm unlink" disabled={unlinking} onclick={onUnlink}>
				{unlinking ? 'Unlinking…' : 'Unlink'}<span class="sr-only"> {assignmentTitle(summary.name)}</span>
			</button>
		{/if}
	</section>
{/if}

<style>
	.compact {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 4px;
		max-width: 100%;
		min-width: 0;
	}

	.compact .badge {
		white-space: normal;
		overflow-wrap: anywhere;
	}

	.detail {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		min-width: 0;
		padding: 12px 14px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
	}

	.text {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
	}

	.big {
		font-family: var(--font-display);
		font-size: 20px;
		font-weight: 700;
		line-height: 28px;
	}

	.big.ungraded {
		font-size: 16px;
		font-weight: 600;
	}

	.source {
		margin: 2px 0 0;
	}

	.unlink {
		flex-shrink: 0;
	}
</style>
