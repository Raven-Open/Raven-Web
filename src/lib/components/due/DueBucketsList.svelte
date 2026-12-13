<script lang="ts">
	import type { MergedDueItem } from '$lib/api/today';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import { privacyStore } from '$lib/stores/privacy.svelte';
	import { resolveClassColorVar } from '$lib/styles/classColors';
	import {
		dueRowStatusLabel,
		extractClassOptions,
		filterDueItems,
		formatDueDate,
		groupDueByBucket,
		hasMultipleSources,
		safeHttpUrl,
		sourceIndicator,
		type DueSource
	} from './helpers';

	interface Props {
		items: readonly MergedDueItem[];
		emptyMessage?: string;
		showFilters?: boolean;
	}

	let { items, emptyMessage = 'Nothing due.', showFilters = true }: Props = $props();

	let classFilter = $state('all');
	let sourceFilter = $state<'all' | DueSource>('all');

	const classOptions = $derived(extractClassOptions(items));
	const multiSource = $derived(hasMultipleSources(items));
	const showToolbar = $derived(showFilters && (classOptions.length > 1 || multiSource));

	const filtered = $derived(filterDueItems(items, classFilter, sourceFilter));
	const groups = $derived(groupDueByBucket(filtered));
	const hasActiveFilter = $derived(classFilter !== 'all' || sourceFilter !== 'all');

	function clearFilters() {
		classFilter = 'all';
		sourceFilter = 'all';
	}
</script>

{#if items.length === 0}
	<EmptyState message={emptyMessage} />
{:else}
	<div class="due-buckets">
		{#if showToolbar}
			<div class="toolbar" aria-label="Filter due work">
				{#if classOptions.length > 1}
					<div class="filter-field">
						<label for="due-class-filter" class="sr-only">Filter by class</label>
						<select id="due-class-filter" class="select filter-select" bind:value={classFilter}>
							<option value="all">All classes</option>
							{#each classOptions as option (option.course_id)}
								<option value={option.course_id}>{option.class_name}</option>
							{/each}
						</select>
					</div>
				{/if}

				{#if multiSource}
					<div class="segmented" role="group" aria-label="Filter by source">
						<button
							type="button"
							aria-pressed={sourceFilter === 'all'}
							onclick={() => (sourceFilter = 'all')}
						>
							All
						</button>
						<button
							type="button"
							aria-pressed={sourceFilter === 'gc'}
							onclick={() => (sourceFilter = 'gc')}
						>
							Classroom
						</button>
						<button
							type="button"
							aria-pressed={sourceFilter === 'sv'}
							onclick={() => (sourceFilter = 'sv')}
						>
							StudentVUE
						</button>
					</div>
				{/if}
			</div>
		{/if}

		{#if groups.length === 0}
			<EmptyState
				message="No due work matches those filters."
				actionLabel={hasActiveFilter ? 'Clear filters' : undefined}
				onAction={hasActiveFilter ? clearFilters : undefined}
			/>
		{:else}
			<div class="bucket-groups">
				{#each groups as group (group.bucket)}
					<section class="bucket" aria-labelledby={`due-bucket-${group.bucket}`}>
						<div class="bucket-head">
							<h2 id={`due-bucket-${group.bucket}`} class="type-title bucket-title">
								{group.label}
							</h2>
							<span class="type-body-sm muted tabular-nums">{group.items.length}</span>
						</div>

						<ul class="due-list">
							{#each group.items as item (item.id)}
								{@const dueText = formatDueDate(item.due_at, item.bucket)}
								{@const srcText = sourceIndicator(item.sources, multiSource)}
								{@const status = dueRowStatusLabel(item)}
								{@const classroomHref = safeHttpUrl(item.classroom_url)}
								{@const dotColor = resolveClassColorVar(item.course_id, item.class_name, privacyStore.classColors)}
								<li>
									<div class="due-row">
										<span
											class="class-dot row-dot"
											style:background-color={dotColor}
											aria-hidden="true"
										></span>

										<div class="row-main">
											<div class="row-line-1">
												<a
													class="row-title row-link"
													href={item.assignment_href}
													data-sveltekit-preload-data="hover"
												>
													{item.title}
												</a>
												{#if status}
													<span
														class={[
															'badge',
															status.tone === 'error' && 'badge-error',
															status.tone === 'primary' && 'badge-primary'
														]}
													>
														{status.label}
													</span>
												{/if}
											</div>

											<div class="row-meta">
												<span>{item.class_name}</span>
												{#if dueText}
													<span aria-hidden="true">·</span>
													<span
														class={[
															'tabular-nums',
															item.bucket === 'overdue' && 'overdue-text'
														]}
													>
														{dueText}
													</span>
												{/if}
												{#if srcText}
													<span aria-hidden="true">·</span>
													<span>{srcText}</span>
												{/if}
											</div>
										</div>

										{#if classroomHref}
											<a
												class="row-action"
												href={classroomHref}
												target="_blank"
												rel="noopener noreferrer"
											>
												<span>Open in Classroom</span>
												<svg
													viewBox="0 0 24 24"
													width="16"
													height="16"
													fill="none"
													stroke="currentColor"
													stroke-width="1.75"
													stroke-linecap="round"
													stroke-linejoin="round"
													aria-hidden="true"
													class="ext-icon"
												>
													<path d="M7 17 17 7" />
													<path d="M8 7h9v9" />
												</svg>
												<span class="sr-only"> (opens in new tab)</span>
											</a>
										{/if}
									</div>
								</li>
							{/each}
						</ul>
					</section>
				{/each}
			</div>
		{/if}
	</div>
{/if}

<style>
	.due-buckets {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
		min-width: 0;
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
	}

	.filter-field {
		min-width: 0;
		flex: 0 1 220px;
	}

	.filter-select {
		min-height: 44px;
	}

	@media (min-width: 768px) {
		.filter-select {
			--select-height: 38px;
			min-height: 38px;
			padding-block: 6px;
		}
	}

	.bucket-groups {
		display: flex;
		flex-direction: column;
		gap: var(--space-lg);
		min-width: 0;
	}

	.bucket {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		min-width: 0;
	}

	.bucket-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-sm);
	}

	.bucket-title {
		margin: 0;
		text-wrap: balance;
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

	.row-line-1 {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		min-width: 0;
	}

	.row-title {
		font-weight: 500;
		font-size: 14px;
		line-height: 1.35;
		color: var(--color-on-surface);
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

	.overdue-text {
		color: var(--color-error);
		font-weight: 600;
	}

	.row-action {
		position: relative;
		z-index: 1;
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		min-height: 44px;
		padding-inline: var(--space-sm);
		border-radius: var(--radius-sm);
		font-size: 13px;
		font-weight: 500;
		color: var(--color-primary);
		text-decoration: underline;
		text-underline-offset: 3px;
		white-space: nowrap;
		flex-shrink: 0;
	}

	@media (hover: hover) and (pointer: fine) {
		.row-action:hover {
			text-decoration-thickness: 2px;
		}
	}

	.ext-icon {
		display: block;
		flex-shrink: 0;
	}

	@media (max-width: 639px) {
		.due-row {
			flex-wrap: wrap;
			align-items: flex-start;
		}

		.row-title {
			font-size: 16px;
		}

		.filter-field {
			flex: 1 1 100%;
		}

		.row-action {
			margin-left: calc(var(--space-sm) + var(--space-compact) - var(--space-sm));
			min-height: 44px;
			padding-inline: 0;
		}
	}

	@media (pointer: coarse) {
		.row-action {
			min-height: 44px;
		}
	}
</style>
