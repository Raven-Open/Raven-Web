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

	function isStatusPill(label: string): boolean {
		return label === 'Late' || label === 'Missing' || label === 'Overdue';
	}
</script>

{#snippet itemBody(item: GcClassworkItemWithPartial, due: string | null, overdue: boolean, sub: ReturnType<typeof submissionInfo>, href: string | null, external: boolean)}
	<span class="item-lead" aria-hidden="true">
		{#if sub?.tone === 'done' && !overdue}
			<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="check-icon">
				<path d="M5 12.5 9.5 17 19 7.5" />
			</svg>
		{/if}
	</span>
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
		<span class="item-meta tabular-nums">
			<span>{itemTypeLabel(item.item_type)}</span>{#if due}{' · '}<span class:overdue>Due {formatDateTime(due)}</span>{/if}{#if item.max_points !== null}{' · '}<span>{formatPoints(item.max_points)} pts</span>{/if}{#if external}{' · '}<span class="ext-label">Classroom<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="ext-icon"><path d="M7 17 17 7M8 7h9v9" /></svg></span>{/if}
		</span>
	</span>
	<span class="item-trail">
		{#if linkedScores[item.id]}
			<span class="trail-score"><LinkedScoreBadge summary={linkedScores[item.id]} compact /></span>
		{/if}
		{#if overdue}
			<span class="badge badge-error">Overdue</span>
		{:else if sub}
			{#if isStatusPill(sub.label)}
				<span class="badge" class:badge-error={sub.label === 'Missing'}>{sub.label}</span>
			{:else}
				<span class="status-word">{sub.label}</span>
			{/if}
		{/if}
	</span>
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
					<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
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
		margin: 0 0 var(--space-xs);
		overflow-wrap: anywhere;
	}

	/* Flat list with hairline dividers directly on the page background (DESIGN.md §6 & §9). */
	.items {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--color-outline-variant);
	}

	.items li {
		border-bottom: 1px solid var(--color-outline-variant);
	}

	.item {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm);
		min-height: var(--space-section);
		padding: var(--space-compact) var(--space-sm);
		margin-inline: calc(var(--space-sm) * -1);
		border-radius: var(--radius-md);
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
		border-radius: var(--radius-md);
	}

	.item-link:focus-visible {
		outline: none;
	}

	.item-link:focus-visible::after {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	/* The StudentVUE score button sits above the stretched link so it can be reached and tapped. */
	.trail-score {
		position: relative;
		z-index: 1;
	}

	.item-lead {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--space-md);
		flex-shrink: 0;
		color: var(--color-on-surface-variant);
	}

	.item-lead:empty {
		display: none;
	}

	.check-icon {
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
		font-weight: 500;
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

	.item-meta .overdue {
		color: var(--color-error);
		font-weight: 600;
	}

	.ext-label {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		vertical-align: bottom;
	}

	.ext-icon {
		display: inline-block;
	}

	.item-trail {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: var(--space-xs);
		flex-shrink: 0;
		max-width: 45%;
	}

	.status-word {
		font-size: 12px;
		color: var(--color-on-surface-variant);
		white-space: nowrap;
	}

	@media (min-width: 640px) {
		.item {
			gap: var(--space-compact);
			padding: var(--space-compact) var(--space-sm);
		}

		.item-trail {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			max-width: none;
		}
	}
</style>
