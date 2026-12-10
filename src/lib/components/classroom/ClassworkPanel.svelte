<script lang="ts">
	import { onMount } from 'svelte';
	import { ApiError } from '$lib/api/client';
	import { getClasswork, type ClassworkResponse, type GcClassworkItemWithPartial } from '$lib/api/classroom';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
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

	/** Raven's course id: the API maps it to the Classroom course, and links use it too. */
	let { courseId }: { courseId: string } = $props();

	const filters: { value: TypeFilter; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'assignment', label: 'Assignment' },
		{ value: 'material', label: 'Material' },
		{ value: 'question', label: 'Question' }
	];

	let data = $state<ClassworkResponse | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let query = $state('');
	let type = $state<TypeFilter>('all');

	let token = 0;

	async function load() {
		const mine = ++token;
		loading = true;
		error = null;
		notice = null;
		try {
			const res = await getClasswork(courseId);
			if (mine !== token) return;
			data = res;
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			if (err instanceof ApiError && err.status === 429) {
				notice = 'Classroom is being asked for too much at once. Try again in a minute.';
			} else {
				error = errorMessage(err, 'Could not load classwork.');
			}
		} finally {
			if (mine === token) loading = false;
		}
	}

	onMount(() => {
		void load();
	});

	const filtered = $derived(data ? filterItems(data.items, type, query) : []);
	const groups = $derived(data ? groupByTopic(data.topics, filtered) : []);
	const filtering = $derived(type !== 'all' || query.trim().length > 0);
	const resultText = $derived(
		loading ? '' : `${filtered.length} ${filtered.length === 1 ? 'item' : 'items'} shown.`
	);
</script>

{#snippet itemBody(item: GcClassworkItemWithPartial, due: string | null, overdue: boolean, sub: ReturnType<typeof submissionInfo>, external: boolean)}
	<span class="item-main">
		<span class="item-title">{item.title}</span>
		<span class="item-meta tabular-nums">
			<span>{itemTypeLabel(item.item_type)}</span>
			{#if due}
				<span class:overdue>
					Due {formatDateTime(due)}{item.partial?.due_at_override ? ' (your date)' : ''}
				</span>
			{:else}
				<span>No due date</span>
			{/if}
			{#if item.max_points !== null}
				<span>{formatPoints(item.max_points)} points</span>
			{/if}
			{#if external}
				<span>Opens in Google Classroom<span class="sr-only"> (new tab)</span></span>
			{/if}
		</span>
	</span>
	<span class="item-badges">
		{#if item.has_partial}
			<span class="badge badge-primary">Edited</span>
		{/if}
		{#if sub}
			<span class="badge" class:badge-error={overdue}>{overdue ? 'Overdue' : sub.label}</span>
		{:else if overdue}
			<span class="badge badge-error">Overdue</span>
		{/if}
	</span>
{/snippet}

{#if loading && !data}
	<p class="type-body muted" role="status">Loading classwork…</p>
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
			<p class="type-body muted">Your teacher hasn't posted anything to this class in Google Classroom.</p>
		</section>
	{:else}
		<div class="toolbar">
			<div class="field search">
				<label class="field-label" for="classwork-search">Search classwork</label>
				<input
					id="classwork-search"
					class="input"
					type="search"
					placeholder="Search by title"
					autocomplete="off"
					bind:value={query}
				/>
			</div>
			<div class="field">
				<span class="field-label" id="classwork-type-label">Type</span>
				<div class="segmented" role="group" aria-labelledby="classwork-type-label">
					{#each filters as f (f.value)}
						<button type="button" aria-pressed={type === f.value} onclick={() => (type = f.value)}>
							{f.label}
						</button>
					{/each}
				</div>
			</div>
		</div>
		<p class="sr-only" role="status">{resultText}</p>

		{#if groups.length === 0}
			<section class="card empty">
				<h2 class="type-title">Nothing matches</h2>
				<p class="type-body muted">Try a different search or type.</p>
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
					<section aria-labelledby={`topic-${group.topicId ?? 'none'}`}>
						<h2 class="type-subtitle group-title" id={`topic-${group.topicId ?? 'none'}`}>
							{group.name}
							<span class="count tabular-nums">{group.items.length}</span>
						</h2>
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
										<a class="item" href={`/classes/${encodeURIComponent(courseId)}/assignments/${encodeURIComponent(item.id)}`}>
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
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-md);
		margin-bottom: var(--space-lg);
	}

	.search {
		flex: 1 1 240px;
		max-width: 420px;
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
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		margin: 0 0 var(--space-sm);
	}

	.count {
		font-family: var(--font-sans);
		font-size: 12px;
		font-weight: 500;
		color: var(--color-on-surface-variant);
	}

	.items {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-lg);
		background-color: var(--color-surface-container-lowest);
		overflow: hidden;
	}

	.items li + li {
		border-top: 1px solid var(--color-outline-variant);
	}

	.item {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-sm) var(--space-md);
		min-height: 56px;
		padding: var(--space-sm) var(--space-md);
		color: inherit;
		text-decoration: none;
		transition: background-color var(--duration-state) var(--ease-state);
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
		flex: 1 1 240px;
	}

	.item-title {
		font-weight: 600;
		font-size: 14px;
		overflow-wrap: anywhere;
	}

	.item-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 2px var(--space-md);
		font-size: 12px;
		color: var(--color-on-surface-variant);
	}

	.item-meta .overdue {
		color: var(--color-error);
		font-weight: 600;
	}

	.item-badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-xs);
	}
</style>
