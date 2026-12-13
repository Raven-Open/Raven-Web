<script lang="ts">
	import { onMount } from 'svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { ignoredDueStore } from '$lib/stores/ignoredDue.svelte';
	import { todayStore } from '$lib/stores/today.svelte';
	import { notificationsStore } from '$lib/stores/notifications.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { isIgnorableOverdueSv } from '$lib/due/ignored';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import ChangedTodayRow from '$lib/components/today/ChangedTodayRow.svelte';
	import FlexTimeCard from '$lib/components/today/FlexTimeCard.svelte';
	import { missingLabel, projectTodayForDate } from '$lib/components/today/helpers';
	import { toSchoolDateKey } from '$lib/components/today/weekAhead';
	import TodayDueList from '$lib/components/today/TodayDueList.svelte';
	import WeekAhead from '$lib/components/today/WeekAhead.svelte';

	const selectedDateKey = $derived(todayStore.selectedDateKey);

	$effect(() => {
		ignoredDueStore.syncUser(authStore.user?.id ?? null);
	});

	let nowMs = $state(Date.now());

	onMount(() => {
		void todayStore.load();
		void notificationsStore.load();

		const updateNow = () => {
			nowMs = Date.now();
		};
		const intervalId = window.setInterval(updateNow, 60_000);
		const onVisibilityChange = () => {
			if (document.visibilityState === 'visible') {
				updateNow();
			}
		};
		document.addEventListener('visibilitychange', onVisibilityChange);

		return () => {
			window.clearInterval(intervalId);
			document.removeEventListener('visibilitychange', onVisibilityChange);
		};
	});

	const todayDateKey = $derived(
		toSchoolDateKey(new Date(Math.max(nowMs, todayStore.fetchedAt ?? 0)).toISOString()) ?? ''
	);
	const data = $derived(todayStore.data);
	const loadError = $derived(todayStore.error);

	const visibleDueItems = $derived(
		data
			? data.due_items.filter(
					(item) => !(isIgnorableOverdueSv(item) && ignoredDueStore.isIgnored(item.id))
				)
			: []
	);
	const projected = $derived(projectTodayForDate(visibleDueItems, selectedDateKey, todayDateKey));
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

	$effect(() => {
		uiStore.pageFooter = {
			note: '',
			syncedAt: todayStore.fetchedAt ? new Date(todayStore.fetchedAt).toISOString() : null,
			syncing: todayStore.loading,
			onSync: () => void todayStore.load(true)
		};
		return () => (uiStore.pageFooter = null);
	});

	function handleSelectDay(dateKey: string) {
		if (dateKey === todayDateKey || dateKey === selectedDateKey) {
			todayStore.setSelectedDate(null);
		} else {
			todayStore.setSelectedDate(dateKey);
		}
	}

	function handleIgnore(item: { id: string }) {
		ignoredDueStore.ignore(item.id);
		uiStore.showToast({
			message: 'Ignored overdue assignment.',
			undoLabel: 'Undo',
			onUndo: () => ignoredDueStore.restore(item.id)
		});
	}

	function retry() {
		void todayStore.load(true);
	}
</script>

<svelte:head>
	<title>{projected.heading} — Raven</title>
</svelte:head>

<div class="today">
	<header class="today-header">
		<div class="header-row">
			<h2 class="type-headline">{projected.heading}</h2>
			{#if !projected.isToday}
				<button
					type="button"
					class="btn btn-ghost btn-sm back-today-btn"
					onclick={() => todayStore.setSelectedDate(null)}
				>
					Back to Today
				</button>
			{/if}
		</div>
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

				{#if projected.isClear && !partialError}
					<EmptyState message={projected.summary} />
				{:else if !projected.isClear}
					<a class="summary type-body" href="/classes/due" data-sveltekit-preload-data="hover" data-sveltekit-preload-code="viewport">
						<span>{projected.summary}</span>
						<span class="all">See all due</span>
					</a>
					<TodayDueList
						groups={projected.groups}
						onIgnore={projected.isToday ? handleIgnore : undefined}
					/>
				{/if}

				{#if missing}
					<a class="missing type-body-sm" href="/classes/due#missing" data-sveltekit-preload-data="hover">{missing}</a>
				{/if}

				<ChangedTodayRow items={notificationsStore.items} />
			</div>

			<aside class="today-side" aria-label="FlexTime and week ahead">
				<FlexTimeCard
					flextime={data.flextime}
					mingaStatus={data.sources_status?.minga ?? 'ok'}
					onRetry={retry}
				/>
				<WeekAhead
					items={visibleDueItems}
					selectedDateKey={selectedDateKey}
					onSelectDay={handleSelectDay}
				/>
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

	.header-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
	}

	.back-today-btn {
		min-height: 44px;
		padding-inline: var(--space-sm);
	}

	h2 {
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
