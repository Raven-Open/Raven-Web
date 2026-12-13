<script lang="ts">
	import type { GradeTrendSeries } from './trend';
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
		className
	}: {
		series: GradeTrendSeries;
		courseId: string;
		className: string;
	} = $props();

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

		return pts.map((p, i) => {
			const x = PAD_X + (i / (pts.length - 1)) * (WIDTH - PAD_X * 2);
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
		if (privacyStore.blurGrades) {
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
			<span class="trend-title">{series.uncertain ? 'Grade trend (Estimate)' : 'Grade trend'}</span>
			<span class="trend-dates tabular-nums">{firstDate} – {lastDate}</span>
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
					<GradeValue value={formatPercent(series.min, 1)} ariaLabel="Reveal lowest trend grade" />
				</span>
			</span>
			<span class="stat-item">
				<span class="stat-label">High</span>
				<span class="stat-num tabular-nums">
					<GradeValue value={formatPercent(series.max, 1)} ariaLabel="Reveal highest trend grade" />
				</span>
			</span>
			{#if !series.uncertain}
				<span class="stat-item">
					<span class="stat-label">Latest</span>
					<span class="stat-num tabular-nums">
						<GradeValue value={formatPercent(series.latest, 1)} ariaLabel="Reveal latest trend grade" />
					</span>
				</span>
			{/if}
		</div>

		{#if series.uncertain}
			<p class="trend-note">Estimate: Raven's math doesn't match StudentVUE for this class, so this trend is approximate.</p>
		{/if}
	</section>
{/if}

<style>
	.trend {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-md) 0;
		border-top: 1px solid var(--color-outline-variant);
		border-bottom: 1px solid var(--color-outline-variant);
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
