<script lang="ts">
	import type { MergedDueItem, TestSignalDto } from '$lib/api/today';
	import { buildWeekAhead } from './weekAhead';

	interface Props {
		items: readonly Pick<MergedDueItem, 'id' | 'title' | 'due_at'>[];
		nowIso?: string;
		notATestIds?: ReadonlySet<string>;
		testSignals?: Record<string, TestSignalDto>;
		selectedDateKey?: string | null;
		onSelectDay?: (dateKey: string) => void;
	}

	let { items, nowIso, notATestIds, testSignals, selectedDateKey = null, onSelectDay }: Props = $props();

	const week = $derived(buildWeekAhead(items, nowIso, notATestIds, testSignals));
</script>

{#if week.hasItems}
	<section class="week-card" aria-labelledby="week-ahead-heading">
		<h2 id="week-ahead-heading" class="type-label heading">Week ahead</h2>
		<ul class="days">
			{#each week.days as day (day.dateKey)}
				{@const isSelected = selectedDateKey === day.dateKey || (selectedDateKey === null && day.isToday)}
				<li>
					<button
						type="button"
						class="day-btn"
						class:has-tests={day.tests > 0}
						class:is-today={day.isToday}
						class:is-selected={isSelected}
						aria-label={day.testTitles.length > 0 ? `${day.label}: ${day.testTitles.join(', ')}` : day.label}
						aria-pressed={isSelected}
						aria-current={day.isToday ? 'date' : undefined}
						onclick={() => onSelectDay?.(day.dateKey)}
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
						{#if day.testTitles.length > 0}
							<span class="type-body-sm test-names" aria-hidden="true">
								{day.testTitles.join(' · ')}
							</span>
						{/if}
					</button>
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
		gap: var(--space-xs);
	}

	.day-btn {
		display: grid;
		grid-template-columns: 2.5rem minmax(3rem, 1fr) auto;
		align-items: center;
		gap: var(--space-sm);
		width: calc(100% + var(--space-sm) * 2);
		margin-inline: calc(var(--space-sm) * -1);
		min-height: 40px;
		padding: var(--space-xs) var(--space-sm);
		border: 1px solid transparent;
		border-left: 3px solid transparent;
		border-radius: var(--radius-md);
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		transition:
			background-color var(--duration-state) var(--ease-state),
			border-color var(--duration-state) var(--ease-state),
			transform var(--duration-state) var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.day-btn:hover {
			background-color: var(--color-surface-container-low);
		}
	}

	.day-btn:active {
		transform: scale(var(--press-scale));
	}

	.day-btn.is-selected {
		background-color: color-mix(in srgb, var(--color-primary) 14%, transparent);
		border-left-color: var(--color-primary);
	}

	.day-btn:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.weekday {
		color: var(--color-on-surface-variant);
		font-weight: 500;
	}

	.is-today .weekday,
	.is-selected .weekday {
		color: var(--color-on-surface);
		font-weight: 600;
	}

	@media (pointer: coarse) {
		.day-btn {
			min-height: 44px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.day-btn {
			transition: none;
		}
		.day-btn:active {
			transform: none;
		}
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

	.test-names {
		grid-column: 2 / -1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-on-surface-variant);
	}

	.has-tests .summary {
		color: var(--color-on-surface);
		font-weight: 600;
	}
</style>
