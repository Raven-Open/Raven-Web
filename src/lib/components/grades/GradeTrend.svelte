<script lang="ts">
	import { trendDatePositions, type GradeTrendSeries, type TrendAssignmentInput, type TrendCategoryInput } from './trend';
	import GradeTrendModal from './GradeTrendModal.svelte';
	import GradeValue from '$lib/components/GradeValue.svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { resolveClassColorVar } from '$lib/styles/classColors';
	import { formatDate, formatPercent } from '$lib/format';

	/**
	 * Crisp, minimal hairline SVG grade-over-time sparkline built strictly from
	 * StudentVUE assignment dates (#37). Zero gradients or glow. Hides cleanly
	 * when fewer than 2 dated graded points exist.
	 */
	let {
		series,
		courseId,
		className,
		categories = [],
		assignments = [],
		isWeightingOn = false,
		hypoSeries = null,
		percentageRoundingOn,
		percentageRoundingPlaces,
		revealAll = false
	}: {
		series: GradeTrendSeries;
		courseId: string;
		className: string;
		categories?: readonly TrendCategoryInput[];
		assignments?: readonly TrendAssignmentInput[];
		isWeightingOn?: boolean;
		hypoSeries?: GradeTrendSeries | null;
		percentageRoundingOn?: boolean;
		percentageRoundingPlaces?: number;
		revealAll?: boolean;
	} = $props();

	let modalOpen = $state(false);

	const WIDTH = 320;
	const HEIGHT = 64;
	const PAD_X = 6;
	const PAD_Y = 8;

	const strokeColor = $derived(
		resolveClassColorVar(courseId, className, privacyStore.classColors)
	);

	const coords = $derived.by(() => {
		const pts = series.points;
		if (pts.length < 2) return [];
		const minVal = series.min ?? 0;
		const maxVal = series.max ?? 100;
		const span = maxVal - minVal;
		const lo = span < 1 ? minVal - 1 : minVal;
		const hi = span < 1 ? maxVal + 1 : maxVal;
		const range = hi - lo;
		const xFracs = trendDatePositions(pts.map((p) => p.date));

		return pts.map((p, i) => {
			const x = PAD_X + (xFracs[i] ?? 0) * (WIDTH - PAD_X * 2);
			const y = PAD_Y + (1 - (p.percent - lo) / range) * (HEIGHT - PAD_Y * 2);
			return { x, y, point: p };
		});
	});

	const polyline = $derived(
		coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')
	);

	const lastPoint = $derived(coords.length > 0 ? coords[coords.length - 1] : null);
	const firstDate = $derived(series.points.length > 0 ? formatDate(series.points[0].date, true) : '');
	const lastDate = $derived(
		series.points.length > 0 ? formatDate(series.points[series.points.length - 1].date, true) : ''
	);

	const ariaSummary = $derived.by(() => {
		if (series.points.length < 2) return '';
		const qualifier = series.uncertain ? " (Estimate — Raven's math doesn't match StudentVUE)" : '';
		if (privacyStore.blurGrades && !revealAll) {
			return `${className} grade trend across ${series.points.length} dates from ${firstDate} to ${lastDate}${qualifier}. Exact values hidden.`;
		}
		const minText = series.min !== null ? formatPercent(series.min, 1) : '';
		const maxText = series.max !== null ? formatPercent(series.max, 1) : '';
		if (series.uncertain) {
			return `${className} grade trend from ${firstDate} to ${lastDate}${qualifier}: low ${minText}, high ${maxText}.`;
		}
		const latestText = series.latest !== null ? formatPercent(series.latest, 1) : '';
		return `${className} grade trend from ${firstDate} to ${lastDate}: low ${minText}, high ${maxText}, latest ${latestText}.`;
	});
</script>

{#if series.points.length >= 2}
	<section class="trend">
		<div class="trend-head">
			<button type="button" class="trend-expand" aria-haspopup="dialog" aria-label={`Expand ${className} grade trend`} onclick={() => (modalOpen = true)}>
				<span class="trend-title">{series.uncertain ? 'Grade trend (Estimate)' : 'Grade trend'}</span>
				<span class="trend-dates tabular-nums">{firstDate} – {lastDate}</span>
				<span class="trend-cue" aria-hidden="true">
					Expand
					<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" /></svg>
				</span>
			</button>
		</div>

		<svg
			class="trend-svg"
			viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
			preserveAspectRatio="none"
			role="img"
			aria-label={ariaSummary}
		>
			<polyline
				fill="none"
				stroke={strokeColor}
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				vector-effect="non-scaling-stroke"
				points={polyline}
			/>
			{#if lastPoint}
				<circle
					cx={lastPoint.x}
					cy={lastPoint.y}
					r="3"
					fill={strokeColor}
				/>
			{/if}
		</svg>

		<div class="trend-stats">
			<span class="stat-item">
				<span class="stat-label">Low</span>
				<span class="stat-num tabular-nums">
					<GradeValue value={formatPercent(series.min, 1)} ariaLabel="Reveal lowest trend grade" revealedOverride={revealAll} />
				</span>
			</span>
			<span class="stat-item">
				<span class="stat-label">High</span>
				<span class="stat-num tabular-nums">
					<GradeValue value={formatPercent(series.max, 1)} ariaLabel="Reveal highest trend grade" revealedOverride={revealAll} />
				</span>
			</span>
			{#if !series.uncertain}
				<span class="stat-item">
					<span class="stat-label">Latest</span>
					<span class="stat-num tabular-nums">
						<GradeValue value={formatPercent(series.latest, 1)} ariaLabel="Reveal latest trend grade" revealedOverride={revealAll} />
					</span>
				</span>
			{/if}
		</div>

		{#if series.uncertain}
			<p class="trend-note">Estimate: Raven's math doesn't match StudentVUE for this class, so this trend is approximate.</p>
		{/if}
	</section>
	{#if modalOpen}
		<GradeTrendModal
			bind:open={modalOpen}
			{series}
			{courseId}
			{className}
			{categories}
			{assignments}
			{isWeightingOn}
			{hypoSeries}
			{percentageRoundingOn}
			{percentageRoundingPlaces}
			{revealAll}
		/>
	{/if}
{/if}

<style>
	.trend {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md) 0;
		border-top: 1px solid var(--color-outline-variant);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.trend-expand {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-sm);
		width: 100%;
		padding: 0;
		font: inherit;
		color: inherit;
		text-align: left;
		background: none;
		border: none;
		border-radius: var(--radius-md);
		cursor: pointer;
	}

	.trend-expand::after {
		content: '';
		position: absolute;
		inset: 0;
	}

	.trend-expand:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.trend-cue {
		display: none;
		align-items: center;
		gap: var(--space-xs);
		font-size: 12px;
		color: var(--color-on-surface-variant);
		opacity: 0;
		transition: opacity var(--duration-state) var(--ease-state);
	}

	@media (min-width: 768px) {
		.trend-cue {
			display: inline-flex;
		}
	}

	.trend-expand:hover .trend-cue,
	.trend-expand:focus-visible .trend-cue {
		opacity: 1;
	}

	.trend-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.trend-title {
		font-size: 13px;
		font-weight: 500;
		color: var(--color-on-surface);
	}

	.trend-dates {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.trend-svg {
		display: block;
		width: 100%;
		min-height: 56px;
		height: 3.5rem;
		overflow: visible;
	}

	.trend-stats {
		position: relative;
		z-index: 1;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-sm) var(--space-lg);
	}

	.stat-item {
		display: inline-flex;
		align-items: baseline;
		gap: var(--space-xs);
		font-size: 12px;
	}

	.stat-label {
		color: var(--color-on-surface-variant);
	}

	.stat-num {
		font-weight: 600;
		color: var(--color-on-surface);
		font-variant-numeric: tabular-nums;
	}

	.trend-note {
		margin: 0;
		font-size: 12px;
		line-height: 1.3;
		color: var(--color-on-surface-variant);
	}
</style>
