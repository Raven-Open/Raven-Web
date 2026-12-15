<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { MergedDueItem } from '$lib/api/today';
	import { formatSynced } from '$lib/format';
	import { isIgnorableOverdueSv } from '$lib/due/ignored';
	import { readCollapsedSections, writeCollapsedSections } from '$lib/due/collapsed';
	import { restoreScrollOnBack } from '$lib/navigation/restore';
	import { authStore } from '$lib/stores/auth.svelte';
	import { ignoredDueStore } from '$lib/stores/ignoredDue.svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { todayStore } from '$lib/stores/today.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import { resolveClassColorVar } from '$lib/styles/classColors';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import DueBucketsList from '$lib/components/due/DueBucketsList.svelte';
	import MissingFixableList from '$lib/components/due/MissingFixableList.svelte';
	import { formatDueDate, oldestSyncedAt, resolveDueItemHref } from '$lib/components/due/helpers';

	let restoredScroll = false;
	const DEFAULT_COLLAPSED: Record<string, boolean> = { ignored: true };
	/** Read synchronously so the first paint already has the saved open/closed state. */
	let collapsedMap = $state<Record<string, boolean>>({
		...DEFAULT_COLLAPSED,
		...readCollapsedSections(authStore.user?.id ?? '')
	});
	let collapsedUserId = authStore.user?.id ?? '';
	const ignoredCollapsed = $derived(collapsedMap.ignored ?? true);

	$effect(() => {
		const id = authStore.user?.id ?? '';
		if (id && id !== collapsedUserId) {
			collapsedUserId = id;
			collapsedMap = { ...DEFAULT_COLLAPSED, ...readCollapsedSections(id) };
		}
	});

	function setCollapsed(key: string, value: boolean) {
		collapsedMap = { ...collapsedMap, [key]: value };
		writeCollapsedSections(authStore.user?.id ?? collapsedUserId, collapsedMap);
	}

	$effect(() => {
		ignoredDueStore.syncUser(authStore.user?.id ?? null);
	});

	const data = $derived(todayStore.data);
	const loading = $derived(todayStore.loading);
	const error = $derived(todayStore.error);

	const visibleDueItems = $derived(
		data
			? data.due_items.filter(
					(item) => !(isIgnorableOverdueSv(item) && ignoredDueStore.isIgnored(item.id))
				)
			: []
	);
	const ignoredItems = $derived(
		data
			? data.due_items.filter((item) => isIgnorableOverdueSv(item) && ignoredDueStore.isIgnored(item.id))
			: []
	);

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

	function handleIgnore(item: MergedDueItem) {
		ignoredDueStore.ignore(item.id);
		uiStore.showToast({
			message: 'Ignored overdue assignment.',
			undoLabel: 'Undo',
			onUndo: () => ignoredDueStore.restore(item.id)
		});
	}

	function handleRestore(item: MergedDueItem) {
		ignoredDueStore.restore(item.id);
	}

	async function maybeRestoreScroll() {
		if (restoredScroll) return;
		restoredScroll = true;
		await tick();
		restoreScrollOnBack('/classes/due');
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
	{#if updatedLabel}
		<p class="type-body-sm muted tabular-nums sync-note">{updatedLabel}</p>
	{/if}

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

			<MissingFixableList
				items={data.missing_items}
				collapsed={collapsedMap.missing ?? false}
				onCollapsedChange={(v) => setCollapsed('missing', v)}
			/>
			{#if !(partialError && visibleDueItems.length === 0)}
				<DueBucketsList
					items={visibleDueItems}
					emptyMessage="Nothing due."
					collapsed={collapsedMap}
					onCollapsedChange={setCollapsed}
					onIgnore={handleIgnore}
				/>
			{/if}

			{#if ignoredItems.length > 0}
				<section class="ignored-section" aria-labelledby="ignored-overdue-heading">
					<h2 id="ignored-overdue-heading" class="section-heading type-title section-title">
						<button
							type="button"
							class="section-toggle"
							aria-expanded={!ignoredCollapsed}
							aria-controls="ignored-overdue-panel"
							onclick={() => setCollapsed('ignored', !ignoredCollapsed)}
						>
							<span>Ignored</span>
							<span class="toggle-meta">
								<span class="type-body-sm muted tabular-nums">{ignoredItems.length}</span>
								<svg
									class="chevron"
									class:is-collapsed={ignoredCollapsed}
									viewBox="0 0 24 24"
									width="18"
									height="18"
									fill="none"
									stroke="currentColor"
									stroke-width="1.75"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="m6 9 6 6 6-6" />
								</svg>
							</span>
						</button>
					</h2>

					<div
						id="ignored-overdue-panel"
						class="collapsible-body"
						class:is-collapsed={ignoredCollapsed}
					>
						<div class="collapsible-inner" inert={ignoredCollapsed || undefined}>
							<ul class="due-list">
								{#each ignoredItems as item (item.id)}
									{@const dueText = formatDueDate(item.due_at, item.bucket)}
									{@const dotColor = resolveClassColorVar(item.course_id, item.class_name, privacyStore.classColors)}
									<li>
										<div class="due-row">
											<span
												class="class-dot row-dot"
												style:background-color={dotColor}
												aria-hidden="true"
											></span>

											<div class="row-main">
												<a
													class="row-title row-link"
													href={resolveDueItemHref(item)}
													data-sveltekit-preload-data="hover"
												>
													{item.title}
												</a>
												<div class="row-meta">
													<span>{item.class_name}</span>
													{#if dueText}
														<span aria-hidden="true">·</span>
														<span class="tabular-nums">{dueText}</span>
													{/if}
												</div>
											</div>

											<button
												type="button"
												class="btn btn-ghost btn-sm restore-btn"
												aria-label={`Restore ${item.title}`}
												onclick={() => handleRestore(item)}
											>
												Restore
											</button>
										</div>
									</li>
								{/each}
							</ul>
						</div>
					</div>
				</section>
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

	.ignored-section {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-width: 0;
	}

	.section-heading {
		margin: 0;
	}

	.section-toggle {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		width: calc(100% + var(--space-sm) * 2);
		margin-inline: calc(var(--space-sm) * -1);
		min-height: 44px;
		padding: var(--space-xs) var(--space-sm);
		border: 0;
		border-radius: var(--radius-md);
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		transition: background-color var(--duration-state) var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.section-toggle:hover {
			background-color: var(--color-surface-container-low);
		}
	}

	.section-toggle:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.section-title {
		margin: 0;
		color: var(--color-on-surface-variant);
	}

	.toggle-meta {
		display: inline-flex;
		align-items: center;
		gap: var(--space-sm);
		color: var(--color-on-surface-variant);
		flex-shrink: 0;
	}

	.chevron {
		display: block;
		transform: rotate(0deg);
		transition: transform var(--duration-state) var(--ease-state);
	}

	.chevron.is-collapsed {
		transform: rotate(-90deg);
	}

	.collapsible-body {
		display: grid;
		grid-template-rows: 1fr;
		opacity: 1;
		transition:
			grid-template-rows var(--duration-enter) var(--ease-enter),
			opacity var(--duration-enter) var(--ease-enter);
	}

	.collapsible-body.is-collapsed {
		grid-template-rows: 0fr;
		opacity: 0;
		transition:
			grid-template-rows var(--duration-exit) var(--ease-state),
			opacity var(--duration-exit) var(--ease-state);
	}

	.collapsible-inner {
		overflow: hidden;
		min-height: 0;
	}

	@media (prefers-reduced-motion: reduce) {
		.section-toggle,
		.chevron,
		.collapsible-body,
		.collapsible-body.is-collapsed {
			transition: none;
		}
	}

	.due-list {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--color-outline-variant);
	}

	.due-list li {
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.due-row {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-compact);
		min-height: var(--space-section);
		padding: var(--space-compact) var(--space-sm);
		margin-inline: calc(var(--space-sm) * -1);
		border-radius: var(--radius-md);
		color: inherit;
		transition: background-color var(--duration-state) var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.due-row:hover {
			background-color: var(--color-surface-container-low);
		}
	}

	.row-dot {
		align-self: flex-start;
		margin-top: 6px;
	}

	.row-main {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		min-width: 0;
		flex: 1 1 0%;
	}

	.row-title {
		font-weight: 500;
		font-size: 14px;
		line-height: 1.35;
		color: var(--color-on-surface-variant);
		overflow-wrap: anywhere;
	}

	.row-link {
		color: inherit;
		text-decoration: none;
	}

	.row-link::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: var(--radius-md);
	}

	.row-link:focus-visible {
		outline: none;
	}

	.row-link:focus-visible::after {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.row-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-xs);
		font-size: 12px;
		line-height: 1.35;
		color: var(--color-on-surface-variant);
		overflow-wrap: anywhere;
	}

	.restore-btn {
		position: relative;
		z-index: 1;
		min-height: 44px;
		padding-inline: var(--space-sm);
		flex-shrink: 0;
		white-space: nowrap;
	}

	@media (max-width: 639px) {
		.row-title {
			font-size: 16px;
		}
	}
</style>
