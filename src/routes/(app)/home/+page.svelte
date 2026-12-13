<script lang="ts">
	import { onMount } from 'svelte';
	import { todayStore } from '$lib/stores/today.svelte';
	import { notificationsStore } from '$lib/stores/notifications.svelte';
	import { formatSynced } from '$lib/format';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import ChangedTodayRow from '$lib/components/today/ChangedTodayRow.svelte';
	import FlexTimeCard from '$lib/components/today/FlexTimeCard.svelte';
	import { dueSummary, EMPTY_MESSAGE, isTodayClear, missingLabel } from '$lib/components/today/helpers';
	import TodayDueList from '$lib/components/today/TodayDueList.svelte';
	import WeekAhead from '$lib/components/today/WeekAhead.svelte';

	onMount(() => {
		void todayStore.load();
		void notificationsStore.load();
	});

	const data = $derived(todayStore.data);
	const loadError = $derived(todayStore.error);
	const clear = $derived(data ? isTodayClear(data.due_items) : false);
	const missing = $derived(data ? missingLabel(data.missing_items.length) : null);
	const gcError = $derived(data?.sources_status?.classroom === 'error');
	const svError = $derived(data?.sources_status?.studentvue === 'error');
	const partialError = $derived(gcError || svError);
	const partialMessage = $derived(
		gcError && svError
			? "Google Classroom and StudentVUE didn't load."
			: gcError
				? "Google Classroom didn't load. Showing StudentVUE only."
				: "StudentVUE didn't load. Showing Google Classroom only."
	);
	const updatedLabel = $derived(
		todayStore.fetchedAt ? `Updated ${formatSynced(new Date(todayStore.fetchedAt).toISOString())}` : ''
	);

	function retry() {
		void todayStore.load(true);
	}
</script>

<svelte:head>
	<title>Today — Raven</title>
</svelte:head>

<div class="today">
	<header class="today-header">
		<h1 class="type-headline">Today</h1>
		{#if updatedLabel}
			<p class="type-body-sm muted tabular-nums updated">{updatedLabel}</p>
		{/if}
	</header>

	{#if !data && !loadError}
		<Skeleton variant="row" count={4} label="Loading Today" />
	{:else if !data}
		<EmptyState message={loadError ?? "Couldn't load Today."} actionLabel="Try again" onAction={retry} />
	{:else}
		<div class="today-grid">
			<div class="today-main">
				{#if partialError}
					<div class="inline-notice" role="alert">
						<p class="type-body-sm notice-text">{partialMessage}</p>
						<button type="button" class="btn btn-secondary btn-sm retry-btn" onclick={retry}>
							Try again
						</button>
					</div>
				{/if}

				{#if clear && !partialError}
					<EmptyState message={EMPTY_MESSAGE} />
				{:else if !clear}
					<a class="summary type-body" href="/due" data-sveltekit-preload-data="hover" data-sveltekit-preload-code="viewport">
						<span>{dueSummary(data.due_items)}</span>
						<span class="all">See all due</span>
					</a>
					<TodayDueList items={data.due_items} />
				{/if}

				{#if missing}
					<a class="missing type-body-sm" href="/due#missing" data-sveltekit-preload-data="hover">{missing}</a>
				{/if}

				<ChangedTodayRow items={notificationsStore.items} />
			</div>

			<aside class="today-side" aria-label="FlexTime and week ahead">
				<FlexTimeCard
					flextime={data.flextime}
					mingaStatus={data.sources_status?.minga ?? 'ok'}
					onRetry={retry}
				/>
				<WeekAhead items={data.due_items} />
			</aside>
		</div>
	{/if}
</div>

<style>
	.today {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		width: 100%;
		min-width: 0;
	}

	.today-header {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
	}

	h1,
	.updated {
		margin: 0;
	}

	.today-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-lg);
		align-items: start;
		min-width: 0;
	}

	@media (min-width: 900px) {
		.today-grid {
			grid-template-columns: minmax(0, 1.5fr) minmax(260px, 1fr);
			gap: var(--space-xl);
		}
	}

	.today-main,
	.today-side {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
		min-width: 0;
	}

	.inline-notice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		padding: var(--space-compact) var(--space-md);
		border: 1px solid var(--color-outline-variant);
		border-left: 3px solid var(--color-error);
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container-low);
	}

	.notice-text {
		margin: 0;
		color: var(--color-on-surface);
	}

	.retry-btn {
		min-height: 44px;
	}

	.summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		min-height: 48px;
		color: var(--color-on-surface);
		text-decoration: none;
		font-variant-numeric: tabular-nums;
	}

	.all {
		color: var(--color-primary);
		font-weight: 600;
	}

	.missing {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		min-height: 48px;
		color: var(--color-primary);
		font-weight: 600;
		text-decoration: none;
	}

	.missing:hover {
		text-decoration: underline;
	}
</style>
