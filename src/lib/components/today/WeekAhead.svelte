<script lang="ts">
	import type { MergedDueItem } from '$lib/api/today';
	import { buildWeekAhead } from './weekAhead';

	interface Props {
		items: readonly Pick<MergedDueItem, 'title' | 'due_at'>[];
		nowIso?: string;
	}

	let { items, nowIso }: Props = $props();

	const week = $derived(buildWeekAhead(items, nowIso));
</script>

{#if week.hasItems}
	<section class="week-card" aria-labelledby="week-ahead-heading">
		<h2 id="week-ahead-heading" class="type-label heading">Week ahead</h2>
		<ul class="days">
			{#each week.days as day (day.dateKey)}
				<li
					class="day-row"
					class:has-tests={day.tests > 0}
					class:is-today={day.isToday}
					aria-label={day.label}
					aria-current={day.isToday ? 'date' : undefined}
				>
					<span class="type-body-sm weekday" aria-hidden="true">{day.weekday}</span>
					<span class="bar-track" aria-hidden="true">
						{#if day.loadPct > 0}
							<span
								class="bar-fill"
								class:test-fill={day.tests > 0}
								style:width="{day.loadPct}%"
							></span>
						{/if}
					</span>
					<span class="type-body-sm summary tabular-nums" aria-hidden="true">{day.summary}</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.week-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		padding: var(--space-compact) var(--space-md);
		background-color: var(--color-card);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		min-width: 0;
	}

	.heading {
		margin: 0;
		color: var(--color-on-surface-variant);
	}

	.days {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	.day-row {
		display: grid;
		grid-template-columns: 2.5rem minmax(3rem, 1fr) auto;
		align-items: center;
		gap: var(--space-sm);
		min-height: 24px;
	}

	.weekday {
		color: var(--color-on-surface-variant);
		font-weight: 500;
	}

	.is-today .weekday {
		color: var(--color-on-surface);
		font-weight: 600;
	}

	.bar-track {
		display: block;
		width: 100%;
		height: 6px;
		border-radius: var(--radius-full);
		background-color: var(--color-surface-container-highest);
		overflow: hidden;
	}

	.bar-fill {
		display: block;
		height: 100%;
		border-radius: var(--radius-full);
		background-color: var(--color-outline);
	}

	.bar-fill.test-fill {
		background-color: var(--color-primary);
	}

	.summary {
		color: var(--color-on-surface-variant);
		text-align: right;
		white-space: nowrap;
	}

	.has-tests .summary {
		color: var(--color-on-surface);
		font-weight: 600;
	}
</style>
