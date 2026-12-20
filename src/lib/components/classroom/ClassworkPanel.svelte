<script lang="ts">
	import { untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';
	import { fadeDuration, flipDuration } from '$lib/ui/motion';
	import { ApiError } from '$lib/api/client';
	import { getClasswork, type ClassworkResponse, type GcClassworkItemWithPartial } from '$lib/api/classroom';
	import { errorMessage, redirectIfUnauthorized } from '$lib/auth/guard';
	import { classworkKey } from '$lib/classroom/cache';
	import { authStore } from '$lib/stores/auth.svelte';
	import { classroomStore } from '$lib/stores/classroom.svelte';
	import { ignoredDueStore } from '$lib/stores/ignoredDue.svelte';
	import { uiStore } from '$lib/stores/ui.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import FilterMenu from '$lib/components/FilterMenu.svelte';
	import IgnoreRulesModal from '$lib/components/due/IgnoreRulesModal.svelte';
	import LinkedScoreBadge from '$lib/components/matching/LinkedScoreBadge.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { saveOpenAssignment } from '$lib/navigation/restore';
	import type { SvAssignmentSummary } from '$lib/api/matching';
	import { formatDueCompact, formatPoints } from '$lib/format';
	import { itemTitleTransitionName } from '$lib/styles/classColors';
	import {
		classroomDueBadge,
		filterItems,
		groupByTopic,
		hasSvScore,
		isOverdue,
		itemKind,
		itemStatusKey,
		itemTypeLabel,
		resolveClassworkBadgeState,
		singleMaterialUrl,
		type ClassroomDueBadge,
		type StatusFilter,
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

	const typeFilters: { value: TypeFilter; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'assignment', label: 'Assignments' },
		{ value: 'material', label: 'Materials' },
		{ value: 'question', label: 'Questions' }
	];

	const statusFilters: { value: StatusFilter; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'due_soon', label: 'Due soon' },
		{ value: 'overdue', label: 'Overdue' },
		{ value: 'missing', label: 'Missing' },
		{ value: 'not_turned_in', label: 'Not turned in' },
		{ value: 'turned_in', label: 'Turned in' },
		{ value: 'returned', label: 'Returned' },
		{ value: 'ignored', label: 'Ignored' }
	];

	let data = $state<ClassworkResponse | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let query = $state('');
	let type = $state<TypeFilter>('all');
	let status = $state<StatusFilter>('all');
	let ignoreRulesOpen = $state(false);

	let token = 0;

	$effect(() => {
		ignoredDueStore.syncUser(authStore.user?.id ?? null);
	});

	async function reloadClassworkFresh() {
		const id = courseId;
		const mine = ++token;
		try {
			const res = await classroomStore.fetch(classworkKey(id), () => getClasswork(id));
			if (mine !== token) return;
			data = res;
		} catch (err) {
			if (mine !== token) return;
			if (await redirectIfUnauthorized(err)) return;
			if (data) {
				uiStore.showStaleToast("Couldn't refresh classwork — showing saved copy.");
			}
		}
	}

	/** Shows what's cached at once, and asks Classroom only if that's missing or old. */
	async function load(id = courseId) {
		const mine = ++token;
		const key = classworkKey(id);
		const cached = classroomStore.cached<ClassworkResponse>(key);
		data = cached ? cached.value : null;
		loading = !cached || cached.stale;
		error = null;
		notice = null;
		if (!loading) return;
		try {
			const res = await classroomStore.fetch(key, () => getClasswork(id));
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

	// On opening, when switching classes, and again after each Classroom sync.
	$effect(() => {
		const id = courseId;
		void classroomStore.syncVersion;
		untrack(() => void load(id));
	});

	/** Titles the student changed replace Classroom's, in the list and in search. */
	const items = $derived(
		(data?.items ?? []).map((i) => ({ ...i, title: i.partial?.title_override || i.title }))
	);
	const filtered = $derived(
		filterItems(items, type, query).filter((item) => {
			if (status === 'all') return true;
			const due = item.partial?.due_at_override ?? item.due_at;
			return (
				itemStatusKey(
					due,
					item.submission_state,
					linkedScores[item.id]?.is_missing ?? false,
					undefined,
					Boolean(item.ignored),
					Boolean(item.ignored_by_pattern_id)
				) === status
			);
		})
	);
	const groups = $derived(data ? groupByTopic(data.topics, filtered) : []);
	const filtering = $derived(type !== 'all' || status !== 'all' || query.trim().length > 0);
	const resultText = $derived(
		data ? `${filtered.length} ${filtered.length === 1 ? 'item' : 'items'} shown.` : ''
	);
	const ruleCourseId = $derived(data?.course_id || courseId);
	const activeIgnoreRuleCount = $derived(ignoredDueStore.activeRuleCount(ruleCourseId));
</script>

{#snippet typeIcon(itemType: string)}
	{@const kind = itemKind(itemType)}
	{@const label = itemTypeLabel(itemType)}
	<span class="type-badge" title={label}>
		{#if kind === 'assignment'}
			<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
				<rect x="9" y="3" width="6" height="4" rx="1" />
				<path d="M9 12h6M9 16h4" />
			</svg>
		{:else if kind === 'material'}
			<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M6 4h11a1 1 0 0 1 1 1v15l-6-3-6 3V5a1 1 0 0 1 1-1Z" />
			</svg>
		{:else if kind === 'question'}
			<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<circle cx="12" cy="12" r="9" />
				<path d="M9.5 9.5a2.5 2.5 0 0 1 4.9.7c0 1.6-2.4 2-2.4 3.5" />
				<path d="M12 17h.01" />
			</svg>
		{:else}
			<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
				<path d="M14 3v5h5" />
			</svg>
		{/if}
		<span class="sr-only">{label}</span>
	</span>
{/snippet}

{#snippet itemBody(item: GcClassworkItemWithPartial, due: string | null, overdue: boolean, badge: ClassroomDueBadge | null, hideSvFlags: boolean, href: string)}
	{@const isMaterial = itemKind(item.item_type) === 'material'}
	{@const directUrl = isMaterial ? singleMaterialUrl(item.materials) : null}
	{@const tName = itemTitleTransitionName(isMaterial ? 'material' : 'gc', item.id)}
	{@render typeIcon(item.item_type)}
	<span class="item-main">
		<a
			class="item-title item-link"
			{href}
			data-sveltekit-preload-data="hover"
			style:view-transition-name={uiStore.activeTitleTransition === tName ? tName : undefined}
			onpointerdown={() => uiStore.armTitleTransition(tName)}
			onclick={() => {
				uiStore.armTitleTransition(tName);
				saveOpenAssignment(courseId, item.id);
			}}
		>{item.title}</a>
		{#if item.max_points !== null}
			<span class="item-meta tabular-nums">{formatPoints(item.max_points)} points</span>
		{/if}
		{#if directUrl}
			<span class="item-meta">
				<a class="direct-link" href={directUrl} target="_blank" rel="noopener noreferrer">
					Open link <span aria-hidden="true">↗</span><span class="sr-only"> (new tab)</span>
				</a>
			</span>
		{/if}
	</span>
	{#if (due && badge?.tone !== 'done') || linkedScores[item.id] || badge}
		<span class="item-badges">
			{#if due && badge?.tone !== 'done'}
				<span class="item-due tabular-nums" class:overdue={overdue && badge?.tone !== 'muted'}>{formatDueCompact(due, { includeDuePrefix: true })}</span>
			{/if}
			{#if linkedScores[item.id] || badge}
				<span class="item-pills">
					{#if linkedScores[item.id]}
						<span class="badge-score"><LinkedScoreBadge summary={linkedScores[item.id]} compact hidePercent hideFlags={hideSvFlags} /></span>
					{/if}
					{#if badge}
						<span
							class="badge"
							class:badge-error={badge.tone === 'error'}
							class:badge-warn={badge.tone === 'warn'}
							class:badge-muted={badge.tone === 'muted'}
						>{badge.label}</span>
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
			<FilterMenu
				label="Filter classwork"
				sections={[
					{
						group: 'Type',
						options: typeFilters,
						value: type,
						onSelect: (v) => (type = v as TypeFilter)
					},
					{
						group: 'Status',
						options: statusFilters,
						value: status,
						onSelect: (v) => (status = v as StatusFilter)
					}
				]}
				footerAction={{
					label: 'Ignore rules',
					count: activeIgnoreRuleCount,
					onClick: () => (ignoreRulesOpen = true)
				}}
			/>
		</div>
		<p class="sr-only" role="status">{resultText}</p>

		{#if groups.length === 0}
			<EmptyState
				message="Nothing matches"
				actionLabel={filtering ? 'Clear filters' : undefined}
				onAction={() => {
					query = '';
					type = 'all';
					status = 'all';
				}}
			/>
		{:else}
			<div class="groups">
				{#each groups as group (group.topicId ?? '__none')}
					<section
						aria-label={group.name}
						animate:flip={{ duration: flipDuration(220) }}
						in:fade={{ duration: fadeDuration(160) }}
					>
						<h2 class="type-subtitle group-title">{group.name}</h2>
						<ul class="items">
							{#each group.items as item (item.id)}
								{@const due = item.partial?.due_at_override ?? item.due_at}
								{@const svMissing = linkedScores[item.id]?.is_missing ?? false}
								{@const overdue = isOverdue(due, item.submission_state)}
								{@const gcBadge = classroomDueBadge(due, item.submission_state, svMissing, undefined, hasSvScore(linkedScores[item.id]))}
								{@const badgeState = resolveClassworkBadgeState(gcBadge, linkedScores[item.id], Boolean(item.ignored), Boolean(item.ignored_by_pattern_id))}
								{@const href =
									itemKind(item.item_type) === 'material'
										? `/classes/${encodeURIComponent(courseId)}/materials/${encodeURIComponent(item.id)}`
										: `/classes/${encodeURIComponent(courseId)}/assignments/${encodeURIComponent(item.id)}`}
								<li
									animate:flip={{ duration: flipDuration(220) }}
									in:fade={{ duration: fadeDuration(160) }}
								>
									<div class="item">
										{@render itemBody(item, due, !badgeState.suppressed && overdue, badgeState.badge, badgeState.hideSvFlags, href)}
									</div>
								</li>
							{/each}
						</ul>
					</section>
				{/each}
			</div>
		{/if}
	{/if}
{/if}

{#if ignoreRulesOpen}
	<IgnoreRulesModal
		onClose={() => (ignoreRulesOpen = false)}
		courseId={ruleCourseId}
		suggestions={data?.suggested_patterns ?? []}
		onChanged={() => void reloadClassworkFresh()}
	/>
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
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		min-height: 58px;
		padding: 12px 12px;
		color: inherit;
		text-decoration: none;
		transition: background-color var(--duration-state) var(--ease-state);
	}

	@media (hover: hover) and (pointer: fine) {
		.item:has(.item-link):hover {
			background-color: var(--color-surface-container-high);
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

	.type-badge {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		min-height: 34px;
		flex-shrink: 0;
		border-radius: var(--radius-md);
		background-color: var(--color-surface-container);
		color: var(--color-on-surface-variant);
	}

	.type-badge svg {
		display: block;
		width: 19px;
		height: 19px;
	}

	.badge-warn {
		color: var(--color-warn);
		background-color: var(--color-warn-bg);
		border-color: transparent;
	}

	.badge-muted {
		color: var(--color-on-surface-variant);
		border-color: var(--color-outline-variant);
		background-color: transparent;
		opacity: 0.72;
		font-weight: 500;
	}

	.item-main {
		display: flex;
		flex-direction: column;
		justify-content: center;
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

	.direct-link {
		display: inline-block;
		position: relative;
		z-index: 1;
		padding: 12px 8px;
		margin: -12px -8px;
		color: var(--color-primary);
		text-decoration: none;
		font-weight: 500;
	}

	.direct-link:hover {
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.direct-link:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: 2px;
	}

	.item-badges {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: var(--space-xs);
		flex-shrink: 0;
		max-width: 40%;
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
			gap: 12px;
			min-height: 62px;
			padding: 13px 16px;
		}

		.type-badge {
			width: 38px;
			min-height: 38px;
		}

		.type-badge svg {
			width: 20px;
			height: 20px;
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
