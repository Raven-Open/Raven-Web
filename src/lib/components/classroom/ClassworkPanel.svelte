<script lang="ts">
	import { untrack } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import { getClasswork, type ClassworkResponse, type GcClassworkItemWithPartial } from '$lib/api/classroom';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { classworkKey } from '$lib/classroom/cache';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import FilterMenu from '$lib/components/FilterMenu.svelte';
	import LinkedScoreBadge from '$lib/components/matching/LinkedScoreBadge.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { saveOpenAssignment } from '$lib/navigation/restore';
	import type { SvAssignmentSummary } from '$lib/api/matching';
	import { formatDateTime, formatPoints } from '$lib/format';
	import {
		filterItems,
		groupByTopic,
		isOverdue,
		itemKind,
		itemTypeLabel,
		safeHttpUrl,
		submissionInfo,
		type TypeFilter
	} from './helpers';

	let {
		courseId,
		linkedScores = {}
	}: {
		/** Raven's course id: the API maps it to the Classroom course, and links use it too. */
		courseId: string;
		/** StudentVUE scores of matched items, keyed by Classroom coursework id. */
		linkedScores?: Record<string, SvAssignmentSummary>;
	} = $props();

	const filters: { value: TypeFilter; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'assignment', label: 'Assignments' },
		{ value: 'material', label: 'Materials' },
		{ value: 'question', label: 'Questions' }
	];

	let data = $state<ClassworkResponse | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let query = $state('');
	let type = $state<TypeFilter>('all');

	let token = 0;

	/** Shows what's cached at once, and asks Classroom only if that's missing or old. */
	async function load() {
		const mine = ++token;
		const key = classworkKey(courseId);
		const cached = classroomStore.cached<ClassworkResponse>(key);
		if (cached) data = cached.value;
		loading = !cached || cached.stale;
		error = null;
		notice = null;
		if (!loading) return;
		try {
			const res = await classroomStore.fetch(key, () => getClasswork(courseId));
			if (mine !== token) return;
			data = res;
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			// A failed reload keeps what's already showing.
			if (data) {
				uiStore.showStaleToast("Couldn't refresh classwork — showing saved copy.");
				return;
			}
			if (err instanceof ApiError && err.status === 429) {
				notice = 'Classroom is being asked for too much at once. Try again in a minute.';
			} else {
				error = errorMessage(err, 'Could not load classwork.');
			}
		} finally {
			if (mine === token) loading = false;
		}
	}

	// On opening, and again after each Classroom sync.
	$effect(() => {
		void classroomStore.syncVersion;
		untrack(() => void load());
	});

	/** Titles the student changed replace Classroom's, in the list and in search. */
	const items = $derived(
		(data?.items ?? []).map((i) => ({ ...i, title: i.partial?.title_override || i.title }))
	);
	const filtered = $derived(filterItems(items, type, query));
	const groups = $derived(data ? groupByTopic(data.topics, filtered) : []);
	const filtering = $derived(type !== 'all' || query.trim().length > 0);
	const resultText = $derived(
		data ? `${filtered.length} ${filtered.length === 1 ? 'item' : 'items'} shown.` : ''
	);
</script>

{#snippet typeIcon(itemType: string)}
	{@const kind = itemKind(itemType)}
	{@const label = itemTypeLabel(itemType)}
	<span class="type-icon" title={label}>
		{#if kind === 'assignment'}
			<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
				<rect x="9" y="3" width="6" height="4" rx="1" />
				<path d="M9 12h6M9 16h4" />
			</svg>
		{:else if kind === 'material'}
			<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M6 4h11a1 1 0 0 1 1 1v15l-6-3-6 3V5a1 1 0 0 1 1-1Z" />
			</svg>
		{:else if kind === 'question'}
			<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<circle cx="12" cy="12" r="9" />
				<path d="M9.5 9.5a2.5 2.5 0 0 1 4.9.7c0 1.6-2.4 2-2.4 3.5" />
				<path d="M12 17h.01" />
			</svg>
		{:else}
			<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
				<path d="M14 3v5h5" />
			</svg>
		{/if}
		<span class="sr-only">{label}</span>
	</span>
{/snippet}

{#snippet itemBody(item: GcClassworkItemWithPartial, due: string | null, overdue: boolean, sub: ReturnType<typeof submissionInfo>, href: string | null, external: boolean)}
	{@render typeIcon(item.item_type)}
	<span class="item-main">
		{#if href && external}
			<!-- Stretched link: its ::after covers the row, so the score button can sit above it. -->
			<a class="item-title item-link" {href} target="_blank" rel="noopener noreferrer">{item.title}<span class="sr-only"> (opens in new tab)</span></a>
		{:else if href}
			<a
				class="item-title item-link"
				{href}
				data-sveltekit-preload-data="hover"
				onclick={() => saveOpenAssignment(courseId, item.id)}
			>{item.title}</a>
		{:else}
			<span class="item-title">{item.title}</span>
		{/if}
		{#if item.max_points !== null || external}
			<span class="item-meta tabular-nums">
				{#if item.max_points !== null}<span>{formatPoints(item.max_points)} points</span>{/if}{#if item.max_points !== null && external}{' · '}{/if}{#if external}<span>Classroom <span aria-hidden="true">↗</span></span>{/if}
			</span>
		{/if}
	</span>
	{#if due || linkedScores[item.id] || sub || overdue}
		<span class="item-badges">
			{#if due}
				<span class="item-due tabular-nums" class:overdue>Due {formatDateTime(due)}</span>
			{/if}
			{#if linkedScores[item.id] || sub || overdue}
				<span class="item-pills">
					{#if linkedScores[item.id]}
						<span class="badge-score"><LinkedScoreBadge summary={linkedScores[item.id]} compact /></span>
					{/if}
					{#if sub}
						<span class="badge" class:badge-error={overdue || sub.label === 'Missing'}>{overdue ? 'Overdue' : sub.label}</span>
					{:else if overdue}
						<span class="badge badge-error">Overdue</span>
					{/if}
				</span>
			{/if}
		</span>
	{/if}
{/snippet}

{#if loading && !data}
	<Skeleton variant="row" count={5} label="Loading classwork" />
{:else if error || notice}
	<div role={error ? 'alert' : 'status'}>
		<EmptyState
			offline
			message="Classwork isn't available right now"
			detail={error ?? notice ?? undefined}
			actionLabel="Try again"
			onAction={load}
		/>
	</div>
{:else if data}
	{#if data.items.length === 0}
		<EmptyState message="No classwork yet" detail="Your teacher hasn't posted anything yet." />
	{:else}
		<div class="toolbar">
			<div class="input-icon-wrap search-wrap">
				<span class="input-icon" aria-hidden="true">
					<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
						<circle cx="11" cy="11" r="7" />
						<path d="m20 20-3.5-3.5" />
					</svg>
				</span>
				<input
					class="input search"
					type="search"
					aria-label="Search classwork"
					placeholder="Search classwork"
					autocomplete="off"
					bind:value={query}
				/>
			</div>
			<FilterMenu label="Filter classwork" group="Type" options={filters} bind:value={type} />
		</div>
		<p class="sr-only" role="status">{resultText}</p>

		{#if groups.length === 0}
			<EmptyState
				message="Nothing matches"
				actionLabel={filtering ? 'Clear filters' : undefined}
				onAction={() => {
					query = '';
					type = 'all';
				}}
			/>
		{:else}
			<div class="groups">
				{#each groups as group (group.topicId ?? '__none')}
					<section aria-label={group.name}>
						<!-- A lone "No topic" heading says nothing. -->
						{#if group.topicId !== null || groups.length > 1}
							<h2 class="type-subtitle group-title">{group.name}</h2>
						{/if}
						<ul class="items">
							{#each group.items as item (item.id)}
								{@const sub = submissionInfo(item.submission_state)}
								{@const due = item.partial?.due_at_override ?? item.due_at}
								{@const overdue = isOverdue(due, item.submission_state)}
								<li>
									{#if itemKind(item.item_type) === 'material'}
										<!-- Materials have no detail page here: they open in Google Classroom. -->
										{@const link = safeHttpUrl(item.alternate_link)}
										<div class={['item', !link && 'item-static']}>
											{@render itemBody(item, due, overdue, sub, link, link !== null)}
										</div>
									{:else}
										<div class="item">
											{@render itemBody(
												item,
												due,
												overdue,
												sub,
												`/classes/${encodeURIComponent(courseId)}/assignments/${encodeURIComponent(item.id)}`,
												false
											)}
										</div>
									{/if}
								</li>
							{/each}
						</ul>
					</section>
				{/each}
			</div>
		{/if}
	{/if}
{/if}

<style>
	.toolbar {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		margin-bottom: var(--space-md);
	}

	.search-wrap {
		flex: 1;
		min-width: 0;
	}

	.search {
		min-height: 44px;
		padding-top: var(--space-sm);
		padding-bottom: var(--space-sm);
	}

	@media (min-width: 768px) {
		.search {
			min-height: 40px;
		}
	}

	.groups {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
	}

	.group-title {
		margin: 0 0 var(--space-sm);
		overflow-wrap: anywhere;
	}

	.items {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-card);
		overflow: hidden;
	}

	.items li + li {
		border-top: 1px solid var(--color-outline-variant);
	}

	.item {
		position: relative;
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-sm) var(--space-compact);
		min-height: 56px;
		padding: var(--space-md);
		color: inherit;
		text-decoration: none;
		transition: background-color var(--duration-state) var(--ease-state);
	}

	.item-static {
		cursor: default;
	}

	@media (hover: hover) and (pointer: fine) {
		.item:has(.item-link):hover {
			background-color: var(--color-surface-container-low);
		}
	}

	.item-link {
		color: inherit;
		text-decoration: none;
	}

	.item-link::after {
		content: '';
		position: absolute;
		inset: 0;
	}

	.item-link:focus-visible {
		outline: none;
	}

	.item-link:focus-visible::after {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.type-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 20px;
		min-height: 20px;
		margin-top: 1px;
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
	}

	.type-icon svg {
		display: block;
	}

	.item-main {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		flex: 1 1 0%;
	}

	.item-title {
		font-weight: 600;
		font-size: 14px;
		line-height: 1.35;
		color: var(--color-on-surface);
		overflow-wrap: anywhere;
	}

	.item-meta {
		font-size: 12px;
		line-height: 1.35;
		color: var(--color-on-surface-variant);
		overflow-wrap: anywhere;
	}

	.item-badges {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: var(--space-xs);
		flex-shrink: 0;
		max-width: 48%;
	}

	.item-pills {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: var(--space-xs);
	}

	/* The StudentVUE score button sits above the stretched link so it can be reached and tapped. */
	.badge-score {
		position: relative;
		z-index: 1;
	}

	.item-due {
		font-size: 12px;
		line-height: 1.35;
		color: var(--color-on-surface-variant);
		text-align: right;
	}

	.item-due.overdue {
		color: var(--color-error);
		font-weight: 600;
	}

	@media (min-width: 640px) {
		.item {
			align-items: center;
			padding: var(--space-md) var(--space-lg);
		}

		.type-icon {
			margin-top: 0;
		}

		.item-badges {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			justify-content: flex-end;
			gap: var(--space-sm);
			max-width: none;
		}

		.item-due {
			white-space: nowrap;
		}
	}
</style>
