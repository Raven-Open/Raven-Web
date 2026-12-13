<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { formatSynced } from '$lib/format';
	import { restoreScrollOnBack } from '$lib/navigation/restore';
	import { todayStore } from '$lib/stores/today.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import DueBucketsList from '$lib/components/due/DueBucketsList.svelte';
	import MissingFixableList from '$lib/components/due/MissingFixableList.svelte';
	import { oldestSyncedAt } from '$lib/components/due/helpers';

	let restoredScroll = false;

	const data = $derived(todayStore.data);
	const loading = $derived(todayStore.loading);
	const error = $derived(todayStore.error);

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

	const syncStamp = $derived(data ? oldestSyncedAt(data.sv_synced_at, data.gc_synced_at) : null);
	const updatedLabel = $derived(syncStamp ? `Updated ${formatSynced(syncStamp)}` : '');

	async function maybeRestoreScroll() {
		if (restoredScroll) return;
		restoredScroll = true;
		await tick();
		restoreScrollOnBack('/due');
	}

	function retry() {
		void todayStore.load(true).then(() => maybeRestoreScroll());
	}

	onMount(() => {
		void todayStore.load().then(() => maybeRestoreScroll());
	});
</script>

<svelte:head>
	<title>Due — Raven</title>
</svelte:head>

<div class="due-page">
	<header class="page-header due-header">
		<div class="header-text">
			<h1 class="type-headline">Due</h1>
			{#if updatedLabel}
				<p class="type-body-sm muted tabular-nums sync-note">{updatedLabel}</p>
			{/if}
		</div>
	</header>

	{#if error && data}
		<div class="inline-notice" role="alert">
			<p class="type-body-sm notice-text">{error}</p>
			<button type="button" class="btn btn-secondary btn-sm retry-btn" onclick={retry}>
				Try again
			</button>
		</div>
	{/if}

	{#if loading && !data}
		<Skeleton variant="row" count={5} label="Loading due work" />
	{:else if data}
		<div class="due-content">
			{#if partialError}
				<div class="inline-notice" role="alert">
					<p class="type-body-sm notice-text">{partialMessage}</p>
					<button type="button" class="btn btn-secondary btn-sm retry-btn" onclick={retry}>
						Try again
					</button>
				</div>
			{/if}

			<MissingFixableList items={data.missing_items} />
			{#if !(partialError && data.due_items.length === 0)}
				<DueBucketsList items={data.due_items} emptyMessage="Nothing due." />
			{/if}
		</div>
	{:else if error}
		<EmptyState message={error} actionLabel="Try again" onAction={retry} />
	{/if}
</div>

<style>
	.due-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
		min-width: 0;
	}

	.due-header {
		margin-bottom: 0;
	}

	.header-text {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
	}

	.sync-note {
		margin: 0;
	}

	.due-content {
		display: flex;
		flex-direction: column;
		gap: var(--space-xl);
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
</style>
