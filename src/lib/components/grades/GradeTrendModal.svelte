<script lang="ts">
	import { onMount } from 'svelte';
	import GradeValue from '$lib/components/GradeValue.svelte';
	import { formatDate, formatPercent } from '$lib/format';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { resolveClassColorVar } from '$lib/styles/classColors';
	import {
		buildGradeTrend,
		trendDatePositions,
		type GradeTrendSeries,
		type TrendAssignmentInput,
		type TrendCategoryInput
	} from './trend';

	/**
	 * Full-size, scrubbable grade-over-time chart. Built from the same StudentVUE-dated series as the
	 * card sparkline, with percent-only y-axis gridlines, an optional what-if overlay and a per-date list of
	 * what moved the grade.
	 */
	let {
		open = $bindable(false),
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
		open: boolean;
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

	const uid = $props.id();
	const W = 900;
	const H = 360;
	const PAD = { l: 52, r: 20, t: 16, b: 28 };

	let dialog = $state<HTMLDialogElement | null>(null);
	let svgEl = $state<SVGSVGElement | null>(null);
	let categoryId = $state('all');
	let selected = $state<number | null>(null);

	const accent = $derived(resolveClassColorVar(courseId, className, privacyStore.classColors));

	/** Categories with at least 2 dated graded points get their own chip. */
	const categorySeries = $derived.by(() => {
		const out = new Map<string, GradeTrendSeries>();
		if (categories.length < 2) return out;
		for (const c of categories) {
			const s = buildGradeTrend({
				categories: [{ id: c.id, name: c.name, weight: 100, drop_scores: c.drop_scores }],
				assignments: assignments.filter((a) => a.category_id === c.id),
				isWeightingOn: false,
				percentageRoundingOn,
				percentageRoundingPlaces,
				uncertain: series.uncertain
			});
			if (s.points.length >= 2) out.set(c.id, s);
		}
		return out;
	});
	const chips = $derived(categories.filter((c) => categorySeries.has(c.id)));
	const active = $derived(categoryId === 'all' ? series : (categorySeries.get(categoryId) ?? series));
	const overlay = $derived(categoryId === 'all' && hypoSeries && hypoSeries.points.length >= 2 ? hypoSeries : null);

	$effect(() => {
		// Reset the cursor when the series changes or a filter vanishes.
		if (categoryId !== 'all' && !categorySeries.has(categoryId)) categoryId = 'all';
		void active;
		selected = null;
	});

	const view = $derived.by(() => {
		const vals = [...active.points, ...(overlay?.points ?? [])].map((p) => p.percent);
		let lo = Math.min(...vals);
		let hi = Math.max(...vals);
		if (hi - lo < 4) {
			lo -= 2;
			hi += 2;
		}
		const padv = (hi - lo) * 0.12;
		return { lo: lo - padv, hi: hi + padv };
	});

	const xFracs = $derived(trendDatePositions(active.points.map((p) => p.date)));

	function xAt(i: number): number {
		const frac = xFracs[i] ?? 0;
		return PAD.l + frac * (W - PAD.l - PAD.r);
	}
	function yAt(v: number): number {
		return PAD.t + (1 - (v - view.lo) / (view.hi - view.lo)) * (H - PAD.t - PAD.b);
	}

	const coords = $derived(active.points.map((p, i) => ({ x: xAt(i), y: yAt(p.percent), p })));
	const path = $derived(
		coords.reduce((d, c, i, all) => {
			if (i === 0) return `M${c.x.toFixed(1)},${c.y.toFixed(1)}`;
			const prev = all[i - 1];
			const mx = ((prev.x + c.x) / 2).toFixed(1);
			return `${d} C${mx},${prev.y.toFixed(1)} ${mx},${c.y.toFixed(1)} ${c.x.toFixed(1)},${c.y.toFixed(1)}`;
		}, '')
	);
	const overlayPath = $derived.by(() => {
		if (!overlay) return '';
		const dates = active.points.map((p) => p.date);
		return overlay.points
			.map((p) => ({ i: dates.indexOf(p.date), v: p.percent }))
			.filter((p) => p.i >= 0)
			.map((p, k) => `${k ? 'L' : 'M'}${xAt(p.i).toFixed(1)},${yAt(p.v).toFixed(1)}`)
			.join(' ');
	});
	/** 4–6 clean percent ticks inside [view.lo, view.hi]: the smallest nice step that fits. */
	const yTicks = $derived.by(() => {
		const { lo, hi } = view;
		for (const step of [1, 2, 5, 10, 20]) {
			const first = Math.ceil(lo / step) * step;
			const ticks: number[] = [];
			for (let t = first; t <= hi + 1e-9; t += step) ticks.push(t);
			if (ticks.length <= 6) return ticks;
		}
		return [Math.round(lo), Math.round(hi)];
	});
	const xMid = $derived.by(() => {
		if (active.points.length <= 2) return -1;
		let best = -1;
		let bestDist = Infinity;
		for (let i = 1; i < xFracs.length - 1; i++) {
			const f = xFracs[i];
			if (f <= 0.18 || f >= 0.82) continue;
			const d = Math.abs(f - 0.5);
			if (d < bestDist) {
				bestDist = d;
				best = i;
			}
		}
		return best;
	});

	const cursor = $derived(selected ?? active.points.length - 1);
	const current = $derived(active.points[Math.min(cursor, active.points.length - 1)]);
	const cursorX = $derived(xAt(cursor));
	const currentValueText = $derived(formatPercent(current.percent, 1));

	function deltaLabel(d: number | null): string {
		if (d === null || Math.abs(d) < 0.005) return '';
		return `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}%`;
	}
	const deltaSign = (d: number | null) => (d === null || Math.abs(d) < 0.005 ? 'flat' : d > 0 ? 'up' : 'down');

	function scrubTo(event: PointerEvent) {
		if (!svgEl) return;
		const rect = svgEl.getBoundingClientRect();
		if (rect.width === 0) return;
		const x = ((event.clientX - rect.left) / rect.width) * W;
		let best = 0;
		let dist = Infinity;
		coords.forEach((c, i) => {
			const d = Math.abs(c.x - x);
			if (d < dist) {
				dist = d;
				best = i;
			}
		});
		selected = best;
	}

	function onKey(event: KeyboardEvent) {
		const n = active.points.length;
		if (event.key === 'ArrowLeft') selected = Math.max(0, cursor - 1);
		else if (event.key === 'ArrowRight') selected = Math.min(n - 1, cursor + 1);
		else if (event.key === 'Home') selected = 0;
		else if (event.key === 'End') selected = n - 1;
		else return;
		event.preventDefault();
	}

	function close() {
		open = false;
	}

	onMount(() => {
		const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		dialog?.showModal();
		return () => {
			dialog?.close();
			if (opener?.isConnected) opener.focus();
		};
	});
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (Escape is the keyboard way out) -->
<dialog
	bind:this={dialog}
	class="trend-modal"
	aria-labelledby={`${uid}-title`}
	onclick={(e) => {
		if (e.target === dialog) close();
	}}
	oncancel={(e) => {
		e.preventDefault();
		close();
	}}
	style:--accent={accent}
>
	<div class="box">
		<header class="head">
			<h2 id={`${uid}-title`} class="type-title">
				{series.uncertain ? 'Grade trend (Estimate)' : 'Grade trend'} · {className}
			</h2>
			<button type="button" class="close" aria-label="Close" onclick={close}>
				<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
					<path d="M6 6l12 12M18 6 6 18" />
				</svg>
			</button>
		</header>

		<div class="body">
			<div class="stats" aria-live="polite">
				<div class="stat">
					<span class="stat-label">{formatDate(current.date, true)}</span>
					<span class="stat-big tabular-nums">
						<GradeValue value={currentValueText} ariaLabel="Reveal grade" revealedOverride={revealAll} />
					</span>
				</div>
				{#if deltaLabel(current.delta)}
					<div class="stat">
						<span class="stat-label">Change</span>
						<span class="delta tabular-nums {deltaSign(current.delta)}">
							<GradeValue value={deltaLabel(current.delta)} ariaLabel="Reveal change" revealedOverride={revealAll} />
						</span>
					</div>
				{/if}
				<div class="stat">
					<span class="stat-label">Low</span>
					<span class="stat-num tabular-nums"><GradeValue value={formatPercent(active.min, 1)} ariaLabel="Reveal low" revealedOverride={revealAll} /></span>
				</div>
				<div class="stat">
					<span class="stat-label">High</span>
					<span class="stat-num tabular-nums"><GradeValue value={formatPercent(active.max, 1)} ariaLabel="Reveal high" revealedOverride={revealAll} /></span>
				</div>
				<div class="stat">
					<span class="stat-label">Latest</span>
					<span class="stat-num tabular-nums"><GradeValue value={formatPercent(active.latest, 1)} ariaLabel="Reveal latest" revealedOverride={revealAll} /></span>
				</div>
			</div>

			{#if chips.length > 0}
				<div class="chips" role="group" aria-label="Category">
					<button type="button" class="chip" aria-pressed={categoryId === 'all'} onclick={() => (categoryId = 'all')}>All</button>
					{#each chips as c (c.id)}
						<button type="button" class="chip" aria-pressed={categoryId === c.id} onclick={() => (categoryId = c.id)}>{c.name}</button>
					{/each}
				</div>
			{/if}

			<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (the chart is a scrubber: arrow keys move between dates) -->
			<div class="chart" role="group" aria-label="Grade chart. Use the left and right arrow keys to move between dates." tabindex="0" onkeydown={onKey}>
				<svg
					bind:this={svgEl}
					viewBox={`0 0 ${W} ${H}`}
					class="svg"
					role="img"
					aria-label={`${className} grade over ${active.points.length} dates`}
					onpointermove={scrubTo}
					onpointerdown={scrubTo}
				>
					{#each yTicks as t (t)}
						<line class="grid" x1={PAD.l} x2={W - PAD.r} y1={yAt(t)} y2={yAt(t)} />
						<text class="grid-label tabular-nums" x={PAD.l - 8} y={yAt(t) + 4} text-anchor="end">{t}%</text>
					{/each}
					<line class="axis" x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={H - PAD.b} />
					<line class="axis" x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} />
					{#if overlayPath}
						<path d={overlayPath} class="hypo" fill="none" />
					{/if}
					<path d={path} fill="none" stroke={accent} stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
					<line class="cross" x1={cursorX} x2={cursorX} y1={PAD.t} y2={H - PAD.b} />
					{#each coords as c, i (c.p.date)}
						<circle cx={c.x} cy={c.y} r={i === cursor ? 5.5 : 3} fill={i === cursor ? accent : 'var(--color-card)'} stroke={accent} stroke-width="2" />
					{/each}
					{#if xMid >= 0}
						<text class="date-label" x={xAt(xMid)} y={H - 8} text-anchor="middle">{formatDate(active.points[xMid].date)}</text>
					{/if}
					<text class="date-label" x={PAD.l} y={H - 8}>{formatDate(active.points[0].date)}</text>
					<text class="date-label" x={W - PAD.r} y={H - 8} text-anchor="end">{formatDate(active.points[active.points.length - 1].date)}</text>
				</svg>
			</div>
			{#if overlay}
				<p class="legend"><span class="solid" aria-hidden="true"></span> Official <span class="dash" aria-hidden="true"></span> What-if</p>
			{/if}

			<section class="why" aria-label={`Assignments due ${formatDate(current.date, true)}`}>
				<h3 class="why-title">Due {formatDate(current.date, true)}</h3>
				<ul class="why-list">
					{#each current.assignments as a (a.id)}
						<li class="why-item">
							<span class="why-name">{a.name}</span>
							{#if a.category}<span class="pill">{a.category}</span>{/if}
							<span class="why-score tabular-nums">
								<GradeValue value={`${a.scoreText}${a.percent !== null ? ` · ${formatPercent(a.percent, 1)}` : ''}`} ariaLabel="Reveal score" revealedOverride={revealAll} />
							</span>
						</li>
					{/each}
				</ul>
			</section>
		</div>
	</div>
</dialog>

<style>
	.trend-modal {
		width: min(1100px, 94vw);
		max-width: none;
		max-height: min(94dvh, 900px);
		padding: 0;
		margin: auto;
		color: var(--color-on-surface);
		background-color: var(--color-card);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-xl);
		overflow: hidden;
	}

	.trend-modal::backdrop {
		background: rgba(0, 0, 0, 0.45);
	}

	.box {
		display: flex;
		flex-direction: column;
		max-height: min(94dvh, 900px);
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: var(--space-md);
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.head h2 {
		margin: 0;
	}

	.close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		min-height: 44px;
		color: var(--color-on-surface-variant);
		background: none;
		border: none;
		border-radius: var(--radius-md);
		cursor: pointer;
	}

	.close:hover {
		color: var(--color-on-surface);
	}

	.body {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		padding: var(--space-md);
		overflow-y: auto;
	}

	.stats {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm) var(--space-lg);
	}

	.stat {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.stat-label {
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.stat-big {
		font-size: 22px;
		font-weight: 600;
	}

	.stat-num {
		font-size: 15px;
		font-weight: 600;
	}

	.delta {
		align-self: flex-start;
		padding: 1px var(--space-sm);
		font-size: 15px;
		font-weight: 600;
		border-radius: var(--radius-full);
	}

	.delta.up {
		color: var(--color-delta-up);
		background-color: var(--color-delta-up-bg);
	}

	.delta.down {
		color: var(--color-delta-down);
		background-color: var(--color-delta-down-bg);
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-xs);
	}

	.chip {
		min-height: 32px;
		padding: var(--space-xs) var(--space-compact);
		font: inherit;
		font-size: 13px;
		color: var(--color-on-surface);
		background: none;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-full);
		cursor: pointer;
		transition: background-color var(--duration-state) var(--ease-state);
	}

	.chip:hover {
		background-color: var(--color-background);
	}

	.chip[aria-pressed='true'] {
		border-color: var(--accent);
		background-color: color-mix(in srgb, var(--accent) 14%, transparent);
	}

	.chart {
		border-radius: var(--radius-md);
		outline-offset: 2px;
	}

	.svg {
		display: block;
		width: 100%;
		height: auto;
		aspect-ratio: 900 / 360;
		touch-action: pan-y;
		cursor: crosshair;
	}

	.grid {
		stroke: var(--color-outline-variant);
		stroke-width: 1;
		opacity: 0.6;
	}

	.axis {
		stroke: var(--color-outline-variant);
		stroke-width: 1;
	}

	.grid-label {
		font-variant-numeric: tabular-nums;
	}

	.grid-label,
	.date-label {
		font-size: 11px;
		fill: var(--color-on-surface-variant);
	}

	.cross {
		stroke: var(--color-on-surface-variant);
		stroke-width: 1;
		opacity: 0.6;
	}

	.hypo {
		stroke: var(--color-on-surface-variant);
		stroke-width: 2;
		stroke-dasharray: 6 5;
	}

	.legend {
		display: flex;
		align-items: center;
		gap: var(--space-xs);
		margin: 0;
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.solid,
	.dash {
		display: inline-block;
		width: 18px;
		height: 0;
		border-top: 2px solid var(--accent);
	}

	.dash {
		margin-left: var(--space-sm);
		border-top: 2px dashed var(--color-on-surface-variant);
	}

	.why-title {
		margin: 0 0 var(--space-xs);
		font-size: 13px;
		font-weight: 600;
	}

	.why-list {
		display: flex;
		flex-direction: column;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.why-item {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-xs) var(--space-sm);
		padding: var(--space-sm) 0;
		font-size: 14px;
		border-top: 1px solid var(--color-outline-variant);
	}

	.why-name {
		flex: 1 1 12rem;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.pill {
		padding: 1px var(--space-sm);
		font-size: 12px;
		color: var(--color-on-surface-variant);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-full);
	}

	.why-score {
		font-weight: 600;
	}

	@media (prefers-reduced-motion: no-preference) {
		.trend-modal[open] {
			animation: trend-modal-in 180ms ease-out;
		}
	}

	@keyframes trend-modal-in {
		from {
			opacity: 0;
			transform: translateY(8px) scale(0.985);
		}
	}
</style>
