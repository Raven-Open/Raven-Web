<script lang="ts">
	import { onMount } from 'svelte';
	import type { MingaPeriod } from '$lib/api/minga';
	import { resolveClassColorVarByName } from '$lib/styles/classColors';
	import { formatDayHeading, groupByDate, periodWhen, safeFlexImageUrl } from '$lib/flextime/helpers';
	import { deadlineDetail } from '$lib/flextime/urgency';

	interface Props {
		periods: MingaPeriod[];
		/** Opens the class list for a period. */
		onOpen: (period: MingaPeriod) => void;
		/** Period IDs whose sign-up just succeeded and is waiting on the schedule refetch. */
		pendingIds?: Readonly<Record<number, true>>;
		/** Prefix for the day-heading ids; give each list on a page its own so ids stay unique. */
		idPrefix?: string;
	}

	let { periods, onOpen, pendingIds = {}, idPrefix = 'day' }: Props = $props();
	let failedImages = $state<Record<string, true>>({});

	/** Ticks so a "Closes in …" countdown stays right while the page is open. */
	let now = $state(new Date());
	onMount(() => {
		const timer = setInterval(() => (now = new Date()), 30_000);
		return () => clearInterval(timer);
	});
</script>

{#each groupByDate(periods) as day (day.date)}
	<section class="day" aria-labelledby={`${idPrefix}-${day.date}`}>
		<h2 id={`${idPrefix}-${day.date}`} class="type-subtitle divider">{formatDayHeading(day.date)}</h2>

		{#each day.periods as p (p.period_id)}
			{@const notice = deadlineDetail(p, now)}
			{@const pending = pendingIds[p.period_id] === true}
			<article class="card period">
				<div class="top">
					<div class="titles">
						{#if notice.closed}
							<span class="state-pill closed" title={p.self_signup ? notice.text : undefined}>
								{p.self_signup ? 'Closed' : notice.text}
							</span>
						{:else if notice.text}
							<p
								class={['type-body-sm', 'tabular-nums', notice.urgent ? 'deadline-soon' : 'muted']}
								title={notice.absoluteText || undefined}
							>
								{notice.text}{#if notice.urgent && notice.clockTime}<span class="muted">{'\u00a0'}· {notice.clockTime}</span>{/if}
							</p>
						{/if}
						<h3 class="type-title">{p.title}</h3>
						<p class="type-body-sm muted tabular-nums">{periodWhen(p)}</p>
					</div>
					{#if !p.registration && p.open}
						<button type="button" class="btn btn-primary register" aria-haspopup="dialog" onclick={() => onOpen(p)}>
							Register<span class="sr-only"> for {p.title}</span>
						</button>
					{/if}
				</div>

				{#if p.registration}
					{@const thumb = safeFlexImageUrl(p.registration.image_url)}
					<button type="button" class="signed" aria-haspopup="dialog" aria-busy={pending || undefined} onclick={() => onOpen(p)}>
						{#if thumb && !failedImages[thumb]}
							<img
								class="thumb"
								src={thumb}
								alt=""
								width="40"
								height="40"
								loading="lazy"
								decoding="async"
								referrerpolicy="no-referrer"
								onerror={() => (failedImages[thumb] = true)}
							/>
						{:else}
							<span class="tile" aria-hidden="true">
								<span class="class-dot" style:background-color={resolveClassColorVarByName(p.registration.name, [], {})}></span>
							</span>
						{/if}
						<span class="signed-text">
							<span class="state-pill">
								{pending ? 'Pending' : p.registration.locked ? 'Registered · Locked' : 'Registered'}
							</span>
							<span class="type-subtitle">{p.registration.name}</span>
							{#if p.registration.location}
								<span class="type-body-sm muted">{p.registration.location}</span>
							{/if}
						</span>
						<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<path d="m9 6 6 6-6 6" />
						</svg>
					</button>
				{:else if notice.closed}
					<p class="type-body-sm muted">Not registered</p>
				{/if}
			</article>
		{/each}
	</section>
{/each}

<style>
	h2,
	h3,
	p {
		margin: 0;
	}

	.day {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		min-width: 0;
	}

	.divider {
		display: flex;
		align-items: center;
		gap: var(--space-md);
	}

	.divider::before,
	.divider::after {
		content: '';
		flex: 1;
		height: 1px;
		background-color: var(--color-outline-variant);
	}

	.period {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}

	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
	}

	.titles {
		display: flex;
		flex: 1 1 160px;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.closed {
		background-color: var(--color-surface-container-high);
		border-color: transparent;
		color: var(--color-on-surface-variant);
	}

	.deadline-soon {
		color: var(--color-on-surface);
		font-weight: 500;
	}

	.register {
		border-radius: var(--radius-full);
		padding-inline: var(--space-lg);
	}

	.signed {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		width: 100%;
		padding: var(--space-sm);
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container);
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	@media (min-width: 640px) {
		.signed {
			gap: var(--space-md);
			padding: var(--space-md);
		}
	}

	@media (hover: hover) and (pointer: fine) {
		.signed:hover {
			background-color: var(--color-surface-container-high);
		}
	}

	.signed svg {
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
	}

	.tile {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 44px;
		min-height: 44px;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-md);
		background-color: var(--color-card);
	}

	.thumb {
		flex-shrink: 0;
		width: 40px;
		aspect-ratio: 1;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-sm);
		object-fit: cover;
		background-color: var(--color-card);
	}

	.signed-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
		min-width: 0;
		overflow-wrap: anywhere;
	}
</style>
