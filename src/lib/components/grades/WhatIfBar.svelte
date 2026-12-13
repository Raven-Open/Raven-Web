<script lang="ts">
	/**
	 * What-if readout (CHANGES.md #27, DESIGN.md §9). StudentVUE's grade stays anchored on the left;
	 * the hypothetical grade ticks live beside it. A letter-boundary crossing gets one quiet tint
	 * pulse (none under reduced motion). When Raven's math disagrees with StudentVUE, the readout
	 * says "Estimate" and a quiet notice explains why.
	 */
	import GradeValue from '$lib/components/GradeValue.svelte';
	import { deltaText, gradeText, whatIfLabel } from './helpers';

	interface Props {
		official: { percent: number | null; mark: string | null };
		/** The hypothetical grade, or null when nothing is edited. */
		hypothetical: { percent: number | null; letter: string | null } | null;
		/** Hypothetical minus Raven's real calculation, in points. */
		delta: number | null;
		uncertain: boolean;
		/** From `mismatchNotice`; null when Raven agrees with StudentVUE. */
		notice: string | null;
		/** Bumped by the page when an edit crosses a letter boundary. */
		pulseKey: number;
		onReset: () => void;
	}

	let { official, hypothetical, delta, uncertain, notice, pulseKey, onReset }: Props = $props();

	const officialText = $derived(gradeText(official.percent, official.mark));
	const hypoText = $derived(hypothetical ? gradeText(hypothetical.percent, hypothetical.letter) : '');
	const change = $derived(deltaText(delta));
	const label = $derived(whatIfLabel(uncertain));
</script>

<section class="whatif" class:active={hypothetical !== null} aria-label="What-if">
	<div class="readout">
		<div class="side">
			<span class="side-label">StudentVUE</span>
			<GradeValue
				value={officialText}
				ariaLabel="Reveal StudentVUE grade"
				class="side-value tabular-nums"
			/>
		</div>

		{#if hypothetical}
			<span class="arrow" aria-hidden="true">
				<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
					<path d="M5 12h14M13 6l6 6-6 6" />
				</svg>
			</span>
			<div class="side hypo">
				{#key pulseKey}
					<span class="pulse" class:run={pulseKey > 0} aria-hidden="true"></span>
				{/key}
				<span class="side-label">{label}</span>
				<span class="hypo-line">
					<GradeValue
						value={hypoText}
						ariaLabel={`Reveal ${label.toLowerCase()} grade`}
						class="side-value hypo-value tabular-nums"
					/>
					{#if change}
						<span class="delta tabular-nums">
							<GradeValue value={`(${change})`} ariaLabel="Reveal change" />
						</span>
					{/if}
				</span>
			</div>
			<button type="button" class="btn btn-secondary btn-sm reset" onclick={onReset}>Reset what-if</button>
		{:else}
			<p class="hint type-body-sm muted">Tap a score to try a different one.</p>
		{/if}
	</div>

	{#if notice}
		<p class="notice type-body-sm">
			<svg class="notice-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<circle cx="12" cy="12" r="9" />
				<path d="M12 8v5M12 16.5v.01" />
			</svg>
			<span>{notice}</span>
		</p>
	{/if}
</section>

<style>
	.whatif {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-compact) var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-surface);
	}

	.whatif.active {
		border-color: color-mix(in srgb, var(--color-primary) 40%, var(--color-outline-variant));
	}

	.readout {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm) var(--space-md);
	}

	.side {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.side-label {
		font-size: 12px;
		font-weight: 500;
		line-height: 1.2;
		color: var(--color-on-surface-variant);
	}

	.side :global(.side-value) {
		font-family: var(--font-display);
		font-size: 18px;
		font-weight: 600;
		line-height: 1.25;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.hypo :global(.hypo-value) {
		color: var(--color-primary);
	}

	.hypo-line {
		display: inline-flex;
		align-items: baseline;
		gap: var(--space-xs);
	}

	.delta {
		font-size: 13px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.arrow {
		display: inline-flex;
		color: var(--color-on-surface-variant);
	}

	.reset {
		margin-left: auto;
	}

	.hint {
		margin: 0;
	}

	/* One quiet tint behind the hypothetical grade when it crosses a letter boundary. */
	.pulse {
		position: absolute;
		inset: -4px -8px;
		border-radius: var(--radius-sm);
		background-color: color-mix(in srgb, var(--color-primary) 14%, transparent);
		opacity: 0;
		pointer-events: none;
	}

	.pulse.run {
		animation: boundary-pulse var(--duration-enter) var(--ease-state) 1;
	}

	@keyframes boundary-pulse {
		0% {
			opacity: 0;
		}
		40% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.pulse.run {
			animation: none;
		}
	}

	.notice {
		display: flex;
		align-items: flex-start;
		gap: var(--space-sm);
		margin: 0;
		color: var(--color-on-surface-variant);
	}

	.notice-icon {
		flex-shrink: 0;
		margin-top: 2px;
	}

	@media (max-width: 639px) {
		.reset {
			margin-left: 0;
			width: 100%;
		}
	}
</style>
