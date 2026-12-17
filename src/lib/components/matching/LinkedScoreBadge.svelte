<script lang="ts">
	import type { SvAssignmentSummary } from '$lib/api/matching';
	import GradeValue from '$lib/components/GradeValue.svelte';
	import { assignmentTitle, formatDate } from '$lib/format';
	import { scoreFlags, scoreParts } from './helpers';

	interface Props {
		summary: SvAssignmentSummary;
		/** Inline score for list rows. */
		compact?: boolean;
		/** Omit the trailing percentage (e.g. show `10 / 10` instead of `10 / 10 · 100%`). */
		hidePercent?: boolean;
		/** Omit StudentVUE status pills (`Missing`, `Late`, `Excused`) when the caller renders a unified status badge. */
		hideFlags?: boolean;
		/** Detail view only: shows an Unlink button. */
		onUnlink?: () => void;
		unlinking?: boolean;
	}

	let {
		summary,
		compact = false,
		hidePercent = false,
		hideFlags = false,
		onUnlink,
		unlinking = false
	}: Props = $props();

	const parts = $derived(scoreParts(summary));
	const flags = $derived(hideFlags ? [] : scoreFlags(summary));
	const scoreText = $derived(
		hidePercent && parts.points ? parts.points : [parts.points, parts.percent].filter(Boolean).join(' · ')
	);
	/** "Not graded" adds nothing next to "Missing" / "Excused" or a caller-owned status pill. */
	const showScore = $derived(parts.graded || (!hideFlags && flags.length === 0));
	const title = $derived(assignmentTitle(summary.name));
</script>

{#if compact}
	{#if showScore || flags.length > 0}
		<span class="compact">
			<span class="sr-only">StudentVUE score: </span>
			{#if showScore}
				<span class={['score-inline tabular-nums', !parts.graded && 'ungraded']}>
					{#if parts.graded}
						<GradeValue value={scoreText} ariaLabel={`${title} score`} />
					{:else}
						{scoreText}
					{/if}
				</span>
			{/if}
			{#each flags as flag (flag.label)}
				<span class="badge" class:badge-error={flag.error}>{flag.label}</span>
			{/each}
		</span>
	{/if}
{:else}
	<section class="detail" aria-label="StudentVUE score">
		<div class="text">
			{#if showScore || flags.length > 0}
				<div class="line">
					{#if showScore}
						<span class="big tabular-nums" class:ungraded={!parts.graded}>
							{#if parts.graded}
								<GradeValue value={scoreText} ariaLabel={`${title} score`} />
							{:else}
								{scoreText}
							{/if}
						</span>
					{/if}
					{#each flags as flag (flag.label)}
						<span class="badge" class:badge-error={flag.error}>{flag.label}</span>
					{/each}
				</div>
			{/if}
			<p class="type-body-sm muted source">{title}</p>
			{#if summary.due_date}
				<p class="type-body-sm muted source">Due {formatDate(summary.due_date)}</p>
			{/if}
		</div>
		{#if onUnlink}
			<button type="button" class="btn btn-ghost btn-sm unlink" disabled={unlinking} onclick={onUnlink}>
				{unlinking ? 'Unlinking…' : 'Unlink'}<span class="sr-only"> {title}</span>
			</button>
		{/if}
	</section>
{/if}

<style>
	.compact {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-xs);
		max-width: 100%;
		min-width: 0;
	}

	.score-inline {
		font-size: 13px;
		font-weight: 600;
		color: var(--color-on-surface);
		white-space: nowrap;
	}

	.score-inline.ungraded {
		font-weight: 400;
		color: var(--color-on-surface-variant);
	}

	.compact .badge {
		white-space: normal;
		overflow-wrap: anywhere;
	}

	/* Sits directly in the Grade card: no box of its own (no card in a card). */
	.detail {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-md);
		min-width: 0;
	}

	.text {
		flex: 1 1 auto;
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
		font-weight: 600;
		line-height: 28px;
		color: var(--color-on-surface);
		/* "10 / 10 · 100%" never splits across lines. */
		white-space: nowrap;
	}

	.big.ungraded {
		font-size: 16px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.source {
		margin: 2px 0 0;
	}

	.unlink {
		flex-shrink: 0;
		min-height: 44px;
		/* Lines the button up with the score line. */
		margin-top: -8px;
	}

	@media (min-width: 768px) {
		.unlink {
			min-height: 36px;
			margin-top: -4px;
		}
	}
</style>
