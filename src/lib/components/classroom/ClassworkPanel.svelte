<script lang="ts">
	import { untrack } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import { getClasswork, type ClassworkResponse, type GcClassworkItemWithPartial } from '$lib/api/classroom';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { classworkKey } from '$lib/classroom/cache';
	import { classroomStore } from '$lib/stores/classroom.svelte';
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
			if (data) return;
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

{#snippet itemBody(item: GcClassworkItemWithPartial, due: string | null, overdue: boolean, sub: ReturnType<typeof submissionInfo>, external: boolean)}
	<span class="item-main">
		<span class="item-title">{item.title}</span>
		<span class="item-meta tabular-nums">
			<span>{itemTypeLabel(item.item_type)}</span>{#if due}{' · '}<span class:overdue>Due {formatDateTime(due)}</span>{/if}{#if item.max_points !== null}{' · '}<span>{formatPoints(item.max_points)} points</span>{/if}{#if external}{' · '}<span>Opens Classroom ↗<span class="sr-only"> (new tab)</span></span>{/if}
		</span>
	</span>
	<span class="item-badges">
		{#if linkedScores[item.id]}
			<LinkedScoreBadge summary={linkedScores[item.id]} compact />
		{/if}
		{#if sub}
			<span class="badge" class:badge-error={overdue}>{overdue ? 'Overdue' : sub.label}</span>
		{:else if overdue}
			<span class="badge badge-error">Overdue</span>
		{/if}
	</span>
{/snippet}

{#if loading && !data}
	<Skeleton variant="row" count={5} label="Loading classwork" />
{:else if error || notice}
	<section class="card stack">
		<h2 class="type-title">Classwork isn't available right now</h2>
		<div class={error ? 'alert-error' : 'alert-info'} role={error ? 'alert' : 'status'}>{error ?? notice}</div>
		<div class="actions">
			<button type="button" class="btn btn-primary" onclick={load} disabled={loading}>Try again</button>
		</div>
	</section>
{:else if data}
	{#if data.items.length === 0}
		<section class="card empty">
			<h2 class="type-title">No classwork yet</h2>
			<p class="type-body muted">Your teacher hasn't posted anything yet.</p>
		</section>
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
			<section class="card empty">
				<h2 class="type-title">Nothing matches</h2>
				{#if filtering}
					<button
						type="button"
						class="btn btn-secondary"
						onclick={() => {
							query = '';
							type = 'all';
						}}
					>
						Clear filters
					</button>
				{/if}
			</section>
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
										{#if link}
											<a class="item" href={link} target="_blank" rel="noopener noreferrer">
												{@render itemBody(item, due, overdue, sub, true)}
											</a>
										{:else}
											<div class="item item-static">
												{@render itemBody(item, due, overdue, sub, false)}
											</div>
										{/if}
									{:else}
										<a
											class="item"
											href={`/classes/${encodeURIComponent(courseId)}/assignments/${encodeURIComponent(item.id)}`}
											data-sveltekit-preload-data="hover"
											onclick={() => saveOpenAssignment(courseId, item.id)}
										>
											{@render itemBody(item, due, overdue, sub, false)}
										</a>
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
		min-height: 40px;
		padding-top: 8px;
		padding-bottom: 8px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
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
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-sm) var(--space-md);
		min-height: 56px;
		padding: var(--space-md);
		color: inherit;
		text-decoration: none;
		transition: background-color var(--duration-state) var(--ease-state);
	}

	@media (min-width: 640px) {
		.item {
			align-items: center;
			padding: var(--space-md) var(--space-lg);
		}
	}

	.item-static {
		cursor: default;
	}

	a.item:hover {
		background-color: var(--color-surface-container-low);
	}

	.item:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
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
		overflow-wrap: anywhere;
	}

	.item-meta {
		font-size: 12px;
		color: var(--color-on-surface-variant);
		overflow-wrap: anywhere;
	}

	.item-meta .overdue {
		color: var(--color-error);
		font-weight: 600;
	}

	.item-badges {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: var(--space-xs);
		flex-shrink: 0;
		max-width: 45%;
	}

	@media (min-width: 640px) {
		.item-badges {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			max-width: none;
		}
	}
</style>
